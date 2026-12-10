'use client';

import { useState, type ReactNode } from 'react';
import { BulbIcon, Embed, PostBlock, rowAnchor, rowClass } from '@/components/journal/PostBlock';
import { PostPhotos } from '@/components/journal/PostPhotos';
import { MAX_ALT_LENGTH, PHOTO_LAYOUTS, PHOTO_SIZES, type Block, type BlockOf, type PhotoLayout, type PhotoSize } from '@/lib/post/content';
import { movePhoto } from '@/lib/post/editor';
import { MAX_SCALE } from '@/lib/post/fit';
import { resolvePhoto, type PostMedia, type ResolvedClip } from '@/lib/post/media';
import { BlockToolbar, Segmented, ToolButton } from './BlockToolbar';
import { GrowingText, useLibrary } from './fields';
import { ResizeHandles } from './ResizeHandles';
import { RichTextContent, RichTextTools, useRichTextEditor } from './RichTextField';

export interface EditorBlockProps {
  block: Block;
  media: PostMedia;
  selected: boolean;
  onSelect: () => void;
  onChange: (block: Block) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
  /** This block is the one being dragged. */
  dragging: boolean;
  /** Where the drop line sits against this block while another is dragged. */
  drop?: 'before' | 'after';
  onDragStart: () => void;
  onDragEnd: () => void;
  /** Opens the photo tray to fill this block. */
  onChoosePhotos: () => void;
  /** Opens the device's own picker — the camera roll on a phone — straight into this block. */
  onUploadPhotos: () => void;
  /** A clip picked from the reel, so the editor can resolve it without a reload. */
  onClipChosen: (id: string, clip: ResolvedClip) => void;
}

const LAYOUT_LABELS: Record<PhotoLayout, string> = { stacked: 'Stacked', row: 'Row', grid: 'Grid', carousel: 'Carousel' };
const SIZE_LABELS: Record<PhotoSize, string> = { column: 'Column', wide: 'Wide', full: 'Full width' };

/** One block on the editing sheet: the same row the published page draws, made editable. */
export function EditorBlock(props: EditorBlockProps) {
  switch (props.block.type) {
    case 'section':
      return <SectionEditor {...props} block={props.block} />;
    case 'text':
      return <TextEditor {...props} block={props.block} />;
    case 'heading':
      return (
        <Row {...props} label="Heading">
          <GrowingText
            singleLine
            label="Heading"
            value={props.block.text}
            placeholder="A heading"
            className="post-heading"
            onChange={(text) => props.onChange({ ...(props.block as BlockOf<'heading'>), text })}
          />
        </Row>
      );
    case 'photos':
      return <PhotosEditor {...props} block={props.block} />;
    case 'tip':
      return <TipEditor {...props} block={props.block} />;
    case 'list':
      return <ListEditor {...props} block={props.block} />;
    case 'clip':
      return <ClipEditor {...props} block={props.block} />;
    case 'embed':
      return <EmbedEditor {...props} block={props.block} />;
    case 'quote':
      return (
        <Row {...props} label="Quote">
          <GrowingText
            label="Quote"
            value={props.block.text}
            placeholder="A line worth pulling out"
            className="post-quote"
            onChange={(text) => props.onChange({ ...(props.block as BlockOf<'quote'>), text })}
          />
        </Row>
      );
    case 'divider':
      return (
        <Row {...props} label="Divider">
          <hr className="post-divider" />
        </Row>
      );
  }
}

/**
 * The row every block sits in, with its selection outline and toolbar, and the
 * handle that shows under the pointer — drag to move, or delete — so neither
 * needs the block selected first.
 */
function Row({
  block,
  selected,
  onSelect,
  onMove,
  onDelete,
  dragging,
  drop,
  onDragStart,
  onDragEnd,
  label,
  tools,
  margin,
  children,
}: EditorBlockProps & { label: string; tools?: ReactNode; margin?: ReactNode; children: ReactNode }) {
  // The handle never selects its block: selecting a photo block opens its
  // caption and strip, which would shift the page under a drag just starting.
  const fromHandle = (target: EventTarget) => target instanceof Element && target.closest('.editor-handle') !== null;

  return (
    <div id={rowAnchor(block)} className={`${rowClass(block)} editor-row`} data-dragging={dragging || undefined} data-drop={drop}>
      <div className="post-margin">{margin}</div>
      <div
        className="post-cell editor-cell"
        data-selected={selected || undefined}
        onMouseDownCapture={(event) => {
          if (!selected && !fromHandle(event.target)) onSelect();
        }}
        onFocusCapture={(event) => {
          if (!selected && !fromHandle(event.target)) onSelect();
        }}
      >
        <div className="editor-handle">
          {/* A div, not a button: Firefox never starts a drag from a button.
              The keyboard's way to move a block is the toolbar's arrows. */}
          <div
            className="editor-handle-grip"
            draggable
            title="Drag to move"
            onDragStart={(event) => {
              const cell = event.currentTarget.closest('.editor-cell');
              if (cell) {
                const box = cell.getBoundingClientRect();
                event.dataTransfer.setDragImage(cell, event.clientX - box.left, event.clientY - box.top);
              }
              event.dataTransfer.effectAllowed = 'move';
              // Firefox starts no drag without data. A type of our own, so a drop
              // that strays into a text field has nothing to paste.
              event.dataTransfer.setData('application/x-journal-block', block.id);
              onDragStart();
            }}
            onDragEnd={onDragEnd}
          >
            <Icon d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" weight={3.2} />
          </div>
          <button type="button" className="editor-handle-delete" title={`Delete ${label.toLowerCase()}`} aria-label={`Delete ${label.toLowerCase()} block`} onClick={onDelete}>
            <Icon d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
          </button>
        </div>
        {selected ? (
          <BlockToolbar label={label} onUp={() => onMove(-1)} onDown={() => onMove(1)} onDelete={onDelete}>
            {tools}
          </BlockToolbar>
        ) : null}
        {children}
      </div>
    </div>
  );
}

function SectionEditor(props: EditorBlockProps & { block: BlockOf<'section'> }) {
  const { block, onChange } = props;
  const set = (patch: Partial<BlockOf<'section'>>) => onChange({ ...block, ...patch });

  return (
    <Row
      {...props}
      label="Section"
      margin={
        <GrowingText
          singleLine
          label="Short name"
          value={block.label}
          // The margin's name is the index's too, so it is asked for by what it
          // is — a word or two, not a second copy of the heading.
          placeholder="Short name"
          className="post-margin-label editor-margin-input"
          onChange={(label) => set({ label })}
        />
      }
    >
      <GrowingText
        singleLine
        label="Section heading"
        value={block.title}
        placeholder="The point this section makes"
        className="post-section-title"
        onChange={(title) => set({ title })}
      />
    </Row>
  );
}

function TextEditor(props: EditorBlockProps & { block: BlockOf<'text'> }) {
  const { block, onChange } = props;
  const editor = useRichTextEditor({
    value: block.body,
    onChange: (body) => onChange({ ...block, body }),
    placeholder: 'Start writing…',
  });

  return (
    <Row
      {...props}
      label="Text"
      tools={<RichTextTools editor={editor} />}
      margin={
        block.tag ? (
          <span className="post-margin-tag editor-tag">
            {block.tag}
            <button
              type="button"
              aria-label={`Remove the ${block.tag} label`}
              onClick={() => onChange({ ...block, tag: undefined })}
            >
              ×
            </button>
          </span>
        ) : null
      }
    >
      <RichTextContent editor={editor} />
    </Row>
  );
}

function PhotosEditor(props: EditorBlockProps & { block: BlockOf<'photos'> }) {
  const { block, media, selected, onChange, onChoosePhotos, onUploadPhotos } = props;
  const set = (patch: Partial<BlockOf<'photos'>>) => onChange({ ...block, ...patch });
  // The photo whose alt text is open below the strip, by position. Closed on
  // any reorder or removal, so the field never quietly moves to another photo.
  const [describing, setDescribing] = useState<number | null>(null);
  const described = describing !== null ? block.items[describing] : undefined;
  const arrange = (next: Block) => {
    setDescribing(null);
    onChange(next);
  };
  const setAlt = (index: number, alt: string) =>
    set({
      items: block.items.map((ref, other) =>
        other !== index ? ref : ref.kind === 'external' ? { ...ref, alt } : { ...ref, alt: alt || undefined },
      ),
    });

  return (
    <Row
      {...props}
      label="Photos"
      tools={
        <>
          <Segmented<PhotoLayout>
            label="Layout"
            value={block.layout}
            options={PHOTO_LAYOUTS.map((layout) => [layout, LAYOUT_LABELS[layout]] as const)}
            onChange={(layout) => set({ layout })}
          />
          <Segmented<PhotoSize>
            label="Size"
            value={block.size}
            options={PHOTO_SIZES.map((size) => [size, SIZE_LABELS[size]] as const)}
            onChange={(size) => set({ size })}
          />
          {block.scale !== undefined ? (
            <ToolButton label="Back to full size" onClick={() => set({ scale: undefined })}>
              {block.scale}% · Reset
            </ToolButton>
          ) : null}
          <ToolButton label="Add photos from the tray" onClick={onChoosePhotos}>
            From tray
          </ToolButton>
        </>
      }
    >
      {block.items.length === 0 ? (
        <div className="editor-empty">
          <p>No photos yet.</p>
          <div className="editor-tray-actions">
            <button type="button" className="editor-button editor-button--gold" onClick={onUploadPhotos}>
              Upload photos
            </button>
            <button type="button" className="editor-button" onClick={onChoosePhotos}>
              From the tray
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* The caption is edited below while selected, so it is left off the
              figure here rather than shown twice. */}
          <PostPhotos
            block={selected ? { ...block, caption: '' } : block}
            media={media}
            handles={
              selected ? (
                // 100% is stored as no scale at all, so a block dragged back to
                // full size saves exactly as one that was never resized.
                <ResizeHandles scale={block.scale ?? MAX_SCALE} onScale={(scale) => set({ scale: scale < MAX_SCALE ? scale : undefined })} />
              ) : null
            }
          />
          {selected ? (
            <div className="editor-photo-panel">
              <GrowingText
                singleLine
                label="Caption"
                value={block.caption}
                placeholder="Add a caption — also the alt text of any photo not described"
                className="editor-caption"
                onChange={(caption) => set({ caption })}
              />
              <ol className="editor-photo-strip" aria-label="Photos in this block">
                {block.items.map((ref, index) => {
                  const image = resolvePhoto(ref, media);
                  // Only alt written here: what a still's own title supplies
                  // is not this photo described.
                  const hasAlt = Boolean(ref.alt?.trim());
                  return (
                    <li key={`${index}-${image?.url ?? 'missing'}`}>
                      {image ? (
                        // Tapped to describe it: alt text is per photo, so it is
                        // reached from the photo rather than from a list of fields.
                        <button
                          type="button"
                          className="editor-photo-describe"
                          aria-label={hasAlt ? `Edit the description of photo ${index + 1}` : `Describe photo ${index + 1}`}
                          aria-pressed={describing === index}
                          onClick={() => setDescribing((open) => (open === index ? null : index))}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={image.url} alt="" loading="lazy" />
                          <span className="editor-photo-alt-badge" data-set={hasAlt ? '' : undefined}>
                            Alt
                          </span>
                        </button>
                      ) : (
                        <span className="editor-photo-missing">Deleted</span>
                      )}
                      <div>
                        <button type="button" aria-label="Move photo earlier" disabled={index === 0} onClick={() => arrange(movePhoto([block], block.id, index, -1)[0])}>
                          ←
                        </button>
                        <button
                          type="button"
                          aria-label="Move photo later"
                          disabled={index === block.items.length - 1}
                          onClick={() => arrange(movePhoto([block], block.id, index, 1)[0])}
                        >
                          →
                        </button>
                        <button type="button" aria-label="Take photo out of this block" onClick={() => arrange({ ...block, items: block.items.filter((_, other) => other !== index) })}>
                          ×
                        </button>
                      </div>
                    </li>
                  );
                })}
                {/* Where the photos are, rather than in the bar above: the
                    device's picker, straight into this block. */}
                <li className="editor-photo-strip-add">
                  <button type="button" aria-label="Upload more photos into this block" onClick={onUploadPhotos}>
                    +
                  </button>
                </li>
              </ol>
              {describing !== null && described ? (
                <div className="editor-photo-alt">
                  <GrowingText
                    singleLine
                    label={`Description of photo ${describing + 1}`}
                    value={described.alt ?? ''}
                    placeholder={`What is in photo ${describing + 1}, for search and screen readers`}
                    className="editor-filing-input editor-details-description"
                    onChange={(alt) => setAlt(describing, alt.slice(0, MAX_ALT_LENGTH))}
                  />
                  <span className="editor-muted">
                    {block.caption.trim() ? 'Blank uses the caption.' : 'Blank leaves it undescribed.'}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </Row>
  );
}

function TipEditor(props: EditorBlockProps & { block: BlockOf<'tip'> }) {
  const { block, onChange } = props;
  const editor = useRichTextEditor({
    value: block.body,
    onChange: (body) => onChange({ ...block, body }),
    placeholder: 'The thing you wish someone had told you',
  });

  return (
    <Row {...props} label="Tip" tools={<RichTextTools editor={editor} />}>
      <aside className="post-tip">
        <div className="post-tip-title">
          <BulbIcon />
          <GrowingText
            singleLine
            label="Tip heading"
            value={block.title}
            placeholder="Tip"
            className="editor-tip-title"
            onChange={(title) => onChange({ ...block, title })}
          />
        </div>
        <RichTextContent editor={editor} />
      </aside>
    </Row>
  );
}

function ListEditor(props: EditorBlockProps & { block: BlockOf<'list'> }) {
  const { block, selected, onChange } = props;
  const groups = block.groups;
  const setGroups = (next: BlockOf<'list'>['groups']) => onChange({ ...block, groups: next });
  const setGroup = (index: number, patch: Partial<BlockOf<'list'>['groups'][number]>) =>
    setGroups(groups.map((group, other) => (other === index ? { ...group, ...patch } : group)));

  return (
    <Row {...props} label="List">
      <div className="post-list">
        {groups.map((group, groupIndex) => (
          <section key={groupIndex} className="post-list-group">
            <h4>
              <GrowingText
                singleLine
                label="Group name"
                value={group.name}
                placeholder="Group, e.g. Bag"
                className="editor-list-group"
                onChange={(name) => setGroup(groupIndex, { name })}
              />
            </h4>
            <ul>
              {group.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <GrowingText
                    singleLine
                    label="Item"
                    value={item.name}
                    placeholder="Item"
                    className="post-list-name"
                    onChange={(name) =>
                      setGroup(groupIndex, { items: group.items.map((other, at) => (at === itemIndex ? { ...other, name } : other)) })
                    }
                  />
                  <GrowingText
                    label="Why it earns its place"
                    value={item.note}
                    placeholder="Why it earns its place"
                    className="post-list-note"
                    onChange={(note) =>
                      setGroup(groupIndex, { items: group.items.map((other, at) => (at === itemIndex ? { ...other, note } : other)) })
                    }
                  />
                  {selected ? (
                    <button
                      type="button"
                      className="editor-remove"
                      aria-label="Remove item"
                      onClick={() => {
                        const items = group.items.filter((_, at) => at !== itemIndex);
                        // The last item of a group takes the group with it.
                        setGroups(items.length ? groups.map((other, at) => (at === groupIndex ? { ...other, items } : other)) : groups.filter((_, at) => at !== groupIndex));
                      }}
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {selected ? (
              <button type="button" className="editor-link-button" onClick={() => setGroup(groupIndex, { items: [...group.items, { name: '', note: '' }] })}>
                + Add item
              </button>
            ) : null}
          </section>
        ))}
        {selected || groups.length === 0 ? (
          <button type="button" className="editor-button" onClick={() => setGroups([...groups, { name: '', items: [{ name: '', note: '' }] }])}>
            + Add a group
          </button>
        ) : null}
      </div>
    </Row>
  );
}

function ClipEditor(props: EditorBlockProps & { block: BlockOf<'clip'> }) {
  const { block, media, onChange, onClipChosen } = props;
  const chosen = block.videoId ? media.clips[block.videoId] : undefined;
  const library = useLibrary(!chosen);

  return (
    <Row
      {...props}
      label="Clip"
      tools={
        chosen ? (
          <ToolButton label="Change clip" onClick={() => onChange({ ...block, videoId: '' })}>
            Change clip
          </ToolButton>
        ) : null
      }
    >
      {chosen ? (
        <>
          <PostBlock block={{ ...block, caption: block.caption || chosen.title }} media={media} />
          <GrowingText
            singleLine
            label="Caption"
            value={block.caption}
            placeholder={chosen.title ? `Caption (defaults to “${chosen.title}”)` : 'Caption'}
            className="editor-caption"
            onChange={(caption) => onChange({ ...block, caption })}
          />
        </>
      ) : (
        <div className="editor-empty">
          <p>Pick a clip from Films.</p>
          {!library ? (
            <p className="editor-muted">Loading clips…</p>
          ) : library.videos.length === 0 ? (
            <p className="editor-muted">There are no clips yet.</p>
          ) : (
            <div className="editor-pick-grid">
              {library.videos.map((video) => (
                <button
                  key={video.id}
                  type="button"
                  title={video.title}
                  onClick={() => {
                    onClipChosen(video.id, video);
                    onChange({ ...block, videoId: video.id });
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={video.posterImageUrl} alt={video.title} loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Row>
  );
}

function EmbedEditor(props: EditorBlockProps & { block: BlockOf<'embed'> }) {
  const { block, onChange } = props;
  return (
    <Row {...props} label="Embed">
      <div className="editor-embed">
        <GrowingText
          singleLine
          label="YouTube link"
          value={block.url}
          placeholder="Paste a YouTube link — https://youtu.be/…"
          className="editor-url"
          onChange={(url) => onChange({ ...block, url: url.trim() })}
        />
        <Embed block={{ ...block, caption: '' }} />
        {block.url ? (
          <GrowingText singleLine label="Caption" value={block.caption} placeholder="Caption" className="editor-caption" onChange={(caption) => onChange({ ...block, caption })} />
        ) : null}
      </div>
    </Row>
  );
}

function Icon({ d, weight = 1.8 }: { d: string; weight?: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
