'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { DeleteButton } from '@/components/admin/DeleteButton';
import { useStoredPreference } from '@/components/admin/useStoredPreference';
import { PostBody } from '@/components/journal/PostBody';
import { PostSheet } from '@/components/journal/PostSheet';
import { deletePost, savePost, type JournalPhotoRow } from '@/app/admin/posts/actions';
import type { Block, CoverRef, PhotoRef } from '@/lib/post/content';
import { formatPostDate } from '@/lib/post/date';
import {
  addPhotos,
  dropGap,
  insertBlocks,
  isNoopDrop,
  makeBlock,
  moveBlock,
  moveBlockTo,
  moveSection,
  removeBlock,
  removePhotoRefs,
  usedJournalPhotos,
  type Insertable,
} from '@/lib/post/editor';
import { missingForPublish } from '@/lib/post/form';
import { coverImage, resolvePhoto, type PostMedia, type ResolvedClip, type ResolvedImage } from '@/lib/post/media';
import { enclosing, indexEntries, sectionEntries, subsectionsBySection, unwrittenSections } from '@/lib/post/sections';
import { autoLayout, type TrayPhoto } from '@/lib/post/tray';
import { slugify } from '@/lib/slug';
import { Icon } from '@/components/admin/shell/Icon';
import { EditorBlock } from './EditorBlock';
import { PostDetails, type CoverChoice } from './PostDetails';
import { contentExcerpt, SEARCH_DESCRIPTION_LENGTH } from '@/lib/post/excerpt';
import { UploadStatus } from './UploadStatus';
import { usePhotoUploads } from './usePhotoUploads';
import { EditorOutline } from './EditorOutline';
import { PostFiling } from './PostFiling';
import { GrowingText } from './fields';
import { InsertPoint } from './InsertMenu';
import { PhotoTray } from './PhotoTray';

export interface EditorPost {
  id: string;
  slug: string;
  title: string;
  draft: boolean;
  publishedAt: Date;
}

interface Props {
  post: EditorPost;
  blocks: Block[];
  /** The picked cover, if one was; absent means the first photo in the post. */
  cover?: CoverRef;
  /** Its shelves in the journal's contents, as typed (lib/post/topics.ts). */
  topics: string[];
  /** Where it is set, or '' for nowhere. */
  location: string;
  /** The description written for search results, or '' for the post's opening. */
  description: string;
  /** Topics and locations used across the journal, offered as you type. */
  knownTopics: string[];
  knownPlaces: string[];
  /** Stills and clips the blocks use; journal photos come from `trayPhotos`. */
  media: Pick<PostMedia, 'stills' | 'clips'>;
  trayPhotos: TrayPhoto[];
  /** The post is still Markdown, shown converted; the first save stores the blocks. */
  converted: boolean;
}

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved'; at: Date } | { kind: 'error'; message: string };

interface Toast {
  message: string;
  undo?: () => void;
}

/**
 * The journal editor: the post drawn on the same sheet it is published on, with
 * each block editable in place, its outline on the left and its own photos in
 * a tray on the right. Below 80rem the tray becomes a drawer and below 64rem
 * the outline goes (the sheet's own index stands in), so the sheet never drops
 * under the width the post is read at on a laptop.
 *
 * It owns the post's state; every decision about what an edit does to the
 * blocks is a pure function in lib/post/editor.ts. Saving is explicit — Save,
 * or ⌘S — because a published post would otherwise go live keystroke by
 * keystroke; leaving with unsaved changes asks first.
 */
/**
 * Where a photo uploaded from the page goes once it is in: into a photos
 * block (`count` being the batch, so an empty block takes the layout the whole
 * batch wants rather than the first photo's), or the cover.
 */
type UploadTo = { kind: 'block'; id: string; count: number } | { kind: 'cover' };
/** The same, before the picker has said how many files there are. */
type PickFor = { kind: 'block'; id: string } | { kind: 'cover' };

/** Where the photo tray docks beside the sheet rather than sliding over it; the CSS's 80rem. */
const TRAY_DOCKS = '(min-width: 80rem)';

/** A media query as render state. The server, which has no viewport, says no. */
function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', listener);
      return () => list.removeEventListener('change', listener);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function PostEditor({ post, blocks: initialBlocks, cover: initialCover, topics: initialTopics, location: initialLocation, description: initialDescription, knownTopics, knownPlaces, media: initialMedia, trayPhotos: initialTray, converted }: Props) {
  const [title, setTitle] = useState(post.title);
  const [blocks, setBlocks] = useState(initialBlocks);
  const [cover, setCover] = useState(initialCover);
  const [topics, setTopics] = useState(initialTopics);
  const [location, setLocation] = useState(initialLocation);
  const [description, setDescription] = useState(initialDescription);
  const [draft, setDraft] = useState(post.draft);
  const [slug, setSlug] = useState(post.slug);
  const [publishedAt, setPublishedAt] = useState(post.publishedAt);
  const [library, setLibrary] = useState(initialMedia);
  const [trayPhotos, setTrayPhotos] = useState(initialTray);

  // Uploads started on the page — a photos block's Upload, a new Photos block,
  // the cover — straight from the device's picker, rather than into the tray
  // and then placed from it. They still land in the tray, like any upload; this
  // only puts each one where it was asked for as it arrives. One picker for the
  // page, pointed at its destination just before it opens: a file input opens
  // only inside the click that asks for it.
  const pagePicker = useRef<HTMLInputElement>(null);
  const pickingFor = useRef<PickFor | null>(null);
  const placeUpload = (photo: JournalPhotoRow, to: UploadTo | undefined) => {
    if (to?.kind === 'cover') {
      setCover({ kind: 'journal', id: photo.id });
    } else if (to?.kind === 'block') {
      setBlocks((current) => {
        const target = current.find((block) => block.id === to.id && block.type === 'photos');
        // Deleted while its photos were uploading: they stay in the tray.
        if (!target || target.type !== 'photos') return current;
        const next = addPhotos(current, [{ kind: 'journal', id: photo.id }], { targetId: to.id }).blocks;
        if (target.items.length || to.count < 2) return next;
        return next.map((block) => (block.id === to.id && block.type === 'photos' ? { ...block, layout: autoLayout(to.count) } : block));
      });
    }
  };
  const pageUploads = usePhotoUploads<UploadTo>(
    post.id,
    (photo, to) => {
      setTrayPhotos((current) => [...current, photo]);
      placeUpload(photo, to);
    },
    (filled) => setTrayPhotos((current) => current.map((photo) => (photo.id === filled.id ? filled : photo))),
    placeUpload,
  );
  function uploadFromPage(to: PickFor) {
    const input = pagePicker.current;
    if (!input) return;
    pickingFor.current = to;
    input.multiple = to.kind === 'block';
    input.click();
  }

  const [selected, setSelected] = useState<string | null>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  // The block being dragged by its handle, and the gap it would land in.
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [width, setWidth] = useState<'desktop' | 'phone'>('desktop');
  const [tray, setTray] = useState<{ open: boolean; target: string | null }>({ open: false, target: null });
  // Both side columns fold away, per device, so the sheet can have the width.
  // `tray.open` is the drawer below 80rem, and above it a fold-away tray shown
  // for one errand (a photo block's Choose photos); `trayPref` is whether it
  // stays docked there.
  const [outlinePref, setOutlinePref] = useStoredPreference('admin.editor.outline', 'open');
  const [trayPref, setTrayPref] = useStoredPreference('admin.editor.tray', 'open');
  const trayDocks = useMediaQuery(TRAY_DOCKS);
  const trayShown = tray.open || (trayDocks && trayPref === 'open');
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [toast, setToast] = useState<Toast | null>(null);

  // What was last saved, to tell whether there is anything to save. A post
  // shown converted from Markdown has never been saved as blocks, so it starts
  // dirty: saving it is what moves it onto the new format.
  const snapshot = (
    nextTitle: string,
    nextBlocks: Block[],
    nextCover: CoverRef | undefined,
    nextTopics: string[],
    nextLocation: string,
    nextDescription: string,
  ) => JSON.stringify([nextTitle, nextBlocks, nextCover ?? null, nextTopics, nextLocation.trim(), nextDescription.trim()]);
  const [saved, setSaved] = useState(() =>
    converted ? '' : snapshot(post.title, initialBlocks, initialCover, initialTopics, initialLocation, initialDescription),
  );
  const dirty = snapshot(title, blocks, cover, topics, location, description) !== saved;

  const media: PostMedia = useMemo(
    () => ({
      ...library,
      journal: Object.fromEntries(
        trayPhotos.map((photo) => [photo.id, { url: photo.imageUrl, width: photo.width, height: photo.height, alt: '' }]),
      ),
    }),
    [library, trayPhotos],
  );

  const sections = useMemo(() => new Map(sectionEntries(blocks).map((entry) => [entry.id, entry])), [blocks]);
  const subsections = useMemo(() => subsectionsBySection(blocks), [blocks]);
  const index = useMemo(() => indexEntries(blocks, subsections), [blocks, subsections]);
  const used = useMemo(() => usedJournalPhotos(blocks), [blocks]);
  const unwritten = useMemo(() => new Set(unwrittenSections(blocks)), [blocks]);
  const coverShown = useMemo(() => {
    const image = coverImage({ blocks, cover }, media);
    // The tray's small copy where the cover is an uploaded photo that has one.
    const thumb = image && trayPhotos.find((photo) => photo.imageUrl === image.url)?.thumbUrl;
    return image && thumb ? { ...image, url: thumb } : image;
  }, [blocks, cover, media, trayPhotos]);
  // What the cover can be picked from: the photos placed in the post, in
  // reading order, then the rest of its uploads. The first placed one is the
  // cover when none is picked, as coverImage has it.
  const { coverChoices, firstPlaced } = useMemo(() => {
    const thumbs = new Map(trayPhotos.map((photo) => [photo.id, photo.thumbUrl ?? photo.imageUrl]));
    const choices: CoverChoice[] = [];
    const seen = new Set<string>();
    const offer = (ref: CoverRef, url: string | undefined) => {
      const key = `${ref.kind}:${ref.id}`;
      if (!url || seen.has(key)) return;
      seen.add(key);
      choices.push({ key, ref, url });
    };
    for (const block of blocks) {
      if (block.type !== 'photos') continue;
      for (const ref of block.items) {
        if (ref.kind === 'journal') offer({ kind: 'journal', id: ref.id }, thumbs.get(ref.id));
        else if (ref.kind === 'still') offer({ kind: 'still', id: ref.id }, media.stills[ref.id]?.url);
      }
    }
    const placed = choices[0]?.key ?? null;
    for (const photo of trayPhotos) offer({ kind: 'journal', id: photo.id }, thumbs.get(photo.id));
    return { coverChoices: choices, firstPlaced: placed };
  }, [blocks, trayPhotos, media]);
  const coverPicked = cover !== undefined && resolvePhoto(cover, media) !== null;

  // The section the selected block sits in: the last one at or above it.
  const { section: currentSection, subsection: currentSubsection } = useMemo(
    () => enclosing(blocks, selected),
    [blocks, selected],
  );
  const missing = missingForPublish({ title, content: { version: 1, blocks } });
  // What search shows while no description is written: the opening, as the
  // public page computes it.
  const fallbackDescription = useMemo(() => contentExcerpt({ version: 1, blocks }, SEARCH_DESCRIPTION_LENGTH), [blocks]);

  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = useCallback((next: Toast) => {
    clearTimeout(toastTimer.current);
    setToast(next);
    toastTimer.current = setTimeout(() => setToast(null), next.undo ? 8000 : 4000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  // ── Saving ────────────────────────────────────────────────────────────────

  const persist = useCallback(
    async (nextDraft: boolean) => {
      const sent = snapshot(title, blocks, cover, topics, location, description);
      setSave({ kind: 'saving' });
      const result = await savePost({
        id: post.id,
        title,
        content: {
          version: 1,
          blocks,
          ...(cover ? { cover } : {}),
          ...(topics.length ? { topics } : {}),
          ...(location.trim() ? { location: location.trim() } : {}),
          ...(description.trim() ? { description: description.trim() } : {}),
        },
        draft: nextDraft,
      });
      if (result.error) {
        setSave({ kind: 'error', message: result.error });
        return;
      }
      if (draft && !nextDraft) setPublishedAt(new Date());
      setSaved(sent);
      setDraft(nextDraft);
      if (result.slug) setSlug(result.slug);
      setSave({ kind: 'saved', at: new Date() });
    },
    [blocks, cover, description, draft, location, post.id, title, topics],
  );

  // ⌘S / Ctrl+S saves without changing whether the post is published.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void persist(draft);
      }
      if (event.key === 'Escape') {
        setInsertAt(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [draft, persist]);

  // A press anywhere outside a block lets go of the selected one. Blocks only
  // ever select themselves, so without this the toolbar stayed up until another
  // block took it. The tray is exempt: a selected photo block is where its
  // photos go, and picking them must not drop that target.
  useEffect(() => {
    if (selected === null) return;
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.editor-cell, .editor-tray')) return;
      setSelected(null);
      setTray((current) => (current.target === selected ? { ...current, target: null } : current));
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [selected]);

  // The same for the add-a-block menu, which otherwise stayed open until
  // Escape or its own toggle. Its + is exempt so that pressing it still
  // toggles, rather than closing here and reopening on the click.
  useEffect(() => {
    if (insertAt === null) return;
    const onDown = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.editor-insert-menu, .editor-insert-plus, .editor-add-block')) return;
      setInsertAt(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [insertAt]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ── Editing ───────────────────────────────────────────────────────────────

  function change(block: Block) {
    setBlocks((current) => current.map((other) => (other.id === block.id ? block : other)));
  }

  function insert(kind: Insertable, at: number) {
    const block = makeBlock(kind);
    setBlocks((current) => insertBlocks(current, at, [block]));
    setInsertAt(null);
    setSelected(block.id);
    // Straight to the camera roll; cancelling it leaves the empty block, which
    // offers the picker and the tray again.
    if (block.type === 'photos') uploadFromPage({ kind: 'block', id: block.id });
  }

  function remove(id: string) {
    const at = blocks.findIndex((block) => block.id === id);
    const removed = blocks[at];
    if (!removed) return;
    setBlocks((current) => removeBlock(current, id));
    setSelected(null);
    if (tray.target === id) setTray((current) => ({ ...current, target: null }));
    flash({
      message: 'Block deleted.',
      undo: () => {
        setBlocks((current) => insertBlocks(current, at, [removed]));
        setToast(null);
      },
    });
  }

  function addFromTray(refs: PhotoRef[], stills?: Record<string, ResolvedImage>) {
    if (!refs.length) return;
    if (stills) setLibrary((current) => ({ ...current, stills: { ...current.stills, ...stills } }));
    const result = addPhotos(blocks, refs, { targetId: tray.target, afterId: selected });
    setBlocks(result.blocks);
    setSelected(result.blockId);
    setTray((current) => ({ ...current, target: null }));
    flash({ message: `Added ${refs.length} ${refs.length === 1 ? 'photo' : 'photos'}. Change the layout from the bar above the block.` });
    requestAnimationFrame(() => document.getElementById(`block-${result.blockId}`)?.scrollIntoView({ block: 'center' }));
  }

  function jumpTo(id: string) {
    setMode('edit');
    setSelected(id);
    document.getElementById(`block-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function endDrag() {
    setDragging(null);
    setDropAt(null);
  }

  /** The gap under the pointer, from the rows as they are drawn right now. */
  function gapAtPointer(event: DragEvent<HTMLElement>) {
    const rows = event.currentTarget.querySelectorAll<HTMLElement>(':scope > .editor-row');
    const middles = [...rows].map((row) => {
      const box = row.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    return dropGap(middles, event.clientY);
  }

  const dragFrom = dragging ? blocks.findIndex((block) => block.id === dragging) : -1;
  const pendingDrop = dragFrom >= 0 && dropAt !== null && !isNoopDrop(dragFrom, dropAt) ? dropAt : null;

  const targetBlock = tray.target ? blocks.find((block) => block.id === tray.target) : undefined;

  /** "Click to add to the selected row in Food": which block, and where it is. */
  function targetLabel(block: Block): string {
    const layout = block.type === 'photos' ? block.layout : 'block';
    const at = blocks.indexOf(block);
    let section: string | null = null;
    for (let i = at; i >= 0 && section === null; i -= 1) {
      const entry = blocks[i].type === 'section' ? sections.get(blocks[i].id) : undefined;
      if (entry) section = entry.label || entry.title || null;
    }
    return `Click to add to the selected ${layout}${section ? ` in ${section}` : ''}`;
  }

  // ── Rendering ─────────────────────────────────────────────────────────────

  const status =
    save.kind === 'saving'
      ? 'Saving…'
      : save.kind === 'error'
        ? save.message
        : dirty
          ? converted && !saved
            ? 'Converted from Markdown — save to keep it'
            : 'Unsaved changes'
          : save.kind === 'saved'
            ? `Saved ${save.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
            : 'Saved';

  const liveSlug = draft ? slugify(title || 'Untitled') : slug;

  const filing = (
    <PostFiling
      topics={topics}
      onTopics={setTopics}
      location={location}
      onLocation={setLocation}
      knownTopics={knownTopics}
      knownPlaces={knownPlaces}
    />
  );

  return (
    <div className="editor-shell">
      {/* One bar, three jobs: where you are, how it looks, what happens to it. */}
      <header className="editor-bar">
        <Link
          href="/admin/posts"
          className="editor-back"
          onClick={(event) => {
            if (dirty && !window.confirm('Leave without saving your changes?')) event.preventDefault();
          }}
        >
          ← Journal
        </Link>
        <button
          type="button"
          className="editor-button editor-panel-toggle editor-panel-toggle--outline"
          aria-label="Outline"
          title={outlinePref === 'open' ? 'Hide the outline' : 'Show the outline'}
          aria-pressed={mode === 'edit' && outlinePref === 'open'}
          onClick={() => {
            if (mode !== 'edit') {
              setMode('edit');
              setOutlinePref('open');
            } else setOutlinePref(outlinePref === 'open' ? 'closed' : 'open');
          }}
        >
          <Icon name="outline" size={16} />
        </button>
        <div className="editor-bar-title">
          <span>{title.trim() || 'Untitled'}</span>
          <span className="editor-muted" data-error={save.kind === 'error' || undefined}>
            {draft ? 'Draft' : 'Published'} · {status}
          </span>
        </div>
        {/* Up here rather than under the post, so it is a tap away on a phone. Saved
            changes only: the public page is what was last saved, not this editor. */}
        {draft ? null : (
          <Link href={`/journal/${encodeURIComponent(slug)}`} target="_blank" className="editor-button" title="View the published post">
            View ↗
          </Link>
        )}
        <div className="editor-segmented editor-bar-desktop" role="group" aria-label="Mode">
          {(
            [
              ['edit', 'Write'],
              ['preview', 'Preview'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="editor-segmented editor-bar-desktop" role="group" aria-label="Width">
          {(
            [
              ['desktop', 'Desktop width'],
              ['phone', 'Phone width'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-label={label} title={label} aria-pressed={width === id} onClick={() => setWidth(id)}>
              <Icon name={id} size={16} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="editor-button editor-tray-toggle"
          aria-pressed={mode === 'edit' && trayShown}
          onClick={() => {
            const hide = mode === 'edit' && trayShown;
            setMode('edit');
            if (trayDocks) setTrayPref(hide ? 'closed' : 'open');
            setTray({ open: !trayDocks && !hide, target: null });
          }}
        >
          Photos · {trayPhotos.length}
        </button>
        <button type="button" className="editor-button" disabled={save.kind === 'saving' || !dirty} onClick={() => persist(draft)}>
          {draft ? 'Save draft' : 'Update'}
          <kbd className="editor-kbd">⌘S</kbd>
        </button>
        {draft ? (
          <button
            type="button"
            className="editor-primary"
            disabled={save.kind === 'saving' || missing.length > 0}
            title={missing.length ? `Publishing needs ${missing.join(' and ')}` : undefined}
            onClick={() => persist(false)}
          >
            Publish
          </button>
        ) : (
          <button type="button" className="editor-button" disabled={save.kind === 'saving'} onClick={() => persist(true)}>
            Unpublish
          </button>
        )}
      </header>

      <div className="editor-body" data-mode={mode} data-outline={outlinePref} data-tray={trayPref}>
        {mode === 'edit' ? (
          <EditorOutline
            entries={[...sections.values()]}
            unwritten={unwritten}
            subsections={subsections}
            current={currentSection}
            currentSubsection={currentSubsection}
            onJump={jumpTo}
            onMove={(id, delta) => {
              setBlocks((current) => moveSection(current, id, delta));
              requestAnimationFrame(() => document.getElementById(`block-${id}`)?.scrollIntoView({ block: 'start' }));
            }}
            onAddSection={() => insert('section', blocks.length)}
          />
        ) : null}

        <div className="editor-canvas">
          <div className={width === 'phone' ? 'editor-phone' : undefined}>
            {mode === 'preview' ? (
              <PostSheet
                frameClassName="post-editing"
                margin={<span>{draft ? 'Not yet published' : formatPostDate(publishedAt)}</span>}
                title={<h1 className="post-title">{title || 'Untitled'}</h1>}
                index={index}
              >
                <PostBody blocks={blocks} media={media} />
              </PostSheet>
            ) : (
              <PostSheet
                frameClassName="post-editing"
                margin={<span>{draft ? 'Draft' : formatPostDate(publishedAt)}</span>}
                title={
                  <>
                    <GrowingText singleLine label="Title" value={title} placeholder="Title" className="post-title" onChange={setTitle} />
                    <PostDetails
                      slug={liveSlug}
                      draft={draft}
                      filing={filing}
                      cover={coverShown}
                      coverKey={coverPicked && cover ? `${cover.kind}:${cover.id}` : firstPlaced}
                      coverChoices={coverChoices}
                      onCover={setCover}
                      onUploadCover={() => uploadFromPage({ kind: 'cover' })}
                      onFocus={(focus) => {
                        // Framing the default cover pins it: the crop is of that photo.
                        const ref = coverPicked ? cover : coverChoices.find((choice) => choice.key === firstPlaced)?.ref;
                        if (!ref) return;
                        setCover({ kind: ref.kind, id: ref.id, ...(focus ? { focus } : {}) });
                      }}
                      description={description}
                      onDescription={setDescription}
                      fallbackDescription={fallbackDescription}
                    />
                  </>
                }
                index={index}
              >
                {blocks.length === 0 ? (
                  <div className="post-row">
                    <div className="post-margin" />
                    <div className="post-cell editor-empty editor-empty--post">
                      <p>Start with a section. Photos go in the tray, to place wherever the writing needs them.</p>
                      <div className="editor-tray-actions">
                        <button type="button" className="editor-button" onClick={() => insert('section', 0)}>
                          Start a section
                        </button>
                        <button type="button" className="editor-button editor-button--gold" onClick={() => setTray({ open: true, target: null })}>
                          Open photos
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* One drop target for every block, gaps included. Its handlers run
                    in the capture phase and stop there, so a block dragged across
                    a text block never reaches the rich-text editor, which would
                    otherwise draw its own drop caret in the prose. */}
                <div
                  className="editor-blocks"
                  data-dragging={dragging ? '' : undefined}
                  onDragOverCapture={(event) => {
                    if (!dragging) return;
                    // Without preventDefault the drop event never fires.
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    const gap = gapAtPointer(event);
                    if (gap !== dropAt) setDropAt(gap);
                  }}
                  onDropCapture={(event) => {
                    if (!dragging) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const gap = gapAtPointer(event);
                    setBlocks((current) => moveBlockTo(current, dragging, gap));
                    endDrag();
                  }}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropAt(null);
                  }}
                >
                  {blocks.map((block, at) => (
                    <Fragment key={block.id}>
                      <div id={`block-${block.id}`} className="editor-block-anchor" />
                      <EditorBlock
                        block={block}
                        media={media}
                        selected={selected === block.id}
                        onSelect={() => {
                          setSelected(block.id);
                          setInsertAt(null);
                          // With the tray docked open, a selected photo block is
                          // what its photos go into, as if opened from the block.
                          setTray((current) => ({ ...current, target: block.type === 'photos' ? block.id : null }));
                        }}
                        onChange={change}
                        onMove={(delta) => setBlocks((current) => moveBlock(current, block.id, delta))}
                        onDelete={() => remove(block.id)}
                        dragging={dragging === block.id}
                        drop={pendingDrop === at ? 'before' : pendingDrop === at + 1 && at === blocks.length - 1 ? 'after' : undefined}
                        onDragStart={() => {
                          setDragging(block.id);
                          setInsertAt(null);
                        }}
                        onDragEnd={endDrag}
                        onChoosePhotos={() => setTray({ open: true, target: block.id })}
                        onUploadPhotos={() => uploadFromPage({ kind: 'block', id: block.id })}
                        onClipChosen={(id: string, clip: ResolvedClip) =>
                          setLibrary((current) => ({ ...current, clips: { ...current.clips, [id]: clip } }))
                        }
                      />
                      {at < blocks.length - 1 ? (
                        <InsertPoint
                          last={false}
                          open={insertAt === at + 1}
                          onToggle={() => setInsertAt((current) => (current === at + 1 ? null : at + 1))}
                          onPick={(kind) => insert(kind, at + 1)}
                        />
                      ) : null}
                    </Fragment>
                  ))}

                  <InsertPoint
                    last
                    open={insertAt === blocks.length}
                    onToggle={() => setInsertAt((current) => (current === blocks.length ? null : blocks.length))}
                    onPick={(kind) => insert(kind, blocks.length)}
                  />
                </div>
              </PostSheet>
            )}
          </div>

          <div className="editor-footer">
            <DeleteButton id={post.id} action={deletePost} redirectTo="/admin/posts" label="Delete this post" />
          </div>
        </div>

        {/* Mounted through Preview too, hidden by CSS: unmounting it would drop
            uploads still in flight. */}
        <PhotoTray
          open={tray.open}
          postId={post.id}
          photos={trayPhotos}
          used={used}
          targetLabel={targetBlock ? targetLabel(targetBlock) : null}
          cover={cover}
          onCover={(ref, still) => {
            if (still) setLibrary((current) => ({ ...current, stills: { ...current.stills, [ref.id]: still } }));
            setCover(ref);
            flash({ message: 'Cover set. It is the link preview and the card in the journal list once saved.' });
          }}
          onClearTarget={() => setTray((current) => ({ ...current, target: null }))}
          onUploaded={(photo: JournalPhotoRow) => setTrayPhotos((current) => [...current, photo])}
          onFilled={(filled: JournalPhotoRow) =>
            setTrayPhotos((current) => current.map((photo) => (photo.id === filled.id ? filled : photo)))
          }
          onDeleted={(ids) => {
            setTrayPhotos((current) => current.filter((photo) => !ids.includes(photo.id)));
            setBlocks((current) => removePhotoRefs(current, 'journal', ids));
            setCover((current) => (current?.kind === 'journal' && ids.includes(current.id) ? undefined : current));
          }}
          onAdd={addFromTray}
          onClose={() => {
            if (trayDocks) setTrayPref('closed');
            setTray({ open: false, target: null });
          }}
        />
      </div>

        <input
          ref={pagePicker}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            const to = pickingFor.current;
            event.target.value = '';
            pickingFor.current = null;
            if (!files.length || !to) return;
            pageUploads.add(files, to.kind === 'block' ? { kind: 'block', id: to.id, count: files.length } : { kind: 'cover' });
          }}
        />
        <UploadStatus uploads={pageUploads} className="editor-page-uploads" />

        {toast ? (
          <div role="status" className="editor-toast">
            <span>{toast.message}</span>
            {toast.undo ? (
              <button type="button" onClick={toast.undo}>
                Undo
              </button>
            ) : null}
          </div>
        ) : null}
    </div>
  );
}
