import { redirect } from "next/navigation";
import { Shell, Card, Field, Flash, btnCls, NotReady } from "@/lib/portal/ui";
import { db, isPortalConfigured } from "@/lib/portal/db";
import { setupOwnerAction } from "../actions";

export default async function Setup({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  // Works only while no owner exists: on a preview (which Vercel already keeps behind your Vercel sign-in) or with a setup code.
  const preview = process.env.VERCEL_ENV === "preview";
  if (!isPortalConfigured() || (!process.env.SETUP_TOKEN && !preview)) return <NotReady />;
  const s = await db();
  const [owner] = await s`select 1 from portal_users where role = 'owner'`;
  if (owner) redirect("/account/login");
  const sp = await searchParams;
  return (
    <Shell title="Set up the owner account">
      <Flash sp={sp} />
      <Card>
        <p>This page works once, to create the owner account. After that it closes for good.</p>
        <form action={setupOwnerAction} className="space-y-4">
          {process.env.SETUP_TOKEN && <Field label="Setup code" name="setup" type="password" required autoComplete="off" />}
          {!process.env.OWNER_EMAIL && <Field label="Your email" name="email" type="email" required autoComplete="email" />}
          <Field label="Your name" name="name" required autoComplete="name" />
          <Field label="Password" name="password" type="password" required autoComplete="new-password" hint="At least 15 characters." />
          <Field label="Password again" name="password2" type="password" required autoComplete="new-password" />
          <button className={btnCls + " w-full"}>Create owner account</button>
        </form>
      </Card>
    </Shell>
  );
}
