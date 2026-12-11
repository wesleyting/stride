"use client";

import Image from "next/image";
import { ImageBoard } from "@/components/stride/image-board";
import { adjacentMediaIndex, oldestMediaFirst } from "@/lib/media-order";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Expand, Eye, FileAudio, FileImage, FileVideo, Link2, Lock, Trash2, Upload } from "lucide-react";
import { updateSongWorkspaceAction } from "@/app/actions";
import { DialogShell } from "@/components/stride/dialog-shell";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import type { SongResourceRecord } from "@/lib/stride";
import { authHref } from "@/lib/return-path";
import { useToast } from "@/components/stride/toast-provider";

const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/wav", "audio/webm"]);
const accept = Array.from(acceptedTypes).join(",");
type PendingMedia = { file: File; previewUrl: string; isPublic: boolean };

export function SongResources({ itemId, itemSlug, userId, initialResources, referenceUrls, isGuest = false, defaultPublic = false }: { itemId: string; itemSlug: string; userId: string; initialResources: SongResourceRecord[]; referenceUrls: string[]; isGuest?: boolean; defaultPublic?: boolean }) {
  const router = useRouter();
  const [resources, setResources] = useState(() => oldestMediaFirst(initialResources));
  const [references, setReferences] = useState(referenceUrls);
  const [pendingMedia, setPendingMedia] = useState<PendingMedia | null>(null);
  const [selected, setSelected] = useState<SongResourceRecord | null>(null);
  const [sharingCandidate, setSharingCandidate] = useState<SongResourceRecord | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [guestGateOpen, setGuestGateOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [dragLabel, setDragLabel] = useState("Drop Practice Media Here");
  const [pastedLink, setPastedLink] = useState<string | null>(null);
  const [linkError, setLinkError] = useState("");
  const [savingLink, setSavingLink] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedPreviewRef = useRef<HTMLDivElement>(null);
  const dragDepth = useRef(0);
  const { showToast } = useToast();
  const selectedIndex = selected ? resources.findIndex((resource) => resource.id === selected.id) : -1;

  useEffect(() => {
    if (!selected || confirmingDelete || resources.length < 2) return;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.target as HTMLElement | null)?.closest("input, textarea, select, audio, video, [contenteditable=true]")) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") event.preventDefault();
      if (event.key === "ArrowLeft") setSelected(resources[adjacentMediaIndex(selectedIndex, -1, resources.length)]);
      if (event.key === "ArrowRight") setSelected(resources[adjacentMediaIndex(selectedIndex, 1, resources.length)]);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmingDelete, resources, selected, selectedIndex]);

  const chooseFile = useCallback((file?: File) => {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    if (!acceptedTypes.has(file.type)) { setError("Use a JPG, PNG, WebP, GIF, MP4, MOV, WebM, MP3, M4A, or WAV file."); return; }
    if (file.size > 50 * 1024 * 1024) { setError("Practice media must be 50 MB or smaller."); return; }
    setError("");
    setPendingMedia({ file, previewUrl: URL.createObjectURL(file), isPublic: defaultPublic });
  }, [defaultPublic]);

  const receiveFile = useCallback((file?: File) => {
    if (!file) { setError("Drop an image, audio recording, or video file."); return; }
    if (isGuest) { setGuestGateOpen(true); return; }
    chooseFile(file);
  }, [chooseFile, isGuest]);

  useEffect(() => {
    if (pendingMedia || selected || sharingCandidate || guestGateOpen || pastedLink) return;
    function onPaste(event: ClipboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true'], dialog, [role='dialog']")) return;
      const file = Array.from(event.clipboardData?.items ?? []).find((item) => item.kind === "file" && acceptedTypes.has(item.type))?.getAsFile() ?? undefined;
      if (file) {
        event.preventDefault();
        receiveFile(file);
        return;
      }

      const text = event.clipboardData?.getData("text/plain").trim() ?? "";
      if (!text || text.length > 500) return;
      try {
        const url = new URL(text);
        if (url.protocol !== "http:" && url.protocol !== "https:") return;
      } catch {
        return;
      }
      event.preventDefault();
      if (references.includes(text)) {
        showToast("That reference link is already added.");
        return;
      }
      if (references.length >= 10) {
        showToast("A song can have up to 10 reference links.", { tone: "error" });
        return;
      }
      setLinkError("");
      setPastedLink(text);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [guestGateOpen, pastedLink, pendingMedia, receiveFile, references, selected, sharingCandidate, showToast]);

  async function savePastedLink() {
    if (!pastedLink) return;
    setSavingLink(true);
    setLinkError("");
    const nextReferences = [...references, pastedLink];
    const formData = new FormData();
    formData.set("itemId", itemId);
    formData.set("itemSlug", itemSlug);
    nextReferences.forEach((url) => formData.append("referenceUrl", url));
    const result = await updateSongWorkspaceAction({ success: false, error: null }, formData);
    if (!result.success) {
      setLinkError(result.error ?? "Could not add the reference link.");
      setSavingLink(false);
      return;
    }
    setReferences(nextReferences);
    setPastedLink(null);
    setSavingLink(false);
    showToast("Reference link added.");
    router.refresh();
  }

  function closePreview() {
    if (busy) return;
    if (pendingMedia) URL.revokeObjectURL(pendingMedia.previewUrl);
    setPendingMedia(null);
    setError("");
  }

  async function upload() {
    if (!pendingMedia) return;
    const { file, previewUrl, isPublic } = pendingMedia;
    setBusy(true);
    setError("");
    const supabase = createClient();
    const resourceId = crypto.randomUUID();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = `${userId}/${itemId}/${resourceId}-${safeName}`;
    const optimistic: SongResourceRecord = { id: resourceId, item_id: itemId, storage_path: path, file_name: file.name, mime_type: file.type, is_public: isPublic, created_at: new Date().toISOString(), signed_url: previewUrl };
    setResources((current) => [...current, optimistic]);

    const uploadResult = await supabase.storage.from("song-resources").upload(path, file, { upsert: false, contentType: file.type });
    if (uploadResult.error) {
      setResources((current) => current.filter((resource) => resource.id !== resourceId));
      setError(uploadResult.error.message.includes("maximum allowed size") ? "Run migration 0009 and confirm the project upload limit allows 50 MB files." : uploadResult.error.message.includes("mime type") ? "Run migration 0009 to enable audio and video formats." : uploadResult.error.message);
      setBusy(false);
      return;
    }

    const metadataResult = await supabase.from("song_resources").insert({ id: resourceId, user_id: userId, item_id: itemId, storage_path: path, file_name: file.name, mime_type: file.type, is_public: isPublic });
    if (metadataResult.error) {
      await supabase.storage.from("song-resources").remove([path]);
      setResources((current) => current.filter((resource) => resource.id !== resourceId));
      setError(metadataResult.error.code === "PGRST204" || metadataResult.error.code === "42703" ? "Run migration 0009_practice_media_visibility.sql before uploading practice media." : metadataResult.error.message);
      setBusy(false);
      return;
    }

    const signed = await supabase.storage.from("song-resources").createSignedUrl(path, 3600);
    if (signed.data?.signedUrl) {
      setResources((current) => current.map((resource) => resource.id === resourceId ? { ...resource, signed_url: signed.data.signedUrl } : resource));
      URL.revokeObjectURL(previewUrl);
    }
    setPendingMedia(null);
    setBusy(false);
    showToast("Practice media added.");
  }

  async function toggleVisibility(resource: SongResourceRecord) {
    const next = !resource.is_public;
    setError("");
    setResources((current) => current.map((candidate) => candidate.id === resource.id ? { ...candidate, is_public: next } : candidate));
    setSelected((current) => current?.id === resource.id ? { ...current, is_public: next } : current);
    const result = await createClient().from("song_resources").update({ is_public: next }).eq("id", resource.id).eq("item_id", itemId);
    if (result.error) {
      setResources((current) => current.map((candidate) => candidate.id === resource.id ? { ...candidate, is_public: resource.is_public } : candidate));
      setSelected((current) => current?.id === resource.id ? { ...current, is_public: resource.is_public } : current);
      setError(result.error.code === "PGRST204" || result.error.code === "42703" ? "Run migration 0009_practice_media_visibility.sql to control media sharing." : result.error.message);
      return;
    }
    showToast(next ? "Media is now public." : "Media is now private.");
  }

  function changeVisibility(resource: SongResourceRecord) {
    if (isGuest && !resource.is_public) {
      setGuestGateOpen(true);
      return;
    }
    if (resource.is_public) void toggleVisibility(resource);
    else {
      setSelected(null);
      setSharingCandidate(resource);
    }
  }

  async function remove(resource: SongResourceRecord) {
    setError("");
    const before = resources;
    setResources((current) => current.filter((candidate) => candidate.id !== resource.id));
    setSelected(null);
    setConfirmingDelete(false);
    const supabase = createClient();
    const storageResult = await supabase.storage.from("song-resources").remove([resource.storage_path]);
    const metadataResult = await supabase.from("song_resources").delete().eq("id", resource.id).eq("item_id", itemId);
    if (storageResult.error || metadataResult.error) { setResources(before); setSelected(resource); setError(storageResult.error?.message ?? metadataResult.error?.message ?? "Could not remove the file."); return; }
    showToast("Practice media removed.");
  }

  return <section className={`relative rounded-xl border bg-white transition ${dragActive ? "border-stone-500" : "border-stone-200"}`} aria-labelledby="resources-heading" onDragEnter={(event) => { if (!Array.from(event.dataTransfer.items).some((item) => item.kind === "file")) return; event.preventDefault(); dragDepth.current += 1; const type = Array.from(event.dataTransfer.items).find((item) => item.kind === "file")?.type ?? ""; setDragLabel(type.startsWith("image/") ? "Drop Image Here" : type.startsWith("audio/") ? "Drop Recording Here" : type.startsWith("video/") ? "Drop Video Here" : "Drop Practice Media Here"); setDragActive(true); }} onDragOver={(event) => { if (!Array.from(event.dataTransfer.items).some((item) => item.kind === "file")) return; event.preventDefault(); event.dataTransfer.dropEffect = "copy"; }} onDragLeave={(event) => { event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragActive(false); }} onDrop={(event) => { event.preventDefault(); dragDepth.current = 0; setDragActive(false); receiveFile(Array.from(event.dataTransfer.files).find((file) => acceptedTypes.has(file.type)) ?? event.dataTransfer.files[0]); }}>
    {dragActive ? <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-stone-700 bg-white/95 text-center shadow-inner backdrop-blur-sm"><span className="flex size-11 items-center justify-center rounded-xl bg-stone-100"><Upload className="size-5 text-stone-700" aria-hidden="true" /></span><p className="text-sm font-semibold text-stone-950">{dragLabel}</p><p className="text-xs text-stone-500">Preview before uploading</p></div> : null}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-4 py-3 sm:px-5"><div><h2 id="resources-heading" className="text-sm font-semibold text-stone-950">Practice Media</h2><p className="mt-0.5 text-xs text-stone-500">Choose or drop a screenshot or recording.</p></div><div className="flex flex-wrap items-center justify-end gap-2"><ImageBoard media={resources} />{resources.length ? isGuest ? <button type="button" onClick={() => setGuestGateOpen(true)} className={buttonVariants({ variant: "outline", size: "sm" })}><Upload data-icon="inline-start" aria-hidden="true" />Add Media</button> : <label className={buttonVariants({ variant: "outline", size: "sm" })}><Upload data-icon="inline-start" aria-hidden="true" />Add Media<input ref={inputRef} type="file" accept={accept} className="sr-only" onChange={(event) => chooseFile(event.target.files?.[0])} /></label> : null}<span className="hidden text-[0.6875rem] whitespace-nowrap text-stone-400 sm:inline">Paste media with Ctrl/⌘ V</span></div></div>
    {error && !pendingMedia ? <p role="alert" className="mx-4 mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 sm:mx-5">{error}</p> : null}
    {resources.length ? <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 sm:p-5">{resources.map((resource) => <ResourceCard key={resource.id} resource={resource} open={() => setSelected(resource)} toggleVisibility={() => changeVisibility(resource)} />)}</div> : <button type="button" onClick={() => isGuest ? setGuestGateOpen(true) : inputRef.current?.click()} className="m-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-lg border border-dashed border-stone-300 px-4 py-5 text-left transition hover:border-stone-400 hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-stone-500 sm:m-5 sm:w-[calc(100%-2.5rem)]"><span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-stone-100"><Upload className="size-5 text-stone-600" aria-hidden="true" /></span><span><span className="block text-sm font-semibold text-stone-900">Add Your First Recording</span><span className="mt-0.5 block text-xs text-stone-500">Choose, drop, or paste media</span></span></button>}

    <DialogShell open={guestGateOpen} onOpenChange={setGuestGateOpen} title="Add Practice Media" description="Create an account to upload recordings or images." size="md">
      <div className="flex justify-end gap-2"><button type="button" onClick={() => setGuestGateOpen(false)} className={buttonVariants({ variant: "outline" })}>Not Now</button><Link href={authHref("/sign-up", `/songs/${itemSlug}`)} className={buttonVariants()}>Create Account</Link></div>
    </DialogShell>

    <DialogShell open={Boolean(pastedLink)} onOpenChange={(open) => { if (!open && !savingLink) { setPastedLink(null); setLinkError(""); } }} title="Add Reference Link?" description="Save the pasted link to this song." size="md">
      {pastedLink ? <div className="grid gap-5"><div className="flex min-w-0 items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3"><Link2 className="size-4 shrink-0 text-stone-500" aria-hidden="true" /><span className="truncate text-sm text-stone-700">{pastedLink}</span></div>{linkError ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{linkError}</p> : null}<div className="flex justify-end gap-2"><button type="button" onClick={() => { setPastedLink(null); setLinkError(""); }} disabled={savingLink} className={buttonVariants({ variant: "outline" })}>Cancel</button><button type="button" onClick={savePastedLink} disabled={savingLink} className={buttonVariants()}>{savingLink ? "Adding…" : "Add Reference"}</button></div></div> : null}
    </DialogShell>

    <DialogShell open={Boolean(pendingMedia)} onOpenChange={(open) => { if (!open) closePreview(); }} title="Preview Practice Media" description="Make sure this is the right file, then choose who can see it." size="lg">
      {pendingMedia ? <div className="grid gap-5"><ResourcePreview resource={{ id: "preview", item_id: itemId, storage_path: "", file_name: pendingMedia.file.name, mime_type: pendingMedia.file.type, created_at: "", signed_url: pendingMedia.previewUrl }} /><fieldset><legend className="text-sm font-semibold text-stone-900">Who can see this?</legend><div className="mt-2 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Media visibility"><button type="button" role="radio" aria-checked={pendingMedia.isPublic} onClick={() => setPendingMedia({ ...pendingMedia, isPublic: true })} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition focus-visible:ring-2 focus-visible:ring-stone-500 ${pendingMedia.isPublic ? "border-stone-900 bg-stone-50 ring-1 ring-stone-900" : "border-stone-200 hover:border-stone-300"}`}><Eye className="mt-0.5 size-4" aria-hidden="true" /><span><span className="block text-sm font-semibold">Public</span><span className="mt-0.5 block text-xs leading-5 text-stone-500">Shown on your profile when Song Resources is enabled.</span></span></button><button type="button" role="radio" aria-checked={!pendingMedia.isPublic} onClick={() => setPendingMedia({ ...pendingMedia, isPublic: false })} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition focus-visible:ring-2 focus-visible:ring-stone-500 ${!pendingMedia.isPublic ? "border-stone-900 bg-stone-50 ring-1 ring-stone-900" : "border-stone-200 hover:border-stone-300"}`}><Lock className="mt-0.5 size-4" aria-hidden="true" /><span><span className="block text-sm font-semibold">Only Me</span><span className="mt-0.5 block text-xs leading-5 text-stone-500">Kept privately on this song.</span></span></button></div></fieldset>{error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}<div className="flex justify-end gap-2 border-t border-stone-200 pt-4"><button type="button" onClick={closePreview} disabled={busy} className={buttonVariants({ variant: "outline" })}>Cancel</button><button type="button" onClick={upload} disabled={busy} className={buttonVariants()}>{busy ? "Uploading…" : pendingMedia.isPublic ? "Upload Publicly" : "Upload Privately"}</button></div></div> : null}
    </DialogShell>

    <DialogShell open={Boolean(selected)} onOpenChange={(open) => { if (!open) { setSelected(null); setConfirmingDelete(false); } }} title={confirmingDelete ? "Remove Practice Media?" : selected?.file_name ?? "Practice Media"} size={confirmingDelete ? "md" : "xl"}>
      {selected ? confirmingDelete ? <div className="grid gap-5"><p className="text-sm leading-6 text-stone-600">This permanently removes <span className="font-medium text-stone-900">{selected.file_name}</span>.</p><div className="flex justify-end gap-2"><button type="button" onClick={() => setConfirmingDelete(false)} className={buttonVariants({ variant: "outline" })}>Cancel</button><button type="button" onClick={() => remove(selected)} className={buttonVariants({ variant: "destructive" })}><Trash2 data-icon="inline-start" aria-hidden="true" />Remove</button></div></div> : <div className="grid gap-4"><div ref={selectedPreviewRef} className="relative overflow-hidden rounded-lg bg-stone-950"><ResourcePreview resource={selected} />{resources.length > 1 ? <><button type="button" onClick={() => setSelected(resources[adjacentMediaIndex(selectedIndex, -1, resources.length)])} aria-label="Previous media" disabled={selectedIndex <= 0} className="disabled:opacity-25 disabled:cursor-default absolute top-1/2 left-3 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white"><ChevronLeft className="size-5" aria-hidden="true" /></button><button type="button" onClick={() => setSelected(resources[adjacentMediaIndex(selectedIndex, 1, resources.length)])} aria-label="Next media" disabled={selectedIndex >= resources.length - 1} className="disabled:opacity-25 disabled:cursor-default absolute top-1/2 right-3 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white"><ChevronRight className="size-5" aria-hidden="true" /></button></> : null}</div><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs tabular-nums text-stone-500">{selectedIndex + 1} of {resources.length}{resources.length > 1 ? " · Use Left and Right arrow keys" : ""}</p><div className="flex flex-wrap gap-2">{selected.signed_url ? <a href={selected.signed_url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><ExternalLink aria-hidden="true" />Open in New Tab</a> : null}{selected.signed_url ? <a href={selected.signed_url} download={selected.file_name} className={buttonVariants({ variant: "outline", size: "sm" })}><Download data-icon="inline-start" aria-hidden="true" />Download</a> : null}<button type="button" onClick={() => void selectedPreviewRef.current?.requestFullscreen()} className={buttonVariants({ variant: "outline", size: "sm" })}><Expand data-icon="inline-start" aria-hidden="true" />Full Screen</button></div></div><div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={() => changeVisibility(selected)} className={buttonVariants({ variant: selected.is_public ? "outline" : "default" })}>{selected.is_public ? <Lock data-icon="inline-start" aria-hidden="true" /> : <Eye data-icon="inline-start" aria-hidden="true" />}{selected.is_public ? "Make Only Me" : "Make Public"}</button><button type="button" onClick={() => setConfirmingDelete(true)} className={buttonVariants({ variant: "destructive" })}><Trash2 data-icon="inline-start" aria-hidden="true" />Remove</button></div><p className="text-xs leading-5 text-stone-500">{selected.is_public ? "Public on your profile when Song Resources is enabled." : "Only you can see this file."}</p></div> : null}
    </DialogShell>

    <DialogShell open={Boolean(sharingCandidate)} onOpenChange={(open) => { if (!open) setSharingCandidate(null); }} title="Make This Media Public?" description="This file will become visible to other signed-in users on your public profile when Song Resources is enabled." size="md">
      {sharingCandidate ? <div className="grid gap-5"><div className="flex items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3"><Eye className="size-4 shrink-0 text-stone-500" aria-hidden="true" /><span className="min-w-0 truncate text-sm font-medium text-stone-800">{sharingCandidate.file_name}</span></div><div className="flex justify-end gap-2"><button type="button" onClick={() => setSharingCandidate(null)} className={buttonVariants({ variant: "outline" })}>Keep Private</button><button type="button" onClick={() => { const resource = sharingCandidate; setSharingCandidate(null); void toggleVisibility(resource); }} className={buttonVariants()}>Make Public</button></div></div> : null}
    </DialogShell>
  </section>;
}

function ResourceCard({ resource, open, toggleVisibility }: { resource: SongResourceRecord; open: () => void; toggleVisibility: () => void }) {
  const Icon = resource.mime_type.startsWith("video/") ? FileVideo : resource.mime_type.startsWith("audio/") ? FileAudio : FileImage;
  return <div className="group relative aspect-[4/3] overflow-hidden rounded-lg border border-stone-200 bg-stone-100 transition hover:border-stone-400 hover:shadow-sm focus-within:ring-2 focus-within:ring-stone-500"><button type="button" onClick={open} className="relative h-full w-full text-left focus:outline-none">{resource.mime_type.startsWith("image/") && resource.signed_url ? <Image src={resource.signed_url} alt={resource.file_name} fill unoptimized className="object-cover transition group-hover:scale-[1.02]" /> : <span className="flex h-full flex-col items-center justify-center gap-2 px-3"><Icon className="size-8 text-stone-500" aria-hidden="true" /><span className="max-w-full truncate text-xs font-medium text-stone-700">{resource.file_name}</span></span>}{resource.mime_type.startsWith("image/") ? <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 to-transparent px-3 pt-8 pb-2 text-xs font-medium text-white">{resource.file_name}</span> : null}</button><button type="button" onClick={toggleVisibility} title={resource.is_public ? "Public — click to make only me" : "Only me — click to make public"} aria-label={resource.is_public ? `Make ${resource.file_name} only visible to me` : `Make ${resource.file_name} public`} className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-white/90 text-stone-700 shadow-sm transition hover:bg-white hover:text-stone-950 focus-visible:ring-2 focus-visible:ring-stone-900">{resource.is_public ? <Eye className="size-3" aria-hidden="true" /> : <Lock className="size-3" aria-hidden="true" />}</button></div>;
}

function ResourcePreview({ resource }: { resource: SongResourceRecord }) {
  if (!resource.signed_url) return <div className="fullscreen-media flex min-h-64 items-center justify-center rounded-lg bg-stone-100 text-sm text-stone-500">Preview unavailable</div>;
  if (resource.mime_type.startsWith("video/")) return <video playsInline src={resource.signed_url} controls preload="metadata" className="fullscreen-media max-h-[60vh] w-full rounded-lg bg-black object-contain" />;
  if (resource.mime_type.startsWith("audio/")) return <div className="fullscreen-media flex min-h-44 items-center justify-center rounded-lg bg-stone-100 px-6"><audio src={resource.signed_url} controls preload="metadata" className="w-full" /></div>;
  return <div className="fullscreen-media relative min-h-[45vh] overflow-hidden rounded-lg bg-stone-100"><Image src={resource.signed_url} alt={resource.file_name} fill unoptimized className="object-contain" /></div>;
}
