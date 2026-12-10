'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { addJournalPhoto, fillJournalPhoto, findJournalDuplicate, type JournalPhotoRow } from '@/app/admin/posts/actions';
import { NO_BORDER } from '@/lib/photo/border';
import { extractPhotoExif } from '@/lib/photo/exif';
import { fingerprintPixels } from '@/lib/photo/fingerprint';
import { decodeImage, prepareUpload, renderThumbnail } from '@/lib/photo/trim-client';
import { uploadFile } from '@/lib/storage/upload-client';
import { wallClockAsUtc } from '@/lib/post/tray';

/**
 * Where the file in hand is. Preparing — decoding a 24-megapixel frame and
 * re-encoding it — takes a visible second or two before a byte is sent, and a
 * photo is usually one part, so the upload percentage alone sat at 0% through
 * all of that and then jumped. The stage is what says something is happening.
 */
export type UploadStage = 'preparing' | 'uploading' | 'saving';

export interface UploadProgress {
  total: number;
  done: number;
  /** The file being sent now, which step it is on, and how far through the upload. */
  current: { name: string; stage: UploadStage; percent: number } | null;
  /** The file is kept so a failure can be retried without picking it again. */
  failed: { name: string; reason: string; item: QueueItem<unknown> }[];
  /**
   * Looked like a photo already in the post, so nothing was sent. `filled` is
   * what this file's EXIF gave back to the stored copy, which had lost it.
   * `destination` is dropped once the match was placed there (onMatched), so
   * Retry or Upload anyway cannot place it a second time.
   */
  skipped: { name: string; file: File; filled: 'date'[]; destination?: unknown }[];
}

/**
 * `force` sends a file the duplicate check would otherwise skip. `destination`
 * is where the caller wants the photo once it is in — handed back with it, and
 * kept through a retry — so an upload started from the page lands where it was
 * started rather than only in the tray.
 */
interface QueueItem<D> {
  file: File;
  force?: boolean;
  destination?: D;
}

/** How far through the whole batch, 0–1, crediting the file in hand by its upload. */
export function batchFraction({ total, done, current }: UploadProgress): number {
  if (!total) return 0;
  return Math.min(1, (done + (current ? current.percent / 100 : 0)) / total);
}

/**
 * What to put in front of a failure, so "Load failed" says which step broke.
 * The upload's own errors already name their request, so they pass as they are.
 */
const FAILED_WHILE: Record<UploadStage, string> = {
  preparing: 'Could not read this photo',
  uploading: '',
  saving: 'Uploaded, but could not be added to the post',
};

const IDLE: UploadProgress = { total: 0, done: 0, current: null, failed: [], skipped: [] };

/**
 * Uploads a batch of photos into a post, one at a time, each through the
 * same path a still takes:
 *
 *   1. EXIF is read from the original first — the capture date is kept on the
 *      row, and it is about to be stripped.
 *   2. prepareUpload re-encodes any file carrying EXIF through a canvas, so no
 *      GPS coordinates reach the bucket (see keepsOriginal), and caps its size.
 *   3. Its fingerprint — computed from the sample prepareUpload has already
 *      drawn — is checked against every photo the database holds for the post,
 *      and a match is skipped before a byte is sent. A skipped original still
 *      hands its date to the stored copy if that copy is missing one.
 *   4. Browser → R2 multipart, then a row recording it against the post. The
 *      GPS fix is deliberately not sent: where a post is set is its own typed
 *      location, because the journal publishes it.
 *
 * One at a time so a forty-photo dump does not hold forty decoded bitmaps at
 * once; a failure is reported and the rest carry on.
 */
export function usePhotoUploads<D = never>(
  postId: string,
  onUploaded: (photo: JournalPhotoRow, destination: D | undefined) => void,
  onFilled: (photo: JournalPhotoRow) => void,
  /**
   * A file skipped as a duplicate, with the stored photo it matched: a
   * destination still wants that photo, since it is the one that was picked.
   */
  onMatched?: (photo: JournalPhotoRow, destination: D | undefined) => void,
) {
  const [progress, setProgress] = useState<UploadProgress>(IDLE);
  const queue = useRef<QueueItem<D>[]>([]);
  const running = useRef(false);
  const uploaded = useRef(onUploaded);
  const filled = useRef(onFilled);
  const matched = useRef(onMatched);
  useEffect(() => {
    uploaded.current = onUploaded;
    filled.current = onFilled;
    matched.current = onMatched;
  }, [onUploaded, onFilled, onMatched]);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;

    /**
     * Whether the database already holds this picture. A check that cannot be
     * made lets the upload through: a duplicate costs a delete in the tray, a
     * wrongly skipped photo costs noticing it was never sent.
     */
    async function storedMatch(fingerprint: string | null): Promise<JournalPhotoRow | null> {
      if (!fingerprint) return null;
      const result = await findJournalDuplicate({ postId, fingerprint }).catch(() => ({ photo: null }));
      return result.photo ?? null;
    }

    /**
     * What a skipped original can give the stored copy it matched. Best-effort:
     * the photo was skipped either way, and a failure here is not worth a red line.
     */
    async function fillFrom(stored: JournalPhotoRow, takenAt: string | null): Promise<'date'[]> {
      if (stored.takenAt || takenAt === null) return [];

      const result = await fillJournalPhoto({ postId, id: stored.id, takenAt }).catch(() => ({ photo: undefined }));
      if (!result.photo) return [];
      filled.current(result.photo);
      return result.photo.takenAt ? ['date'] : [];
    }

    while (queue.current.length) {
      const item = queue.current.shift()!;
      const { file } = item;
      let stage: UploadStage = 'preparing';
      setProgress((state) => ({ ...state, current: { name: file.name, stage, percent: 0 } }));

      try {
        const exif = await extractPhotoExif(file);
        const bitmap = await decodeImage(file);
        let prepared;
        let thumb: File | null = null;
        try {
          prepared = await prepareUpload(bitmap, NO_BORDER, file, exif.hasExif);
          // Best-effort: without one the tray shows the full copy, as it did
          // before thumbnails existed.
          thumb = await renderThumbnail(bitmap, file.name).catch(() => null);
        } finally {
          bitmap.close();
        }

        const takenAt = exif.capturedAt ? wallClockAsUtc(exif.capturedAt).toISOString() : null;
        const fingerprint = fingerprintPixels(prepared.pixels, prepared.sampleWidth, prepared.sampleHeight);
        const match = item.force ? null : await storedMatch(fingerprint);
        if (match) {
          const gained = await fillFrom(match, takenAt);
          const placed = matched.current !== undefined;
          matched.current?.(match, item.destination);
          setProgress((state) => ({
            ...state,
            done: state.done + 1,
            skipped: [
              ...state.skipped,
              { name: file.name, file, filled: gained, destination: placed ? undefined : item.destination },
            ],
          }));
          continue;
        }

        stage = 'uploading';
        setProgress((state) => ({ ...state, current: { name: file.name, stage: 'uploading', percent: 0 } }));
        const url = await uploadFile(prepared.file, prepared.file.name, 'journal', (percent) =>
          setProgress((state) => ({ ...state, current: { name: file.name, stage: 'uploading', percent } })),
        );

        // After the photo, and outside its percentage: a few tens of kilobytes.
        // A failure here is not worth failing a photo that is already up.
        const thumbUrl = thumb ? await uploadFile(thumb, thumb.name, 'journal').catch(() => null) : null;

        stage = 'saving';
        setProgress((state) => ({ ...state, current: { name: file.name, stage: 'saving', percent: 100 } }));
        const result = await addJournalPhoto({
          postId,
          imageUrl: url,
          thumbUrl,
          width: prepared.width,
          height: prepared.height,
          takenAt,
          fingerprint,
        });
        if (!result.photo) throw new Error(result.error ?? 'The upload could not be recorded');

        uploaded.current(result.photo, item.destination);
        setProgress((state) => ({ ...state, done: state.done + 1 }));
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : 'Upload failed';
        const reason = FAILED_WHILE[stage] ? `${FAILED_WHILE[stage]} — ${message}` : message;
        setProgress((state) => ({
          ...state,
          done: state.done + 1,
          failed: [...state.failed, { name: file.name, reason, item }],
        }));
      }
    }

    running.current = false;
    setProgress((state) => ({ ...state, current: null }));
  }, [postId]);

  const queueItems = useCallback(
    (items: QueueItem<D>[]) => {
      const images = items.filter((item) => item.file.type.startsWith('image/'));
      if (!images.length) return;
      queue.current.push(...images);
      setProgress((state) =>
        // A finished batch is forgotten when the next one starts.
        state.current || queue.current.length > images.length
          ? { ...state, total: state.total + images.length }
          : { ...IDLE, total: images.length },
      );
      void run();
    },
    [run],
  );

  /*
   * Retry and "upload anyway" send their files again as a batch of their own.
   * Both are only offered once the queue has drained, so there is no running
   * batch for them to be folded into — and each takes the other's leftovers
   * with it, rather than dropping them when the new batch resets the status.
   */
  const retry = useCallback(() => {
    const items = [
      ...progress.failed.map((failure) => failure.item as QueueItem<D>),
      ...progress.skipped.map(({ file, destination }) => ({ file, destination: destination as D | undefined })),
    ];
    setProgress(IDLE);
    queueItems(items);
  }, [queueItems, progress.failed, progress.skipped]);

  const uploadSkipped = useCallback(() => {
    const items = [
      ...progress.skipped.map(({ file, destination }) => ({ file, force: true, destination: destination as D | undefined })),
      ...progress.failed.map((failure) => failure.item as QueueItem<D>),
    ];
    setProgress(IDLE);
    queueItems(items);
  }, [queueItems, progress.failed, progress.skipped]);

  const add = useCallback(
    (files: File[], destination?: D) => queueItems(files.map((file) => ({ file, destination }))),
    [queueItems],
  );

  const busy = progress.current !== null;
  return { progress, busy, add, retry, uploadSkipped, dismiss: () => setProgress(IDLE) };
}
