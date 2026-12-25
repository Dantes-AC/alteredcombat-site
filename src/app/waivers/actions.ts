"use server";

import { revalidatePath } from "next/cache";
import { ACTIVATIONS } from "@/lib/line/activations";
import { MAX_PLAYERS } from "@/lib/line/join";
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
  // An empty box means the event doesn't have that one.
  const activations = ACTIVATIONS.flatMap(({ kind }) => (get(kind) === "" ? [] : [{ kind, players: Number(get(kind)), teams: get(`${kind}-teams`) === "on" }]));
  if (activations.length === 0) return "Say how many play at a time for at least one activation.";
  if (activations.some((a) => !Number.isInteger(a.players) || a.players < 1 || a.players > MAX_PLAYERS)) return `Players at a time can be 1 to ${MAX_PLAYERS}.`;
  await addEvent(name, from, to, activations);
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
