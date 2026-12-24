import { inputCls, labelCls } from "./ui";
import type { Question } from "./questions";

/** The crew side of the questions: a pick list or a short typed answer for each. */
export function QuestionFields({ questions, answers = {} }: { questions: Question[]; answers?: Record<string, string> }) {
  return (
    <>
      {questions.map((q) => {
        const cur = answers[q.id] ?? "";
        const offList = q.kind === "choice" && cur && !q.choices.includes(cur);
        return (
          <label key={q.id} className="block">
            <span className={labelCls}>{q.label}{q.required ? "" : " (optional)"}</span>
            {q.kind === "choice" ? (
              <>
                <select name={`q_${q.id}`} defaultValue={cur} required={q.required} className={inputCls}>
                  <option value="" disabled={q.required}>{q.required ? "Pick one" : "No answer"}</option>
                  {offList && <option value={cur}>{cur} (not on the list now)</option>}
                  {q.choices.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                {offList && <input type="hidden" name={`q_${q.id}_was`} value={cur} />}
              </>
            ) : (
              <input name={`q_${q.id}`} defaultValue={cur} required={q.required} maxLength={80} className={inputCls} />
            )}
          </label>
        );
      })}
    </>
  );
}
