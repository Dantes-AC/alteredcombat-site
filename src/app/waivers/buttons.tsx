"use client";

import { useActionState, useState, useTransition } from "react";
import { ACTIVATIONS } from "@/lib/line/activations";
import { MAX_PLAYERS } from "@/lib/line/join";
import { ghostCls, inputCls, labelCls } from "../play/parts";

/** A button that says what it's doing, and asks once more first when it can't be undone. */
export function ActionButton({ action, label, busy, confirm }: { action: () => Promise<void>; label: string; busy: string; confirm?: string }) {
  const [asked, setAsked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  function press() {
    if (confirm && !asked) return setAsked(true);
    setAsked(false);
    setFailed(false);
    start(async () => {
      try {
        await action();
      } catch {
        setFailed(true);
      }
    });
  }
  return (
    <div>
      <button type="button" disabled={pending} onClick={press} className={`${ghostCls} mt-2 sm:w-auto`}>{pending ? busy : asked ? confirm : label}</button>
      {failed && <p role="alert" className="mt-1 text-sm text-[#FF8A8A]">That didn&apos;t work. Try again.</p>}
    </div>
  );
}

export function AddEvent({ action }: { action: (said: string, form: FormData) => Promise<string> }) {
  const [said, submit, pending] = useActionState(action, "");
  return (
    <form action={submit} className="space-y-3">
      <div>
        <label htmlFor="name" className={labelCls}>Name</label>
        <input id="name" name="name" required maxLength={80} autoComplete="off" className={inputCls} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><label htmlFor="from" className={labelCls}>First day</label><input id="from" name="from" type="date" required className={inputCls} /></div>
        <div><label htmlFor="to" className={labelCls}>Last day</label><input id="to" name="to" type="date" className={inputCls} /></div>
      </div>
      <fieldset>
        <legend className={labelCls}>Players at a time</legend>
        <div className="grid grid-cols-3 gap-3">
          {ACTIVATIONS.map(({ kind, name, teams }) => (
            <div key={kind}>
              <label htmlFor={kind} className="mb-1 block text-sm text-gray-300">{name}</label><input id={kind} name={kind} type="number" min={1} max={MAX_PLAYERS} defaultValue={kind === "laser" ? MAX_PLAYERS : undefined} className={inputCls} />
              <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-gray-200"><input type="checkbox" name={`${kind}-teams`} defaultChecked={teams} className="h-5 w-5 shrink-0 accent-[#41C8F5]" /> Two teams</label>
            </div>
          ))}
        </div>
        <p className="mt-1 text-sm text-gray-300">Leave one empty if the event doesn&apos;t have it. Each one gets its own queue. Two teams splits each game into red and blue.</p>
      </fieldset>
      <button disabled={pending} className={`${ghostCls} sm:w-auto`}>{pending ? "Adding" : "Add event"}</button>
      <p role="status" className="text-sm text-[#ECECEC]">{said}</p>
    </form>
  );
}
