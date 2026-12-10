'use client';

import type { SectionEntry, SubsectionEntry } from '@/lib/post/sections';

/**
 * The editor's left column: the post's sections, and nothing else. What is
 * about the post as a whole — address, topics, location, cover, newsletter —
 * sits under the title (PostDetails): kept here as well, it left the sections
 * too little room. The column folds away from the bar (PostEditor's outline
 * preference).
 *
 * A row jumps to its section; ↑/↓ move the whole section, everything under it
 * included (moveSection), which dragging one block at a time cannot do.
 *
 * A row leads with the section's short name, since that is how the index will
 * list it; a section still without one shows a dash there, so the gap is seen
 * before a reader finds it as an unnamed row.
 *
 * A section's headings are listed under it as subsections, to jump to only:
 * they move with their section, and moving one within it is a block drag on the
 * sheet like any other.
 */
export function EditorOutline({
  entries,
  subsections,
  unwritten,
  current,
  currentSubsection,
  onJump,
  onMove,
  onAddSection,
}: {
  entries: SectionEntry[];
  /** Each section's headings, keyed by section id. */
  subsections: Map<string, SubsectionEntry[]>;
  /** Ids of sections with no writing under them yet, marked with a dot. */
  unwritten: Set<string>;
  /** The section holding the selected block, if any. */
  current: string | null;
  /** The listed heading over the selected block within its section, if any. */
  currentSubsection: string | null;
  onJump: (id: string) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  onAddSection: () => void;
}) {
  return (
    <aside className="editor-outline" aria-label="Outline">
      <div className="editor-outline-group">
        <h2 className="editor-outline-heading">Outline</h2>
        {entries.length ? (
          <ol className="editor-outline-list">
            {entries.map((entry, at) => {
              const subs = subsections.get(entry.id) ?? [];
              return (
                <li key={entry.id} className="editor-outline-item">
                  <div
                  className="editor-outline-row"
                  data-current={(entry.id === current && !subs.some((sub) => sub.id === currentSubsection)) || undefined}
                >
                    <button type="button" className="editor-outline-jump" onClick={() => onJump(entry.id)}>
                      {entry.label ? (
                        <span className="editor-outline-number">{entry.label}</span>
                      ) : (
                        <span className="editor-outline-number" title="No short name">
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">no short name,</span>
                        </span>
                      )}
                      <span className="editor-outline-name">{entry.title || 'Untitled'}</span>
                      {unwritten.has(entry.id) ? (
                        <span className="editor-outline-dot" title="No text yet">
                          <span className="sr-only">, no text yet</span>
                        </span>
                      ) : null}
                    </button>
                    <span className="editor-outline-moves">
                      <button
                        type="button"
                        aria-label={`Move ${entry.label || entry.title || 'section'} up`}
                        disabled={at === 0}
                        onClick={() => onMove(entry.id, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${entry.label || entry.title || 'section'} down`}
                        disabled={at === entries.length - 1}
                        onClick={() => onMove(entry.id, 1)}
                      >
                        ↓
                      </button>
                    </span>
                  </div>
                  {subs.length ? (
                    <ol className="editor-outline-subsections">
                      {subs.map((sub) => (
                        <li key={sub.id} className="editor-outline-row" data-current={sub.id === currentSubsection || undefined}>
                          <button type="button" className="editor-outline-jump" onClick={() => onJump(sub.id)}>
                            <span className="editor-outline-name">{sub.title}</span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="editor-muted editor-outline-empty">No sections yet.</p>
        )}
        <div className="editor-outline-add">
          <button type="button" className="editor-button" onClick={onAddSection}>
            + Section
          </button>
        </div>
      </div>

    </aside>
  );
}
