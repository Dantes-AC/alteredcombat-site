"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { chaseList, chaseEmail } from "@/lib/portal/chase";
import { sendMany } from "@/lib/portal/mail";
import { siteUrl } from "@/lib/portal/request";
import { audit } from "@/lib/portal/audit";
import { flashQuery } from "@/lib/portal/flash";

/** Emails the people the chase page listed. Only the owner, only after they press Send there. */
export async function chaseAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = String(fd.get("event") ?? "").slice(0, 40);
  if (!/^[0-9a-f-]{36}$/.test(id)) redirect("/account/admin/events");
  const back = `/account/admin/events/${id}/chase`;
  const list = await chaseList(id);
  if (!list || !list.event.published_at) redirect(`${back}?${flashQuery({ error: "Publish the event before you email crew about it." })}`);
  // Only the people shown on the page when the owner pressed Send.
  const shown = new Set(fd.getAll("to").map(String));
  const targets = list.targets.filter((t) => shown.has(t.id));
  if (!targets.length) redirect(`${back}?${flashQuery({ error: "No one to email right now." })}`);
  const link = `${await siteUrl()}/account/events/${id}`;
  await sendMany(targets.map((t) => chaseEmail(list.event.title, list.min, t, link)));
  await audit(me.id, "event.chased", { event: id, people: targets.length });
  redirect(`${back}?${flashQuery({ ok: `Sent to ${targets.length} ${targets.length === 1 ? "person" : "people"}.` })}`);
}
