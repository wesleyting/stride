"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function saveChordSheet(itemId: string, content: string) {
  const parsed = z.object({ itemId: z.string().uuid(), content: z.string().trim().max(12000) }).safeParse({ itemId, content });
  if (!parsed.success) return { success: false, error: "Keep your chord sheet under 12,000 characters." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "Your session expired. Sign in and try again." };
  const item = await supabase.from("items").select("id, slug").eq("id", parsed.data.itemId).eq("user_id", user.id).maybeSingle();
  if (item.error || !item.data) return { success: false, error: "Song not found." };
  const result = await supabase.from("song_chord_sheets").upsert({
    item_id: item.data.id, user_id: user.id, content: parsed.data.content, updated_at: new Date().toISOString(),
  }, { onConflict: "item_id" });
  if (result.error) return { success: false, error: "Could not save your chords. Please try again." };
  revalidatePath(`/songs/${item.data.slug}`);
  return { success: true, error: null };
}
