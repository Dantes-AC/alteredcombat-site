"use server";

import { flashQuery } from "@/lib/portal/flash";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { audit } from "@/lib/portal/audit";

// Every question belongs to one event. These pages live at /account/admin/events/<event>/questions.
const UUID = /^[0-9a-f-]{36}$/;
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const uuid = (fd: FormData, k: string) => { const v = str(fd, k, 40); return UUID.test(v) ? v : ""; };
const go = (eid: string, q: Record<string, string>): never =>
  redirect(eid ? `/account/admin/events/${eid}/questions?${flashQuery({ ...q, n: Date.now().toString(36) })}` : "/account/admin/events");

/** The event a question belongs to, from the database, never from the form. */
async function eventOf(questionId: string): Promise<string> {
  if (!questionId) return "";
  const s = await db();
  const [q] = await s<{ event_id: string | null }[]>`select event_id from portal_questions where id = ${questionId}`;
  return q?.event_id ?? "";
}

function fields(fd: FormData, eid: string, back: Record<string, string>) {
  const label = str(fd, "label", 120);
  const kind = str(fd, "kind", 10) === "text" ? "text" : "choice";
  const choices = [...new Set(String(fd.get("choices") ?? "").split(/\r?\n/).map((c) => c.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  if (!label) go(eid, { ...back, error: "Write the question." });
  if (kind === "choice" && choices.length < 2) go(eid, { ...back, error: "A pick list needs at least two choices, one per line." });
  return { label, kind, choices: kind === "choice" ? choices : [], required: fd.get("required") === "on" };
}

export async function addQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uuid(fd, "event");
  const s = await db();
  const [e] = eid ? await s`select 1 from portal_events where id = ${eid}` : [];
  if (!e) go("", {});
  const f = fields(fd, eid, { add: "1" });
  await s`insert into portal_questions (label, kind, choices, required, sort, event_id)
    values (${f.label}, ${f.kind}, ${f.choices}, ${f.required}, (select coalesce(max(sort), 0) + 1 from portal_questions where archived_at is null and event_id = ${eid}), ${eid})`;
  await audit(me.id, "question.added", { event: eid });
  go(eid, { ok: "Question added. This event's crew see it on their dashboard and in Account info." });
}

/** Copies another event's questions here, skipping any this event already asks. */
export async function copyQuestionsAction(fd: FormData) {
  const me = await requireUser("owner");
  const eid = uuid(fd, "event");
  const from = uuid(fd, "from");
  if (!eid || !from || eid === from) go(eid, { error: "Pick an event to copy from." });
  const s = await db();
  const added = await s`
    insert into portal_questions (label, kind, choices, required, sort, event_id)
    select q.label, q.kind, q.choices, q.required,
      (select coalesce(max(sort), 0) from portal_questions where archived_at is null and event_id = ${eid}) + row_number() over (order by q.sort, q.created_at), ${eid}
    from portal_questions q where q.event_id = ${from} and q.archived_at is null
      and not exists (select 1 from portal_questions x where x.event_id = ${eid} and x.archived_at is null and lower(x.label) = lower(q.label))
    returning id`;
  await audit(me.id, "question.copied", { event: eid, from, count: added.length });
  go(eid, { ok: added.length ? `Copied ${added.length} question${added.length === 1 ? "" : "s"}. People who answered them before see their last answer filled in.` : "This event already asks all of those." });
}

export async function saveQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = uuid(fd, "question");
  const eid = await eventOf(id);
  if (!eid) go("", {});
  const f = fields(fd, eid, { edit: id });
  const s = await db();
  await s`update portal_questions set label = ${f.label}, kind = ${f.kind}, choices = ${f.choices}, required = ${f.required} where id = ${id}`;
  await audit(me.id, "question.saved", { question: id });
  go(eid, { ok: "Question saved. Answers people already gave are kept." });
}

export async function moveQuestionAction(fd: FormData) {
  await requireUser("owner");
  const id = uuid(fd, "question");
  const eid = await eventOf(id);
  if (!eid) go("", {});
  const up = str(fd, "dir", 4) === "up";
  const s = await db();
  const qs = await s<{ id: string }[]>`select id from portal_questions where archived_at is null and event_id = ${eid} order by sort, created_at`;
  const i = qs.findIndex((q) => q.id === id), j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= qs.length) go(eid, {});
  [qs[i], qs[j]] = [qs[j], qs[i]];
  await s.begin(async (tx) => { for (const [n, q] of qs.entries()) await tx`update portal_questions set sort = ${n + 1} where id = ${q.id}`; });
  go(eid, {});
}

export async function archiveQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = uuid(fd, "question");
  const eid = await eventOf(id);
  if (!eid) go("", {});
  const s = await db();
  await s`update portal_questions set archived_at = now() where id = ${id} and archived_at is null`;
  await audit(me.id, "question.removed", { question: id });
  go(eid, { ok: "Question removed. Crew don't see it now, and the answers are kept under Removed questions." });
}

export async function restoreQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = uuid(fd, "question");
  const eid = await eventOf(id);
  if (!eid) go("", {});
  const s = await db();
  await s`update portal_questions set archived_at = null, sort = (select coalesce(max(sort), 0) + 1 from portal_questions where archived_at is null and event_id = ${eid}) where id = ${id}`;
  await audit(me.id, "question.restored", { question: id });
  go(eid, { ok: "Question brought back." });
}
