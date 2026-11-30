'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

interface Props {
  id: string;
  action: (id: string) => Promise<{ error?: string }>;
  /** Where to go afterwards, for a button on the page of the thing it deletes. */
  redirectTo?: string;
  /** Wins over `redirectTo`, for a button inside a list that stays on screen (clear the selection here). */
  onDeleted?: () => void;
  label: string;
}

/** Two-step confirm — deletion is irreversible and there is no undo. */
export function DeleteButton({ id, action, redirectTo, onDeleted, label }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    const result = await action(id);
    if (result.error) {
      setError(result.error);
      setBusy(false);
      return;
    }
    if (onDeleted) onDeleted();
    else if (redirectTo) router.push(redirectTo);
    // Always: a push to the page already shown, or no navigation at all, would
    // otherwise leave the deleted row on screen.
    router.refresh();
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        // The coarse-pointer padding grows the hit area; the negative margin keeps the layout where it was.
        className="self-start rounded text-sm text-ash transition hover:text-red-400 pointer-coarse:-my-2 pointer-coarse:px-2 pointer-coarse:py-2.5"
      >
        {label}
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-sm text-ash">This cannot be undone.</span>
      {/* Real buttons with a gap between them: a mis-tap on a phone must not land on Delete. */}
      <span className="flex items-center gap-3">
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          className="h-8 rounded-md bg-red-500/15 px-3 text-sm text-red-300 transition hover:bg-red-500/25 disabled:opacity-50 pointer-coarse:h-10"
        >
          {busy ? 'Deleting…' : 'Delete'}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          disabled={busy}
          className="h-8 rounded-md border border-white/15 px-3 text-sm text-bone transition hover:border-white/40 disabled:opacity-50 pointer-coarse:h-10"
        >
          Cancel
        </button>
      </span>
      {error ? <span className="text-sm text-red-400">{error}</span> : null}
    </div>
  );
}
