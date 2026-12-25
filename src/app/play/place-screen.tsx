"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Users } from "lucide-react";
import QRCode from "qrcode";
import { MAX_PLAYERS } from "@/lib/line/join";
import { formatPhone } from "@/lib/line/phone";
import type { Place } from "@/lib/line/store";
import { allHere, leaveLine, whereAmI } from "./actions";
import { cardCls, ghostCls, headingCls, linkBtnCls, primaryCls } from "./parts";

const EVERY = 4000;
const count = (n: number) => `${n} ${n === 1 ? "player" : "players"}`;

/** Someone's spot: a group that's still filling up, or the line. It keeps itself up to date while the page is open. */
export default function PlaceScreen({ first, waiverIds, eventCode, onLeft, onLend }: {
  first: Place; waiverIds: string[]; eventCode: string; onLeft: () => void; onLend: (code: string, host: string) => void;
}) {
  const [place, setPlace] = useState(first);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [failed, setFailed] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { status, group, slots } = place;

  useEffect(() => {
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [status]);

  useEffect(() => {
    if (status === "done" || busy) return;
    let stop = false;
    const look = async () => {
      if (document.hidden) return;
      const now = await whereAmI(waiverIds, eventCode).catch(() => null);
      if (!stop && now) setPlace(now);
    };
    void look();
    const timer = setInterval(look, EVERY);
    return () => { stop = true; clearInterval(timer); };
  }, [status, busy, waiverIds, eventCode]);

  async function press(work: () => Promise<void>) {
    setBusy(true);
    setFailed(false);
    await work().catch(() => setFailed(true));
    setBusy(false);
  }
  const goIn = () => press(async () => {
    const now = await allHere(waiverIds, eventCode);
    if (now) setPlace(now);
  });
  const goOut = () => press(async () => {
    await leaveLine(waiverIds, eventCode);
    onLeft();
  });

  const members = group && (
    <section className={cardCls}>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
        <Users aria-hidden className="h-5 w-5 text-[#41C8F5]" /> {status === "gathering" ? `${group.players} of ${MAX_PLAYERS} players` : `Your group: ${count(group.players)}`}
      </h2>
      <ul aria-live="polite" className="mt-2 divide-y divide-white/10">
        {group.members.map((m, i) => (
          <li key={i} className="flex justify-between gap-3 py-2 text-[#ECECEC]">
            <span className="min-w-0 break-words">{m.name}{m.you && " (you)"}</span><span className="shrink-0 text-gray-300">{count(m.players)}</span>
          </li>
        ))}
      </ul>
    </section>
  );

  const out = status !== "done" && (
    <div>
      {sure ? (
        <div className={cardCls}>
          <p className="text-[#ECECEC]">
            {status === "gathering" ? <>Leave this group?</> : <>Leave the line? You&apos;ll lose your spot.</>}
            {group && group.members.length > 1 && <> Only your {place.players === 1 ? "spot goes" : `${place.players} spots go`}. Everyone else stays together.</>}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" className={`${ghostCls} px-3`} disabled={busy} onClick={goOut}>Leave</button>
            <button type="button" className={`${ghostCls} px-3`} disabled={busy} onClick={() => setSure(false)}>Stay</button>
          </div>
        </div>
      ) : (
        <button type="button" className={linkBtnCls} onClick={() => setSure(true)}>{status === "gathering" ? "Leave the group" : "Leave the line"}</button>
      )}
      {failed && <p role="alert" className="mt-2 text-sm text-[#FF8A8A]">That didn&apos;t go through. Check your connection and try again.</p>}
    </div>
  );

  if (status === "gathering" && group)
    return (
      <div className="space-y-4">
        <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{group.youHost ? "Your group" : `You're in ${firstOnly(group.host)}'s group.`}</h1>
        {group.youHost ? (
          <>
            <ShareGroup code={group.code} eventCode={eventCode} />
            {members}
            <button type="button" className={linkBtnCls} onClick={() => onLend(group.code, group.host)}>Friend without a phone? Add them on this one</button>
            <div>
              <button type="button" className={primaryCls} disabled={busy} onClick={goIn}>We&apos;re all here</button>
              <p className="mt-2 text-[#ECECEC]">
                You&apos;re not in line yet. This puts {group.players === 1 ? "you in line" : `all ${group.players} players in line together`}, and nobody can be added after that.
              </p>
            </div>
          </>
        ) : (
          <>
            <p className="text-[#ECECEC]">You&apos;re not in line yet. {group.host} taps &quot;We&apos;re all here&quot; once everyone&apos;s on the list, and then you all go in line together.</p>
            {members}
          </>
        )}
        {out}
      </div>
    );

  if (status === "done")
    return (
      <>
        <h1 ref={headingRef} tabIndex={-1} className={headingCls}>Thanks for playing!</h1>
        <button type="button" className={`mt-6 ${primaryCls}`} onClick={onLeft}>Play again</button>
      </>
    );

  const up = status === "called";
  return (
    <div className="space-y-4">
      <h1 ref={headingRef} tabIndex={-1} className={headingCls}>{up ? "You're up!" : group ? "Your group is in line." : "You're in line."}</h1>
      <section role="status" className={`rounded-xl border bg-[#1A2129] p-4 ${up ? "border-green-400/60" : slots?.gamesBefore === 0 ? "border-amber-400/70" : "border-white/15"}`}>
        {up ? (
          <>
            <p className={`${boxCls} text-green-400`}>Ready-Up</p>
            <p className="mt-1 text-lg text-white">Head to the laser tag check-in{group && group.members.length > 1 ? " together" : ""}.</p>
          </>
        ) : slots && (
          <>
            {slots.gamesBefore === 0 && <p className={`${boxCls} text-amber-400`}>On-Deck</p>}
            <p className="mt-1 text-lg text-white">
              {slots.gamesBefore === 0 ? "You're in the next game. Stay close." : slots.gamesBefore === 1 ? "One game goes before yours." : `${slots.gamesBefore} games go before yours.`}
            </p>
            <p className="mt-1 text-[#ECECEC]">{group ? "Your group has" : "You have"} {slots.from === slots.to ? `slot ${slots.from}` : `slots ${slots.from} to ${slots.to}`} of {MAX_PLAYERS}.</p>
          </>
        )}
      </section>
      {!up && (
        <p className="text-lg text-[#ECECEC]">
          {place.texts ? `We'll text ${formatPhone(place.mobile)} when it's your turn.` : "You won't get texts, so watch the board at our booth for your name."}
        </p>
      )}
      {members}
      {out}
    </div>
  );
}

/** "Sam P." reads badly with 's on the end, so it's "Sam's group". */
export const firstOnly = (name: string) => name.replace(/ \S\.$/, "");

const boxCls = "font-[family-name:var(--font-teko)] text-3xl font-semibold leading-none";

/** The group's link, as a QR code to hold up and a button to text it. The link holds the group's code and nothing about anyone. */
function ShareGroup({ code, eventCode }: { code: string; eventCode: string }) {
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const url = `${window.location.origin}/play?e=${encodeURIComponent(eventCode)}&g=${encodeURIComponent(code)}`;
  const qr = useMemo(() => {
    const { data, size } = QRCode.create(url, { errorCorrectionLevel: "M" }).modules;
    let path = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) path += `M${x} ${y}h1v1h-1z`;
    return { path, size };
  }, [url]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }
  return (
    <section className={`${cardCls} text-center`}>
      <p className="text-lg text-white">Friends scan this to sign and join you.</p>
      <svg role="img" aria-label="QR code for your group's link" viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges" className="mx-auto mt-3 w-full max-w-60 rounded-lg bg-white">
        <path d={qr.path} fill="#0B0F14" />
      </svg>
      <button type="button" className={`mt-4 gap-2 ${ghostCls}`} onClick={copy}>
        {copied === "copied" ? <Check aria-hidden className="h-5 w-5" /> : <Copy aria-hidden className="h-5 w-5" />} {copied === "copied" ? "Link copied" : "Copy link"}
      </button>
      <p role="status" className="sr-only">{copied === "copied" ? "Link copied." : ""}</p>
      {copied === "failed" && <p className="mt-2 break-all text-sm text-[#ECECEC]">Your phone wouldn&apos;t copy it. Here&apos;s the link: {url}</p>}
    </section>
  );
}
