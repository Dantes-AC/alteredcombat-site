import { Shell, Card, Field, Flash, btnCls, NotReady } from "@/lib/portal/ui";
import { db, isPortalConfigured } from "@/lib/portal/db";
import { sha256 } from "@/lib/portal/crypto";
import { acceptInviteAction } from "../actions";

export default async function Invite({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!isPortalConfigured()) return <NotReady />;
  const sp = await searchParams;
  const token = sp.token || "";
  const s = await db();
  const [t] = await s<{ email: string }[]>`select email from portal_tokens where token_hash = ${sha256(token)} and kind = 'invite' and used_at is null and expires_at > now()`;
  if (!t) {
    return (
      <Shell title="Invite">
        <Card tone="alert"><p>This invite link has expired or was already used. Ask Jerry for a new one.</p></Card>
      </Shell>
    );
  }
  return (
    <Shell title="Set up your account">
      <Flash sp={sp} />
      <Card>
        <p>You were invited as <strong>{t.email}</strong>.</p>
        <form action={acceptInviteAction} className="space-y-4">
          <input type="hidden" name="token" value={token} />
          <Field label="Your name" name="name" required autoComplete="name" />
          <Field label="Mobile number (optional)" name="phone" type="tel" autoComplete="tel" />
          <Field label="Password" name="password" type="password" required autoComplete="new-password" hint="At least 15 characters. A short phrase works well." />
          <Field label="Password again" name="password2" type="password" required autoComplete="new-password" />
          <button className={btnCls + " w-full"}>Create my account</button>
        </form>
      </Card>
    </Shell>
  );
}
