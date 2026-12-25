"use client";

import { SAY } from "@/lib/waiver/screens";
import { formatDob, type Errors, type Kid } from "@/lib/waiver/waiver";
import { AGREE_TEXT, GUARDIAN_TEXT, WAIVER_TEXT, WAIVER_VERSION, versionLine } from "@/lib/waiver/wording";
import { cardCls, CheckRow, linkBtnCls, TextField } from "./parts";

/** The pieces the full waiver and the "someone missing" version both show, so the two can't drift apart. */

export function AgeBanner() {
  return (
    <p className="mt-5 rounded-lg border-2 border-[#FF6B6B] bg-[#D62828]/15 px-3 py-2 text-white">
      <strong className="block text-lg">{SAY.minAge}</strong>
      {SAY.noExceptions}
    </p>
  );
}

export function KidCard({ kid: k, title, errors, onChange, onRemove }: {
  kid: Kid; title: string; errors: Errors; onChange: (change: Partial<Kid>) => void; onRemove?: () => void;
}) {
  return (
    <fieldset className={`${cardCls} space-y-4`}>
      <legend className="sr-only">{title}</legend>
      <div className="flex items-center justify-between">
        <p aria-hidden className="font-semibold text-white">{title}</p>
        {onRemove && <button type="button" className={linkBtnCls} onClick={onRemove}>Take off</button>}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <TextField id={`kid-${k.id}-first`} label={SAY.first} autoComplete="off" maxLength={40} value={k.first}
          onChange={(v) => onChange({ first: v })} error={errors[`kid-${k.id}-first`]} />
        <TextField id={`kid-${k.id}-last`} label={SAY.last} autoComplete="off" maxLength={40} value={k.last}
          onChange={(v) => onChange({ last: v })} error={errors[`kid-${k.id}-last`]} />
      </div>
      <TextField id={`kid-${k.id}-dob`} label={SAY.dob} inputMode="numeric" autoComplete="off" placeholder="MM/DD/YYYY"
        value={k.dob} onChange={(v) => onChange({ dob: formatDob(v) })} error={errors[`kid-${k.id}-dob`]} />
    </fieldset>
  );
}

/** The full waiver with its version in small print, and the boxes that have to be checked. */
export function WaiverAndBoxes({ withKids, agreed, guardian, errors, onAgree, onGuardian }: {
  withKids: boolean; agreed: boolean; guardian: boolean; errors: Errors; onAgree: (v: boolean) => void; onGuardian: (v: boolean) => void;
}) {
  return (
    <>
      <section aria-label="Participant Waiver" className="space-y-3 rounded-xl border border-white/25 bg-[#1A2129] p-4 text-base leading-relaxed text-gray-100">
        {WAIVER_TEXT.map(({ kind, text }, i) =>
          kind === "h2" ? <h2 key={i} className="text-xl font-bold text-white">{text}</h2>
          : kind === "h3" ? <h3 key={i} className="pt-2 text-lg font-bold text-white">{text}</h3>
          : <p key={i}>{text.split("**").map((part, j) => (j % 2 ? <strong key={j} className="font-bold text-white">{part}</strong> : part))}</p>)}
        <p className="border-t border-white/15 pt-2 text-xs text-gray-300">{versionLine(WAIVER_VERSION)}</p>
      </section>
      <CheckRow id="agree" checked={agreed} onChange={onAgree} error={errors["agree"]}>
        {AGREE_TEXT}
      </CheckRow>
      {withKids && (
        <CheckRow id="guardian" checked={guardian} onChange={onGuardian} error={errors["guardian"]}>
          {GUARDIAN_TEXT}
        </CheckRow>
      )}
    </>
  );
}
