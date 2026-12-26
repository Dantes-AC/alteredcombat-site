import { cookies } from "next/headers";
import { Shell, Card, Field, Flash, btnCls, btnGhostCls, btnDangerCls, labelCls, inputCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate } from "@/lib/portal/time";
import { showPhone } from "@/lib/portal/phone";
import { crewTitles, titleRights, isBuiltIn, type CrewTitle } from "@/lib/portal/crew-titles";
import {
  cancelInviteAction, approveAction, declineAction, updatePersonAction, signOutPersonAction, resetTwoStepAction,
  addCrewMemberAction, addCrewTitleAction, saveTitleTableAction, deleteCrewTitleAction,
} from "../actions";

type Person = { id: string; name: string; email: string; phone: string; role: string; status: string; title_id: string | null; title: string | null; totp_enabled: boolean; sms_consent: boolean; created_at: Date; via_event: string | null };

function TitleSelect({ titles, value }: { titles: CrewTitle[]; value?: string | null }) {
  const fallback = titles.find((t) => t.name.toLowerCase() === "event host")?.id;
  return (
    <select name="title" defaultValue={value ?? fallback} className={inputCls + " py-2"}>
      {titles.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  );
}

export default async function People({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser("owner");
  const sp = await searchParams;
  const link = (await cookies()).get("ac_invite_link")?.value;
  const s = await db();
  const titles = await crewTitles();
  const rights = new Set((await titleRights()).map((r) => `${r.holder}:${r.takes}`));
  const pending = await s<Person[]>`select u.*, t.name as title, e.title as via_event from portal_users u left join portal_crew_titles t on t.id = u.title_id
    left join portal_events e on e.id = u.signup_event_id where u.status = 'pending' order by u.created_at`;
  const people = await s<Person[]>`select u.*, t.name as title, null as via_event from portal_users u left join portal_crew_titles t on t.id = u.title_id
    where u.status in ('active','inactive') order by u.status, u.name`;
  const invites = await s<{ token_hash: string; email: string; title: string | null; expires_at: Date }[]>`
    select tk.token_hash, tk.email, t.name as title, tk.expires_at from portal_tokens tk left join portal_crew_titles t on t.id = tk.title_id
    where tk.kind = 'invite' and tk.used_at is null and tk.expires_at > now() order by tk.created_at desc`;
  const used = new Map<string, number>();
  for (const p of people) if (p.title_id) used.set(p.title_id, (used.get(p.title_id) ?? 0) + 1);

  return (
    <Shell title="Crew list" back={{ href: "/account/admin", label: "Admin" }}>
      <Flash sp={sp} />
      <p className="text-sm text-gray-300">Everyone on your crew. Active crew see every published event and can sign up for its shifts. Each person&apos;s title sets which shifts they can take.</p>

      <Card title="Add crew member">
        <form action={addCrewMemberAction} className="grid gap-3 sm:grid-cols-3">
          <Field label="Name" name="name" required autoComplete="off" />
          <Field label="Email" name="email" type="email" required autoComplete="off" />
          <label className="block"><span className={labelCls}>Title</span><TitleSelect titles={titles} /></label>
          <p className="text-sm text-gray-400 sm:col-span-3">They get an email with a link to set up their account. The link works once, for 7 days.</p>
          <div className="sm:col-span-3"><button className={btnCls}>Add crew member</button></div>
        </form>
        {link && (
          <div className="space-y-1 border-t border-white/10 pt-3">
            <p className="text-sm">Send this link to the person. It works once, for 7 days.</p>
            <input readOnly className={inputCls + " font-mono text-xs"} value={link} />
          </div>
        )}
      </Card>

      <Card title={`Waiting for approval (${pending.length})`} tone={pending.length ? "alert" : undefined}>
        {pending.length === 0 && <p className="text-gray-400">Nobody waiting.</p>}
        {pending.map((p) => (
          <div key={p.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{p.name}</p>
            <p className="text-sm text-gray-300">{p.email}, {p.phone ? showPhone(p.phone) : "no phone"}, signed up {fmtDate(p.created_at)}</p>
            <p className="text-sm text-gray-400">{`${p.via_event ? `Came from the ${p.via_event} sign-up link. ` : ""}${p.sms_consent ? "Agreed to work texts." : "No work texts."}`}</p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <form action={approveAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="user" value={p.id} />
                <label className="text-sm"><span className={labelCls}>Title</span><TitleSelect titles={titles} /></label>
                <button className={btnGhostCls}>Approve as crew</button>
              </form>
              <form action={declineAction}><input type="hidden" name="user" value={p.id} /><button className={btnDangerCls}>Decline</button></form>
            </div>
          </div>
        ))}
      </Card>

      <Card title={`Crew (${people.filter((p) => p.status === "active").length} active)`}>
        {people.map((p) => (
          <div key={p.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{p.name} <span className="text-sm font-normal text-gray-400">{p.role === "owner" ? "Owner" : p.title ?? "Staff"}{p.status === "inactive" ? ", inactive" : ""}</span></p>
            <p className="text-sm text-gray-300">{p.email}{p.phone ? `, ${showPhone(p.phone)}` : ""}{p.sms_consent ? ", work texts OK" : ", no work texts"}{p.totp_enabled ? ", two-step on" : ""}</p>
            {p.id !== me.id && p.role !== "owner" && (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <form action={updatePersonAction} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="user" value={p.id} />
                  <label className="text-sm"><span className={labelCls}>Title</span><TitleSelect titles={titles} value={p.title_id} /></label>
                  <label className="text-sm"><span className={labelCls}>Status</span>
                    <select name="status" defaultValue={p.status} className={inputCls + " py-2"}>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive (no access)</option>
                    </select>
                  </label>
                  <button className={btnGhostCls}>Save</button>
                </form>
                <form action={signOutPersonAction}><input type="hidden" name="user" value={p.id} /><button className="text-sm text-gray-400 hover:underline">Sign out everywhere</button></form>
                {p.totp_enabled && (
                  <form action={resetTwoStepAction}><input type="hidden" name="user" value={p.id} /><button className="text-sm text-gray-400 hover:underline">Reset two-step sign-in</button></form>
                )}
              </div>
            )}
          </div>
        ))}
      </Card>

      <div id="titles" className="scroll-mt-24">
      <Card title="Crew titles">
        <p className="text-sm text-gray-300">Each person has one title. Tick which shifts each title can take, then tap Save. A new title starts with only its own shifts. Senior Event Host and Event Host are built in.</p>
        <form action={saveTitleTableAction} className="space-y-3">
          <input type="hidden" name="shown" value={titles.map((t) => t.id).join(",")} />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="p-2 text-left align-bottom font-medium text-gray-400">Title</th>
                  <th colSpan={titles.length} className="p-2 text-left font-medium text-gray-400">Can take these shifts</th>
                </tr>
                <tr className="border-b border-white/10">
                  <th />
                  {titles.map((t) => <th key={t.id} scope="col" className="p-2 text-center align-bottom font-medium">{t.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {titles.map((h) => (
                  <tr key={h.id} className="border-b border-white/5">
                    <th scope="row" className="p-2 text-left font-medium">{h.name}<span className="block text-xs font-normal text-gray-400">{used.get(h.id) ?? 0} {(used.get(h.id) ?? 0) === 1 ? "person" : "people"}</span></th>
                    {titles.map((t) => (
                      <td key={t.id} className="p-1 text-center">
                        <label className="inline-flex h-11 w-11 items-center justify-center">
                          <input type="checkbox" name={`r:${h.id}:${t.id}`} defaultChecked={rights.has(`${h.id}:${t.id}`)} aria-label={`${h.name} can take ${t.name} shifts`} className="h-5 w-5 accent-[#41C8F5]" />
                        </label>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className={btnCls}>Save title table</button>
        </form>
        {titles.some((t) => !isBuiltIn(t.name)) && (
          <ul className="divide-y divide-white/10 border-t border-white/10">
            {titles.filter((t) => !isBuiltIn(t.name)).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium">{t.name}</span>
                <form action={deleteCrewTitleAction}><input type="hidden" name="title" value={t.id} /><button className="text-sm text-gray-400 hover:underline">Remove</button></form>
              </li>
            ))}
          </ul>
        )}
        <form action={addCrewTitleAction} className="flex flex-wrap items-end gap-3 border-t border-white/10 pt-3">
          <label className="block"><span className={labelCls}>New title</span><input name="name" maxLength={60} required className={inputCls + " py-2"} /></label>
          <button className={btnGhostCls}>Add title</button>
        </form>
      </Card>
      </div>

      <Card title="Open invites">
        {invites.length === 0 && <p className="text-gray-400">None.</p>}
        {invites.map((i) => (
          <div key={i.token_hash} className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">{i.email}{i.title ? `, ${i.title}` : ""}, works until {fmtDate(i.expires_at)}</p>
            <form action={cancelInviteAction}><input type="hidden" name="token" value={i.token_hash} /><button className="text-sm text-gray-400 hover:underline">Cancel</button></form>
          </div>
        ))}
      </Card>
    </Shell>
  );
}
