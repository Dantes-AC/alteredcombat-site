import "server-only";
import { db } from "./db";

export type Question = { id: string; label: string; kind: "choice" | "text"; choices: string[]; required: boolean; sort: number; archived_at: Date | null; event_id: string | null; event_title?: string };

/** One event's questions, in the owner's order. */
export async function eventQuestions(eventId: string | null | undefined): Promise<Question[]> {
  if (!eventId) return [];
  const s = await db();
  return s<Question[]>`select q.id, q.label, q.kind, q.choices, q.required, q.sort, q.archived_at, q.event_id, e.title as event_title
    from portal_questions q join portal_events e on e.id = q.event_id
    where q.event_id = ${eventId} and q.archived_at is null order by q.sort, q.created_at`;
}

/** The questions a crew member is asked: those of the upcoming, published events they've signed up to work. */
export async function questionsForUser(userId: string): Promise<Question[]> {
  const s = await db();
  return s<Question[]>`select q.id, q.label, q.kind, q.choices, q.required, q.sort, q.archived_at, q.event_id, e.title as event_title
    from portal_questions q join portal_events e on e.id = q.event_id
    where q.archived_at is null and e.published_at is not null and e.ends_on >= (now() at time zone 'America/Phoenix')::date
      and (exists (select 1 from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = e.id and su.user_id = ${userId} and su.status = 'active')
        or exists (select 1 from portal_event_crew c where c.event_id = e.id and c.user_id = ${userId}))
    order by e.starts_on, e.id, q.sort, q.created_at`;
}

/**
 * Answers this person gave to the same question at an earlier event (same wording), for the ones they
 * haven't answered here yet. The form fills these in so they only confirm them.
 */
export async function lastAnswers(userId: string, qs: Question[], have: Record<string, string>): Promise<Record<string, string>> {
  const need = qs.filter((q) => !have[q.id]);
  if (!need.length) return {};
  const s = await db();
  const rows = await s<{ label: string; value: string }[]>`
    select distinct on (lower(q.label)) lower(q.label) as label, a.value from portal_answers a join portal_questions q on q.id = a.question_id
    where a.user_id = ${userId} and lower(q.label) in ${s(need.map((q) => q.label.toLowerCase()))}
    order by lower(q.label), a.updated_at desc`;
  const by = new Map(rows.map((r) => [r.label, r.value]));
  const out: Record<string, string> = {};
  for (const q of need) {
    const v = by.get(q.label.toLowerCase());
    if (v && (q.kind === "text" || q.choices.includes(v))) out[q.id] = v;
  }
  return out;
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
