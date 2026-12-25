"use server";

import { flashQuery } from "@/lib/portal/flash";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { audit } from "@/lib/portal/audit";

const P = "/account/admin/questions";
const str = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);
const uid = (fd: FormData) => { const v = str(fd, "question", 40); return /^[0-9a-f-]{36}$/.test(v) ? v : ""; };
const go = (q: Record<string, string>): never => redirect(`${P}?${flashQuery({ ...q, n: Date.now().toString(36) })}`);

function fields(fd: FormData, back: Record<string, string>) {
  const label = str(fd, "label", 120);
  const kind = str(fd, "kind", 10) === "text" ? "text" : "choice";
  const choices = [...new Set(String(fd.get("choices") ?? "").split(/\r?\n/).map((c) => c.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  if (!label) go({ ...back, error: "Write the question." });
  if (kind === "choice" && choices.length < 2) go({ ...back, error: "A pick list needs at least two choices, one per line." });
  return { label, kind, choices: kind === "choice" ? choices : [], required: fd.get("required") === "on" };
}

export async function addQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const f = fields(fd, { add: "1" });
  const s = await db();
  await s`insert into portal_questions (label, kind, choices, required, sort)
    values (${f.label}, ${f.kind}, ${f.choices}, ${f.required}, (select coalesce(max(sort), 0) + 1 from portal_questions where archived_at is null))`;
  await audit(me.id, "question.added", {});
  go({ ok: "Question added. Crew see it on their dashboard and in Account info." });
}

export async function saveQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = uid(fd);
  if (!id) go({ error: "That question is gone." });
  const f = fields(fd, { edit: id });
  const s = await db();
  await s`update portal_questions set label = ${f.label}, kind = ${f.kind}, choices = ${f.choices}, required = ${f.required} where id = ${id}`;
  await audit(me.id, "question.saved", { question: id });
  go({ ok: "Question saved. Answers people already gave are kept." });
}

export async function moveQuestionAction(fd: FormData) {
  await requireUser("owner");
  const id = uid(fd);
  const up = str(fd, "dir", 4) === "up";
  const s = await db();
  const qs = await s<{ id: string }[]>`select id from portal_questions where archived_at is null order by sort, created_at`;
  const i = qs.findIndex((q) => q.id === id), j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= qs.length) go({});
  [qs[i], qs[j]] = [qs[j], qs[i]];
  await s.begin(async (tx) => { for (const [n, q] of qs.entries()) await tx`update portal_questions set sort = ${n + 1} where id = ${q.id}`; });
  go({});
}

export async function archiveQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = uid(fd);
  const s = await db();
  await s`update portal_questions set archived_at = now() where id = ${id} and archived_at is null`;
  await audit(me.id, "question.removed", { question: id });
  go({ ok: "Question removed. Crew don't see it now, and the answers are kept under Removed questions." });
}

export async function restoreQuestionAction(fd: FormData) {
  const me = await requireUser("owner");
  const id = uid(fd);
  const s = await db();
  await s`update portal_questions set archived_at = null, sort = (select coalesce(max(sort), 0) + 1 from portal_questions where archived_at is null) where id = ${id}`;
  await audit(me.id, "question.restored", { question: id });
  go({ ok: "Question brought back." });
}
