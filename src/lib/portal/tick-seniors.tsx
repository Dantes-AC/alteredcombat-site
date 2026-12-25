"use client";

/** Ticks every box in the form whose person has a senior title. */
export function TickSeniors({ formId }: { formId: string }) {
  return (
    <button type="button" className="text-sm text-[#41C8F5] underline"
      onClick={() => document.querySelectorAll<HTMLInputElement>(`#${formId} input[data-senior="1"]`).forEach((b) => { b.checked = true; })}>
      Tick everyone with a senior title
    </button>
  );
}
