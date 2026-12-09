"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, EyeOff, Folder, Link2, Minus, Play, Plus, Search, X } from "lucide-react";
import { moveSongAction, setSongFolderOrderAction } from "@/app/actions";
import { ArrangeSong } from "@/components/stride/arrange-song";
import { CustomSelect } from "@/components/ui/custom-select";
import { RenameFolderButton } from "@/components/stride/rename-folder-button";
import { MobileSongSection } from "@/components/stride/mobile-song-section";
import { CreateItemModal } from "@/components/stride/create-item-modal";
import { DeleteItemModal } from "@/components/stride/delete-item-modal";
import { DifficultyControl } from "@/components/stride/difficulty-control";
import { EditItemModal } from "@/components/stride/edit-item-modal";
import { FavoriteButton } from "@/components/stride/favorite-button";
import { SongVisibilityButton } from "@/components/stride/song-visibility-button";
import { SongFolderManager } from "@/components/stride/song-folder-manager";
import { useToast } from "@/components/stride/toast-provider";
import { beginRouteNavigation } from "@/lib/route-loading";
import { startDragAutoScroll } from "@/lib/drag-auto-scroll";
import { scheduleNewSongScroll } from "@/lib/new-song-scroll";
import { resolveLibraryDensity } from "@/lib/library-density";
import { installPointerLibraryDrag } from "@/lib/pointer-library-drag";
import { referenceSourceLabel, titleCaseSongName, type ItemRecord, type SongFolderRecord } from "@/lib/stride";

const libraryDensityStorageKey = "stride:song-library-density";
let inMemoryDensity = "";
let inMemoryMobileDensity = "";

function readDensity() {
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  const key = mobile ? `${libraryDensityStorageKey}:mobile` : libraryDensityStorageKey;
  return resolveLibraryDensity(readStoredIds(key, mobile ? inMemoryMobileDensity : inMemoryDensity), mobile);
}

function subscribeToDensity(onChange: () => void) {
  const unsubscribe = subscribeToLibraryView(onChange);
  const media = window.matchMedia("(max-width: 767px)");
  media.addEventListener("change", onChange);
  return () => { unsubscribe(); media.removeEventListener("change", onChange); };
}

const collapsedFoldersStorageKey = "stride:song-library-collapsed-folders";
const shownHiddenStorageKey = "stride:song-library-shown-hidden";
const songLibraryViewChangeEvent = "stride:song-library-view-change";
let inMemoryCollapsedFolders = "[]";
let inMemoryShownHidden = "[]";

function changeDensity(value: "compact" | "detailed") {
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  if (mobile) inMemoryMobileDensity = value;
  else inMemoryDensity = value;
  try { window.localStorage.setItem(mobile ? `${libraryDensityStorageKey}:mobile` : libraryDensityStorageKey, value); } catch { /* Keep the choice for this visit. */ }
  window.dispatchEvent(new Event(songLibraryViewChangeEvent));
}

type DraggedItem = { type: "song" | "folder"; id: string };
type SongDrop = { id: string; position: "before" | "after" };

function createVisibleDragImage(event: React.DragEvent<HTMLElement>) {
  const source = event.currentTarget;
  const bounds = source.getBoundingClientRect();
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute("id");
  Object.assign(clone.style, {
    position: "fixed",
    top: "-1000px",
    left: "-1000px",
    width: `${bounds.width}px`,
    opacity: "0.96",
    transform: "rotate(0.4deg)",
    boxShadow: "0 14px 30px rgba(28,25,23,0.18)",
    pointerEvents: "none",
  });
  document.body.appendChild(clone);
  event.dataTransfer.setDragImage(clone, Math.max(0, event.clientX - bounds.left), Math.max(0, event.clientY - bounds.top));
  window.setTimeout(() => clone.remove(), 0);
}

function readStoredIds(key: string, fallback: string) {
  try { return window.localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

function parseStoredIds(value: string) {
  try {
    const parsed = JSON.parse(value);
    return new Set<string>(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch { return new Set<string>(); }
}

function subscribeToLibraryView(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(songLibraryViewChangeEvent, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(songLibraryViewChangeEvent, onStoreChange);
  };
}

function saveStoredIds(key: string, ids: Set<string>) {
  const value = JSON.stringify([...ids]);
  if (key === collapsedFoldersStorageKey) inMemoryCollapsedFolders = value;
  else inMemoryShownHidden = value;
  try { window.localStorage.setItem(key, value); } catch { /* Keep the in-memory preference. */ }
  window.dispatchEvent(new Event(songLibraryViewChangeEvent));
}

export function SongLibrary({ songs, folders, foldersReady, referencesBySong = {}, addedSongSlug, isGuest = false, defaultSongPublic = false, defaultTuning = "standard" }: { songs: ItemRecord[]; folders: SongFolderRecord[]; foldersReady: boolean; referencesBySong?: Record<string, string[]>; addedSongSlug?: string; isGuest?: boolean; defaultSongPublic?: boolean; defaultTuning?: string }) {
  const router = useRouter();
  const density = useSyncExternalStore(subscribeToDensity, readDensity, () => "compact");
  const compact = density === "compact";
  const { showToast } = useToast();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [difficulty, setDifficulty] = useState("all");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [layoutSongs, setLayoutSongs] = useState(() => songs);
  const [layoutFolders, setLayoutFolders] = useState(() => [...folders].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
  const [highlightedSong, setHighlightedSong] = useState(addedSongSlug ?? null);
  const [dragged, setDragged] = useState<DraggedItem | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [songDrop, setSongDrop] = useState<SongDrop | null>(null);
  const [folderDropAfter, setFolderDropAfter] = useState(false);
  const draggedRef = useRef(false);
  const libraryRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!libraryRef.current) return;
    return installPointerLibraryDrag(libraryRef.current);
  }, []);
  const isDragging = dragged !== null;
  useEffect(() => {
    if (!isDragging || !libraryRef.current) return;
    return startDragAutoScroll(libraryRef.current);
  }, [isDragging]);
  const collapsedFoldersValue = useSyncExternalStore(subscribeToLibraryView, () => readStoredIds(collapsedFoldersStorageKey, inMemoryCollapsedFolders), () => "[]");
  const shownHiddenValue = useSyncExternalStore(subscribeToLibraryView, () => readStoredIds(shownHiddenStorageKey, inMemoryShownHidden), () => "[]");
  const collapsedFolders = useMemo(() => parseStoredIds(collapsedFoldersValue), [collapsedFoldersValue]);
  const shownHidden = useMemo(() => parseStoredIds(shownHiddenValue), [shownHiddenValue]);

  useEffect(() => {
    if (!addedSongSlug || new URL(window.location.href).searchParams.get("added") !== addedSongSlug) return;
    const addedSong = songs.find((song) => song.slug === addedSongSlug);
    if (addedSong) {
      const next = parseStoredIds(readStoredIds(collapsedFoldersStorageKey, inMemoryCollapsedFolders));
      next.delete(addedSong.folder_id ?? "uncategorized");
      saveStoredIds(collapsedFoldersStorageKey, next);
    }
    return scheduleNewSongScroll(addedSongSlug);
  }, [addedSongSlug, songs]);

  useEffect(() => {
    if (!addedSongSlug) return;
    const timer = window.setTimeout(() => setHighlightedSong(null), 3500);
    return () => window.clearTimeout(timer);
  }, [addedSongSlug]);

  const filtered = useMemo(() => {
    const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
    const folderNames = new Map(layoutFolders.map((folder) => [folder.id, folder.name]));
    return layoutSongs
      .filter((song) => {
        if (!terms.length) return true;
        const urls = referencesBySong[song.id] ?? (song.youtube_url ? [song.youtube_url] : []);
        const searchable = normalize([
          song.name,
          folderNames.get(song.folder_id ?? "") ?? "Uncategorized",
          ...urls.flatMap((url) => [referenceSourceLabel(url), url]),
        ].join(" "));
        return terms.every((term) => searchable.includes(term));
      })
      .filter((song) => difficulty === "all" ? true : difficulty === "unset" ? song.difficulty === null : song.difficulty === Number(difficulty))
      .filter((song) => !pinnedOnly || song.is_favorite)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  }, [difficulty, layoutSongs, layoutFolders, referencesBySong, pinnedOnly, query]);

  const hasFilters = Boolean(query.trim() || difficulty !== "all" || pinnedOnly);
  const knownFolderIds = new Set(layoutFolders.map((folder) => folder.id));
  const groups = [
    ...layoutFolders.map((folder) => ({ id: folder.id, folderId: folder.id as string | null, name: folder.name, songs: filtered.filter((song) => song.folder_id === folder.id) })),
    { id: "uncategorized", folderId: null, name: "Uncategorized", songs: filtered.filter((song) => !song.folder_id || !knownFolderIds.has(song.folder_id)) },
  ].filter((group) => group.songs.length > 0 || (!hasFilters && group.id !== "uncategorized") || (dragged?.type === "song" && group.id === "uncategorized"));

  const allFoldersCollapsed = groups.length > 0 && groups.every((group) => collapsedFolders.has(group.id));

  function toggleAllFolders() {
    const next = new Set(collapsedFolders);
    for (const group of groups) {
      if (allFoldersCollapsed) next.delete(group.id);
      else next.add(group.id);
    }
    saveStoredIds(collapsedFoldersStorageKey, next);
  }

  function toggleStoredId(key: string, current: Set<string>, id: string) {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    saveStoredIds(key, next);
  }

  function finishDrag() {
    setDragged(null);
    setDropTarget(null);
    setSongDrop(null);
    setFolderDropAfter(false);
    window.setTimeout(() => { draggedRef.current = false; }, 0);
  }

  function moveFolder(folderId: string, targetId: string, after: boolean) {
    if (folderId === targetId) return;
    const previous = layoutFolders;
    const next = [...layoutFolders];
    const sourceIndex = next.findIndex((folder) => folder.id === folderId);
    if (sourceIndex < 0 || !next.some((folder) => folder.id === targetId)) return;
    const [moved] = next.splice(sourceIndex, 1);
    const insertionIndex = next.findIndex((folder) => folder.id === targetId) + (after ? 1 : 0);
    next.splice(insertionIndex, 0, moved);
    setLayoutFolders(next.map((folder, index) => ({ ...folder, sort_order: index })));
    startTransition(async () => {
      const result = await setSongFolderOrderAction(next.map((folder) => folder.id));
      if (!result.success) { setLayoutFolders(previous); showToast(result.error ?? "Could not move the folder.", { tone: "error" }); }
      else router.refresh();
    });
  }

  function moveSong(songId: string, targetFolderId: string | null, beforeSongId?: string) {
    const movedSong = layoutSongs.find((song) => song.id === songId);
    if (!movedSong) return;
    const previous = layoutSongs;
    const remaining = layoutSongs.filter((song) => song.id !== songId);
    const inTarget = remaining.filter((song) => (song.folder_id ?? null) === targetFolderId);
    const active = inTarget.filter((song) => !song.is_hidden).sort((a, b) => a.sort_order - b.sort_order);
    const hidden = inTarget.filter((song) => song.is_hidden).sort((a, b) => a.sort_order - b.sort_order);
    const partition = movedSong.is_hidden ? hidden : active;
    const targetIndex = beforeSongId ? partition.findIndex((song) => song.id === beforeSongId) : -1;
    partition.splice(targetIndex >= 0 ? targetIndex : partition.length, 0, { ...movedSong, folder_id: targetFolderId });
    const ordered = [...active, ...hidden];
    const orderById = new Map(ordered.map((song, index) => [song.id, index]));
    const next = remaining.map((song) => orderById.has(song.id) ? { ...song, sort_order: orderById.get(song.id)! } : song);
    next.push({ ...movedSong, folder_id: targetFolderId, sort_order: orderById.get(songId) ?? ordered.length - 1 });
    setLayoutSongs(next);
    startTransition(async () => {
      const result = await moveSongAction(songId, targetFolderId, ordered.map((song) => song.id));
      if (!result.success) { setLayoutSongs(previous); showToast(result.error ?? "Could not move the song.", { tone: "error" }); }
      else router.refresh();
    });
  }

  function handleFolderDrop(folderId: string | null) {
    if (dragged?.type === "folder" && folderId) moveFolder(dragged.id, folderId, folderDropAfter);
    if (dragged?.type === "song") {
      const movedSong = layoutSongs.find((song) => song.id === dragged.id);
      if (movedSong && (movedSong.folder_id ?? null) !== folderId) {
        const firstSong = layoutSongs
          .filter((song) => song.id !== dragged.id && (song.folder_id ?? null) === folderId && song.is_hidden === movedSong.is_hidden)
          .sort((a, b) => a.sort_order - b.sort_order)[0];
        moveSong(dragged.id, folderId, firstSong?.id);
      }
    }
    finishDrag();
  }

  function dropSongAtPreview(folderId: string | null) {
    if (dragged?.type !== "song" || !songDrop) return false;
    const targetSong = layoutSongs.find((song) => song.id === songDrop.id);
    if (!targetSong) return false;
    const peers = layoutSongs.filter((song) => song.id !== dragged.id && (song.folder_id ?? null) === folderId && song.is_hidden === targetSong.is_hidden).sort((a, b) => a.sort_order - b.sort_order);
    const targetIndex = peers.findIndex((song) => song.id === targetSong.id);
    const beforeId = songDrop.position === "before" ? targetSong.id : peers[targetIndex + 1]?.id;
    moveSong(dragged.id, folderId, beforeId);
    finishDrag();
    return true;
  }

  return <div ref={libraryRef} className="min-w-0">
    <div className="mt-6 grid gap-2 lg:grid-cols-[minmax(14rem,1fr)_auto]"><label className="relative block"><span className="sr-only">Search songs, folders, or links</span><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-stone-400" aria-hidden="true" /><input data-shortcut-search aria-keyshortcuts="/" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { if (query) setQuery(""); else event.currentTarget.blur(); } }} placeholder="Search songs, folders, or links…" className="h-10 w-full rounded-lg border border-stone-300 bg-white pr-10 pl-9 text-sm shadow-sm transition hover:border-stone-400 focus:border-stone-500 focus:ring-2 focus:ring-stone-500/20" />{query ? <button type="button" onClick={() => setQuery("")} title="Clear search" aria-label="Clear song search" className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-800 focus-visible:ring-2 focus-visible:ring-stone-500"><X className="size-4" aria-hidden="true" /></button> : <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-sans text-[0.6875rem] text-stone-400 sm:block">/</kbd>}</label><MobileSongSection title={difficulty !== "all" || pinnedOnly ? "Filters · Active" : "Filters"}><div className="grid grid-cols-2 gap-2 lg:grid-cols-[10rem_auto]"><CustomSelect value={difficulty} onValueChange={setDifficulty} ariaLabel="Filter by difficulty" options={[{ value: "all", label: "Any difficulty" }, { value: "unset", label: "Not set" }, ...Array.from({ length: 10 }, (_, index) => (index + 1) / 2).map((value) => ({ value: String(value), label: `${value} star${value === 1 ? "" : "s"}` }))]} /><button type="button" aria-pressed={pinnedOnly} onClick={() => setPinnedOnly((current) => !current)} className={`h-10 cursor-pointer rounded-lg border px-3 text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-stone-500 ${pinnedOnly ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}`}>Pinned only</button></div></MobileSongSection></div>
    {hasFilters ? <div className="mt-3 flex min-h-8 items-center justify-between gap-3 px-1"><p aria-live="polite" className="text-xs text-stone-500"><span className="font-semibold text-stone-700">{filtered.length}</span> of {layoutSongs.length} {layoutSongs.length === 1 ? "song" : "songs"}</p><button type="button" onClick={() => { setQuery(""); setDifficulty("all"); setPinnedOnly(false); }} className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100 hover:text-stone-950 focus-visible:ring-2 focus-visible:ring-stone-500"><X className="size-3.5" aria-hidden="true" />Clear Filters</button></div> : null}
    {!foldersReady ? <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Run migration <code>0022_song_folders_and_optional_difficulty.sql</code> to enable folders and optional difficulty.</p> : null}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="Song library view" className="inline-flex gap-1 rounded-lg bg-stone-100 p-1">
        {(["detailed", "compact"] as const).map((value) => <button key={value} type="button" disabled={isDragging} aria-pressed={(value === "compact") === compact} onClick={() => changeDensity(value)} className={`min-h-9 rounded-md px-3 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-stone-500 disabled:opacity-50 ${(value === "compact") === compact ? "bg-white text-stone-950 shadow-sm" : "text-stone-500 hover:text-stone-900"}`}>{value === "compact" ? "Compact" : "Detailed"}</button>)}
      </div>
      {!hasFilters && groups.length > 1 ? <><button type="button" onClick={toggleAllFolders} aria-label={allFoldersCollapsed ? "Expand all folders" : "Collapse all folders"} className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 focus-visible:ring-2 focus-visible:ring-stone-500"><ChevronDown className={`size-3.5 transition-transform ${allFoldersCollapsed ? "" : "rotate-180"}`} aria-hidden="true" />{allFoldersCollapsed ? "Expand all" : "Collapse all"}</button></> : null}
    </div>
    <div className={`${!hasFilters && groups.length > 1 ? "mt-2" : "mt-6"} grid gap-4 ${pending ? "cursor-progress" : ""}`} onDragOver={(event) => { if (event.target !== event.currentTarget || dragged?.type !== "folder" || !dropTarget?.startsWith("folder:")) return; event.preventDefault(); }} onDrop={(event) => { if (event.target !== event.currentTarget || dragged?.type !== "folder" || !dropTarget?.startsWith("folder:")) return; event.preventDefault(); const targetId = dropTarget.slice("folder:".length); moveFolder(dragged.id, targetId, folderDropAfter); finishDrag(); }}>
      {groups.map((group) => {
        const expanded = hasFilters || !collapsedFolders.has(group.id);
        const hiddenShown = hasFilters || shownHidden.has(group.id);
        const activeSongs = group.songs.filter((song) => !song.is_hidden);
        const hiddenSongs = group.songs.filter((song) => song.is_hidden);
        const folderIsDragged = dragged?.type === "folder" && dragged.id === group.id;
        const folderIsTarget = dropTarget === `folder:${group.id}`;
        const rowProps = (song: ItemRecord) => ({ song, compact, folders: layoutFolders, songs: layoutSongs, referenceUrls: referencesBySong[song.id], dragged: dragged?.type === "song" && dragged.id === song.id, dropPosition: songDrop?.id === song.id ? songDrop.position : null, onDragStart: (event: React.DragEvent<HTMLElement>) => { draggedRef.current = true; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", song.id); createVisibleDragImage(event); setDragged({ type: "song" as const, id: song.id }); }, onDragEnd: finishDrag, onDragOver: (event: React.DragEvent<HTMLElement>) => { if (dragged?.type !== "song" || dragged.id === song.id) return; event.preventDefault(); event.stopPropagation(); const bounds = event.currentTarget.getBoundingClientRect(); setDropTarget(null); setSongDrop({ id: song.id, position: event.clientY < bounds.top + bounds.height / 2 ? "before" : "after" }); }, onDrop: (event: React.DragEvent<HTMLElement>) => { event.preventDefault(); event.stopPropagation(); if (dragged?.type === "song") { const peers = layoutSongs.filter((peer) => peer.id !== dragged.id && (peer.folder_id ?? null) === group.folderId && peer.is_hidden === song.is_hidden).sort((a, b) => a.sort_order - b.sort_order); const targetIndex = peers.findIndex((peer) => peer.id === song.id); const bounds = event.currentTarget.getBoundingClientRect(); const position = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after"; const beforeId = position === "before" ? song.id : peers[targetIndex + 1]?.id; moveSong(dragged.id, group.folderId, beforeId); } finishDrag(); }, onOpen: () => { if (!draggedRef.current) { beginRouteNavigation(`/songs/${song.slug}`); router.push(`/songs/${song.slug}`); } } });
        return <section key={group.id} aria-labelledby={`folder-${group.id}`} className={`rounded-xl transition-[margin,opacity,background-color] duration-200 ${folderIsDragged ? "bg-stone-100 opacity-45" : ""} ${folderIsTarget && dragged?.type === "folder" ? folderDropAfter ? "mb-12" : "mt-12" : ""}`} onDragOver={(event) => { if (!dragged) return; if (dragged.type === "folder" && (!group.folderId || dragged.id === group.folderId)) { setDropTarget(null); return; } event.preventDefault(); const overHeader = Boolean((event.target as HTMLElement).closest("h2")); if (dragged.type === "song" && songDrop && !overHeader) return; setSongDrop(null); setDropTarget(`folder:${group.id}`); if (dragged.type === "folder") { const header = event.currentTarget.querySelector("h2"); if (header) { const bounds = header.getBoundingClientRect(); setFolderDropAfter(event.clientY > bounds.top + bounds.height / 2); } } }} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); const overHeader = Boolean((event.target as HTMLElement).closest("h2")); if (!overHeader && dropSongAtPreview(group.folderId)) return; handleFolderDrop(group.folderId); }}>
          <div className="mb-2 flex items-center gap-1"><h2 id={`folder-${group.id}`} className="min-w-0 flex-1"><button type="button" draggable={Boolean(group.folderId)} onDragStart={(event) => { if (!group.folderId) return; draggedRef.current = true; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", group.folderId); createVisibleDragImage(event); setDragged({ type: "folder", id: group.folderId }); }} onDragEnd={finishDrag} onClick={() => { if (!draggedRef.current) toggleStoredId(collapsedFoldersStorageKey, collapsedFolders, group.id); }} aria-expanded={expanded} aria-controls={`folder-songs-${group.id}`} className={`flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left transition hover:bg-stone-100 focus-visible:ring-2 focus-visible:ring-stone-500 active:cursor-grabbing ${folderIsTarget && dragged?.type === "song" ? "bg-stone-100" : ""}`}><Folder className="size-4 text-stone-400" aria-hidden="true" /><span className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-900">{group.name}</span><span className="text-xs tabular-nums text-stone-400">{activeSongs.length}</span><ChevronDown className={`size-4 text-stone-400 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" /></button></h2>{group.folderId ? <RenameFolderButton folderId={group.folderId} folderName={group.name} onRenamed={(name) => setLayoutFolders((current) => current.map((folder) => folder.id === group.folderId ? { ...folder, name } : folder))} /> : null}<CreateItemModal activitySlug="guitar" activityKind="practice" isGuest={isGuest} folders={foldersReady ? folders : undefined} defaultSongPublic={defaultSongPublic} defaultTuning={defaultTuning} initialFolderId={group.folderId} compact folderName={group.name} /></div>
          <div id={`folder-songs-${group.id}`} hidden={!expanded} className={compact ? "grid gap-0.5" : "grid gap-2"}>{activeSongs.length ? activeSongs.map((song) => <SongRow key={song.id} {...rowProps(song)} justAdded={addedSongSlug === song.slug} highlighted={highlightedSong === song.slug} />) : !hiddenSongs.length ? <p className="rounded-xl border border-dashed border-stone-200 px-4 py-5 text-center text-sm text-stone-400">No songs in this folder.</p> : null}{hiddenSongs.length && !hiddenShown ? <HiddenSongsToggle compact={compact} count={hiddenSongs.length} shown={false} onClick={() => toggleStoredId(shownHiddenStorageKey, shownHidden, group.id)} /> : null}{hiddenSongs.length && hiddenShown ? <>{hiddenSongs.map((song) => <SongRow key={song.id} {...rowProps(song)} />)}{!hasFilters ? <HiddenSongsToggle compact={compact} count={hiddenSongs.length} shown onClick={() => toggleStoredId(shownHiddenStorageKey, shownHidden, group.id)} /> : null}</> : null}</div>
        </section>;
      })}
      {!groups.length ? <div className="rounded-xl border border-dashed border-stone-200 px-5 py-8 text-center">
        <Search className="mx-auto mb-3 size-5 text-stone-400" aria-hidden="true" />
        <p role="status" className="text-sm font-medium text-stone-800">{hasFilters ? "No matching songs" : "No songs yet"}</p>
        {hasFilters ? <>
          <p className="mx-auto mt-1 max-w-sm break-words text-sm text-stone-500">{query.trim() ? <>Nothing found for “{query.trim()}”. Try another search or clear your filters.</> : "Try a different difficulty or turn off Pinned only."}</p>
          <button type="button" onClick={() => { setQuery(""); setDifficulty("all"); setPinnedOnly(false); libraryRef.current?.querySelector<HTMLInputElement>("[data-shortcut-search]")?.focus({ preventScroll: true }); }} className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-stone-500"><X className="size-3.5" aria-hidden="true" />Clear Search &amp; Filters</button>
        </> : <p className="mt-1 text-sm text-stone-500">Add a song to start your library.</p>}
      </div> : null}
    </div>
    {foldersReady ? <div className="mt-3 border-t border-stone-100 px-1 pt-3"><SongFolderManager folders={folders} ready addOnly /></div> : null}
  </div>;
}

function HiddenSongsToggle({ count, shown, onClick, compact = false }: { count: number; shown: boolean; onClick: () => void; compact?: boolean }) {
  if (compact) return <button type="button" onClick={onClick} aria-expanded={shown} aria-label={`${shown ? "Hide" : "Show"} hidden songs (${count})`} className="flex min-h-11 w-fit items-center gap-2 rounded-md px-3 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 focus-visible:ring-2 focus-visible:ring-stone-500"><EyeOff className="size-3.5" aria-hidden="true" /><span>{shown ? "Hide" : "Show"} hidden ({count})</span><ChevronDown className={`size-3 transition-transform ${shown ? "rotate-180" : ""}`} aria-hidden="true" /></button>;
  return <div className="my-1 flex items-center gap-3 text-stone-300"><span className="h-px flex-1 bg-current" aria-hidden="true" /><button type="button" onClick={onClick} aria-expanded={shown} className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 focus-visible:ring-2 focus-visible:ring-stone-500"><span>{shown ? `Hide Hidden Songs (${count})` : `Show Hidden Songs (${count})`}</span>{shown ? <Minus className="size-3.5" aria-hidden="true" /> : <Plus className="size-3.5" aria-hidden="true" />}</button><span className="h-px flex-1 bg-current" aria-hidden="true" /></div>;
}

type SongRowProps = { compact?: boolean; songs: ItemRecord[]; song: ItemRecord; folders: SongFolderRecord[]; referenceUrls?: string[]; justAdded?: boolean; highlighted?: boolean; dragged: boolean; dropPosition: "before" | "after" | null; onDragStart: (event: React.DragEvent<HTMLElement>) => void; onDragEnd: () => void; onDragOver: (event: React.DragEvent<HTMLElement>) => void; onDrop: (event: React.DragEvent<HTMLElement>) => void; onOpen: () => void };

function SongRow({ compact = false, songs, song, folders, referenceUrls, justAdded = false, highlighted = false, dragged, dropPosition, onDragStart, onDragEnd, onDragOver, onDrop, onOpen }: SongRowProps) {
  const name = titleCaseSongName(song.name);
  return <article data-song-slug={song.slug} draggable onDragStart={(event) => { if ((event.target as HTMLElement).closest("button, [data-song-controls]")) { event.preventDefault(); return; } onDragStart(event); }} onDragEnd={onDragEnd} onDragOver={onDragOver} onDrop={onDrop} onClick={onOpen} onKeyDown={(event) => { if (event.target !== event.currentTarget) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onOpen(); } }} role="link" tabIndex={0} aria-label={`Open ${name}`} className={`group grid cursor-pointer ${compact ? "min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-md border border-transparent px-3" : "min-h-18 gap-3 rounded-xl border px-4 py-3 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-center"} transition-[margin,background-color,border-color,box-shadow] duration-200 hover:border-stone-300 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-stone-500 ${compact ? song.is_hidden ? "bg-stone-50/80 hover:bg-stone-100" : "hover:bg-stone-50" : song.is_hidden ? "border-stone-200 bg-stone-50/80 hover:bg-stone-100/80" : "border-stone-200 bg-white hover:bg-stone-50"} ${highlighted ? "border-stone-500 ring-2 ring-stone-300" : ""} ${dragged ? "border-stone-300 bg-stone-100 shadow-none [&>*]:invisible" : ""} ${dropPosition === "before" ? compact ? "mt-12" : "mt-20" : dropPosition === "after" ? compact ? "mb-12" : "mb-20" : ""}`}>
    <h3 className={`flex min-w-0 items-center gap-2 truncate text-sm font-semibold ${song.is_hidden ? "text-stone-700" : "text-stone-950"}`}><span className="truncate">{name}</span><ReferenceShortcuts urls={referenceUrls} />{justAdded ? <span className="shrink-0 rounded-full bg-stone-900 px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide text-white">Just Added</span> : null}</h3>
    {!compact ? <><div data-song-controls onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}><DifficultyControl itemId={song.id} itemSlug={song.slug} activitySlug="guitar" value={song.difficulty} /></div>
    <div data-song-controls onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} className="flex flex-wrap items-center justify-end gap-1"><ArrangeSong song={song} songs={songs} folders={folders} /><SongVisibilityButton itemId={song.id} itemName={name} hidden={song.is_hidden} /><FavoriteButton itemId={song.id} initialFavorite={song.is_favorite} compact /><EditItemModal itemId={song.id} itemSlug={song.slug} activitySlug="guitar" itemName={name} difficulty={song.difficulty} youtubeUrl={song.youtube_url} referenceUrls={referenceUrls} tuning={song.tuning} capo={song.capo} folderId={song.folder_id} folders={folders} /><DeleteItemModal itemId={song.id} activitySlug="guitar" itemName={name} /></div></> : <div data-song-controls onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}><SongVisibilityButton itemId={song.id} itemName={name} hidden={song.is_hidden} /></div>}
  </article>;
}

function ReferenceShortcuts({ urls = [] }: { urls?: string[] }) {
  const references = [...new Set(urls.filter(Boolean))].slice(0, 2);
  if (!references.length) return null;

  return <span data-song-controls role="group" className="flex shrink-0 items-center gap-0.5" aria-label="Song references">{references.map((url) => {
    const label = referenceSourceLabel(url);
    const youtube = label === "YouTube";
    const accessibleLabel = youtube ? "Open YouTube video" : `Open ${label} link`;
    const Icon = youtube ? Play : Link2;
    return <a key={url} href={url} target="_blank" rel="noreferrer" draggable={false} aria-label={accessibleLabel} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700 focus-visible:ring-2 focus-visible:ring-stone-500"><Icon className="size-3.5" strokeWidth={1.8} fill="none" aria-hidden="true" /></a>;
  })}</span>;
}
