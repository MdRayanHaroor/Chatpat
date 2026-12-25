"use client";
import { supabase } from "./supabase";

/** Shrink on the phone first, so a 6 MB camera photo becomes a fast ~60 KB picture. */
export async function uploadImage(restaurantId: string, file: File, name: string, size = 720) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That file is not a picture we can read. Try a JPG or PNG"); });
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // Safari can't write WebP and hands back PNG, so trust the blob's own type
  const blob = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Could not read that picture"))), "image/webp", 0.85));
  const path = `${restaurantId}/${name}-${crypto.randomUUID()}.${blob.type === "image/webp" ? "webp" : "png"}`;
  const { error } = await supabase.storage.from("media").upload(path, blob, { contentType: blob.type, cacheControl: "31536000" });
  if (error) throw new Error(/size/i.test(error.message) ? "That picture is too large. Try a smaller one" : error.message);
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
}
