import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { Shell, Card, Flash, btnCls, btnGhostCls, inputCls, labelCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import type { Question } from "@/lib/portal/questions";
import { notFound } from "next/navigation";
import { addQuestionAction, saveQuestionAction, moveQuestionAction, archiveQuestionAction, restoreQuestionAction, copyQuestionsAction } from "../../../question-actions";

const iconBtn = "flex h-9 w-9 items-center justify-center rounded-md text-gray-400 hover:bg-white/10 hover:text-[#41C8F5] disabled:opacity-30";

function QuestionForm({ q, action, eventId }: { q?: Question; action: (fd: FormData) => Promise<void>; eventId: string }) {
  return (
    <form action={action} className="space-y-3 rounded-lg border border-white/10 bg-white/5 p-3">
      {q && <input type="hidden" name="question" value={q.id} />}
      <input type="hidden" name="event" value={eventId} />
      <label className="block"><span className={labelCls}>Question</span>
        <input name="label" required maxLength={120} defaultValue={q?.label ?? ""} placeholder="T-shirt size" className={inputCls + " py-2"} /></label>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className={labelCls}>Answer type</legend>
        <label className="flex items-center gap-2"><input type="radio" name="kind" value="choice" defaultChecked={(q?.kind ?? "choice") === "choice"} className="h-5 w-5" /> Pick list</label>
        <label className="flex items-center gap-2"><input type="radio" name="kind" value="text" defaultChecked={q?.kind === "text"} className="h-5 w-5" /> Typed answer</label>
      </fieldset>
      <label className="block"><span className={labelCls}>Choices for a pick list, one per line</span>
        <textarea name="choices" rows={4} defaultValue={q?.choices.join("\n") ?? ""} className={inputCls + " py-2 text-sm"} /></label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="required" defaultChecked={q?.required ?? false} className="mt-0.5 h-5 w-5 shrink-0" />
        <span><span className="font-semibold">Required.</span> <span className="text-gray-300">Crew have to answer it to sign up for this event. Optional questions are asked too, but can be skipped.</span></span>
      </label>
      <div className="flex items-center gap-3">
        <button className={btnCls + " px-4 py-2 text-sm"}>{q ? "Save question" : "Add question"}</button>
        <a href={`/account/admin/events/${eventId}/questions`} className="text-sm text-gray-300 hover:underline">Cancel</a>
      </div>
    </form>
  );
}

const UUID = /^[0-9a-f-]{36}$/;

/** One event's crew questions, with each answer, a count per choice, and who hasn't answered yet. */
export default async function Questions({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sp = await searchParams;
  const s = await db();
  const [ev] = await s<{ title: string }[]>`select title from portal_events where id = ${id}`;
  if (!ev) notFound();
  const qs = await s<Question[]>`select id, label, kind, choices, required, sort, archived_at, event_id from portal_questions where event_id = ${id} order by archived_at nulls first, sort, created_at`;
  // Answers and counts cover the people signed up to work this event, since that's when they're asked.
  const crew = await s<{ id: string; name: string }[]>`select u.id, u.name from portal_users u
    where u.status = 'active' and u.role = 'staff' and (
      exists (select 1 from portal_signups su join portal_shifts sh on sh.id = su.shift_id where sh.event_id = ${id} and su.user_id = u.id and su.status = 'active')
      or exists (select 1 from portal_event_crew c where c.event_id = ${id} and c.user_id = u.id)) order by u.name`;
  const others = await s<{ id: string; title: string; n: number }[]>`select e.id, e.title, count(q.id)::int as n from portal_events e join portal_questions q on q.event_id = e.id and q.archived_at is null
    where e.id <> ${id} group by e.id, e.title, e.starts_on order by e.starts_on desc limit 20`;
  const ans = await s<{ user_id: string; question_id: string; value: string }[]>`select a.user_id, a.question_id, a.value from portal_answers a join portal_users u on u.id = a.user_id where u.status = 'active'`;
  const active = qs.filter((q) => !q.archived_at), removed = qs.filter((q) => q.archived_at);

  const results = (q: Question) => {
    const mine = ans.filter((a) => a.question_id === q.id);
    const by = new Map<string, string>(mine.map((a) => [a.user_id, a.value]));
    const counts = new Map<string, number>();
    if (q.kind === "choice") for (const c of q.choices) counts.set(c, 0);
    for (const c of crew) { const v = by.get(c.id); if (v) counts.set(v, (counts.get(v) ?? 0) + 1); }
    const missing = crew.filter((c) => !by.get(c.id));
    return (
      <div className="space-y-2 text-sm">
        {q.kind === "choice" && (
          <ul className="flex flex-wrap gap-2">
            {[...counts.entries()].map(([v, n]) => (
              <li key={v} className={`rounded-md border px-2 py-1 ${q.choices.includes(v) ? "border-white/15" : "border-amber-400/60"}`}>
                <span className="font-semibold text-white">{v}</span>: {n}{!q.choices.includes(v) && <span className="text-amber-300"> (not on the list now)</span>}
              </li>
            ))}
          </ul>
        )}
        <p className={missing.length ? "text-[#ff8080]" : "text-gray-400"}>
          {missing.length ? `No answer yet (${missing.length}): ${missing.map((m) => m.name).join(", ")}` : crew.length ? `All ${crew.length} people signed up for this event have answered.` : "Nobody has signed up for this event yet. People answer when they sign up."}
        </p>
        <details>
          <summary className="cursor-pointer text-[#41C8F5]">Each person&apos;s answer</summary>
          <table className="mt-2 w-full table-fixed text-sm">
            <tbody>
              {crew.map((c) => (
                <tr key={c.id} className="border-t border-white/10"><td className="w-1/2 py-1 pr-2">{c.name}</td><td className="py-1 text-gray-300">{by.get(c.id) ?? "No answer"}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    );
  };

  return (
    <Shell title="Crew questions" back={{ href: `/account/admin/events/${id}`, label: ev.title }}>
      <Flash sp={sp} />
      <p className="text-sm text-gray-300">These questions are for {ev.title}. Crew answer them when they sign up for this event, and can change answers in Account info. Anyone already signed up when you add a question is asked on their dashboard. If someone answered the same question at another event, their last answer is filled in for them to confirm. Only you and that person see answers.</p>
      {active.map((q, i) => (
        <Card key={q.id} title={q.label}>
          {sp.edit === q.id ? <QuestionForm q={q} action={saveQuestionAction} eventId={id} /> : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-300">
                <span>{q.kind === "choice" ? `Pick list: ${q.choices.join(", ")}` : "Typed answer"} · {q.required ? "Required" : "Optional"}</span>
                <span className="flex">
                  <form action={moveQuestionAction}><input type="hidden" name="question" value={q.id} /><input type="hidden" name="dir" value="up" />
                    <button aria-label={`Move ${q.label} up`} title="Move up" disabled={i === 0} className={iconBtn}><ArrowUp aria-hidden="true" className="h-4 w-4" /></button></form>
                  <form action={moveQuestionAction}><input type="hidden" name="question" value={q.id} /><input type="hidden" name="dir" value="down" />
                    <button aria-label={`Move ${q.label} down`} title="Move down" disabled={i === active.length - 1} className={iconBtn}><ArrowDown aria-hidden="true" className="h-4 w-4" /></button></form>
                  <a href={`/account/admin/events/${id}/questions?edit=${q.id}`} aria-label={`Edit ${q.label}`} title="Edit" className={iconBtn}><Pencil aria-hidden="true" className="h-4 w-4" /></a>
                  <form action={archiveQuestionAction}><input type="hidden" name="question" value={q.id} />
                    <button aria-label={`Remove ${q.label}`} title="Remove (answers are kept)" className={iconBtn + " hover:text-[#ff8080]"}><Trash2 aria-hidden="true" className="h-4 w-4" /></button></form>
                </span>
              </div>
              {results(q)}
            </>
          )}
        </Card>
      ))}
      {active.length === 0 && <Card><p className="text-gray-300">This event doesn&apos;t ask anything yet.</p></Card>}
      {sp.add === "1" ? <QuestionForm action={addQuestionAction} eventId={id} /> : (
        <a href={`/account/admin/events/${id}/questions?add=1`} className={btnCls + " gap-2"}><Plus aria-hidden="true" className="h-4 w-4" /> Add a question</a>
      )}
      {others.length > 0 && (
        <Card title="Copy from another event">
          <form action={copyQuestionsAction} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="event" value={id} />
            <label className="min-w-0 flex-1"><span className={labelCls}>Event</span>
              <select name="from" className={inputCls + " py-2"}>{others.map((o) => <option key={o.id} value={o.id}>{o.title} ({o.n} question{o.n === 1 ? "" : "s"})</option>)}</select>
            </label>
            <button className={btnGhostCls}>Copy questions</button>
          </form>
          <p className="text-sm text-gray-400">Questions this event already asks are skipped.</p>
        </Card>
      )}
      {removed.length > 0 && (
        <details className="rounded-xl border border-white/10 bg-[#1A2129] p-4">
          <summary className="cursor-pointer font-semibold text-[#41C8F5]">Removed questions ({removed.length})</summary>
          <div className="mt-3 space-y-4">
            {removed.map((q) => (
              <div key={q.id} className="space-y-2 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{q.label}</span>
                  <form action={restoreQuestionAction}><input type="hidden" name="question" value={q.id} />
                    <button className={btnGhostCls + " gap-1 px-3 py-1.5 text-sm"}><Undo2 aria-hidden="true" className="h-4 w-4" /> Bring back</button></form>
                </div>
                {results(q)}
              </div>
            ))}
          </div>
        </details>
      )}
    </Shell>
  );
}
