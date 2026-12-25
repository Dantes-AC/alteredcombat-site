import { Shell, Card, Flash, btnGhostCls, btnDangerCls, labelCls, inputCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { fmtDate } from "@/lib/portal/time";
import { showPhone } from "@/lib/portal/phone";
import { cancelInviteAction, approveAction, declineAction, updatePersonAction, signOutPersonAction, resetTwoStepAction } from "../actions";

type Person = { id: string; name: string; email: string; phone: string; role: string; status: string; senior: boolean; totp_enabled: boolean; sms_consent: boolean; created_at: Date; via_event: string | null };

export default async function People({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireUser("owner");
  const sp = await searchParams;
  const s = await db();
  const pending = await s<Person[]>`select u.*, e.title as via_event from portal_users u left join portal_events e on e.id = u.signup_event_id where u.status = 'pending' order by u.created_at`;
  const people = await s<Person[]>`select *, null as via_event from portal_users where status in ('active','inactive') order by status, name`;
  const invites = await s<{ token_hash: string; email: string; senior: boolean; expires_at: Date; event: string | null }[]>`
    select t.token_hash, t.email, t.senior, t.expires_at, e.title as event from portal_tokens t left join portal_events e on e.id = t.event_id
    where t.kind = 'invite' and t.used_at is null and t.expires_at > now() order by t.created_at desc`;

  return (
    <Shell title="Crew list" back={{ href: "/account/admin", label: "Admin" }}>
      <Flash sp={sp} />
      <p className="text-sm text-gray-300">Everyone who has a staff account. To invite people to work an event, open the event, then People and invites.</p>

      <Card title={`Waiting for approval (${pending.length})`} tone={pending.length ? "alert" : undefined}>
        {pending.length === 0 && <p className="text-gray-400">Nobody waiting.</p>}
        {pending.map((p) => (
          <div key={p.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{p.name}</p>
            <p className="text-sm text-gray-300">{p.email}, {p.phone ? showPhone(p.phone) : "no phone"}, signed up {fmtDate(p.created_at)}</p>
            <p className="text-sm text-gray-400">{`${p.via_event ? `Came from the ${p.via_event} sign-up link. ` : ""}${p.sms_consent ? "Agreed to work texts." : "No work texts."}`}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <form action={approveAction} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="user" value={p.id} />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="senior" className="h-5 w-5" /> Senior</label>
                <button className={btnGhostCls}>{p.via_event ? `Approve, and add to ${p.via_event}` : "Approve as staff"}</button>
              </form>
              <form action={declineAction}><input type="hidden" name="user" value={p.id} /><button className={btnDangerCls}>Decline</button></form>
            </div>
          </div>
        ))}
      </Card>

      <Card title={`Crew (${people.filter((p) => p.status === "active").length} active)`}>
        {people.map((p) => (
          <div key={p.id} className="rounded-lg border border-white/10 p-3">
            <p className="font-semibold">{p.name} <span className="text-sm font-normal text-gray-400">{p.role === "owner" ? "Owner" : "Staff"}{p.senior ? ", senior" : ""}{p.status === "inactive" ? ", inactive" : ""}</span></p>
            <p className="text-sm text-gray-300">{p.email}{p.phone ? `, ${showPhone(p.phone)}` : ""}{p.sms_consent ? ", work texts OK" : ", no work texts"}{p.totp_enabled ? ", two-step on" : ""}</p>
            {p.id !== me.id && p.role !== "owner" && (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <form action={updatePersonAction} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="user" value={p.id} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="senior" defaultChecked={p.senior} className="h-5 w-5" /> Senior</label>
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

      <Card title="Open invites">
        {invites.length === 0 && <p className="text-gray-400">None.</p>}
        {invites.map((i) => (
          <div key={i.token_hash} className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">{i.email}{i.senior ? " (senior)" : ""}{i.event ? `, for ${i.event}` : ""}, works until {fmtDate(i.expires_at)}</p>
            <form action={cancelInviteAction}><input type="hidden" name="token" value={i.token_hash} /><button className="text-sm text-gray-400 hover:underline">Cancel</button></form>
          </div>
        ))}
      </Card>
    </Shell>
  );
}
