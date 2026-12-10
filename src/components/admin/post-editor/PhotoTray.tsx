'use client';

import { useRef, useState } from 'react';
import { deleteJournalPhotos, type JournalPhotoRow } from '@/app/admin/posts/actions';
import type { CoverRef, PhotoRef } from '@/lib/post/content';
import type { ResolvedImage } from '@/lib/post/media';
import { autoLayout, type TrayPhoto } from '@/lib/post/tray';
import { useLibrary } from './fields';
import { batchFraction, usePhotoUploads, type UploadStage } from './usePhotoUploads';

type Tab = 'post' | 'wall';

const STAGE_LABEL: Record<UploadStage, string> = {
  preparing: 'Preparing',
  uploading: 'Uploading',
  saving: 'Adding',
};

interface Props {
  /** Shown as a drawer below 80rem; from there up it is a column and always open. */
  open: boolean;
  postId: string;
  photos: TrayPhoto[];
  /** Journal photo ids some block already uses, marked "In post". */
  used: Set<string>;
  /** The photos block being filled, when the tray was opened from one. */
  targetLabel: string | null;
  onClearTarget: () => void;
  /** The picked cover, marked on its thumbnail; absent means the first photo. */
  cover: CoverRef | undefined;
  /** Makes one photo the cover; a still comes with what is needed to draw it. */
  onCover: (ref: CoverRef, still?: ResolvedImage) => void;
  onUploaded: (photo: JournalPhotoRow) => void;
  /** A stored photo that a skipped duplicate's original gave a date. */
  onFilled: (photo: JournalPhotoRow) => void;
  onDeleted: (ids: string[]) => void;
  /** Puts photos into the post; stills come with what is needed to draw them. */
  onAdd: (refs: PhotoRef[], stills?: Record<string, ResolvedImage>) => void;
  onClose: () => void;
}

/**
 * The post's own photos — everything uploaded into it, used or not — and the
 * stills wall, to pick from. Uploads land here, never on the wall: the wall is
 * curated in its own admin, and nothing in this tray reaches it.
 */
export function PhotoTray(props: Props) {
  const [tab, setTab] = useState<Tab>('post');

  return (
    <aside className="editor-tray" aria-label="Photos" data-open={props.open || undefined}>
      <div className="editor-tray-head">
        <div role="tablist" aria-label="Photo source" className="editor-segmented">
          {(
            [
              ['post', `This post · ${props.photos.length}`],
              ['wall', 'From the wall'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="editor-icon-button editor-tray-close" aria-label="Close photos" onClick={props.onClose}>
          ×
        </button>
      </div>

      {props.targetLabel ? (
        <div className="editor-tray-target">
          <span>{props.targetLabel}</span>
          <button type="button" onClick={props.onClearTarget}>
            Add as a new block instead
          </button>
        </div>
      ) : null}

      {tab === 'post' ? (
        <PostTab {...props} />
      ) : (
        <WallTab onAdd={props.onAdd} adding={props.targetLabel !== null} cover={props.cover} onCover={props.onCover} />
      )}
    </aside>
  );
}

function PostTab({
  postId,
  photos,
  used,
  onUploaded,
  onFilled,
  onDeleted,
  onAdd,
  targetLabel,
  cover,
  onCover,
}: Props) {
  const [picked, setPicked] = useState<string[]>([]);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const uploads = usePhotoUploads(postId, onUploaded, onFilled);

  function toggle(id: string) {
    setPicked((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]));
  }

  async function remove() {
    const ids = picked;
    setError('');
    const result = await deleteJournalPhotos({ postId, ids });
    setConfirmingDelete(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setPicked([]);
    onDeleted(ids);
  }

  function add() {
    // In the order they were picked, which is the order they will sit in.
    onAdd(picked.map((id) => ({ kind: 'journal', id })));
    setPicked([]);
  }

  const { progress } = uploads;

  return (
    <div
      className="editor-tray-body"
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        uploads.add([...event.dataTransfer.files]);
      }}
    >
      <div className="editor-tray-section">
        <p className="editor-muted">
          Drop photos here. They stay in this post and never appear on the photo wall.
        </p>
        <div className="editor-tray-actions">
          <button type="button" className="editor-button" onClick={() => input.current?.click()}>
            Upload photos
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(event) => {
            uploads.add([...(event.target.files ?? [])]);
            event.target.value = '';
          }}
        />

        {progress.total ? (
          <div className="editor-upload-status" role="status">
            <div
              className="editor-upload-bar"
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(batchFraction(progress) * 100)}
              data-failed={(!progress.current && progress.failed.length > 0) || undefined}
            >
              <span style={{ width: `${batchFraction(progress) * 100}%` }} />
            </div>
            {progress.current ? (
              <span>
                {Math.min(progress.done + 1, progress.total)} of {progress.total} · {STAGE_LABEL[progress.current.stage]}{' '}
                {progress.current.name}
                {progress.current.stage === 'uploading' ? ` · ${progress.current.percent}%` : '…'}
                {progress.failed.length ? <span className="editor-error"> · {progress.failed.length} failed</span> : null}
              </span>
            ) : (
              <span>
                Uploaded {progress.done - progress.failed.length - progress.skipped.length} of {progress.total}
                {progress.failed.length ? (
                  <button type="button" onClick={uploads.retry}>
                    Retry {progress.failed.length} failed
                  </button>
                ) : null}
                <button type="button" onClick={uploads.dismiss}>
                  Dismiss
                </button>
              </span>
            )}
            {progress.failed.map((failure, index) => (
              <span key={`${failure.name}-${index}`} className="editor-error">
                {failure.name}: {failure.reason}
              </span>
            ))}
            {progress.skipped.length ? (
              <span>
                Already in this post, so skipped:{' '}
                {progress.skipped
                  .map(({ name, filled }) => (filled.length ? `${name} (added its ${filled.join(' and ')})` : name))
                  .join(', ')}
                {progress.current ? null : (
                  <button type="button" onClick={uploads.uploadSkipped}>
                    Upload {progress.skipped.length === 1 ? 'it' : 'them'} anyway
                  </button>
                )}
              </span>
            ) : null}
          </div>
        ) : null}

        {photos.length ? (
          <div className="editor-tray-controls">
            <span className="editor-muted">
              {photos.length} {photos.length === 1 ? 'photo' : 'photos'}, in upload order
            </span>
            <button type="button" className="editor-link-button" onClick={() => setPicked(photos.map((photo) => photo.id))}>
              Select all
            </button>
          </div>
        ) : null}
      </div>

      <div className="editor-tray-groups">
        <div className="editor-thumbs">
          {photos.map((photo) => {
            const order = picked.indexOf(photo.id);
            const isCover = cover?.kind === 'journal' && cover.id === photo.id;
            return (
              <button
                key={photo.id}
                type="button"
                className="editor-thumb"
                aria-pressed={order >= 0}
                aria-label={`Photo${order >= 0 ? ', selected' : ''}${used.has(photo.id) ? ', in the post' : ''}${isCover ? ', the cover' : ''}`}
                onClick={() => toggle(photo.id)}
              >
                {/* Plain <img>: an admin-only grid is not worth spending the
                    image optimiser's quota on. The stored thumbnail instead,
                    where the row has one — see JournalPhoto.thumbUrl. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.thumbUrl ?? photo.imageUrl} alt="" loading="lazy" decoding="async" />
                {order >= 0 ? <span className="editor-thumb-order">{order + 1}</span> : null}
                {isCover ? <span className="editor-thumb-cover">Cover</span> : used.has(photo.id) ? <span className="editor-thumb-used">In post</span> : null}
              </button>
            );
          })}
        </div>
      </div>

      {error ? <p className="editor-error editor-tray-section">{error}</p> : null}

      {picked.length ? (
        <div className="editor-tray-foot">
          <div className="editor-tray-foot-row">
            <strong>
              {picked.length} {picked.length === 1 ? 'photo' : 'photos'} selected
            </strong>
            <button type="button" onClick={() => setPicked([])}>
              Clear
            </button>
          </div>
          {picked.length === 1 ? (
            <button
              type="button"
              className="editor-button"
              disabled={cover?.kind === 'journal' && cover.id === picked[0]}
              onClick={() => {
                onCover({ kind: 'journal', id: picked[0] });
                setPicked([]);
              }}
            >
              {cover?.kind === 'journal' && cover.id === picked[0] ? 'This is the cover' : 'Make cover'}
            </button>
          ) : null}
          <button type="button" className="editor-primary" onClick={add}>
            {targetLabel
              ? `Add ${picked.length} to the block`
              : `Add ${picked.length} to the post as ${({ stacked: 'one photo', row: 'a row', grid: 'a grid', carousel: 'a carousel' } as const)[autoLayout(picked.length)]}`}
          </button>
          {confirmingDelete ? (
            <div className="editor-tray-foot-row">
              <span className="editor-error">Delete {picked.length} for good? Blocks using them lose them.</span>
              <button type="button" className="editor-danger" onClick={remove}>
                Delete
              </button>
              <button type="button" onClick={() => setConfirmingDelete(false)}>
                Keep
              </button>
            </div>
          ) : (
            <button type="button" className="editor-link-button editor-danger" onClick={() => setConfirmingDelete(true)}>
              Delete selected…
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function WallTab({
  onAdd,
  adding,
  cover,
  onCover,
}: {
  onAdd: (refs: PhotoRef[], stills?: Record<string, ResolvedImage>) => void;
  adding: boolean;
  cover: CoverRef | undefined;
  onCover: (ref: CoverRef, still?: ResolvedImage) => void;
}) {
  const library = useLibrary(true);
  const [picked, setPicked] = useState<string[]>([]);

  if (!library) return <p className="editor-muted editor-tray-section">Loading the wall…</p>;
  if (!library.photos.length) return <p className="editor-muted editor-tray-section">The wall is empty.</p>;

  const resolve = (id: string): ResolvedImage | null => {
    const photo = library?.photos.find((other) => other.id === id);
    return photo ? { url: photo.imageUrl, width: photo.width, height: photo.height, alt: photo.title || photo.location } : null;
  };

  function add() {
    const stills: Record<string, ResolvedImage> = {};
    for (const id of picked) {
      const image = resolve(id);
      if (image) stills[id] = image;
    }
    onAdd(
      picked.map((id) => ({ kind: 'still', id })),
      stills,
    );
    setPicked([]);
  }

  return (
    <div className="editor-tray-body">
      <p className="editor-muted editor-tray-section">
        Photos already on the photo wall, reused rather than uploaded twice. They stay on the wall too.
      </p>
      <div className="editor-tray-groups">
        <div className="editor-thumbs">
          {library.photos.map((photo) => {
            const order = picked.indexOf(photo.id);
            const isCover = cover?.kind === 'still' && cover.id === photo.id;
            return (
              <button
                key={photo.id}
                type="button"
                className="editor-thumb"
                aria-pressed={order >= 0}
                title={photo.title || photo.location}
                aria-label={`${photo.title || photo.location}${isCover ? ', the cover' : ''}`}
                onClick={() =>
                  setPicked((current) => (current.includes(photo.id) ? current.filter((id) => id !== photo.id) : [...current, photo.id]))
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.imageUrl} alt="" loading="lazy" decoding="async" />
                {order >= 0 ? <span className="editor-thumb-order">{order + 1}</span> : null}
                {isCover ? <span className="editor-thumb-cover">Cover</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      {picked.length ? (
        <div className="editor-tray-foot">
          {picked.length === 1 ? (
            <button
              type="button"
              className="editor-button"
              disabled={cover?.kind === 'still' && cover.id === picked[0]}
              onClick={() => {
                const image = resolve(picked[0]);
                if (!image) return;
                onCover({ kind: 'still', id: picked[0] }, image);
                setPicked([]);
              }}
            >
              {cover?.kind === 'still' && cover.id === picked[0] ? 'This is the cover' : 'Make cover'}
            </button>
          ) : null}
          <button type="button" className="editor-primary" onClick={add}>
            Add {picked.length} to the {adding ? 'block' : 'post'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
