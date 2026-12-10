'use client';

import { batchFraction, type UploadProgress, type UploadStage } from './usePhotoUploads';

const STAGE_LABEL: Record<UploadStage, string> = {
  preparing: 'Preparing',
  uploading: 'Uploading',
  saving: 'Adding',
};

/**
 * A batch of uploads as it goes: a bar, the file in hand, and what failed or
 * was skipped, with Retry and Upload anyway once the batch is done. Shared by
 * the tray and the page, which upload through their own usePhotoUploads.
 */
export function UploadStatus({
  uploads,
  className,
}: {
  uploads: { progress: UploadProgress; retry: () => void; uploadSkipped: () => void; dismiss: () => void };
  className?: string;
}) {
  const { progress } = uploads;
  if (!progress.total) return null;
  return (
    <div className={`editor-upload-status ${className ?? ''}`} role="status">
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

  );
}
