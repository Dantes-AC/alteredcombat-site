"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SpotPerson, SpotResult } from "@/app/account/admin/shift-table-actions";

type Opt = { id: string; name: string };
type Props = {
  event: string; shift: string; person: SpotPerson; options: Opt[]; label: string;
  setSpot: (a: { event: string; shift: string; from: string | null; to: string | null }) => Promise<SpotResult>;
  undoSpot: (a: { event: string; shift: string; drop: string | null; restore: string | null }) => Promise<SpotResult>;
};

const NAV_KEYS = new Set(["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/**
 * One spot on a shift. Picking a name with the mouse or a tap saves right away.
 * With the keyboard, arrow keys only move through names; Enter or leaving the box saves.
 */
export function SpotPicker({ event, shift, person, options, label, setSpot, undoSpot }: Props) {
  const router = useRouter();
  const [cur, setCur] = useState<SpotPerson>(person);
  const [value, setValue] = useState(person?.userId ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "saved" | "error" | "pending"; text: string } | null>(null);
  const [undo, setUndo] = useState<{ drop: string | null; restore: string | null } | null>(null);
  const kbd = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follow the page when it reloads with fresh data, unless a pick is in progress here.
  const key = `${person?.signupId ?? ""}|${person?.userId ?? ""}`;
  const [seen, setSeen] = useState(key);
  if (key !== seen && !busy && msg?.kind !== "pending") {
    setSeen(key);
    setCur(person);
    setValue(person?.userId ?? "");
  }
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const all = cur && !options.some((o) => o.id === cur.userId) ? [{ id: cur.userId, name: cur.name }, ...options] : options;

  async function save(to: string) {
    if ((cur?.userId ?? "") === to) { setMsg(null); return; }
    setBusy(true); setMsg(null); setUndo(null);
    const r = await setSpot({ event, shift, from: cur?.signupId ?? null, to: to || null }).catch(() => ({ ok: false, message: "That didn't save. Check your connection.", current: cur }) as SpotResult);
    setBusy(false);
    setCur(r.current);
    setValue(r.current?.userId ?? "");
    if (r.ok) {
      setMsg({ kind: "saved", text: "Saved" });
      setUndo(r.undo ?? null);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { setMsg(null); setUndo(null); }, 8000);
    } else {
      setMsg({ kind: "error", text: `${r.message} ${r.current ? `${r.current.name} is on this spot.` : "This spot is open."}` });
    }
    router.refresh();
  }

  async function takeBack() {
    if (!undo) return;
    if (timer.current) clearTimeout(timer.current);
    setBusy(true);
    const r = await undoSpot({ event, shift, ...undo }).catch(() => ({ ok: false, message: "Undo didn't work. Check your connection.", current: cur }) as SpotResult);
    setBusy(false); setUndo(null);
    setCur(r.current); setValue(r.current?.userId ?? "");
    setMsg(r.ok ? { kind: "saved", text: "Undone" } : { kind: "error", text: r.message });
    if (r.ok) timer.current = setTimeout(() => setMsg(null), 4000);
    router.refresh();
  }

  return (
    <div className="min-w-0">
      <select
        aria-label={label}
        value={value}
        disabled={busy}
        onPointerDown={() => { kbd.current = false; }}
        onKeyDown={(e) => {
          if (NAV_KEYS.has(e.key) || (e.key.length === 1 && e.key !== " ")) kbd.current = true;
          if (e.key === "Enter" && msg?.kind === "pending") { e.preventDefault(); save(value); }
          if (e.key === "Escape" && msg?.kind === "pending") { setValue(cur?.userId ?? ""); setMsg(null); }
        }}
        onBlur={() => { if (msg?.kind === "pending") save(value); }}
        onChange={(e) => {
          setValue(e.target.value);
          if (kbd.current) setMsg({ kind: "pending", text: "Press Enter to save" });
          else save(e.target.value);
        }}
        className={`w-full rounded-md border bg-[#0B0F14] py-1.5 pl-2 pr-6 text-[13px] sm:text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#41C8F5] disabled:opacity-60 ${
          msg?.kind === "pending" ? "border-amber-400" : cur ? "border-white/15" : "border-[#41C8F5]/50"
        }`}
      >
        <option value="">{cur ? "Nobody (open the spot)" : "Add someone"}</option>
        {all.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <div aria-live="polite" className="min-h-0 text-xs">
        {busy && <span className="text-gray-400">Saving…</span>}
        {!busy && msg?.kind === "pending" && <span className="text-amber-300">Not saved yet. {msg.text}.</span>}
        {!busy && msg?.kind === "saved" && (
          <span className="text-[#41C8F5]">
            {msg.text}
            {undo && <> · <button type="button" onClick={takeBack} className="underline">Undo</button></>}
          </span>
        )}
        {!busy && msg?.kind === "error" && <span className="text-[#ff8080]">{msg.text}</span>}
      </div>
    </div>
  );
}
