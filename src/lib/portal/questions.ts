import "server-only";
import { db } from "./db";

export type Question = { id: string; label: string; kind: "choice" | "text"; choices: string[]; required: boolean; sort: number; archived_at: Date | null };

export async function activeQuestions(): Promise<Question[]> {
  const s = await db();
  return s<Question[]>`select id, label, kind, choices, required, sort, archived_at from portal_questions where archived_at is null order by sort, created_at`;
}

export async function myAnswers(userId: string): Promise<Record<string, string>> {
  const s = await db();
  const rows = await s<{ question_id: string; value: string }[]>`select question_id, value from portal_answers where user_id = ${userId}`;
  return Object.fromEntries(rows.map((r) => [r.question_id, r.value]));
}

/** Reads q_<id> fields. Returns an error message if a required question was left empty. */
export function readAnswers(fd: FormData, qs: Question[], opts: { requireAll?: boolean; current?: Record<string, string> } = {}) {
  const out: { id: string; value: string }[] = [];
  for (const q of qs) {
    const raw = String(fd.get(`q_${q.id}`) ?? "").trim().slice(0, 80);
    if (!raw) {
      if (q.required && opts.requireAll !== false) return { error: `Answer "${q.label}".` } as const;
      continue;
    }
    // An answer that's no longer on the list can be kept, but only the one already saved for this person.
    if (q.kind === "choice" && !q.choices.includes(raw) && opts.current?.[q.id] !== raw) return { error: `Pick an answer for "${q.label}".` } as const;
    out.push({ id: q.id, value: raw });
  }
  return { answers: out } as const;
}

export async function saveAnswers(userId: string, answers: { id: string; value: string }[]) {
  const s = await db();
  for (const a of answers) {
    await s`insert into portal_answers (user_id, question_id, value) values (${userId}, ${a.id}, ${a.value})
      on conflict (user_id, question_id) do update set value = excluded.value, updated_at = now()`;
  }
}
