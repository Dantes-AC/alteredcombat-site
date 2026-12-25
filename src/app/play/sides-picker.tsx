"use client";

import { overflow, type Ask } from "@/lib/line/teams";
import { ErrorText, labelCls } from "./parts";

/** "Same team, or against each other?" One person answers for the whole party. It says up front when they won't all fit on one team. */
export default function SidesPicker({ players, size, value, onChange, error }: { players: number; /** How many are in a game. */ size: number; value: Ask | null; onChange: (sides: Ask) => void; error?: string }) {
  const over = overflow(players, size);
  const half = Math.ceil(size / 2);
  return (
    <fieldset aria-describedby="sides-error sides-help">
      <legend className={labelCls}>Same team, or against each other?</legend>
      <div className="grid grid-cols-2 gap-2">
        {([["same", "Same team"], ["against", "Against each other"]] as const).map(([ask, says], i) => (
          <label key={ask} className="flex min-h-14 cursor-pointer items-center justify-center rounded-lg border-2 border-white/20 bg-[#0B0F14] px-2 text-center font-semibold leading-tight text-white has-[:checked]:border-[#41C8F5] has-[:checked]:bg-[#41C8F5]/15 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white">
            <input type="radio" id={i === 0 ? "sides" : undefined} name="sides" value={ask} checked={value === ask} onChange={() => onChange(ask)} className="sr-only" />
            {says}
          </label>
        ))}
      </div>
      <ErrorText id="sides-error">{error}</ErrorText>
      <p id="sides-help" role="status" className="mt-2 text-sm text-gray-300">
        {value === "same" && over > 0 ? `A team holds ${half} players, so ${over} of your ${players} will be on the other team.`
          : value === "against" ? `That's ${Math.ceil(players / 2)} against ${Math.floor(players / 2)}.${players > 2 ? " The teams get picked for you." : ""}`
          : value === "same" ? "We'll keep you together unless the open slots don't allow it."
          : "Games are red against blue."}
      </p>
    </fieldset>
  );
}
