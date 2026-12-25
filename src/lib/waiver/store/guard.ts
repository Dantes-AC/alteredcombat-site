import "server-only";
import { notFound } from "next/navigation";
import { isPreview } from "./db";

/**
 * Saving and looking up waivers is preview only for now. Server actions can be called without opening their page,
 * so every one of them checks this, not just the page.
 */
export function previewOnly() {
  if (!isPreview()) notFound();
}

/**
 * Everything on the owner's page goes through here. The private preview is already behind the owner's Vercel sign-in and holds made-up people only.
 * Before it goes live, this becomes the owner login with its two-step code. Until then it's closed on the live site.
 */
export async function ownerOnly() {
  previewOnly();
}
