import { QuestionFields } from "@/lib/portal/question-fields";
import { questionsForUser, myAnswers, lastAnswers } from "@/lib/portal/questions";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Shell, Card, Field, Flash, btnCls, btnGhostCls, Notice, PhoneField } from "@/lib/portal/ui";
import { currentUser, totpFor } from "@/lib/portal/auth";
import { db } from "@/lib/portal/db";
import { decrypt } from "@/lib/portal/crypto";
import RecoveryCodes from "@/lib/portal/recovery-codes";
import { changePasswordAction, startTotpAction, confirmTotpAction, disableTotpAction, updateProfileAction, newRecoveryCodesAction, sendTestEmailAction, saveMyAnswersAction } from "../actions";

export default async function Security({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await currentUser();
  if (!me) redirect("/account/login");
  const sp = await searchParams;
  const s = await db();
  const qs = me.role === "staff" ? await questionsForUser(me.id) : [];
  const mine = await myAnswers(me.id);
  const before = await lastAnswers(me.id, qs, mine);
  const [row] = await s<{ totp_secret_enc: string | null; codes_left: number }[]>`select totp_secret_enc, cardinality(recovery_codes) as codes_left from portal_users where id = ${me.id}`;

  let qr: string | null = null;
  let secret = "";
  if (!me.totp_enabled && sp.step === "scan" && row.totp_secret_enc) {
    secret = decrypt(row.totp_secret_enc);
    qr = await QRCode.toDataURL(totpFor(me.email, secret).toString(), { margin: 1, width: 220 });
  }
  const codes = sp.step === "codes" ? (await cookies()).get("ac_codes")?.value?.split(",") : undefined;

  if (codes && codes.length) {
    return (
      <Shell title="Save your recovery codes">
        <Card tone="ok">
          <p>Two-step sign-in is on. Each code below works once, if you ever lose your phone. Save them somewhere safe. They won&apos;t show again.</p>
          <RecoveryCodes codes={codes} next={me.role === "owner" ? "/account/admin" : "/account"} />
        </Card>
      </Shell>
    );
  }

  return (
    <Shell title="Your account" back={{ href: "/account", label: "Dashboard" }}>
      <Flash sp={sp} />
      {me.role === "owner" && !me.totp_enabled && (
        <Notice kind="info">The owner account needs two-step sign-in before the admin view opens. Set it up below.</Notice>
      )}


      {me.role === "owner" && (
        <section id="email-test" className="scroll-mt-28">
          <Card title="Site email">
            <p className="text-sm text-gray-300">Sends one test email to your own account address and nobody else.</p>
            <form action={sendTestEmailAction}><button className={btnGhostCls}>Send me a test email</button></form>
          </Card>
        </section>
      )}

      <Card title="Two-step sign-in">
        {me.totp_enabled ? (
          <>
            <p>On. You&apos;ll enter a code from your authenticator app the first time you sign in on each device.</p>
            <p className="text-sm text-gray-400">{row.codes_left} unused recovery code{row.codes_left === 1 ? "" : "s"} left.</p>
            <form action={newRecoveryCodesAction} className="space-y-3 rounded-lg border border-white/10 p-3">
              <p className="text-sm">Lost your recovery codes? Make a new set. The old ones stop working.</p>
              <Field label="Your password" name="current" type="password" required autoComplete="current-password" />
              <Field label="6-digit code from your app" name="code" required autoComplete="one-time-code" />
              <button className={btnGhostCls}>Make new recovery codes</button>
            </form>
            {me.role !== "owner" && (
              <form action={disableTotpAction} className="space-y-3">
                <Field label="Current password to turn it off" name="current" type="password" required autoComplete="current-password" />
                <button className={btnGhostCls}>Turn off two-step sign-in</button>
              </form>
            )}
          </>
        ) : qr ? (
          <>
            <p>1. In Google Authenticator or a similar app, tap <strong>+</strong> and scan this code.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR code for your authenticator app" className="rounded-lg bg-white p-2" width={220} height={220} />
            <p className="text-sm text-gray-400">Can&apos;t scan? Enter this key by hand: <span className="font-mono break-all">{secret}</span></p>
            <form action={confirmTotpAction} className="space-y-3">
              <Field label="2. Enter the 6-digit code it shows" name="code" required autoComplete="one-time-code" />
              <button className={btnCls}>Turn on</button>
            </form>
          </>
        ) : (
          <form action={startTotpAction}>
            <p className="mb-3">Adds a 6-digit code from your phone the first time you sign in on each device. After that, the device is remembered for 30 days.</p>
            <button className={btnCls}>Set up two-step sign-in</button>
          </form>
        )}
      </Card>

      <Card title="Profile">
        <form action={updateProfileAction} className="space-y-3">
          <Field label="Name" name="name" defaultValue={me.name} required autoComplete="name" />
          <PhoneField phone={me.phone} consent={me.sms_consent} />
          <p className="text-sm text-gray-400">Email: {me.email}. Contact Altered Combat to change it.</p>
          <button className={btnGhostCls}>Save profile</button>
        </form>
      </Card>

      {qs.length > 0 && (
        <Card title="Questions for your events">
          <form action={saveMyAnswersAction} className="space-y-3">
            <QuestionFields questions={qs} answers={mine} suggested={before} />
            <p className="text-sm text-gray-400">Only you and Altered Combat see these answers.</p>
            <button className={btnGhostCls}>Save answers</button>
          </form>
        </Card>
      )}

      <Card title="Shift reminders">
        <p className="text-sm text-gray-300">You get an email the day before each shift.</p>
        <fieldset disabled aria-describedby="reminders-soon" className="space-y-3 rounded-lg border border-white/10 bg-white/5 p-3 opacity-60">
          <legend className="px-1 text-sm font-semibold">Choose how and when <span id="reminders-soon" className="ml-1 rounded bg-white/15 px-1.5 py-0.5 text-xs font-normal">Coming soon</span></legend>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="reminder_channel" value="email" defaultChecked className="h-5 w-5" /> Email</label>
            <label className="flex min-h-11 items-center gap-2"><input type="radio" name="reminder_channel" value="text" className="h-5 w-5" /> Text</label>
          </div>
          <label className="block text-sm">Time of day
            <select name="reminder_hour" defaultValue="9" className="mt-1 block min-h-11 rounded-lg border border-white/15 bg-[#0B0F14] px-3">
              {[7, 8, 9, 10, 12, 15, 18, 20].map((h) => <option key={h} value={h}>{h === 12 ? "12:00 PM" : h > 12 ? `${h - 12}:00 PM` : `${h}:00 AM`}</option>)}
            </select>
          </label>
        </fieldset>
      </Card>

      <Card title="Change password">
        <form action={changePasswordAction} className="space-y-3">
          <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
          <Field label="New password" name="password" type="password" required autoComplete="new-password" hint="At least 15 characters, or 8 with two-step sign-in on." />
          <Field label="New password again" name="password2" type="password" required autoComplete="new-password" />
          <button className={btnGhostCls}>Change password</button>
        </form>
      </Card>
    </Shell>
  );
}
