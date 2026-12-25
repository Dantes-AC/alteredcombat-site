import { inputCls, labelCls } from "./ui";
import type { Question } from "./questions";

/** The crew side of the questions: a pick list or a short typed answer for each. */
export function QuestionFields({ questions, answers = {}, suggested = {} }: { questions: Question[]; answers?: Record<string, string>; suggested?: Record<string, string> }) {
  const events = new Set(questions.map((q) => q.event_id));
  return (
    <>
      {questions.map((q, i) => {
        const cur = answers[q.id] ?? suggested[q.id] ?? "";
        const fromBefore = !answers[q.id] && Boolean(suggested[q.id]);
        const heading = events.size > 1 && q.event_title && (i === 0 || questions[i - 1].event_id !== q.event_id);
        const offList = q.kind === "choice" && cur && !q.choices.includes(cur);
        return (
          <div key={q.id}>
          {heading && <p className="mb-2 mt-1 text-sm font-semibold text-[#41C8F5]">{q.event_title}</p>}
          <label className="block">
            <span className={labelCls}>{q.label}{q.required ? "" : " (optional)"}</span>
            {fromBefore && <span className="mb-1 block text-xs text-gray-400">Filled in from your last answer. Change it if it&apos;s different now.</span>}
            {q.kind === "choice" ? (
              <>
                <select name={`q_${q.id}`} defaultValue={cur} required={q.required} className={inputCls}>
                  <option value="" disabled={q.required}>{q.required ? "Pick one" : "No answer"}</option>
                  {offList && <option value={cur}>{cur} (not on the list now)</option>}
                  {q.choices.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </>
            ) : (
              <input name={`q_${q.id}`} defaultValue={cur} required={q.required} maxLength={80} className={inputCls} />
            )}
          </label>
          </div>
        );
      })}
    </>
  );
}
