"use server";

import { revalidatePath } from "next/cache";
import { catchUp } from "@/lib/waiver/store/deliver";
import { ownerOnly, previewOnly } from "@/lib/waiver/store/guard";
import { addEvent, startOver } from "@/lib/waiver/store/store";

export async function addEventAction(_: string, form: FormData): Promise<string> {
  await ownerOnly();
  const get = (k: string) => String(form.get(k) ?? "").trim();
  const [name, from] = [get("name").slice(0, 80), get("from")];
  const to = get("to") || from;
  if (!name) return "Enter the event's name.";
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)))) return "Pick the first day.";
  if (to < from) return "The last day can't be before the first day.";
  await addEvent(name, from, to);
  revalidatePath("/waivers");
  return `Added ${name}. Pick it under Event to get its QR code.`;
}

export async function catchUpAction(): Promise<void> {
  await ownerOnly();
  await catchUp();
  revalidatePath("/waivers");
}

export async function startOverAction(): Promise<void> {
  await ownerOnly();
  // Stays even after the owner login is in place: signed waivers on the live site can't be cleared from a button.
  previewOnly();
  await startOver();
  revalidatePath("/waivers");
}
