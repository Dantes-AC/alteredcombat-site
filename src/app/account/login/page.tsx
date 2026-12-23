import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell, Card, Field, Flash, btnCls, NotReady } from "@/lib/portal/ui";
import { isPortalConfigured, db } from "@/lib/portal/db";
import { currentUser } from "@/lib/portal/auth";
import { loginAction } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!isPortalConfigured()) return <NotReady />;
  // Opening this page wakes the database, so it's ready by the time the password is typed.
  const s = await db();
  await s`select 1`;
  if (await currentUser()) redirect("/account");
  const sp = await searchParams;
  return (
    <Shell title="Staff sign-in">
      <Flash sp={sp} />
      <Card>
        <form action={loginAction} className="space-y-4">
          <Field label="Email" name="email" type="email" required autoComplete="username" />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          <button className={btnCls + " w-full"}>Sign in</button>
        </form>
        <div className="flex flex-wrap justify-between gap-2 pt-2 text-sm">
          <Link href="/account/forgot" className="text-[#41C8F5] hover:underline">Forgot your password?</Link>
          <Link href="/account/sign-up" className="text-[#41C8F5] hover:underline">New here? Request an account</Link>
        </div>
      </Card>
    </Shell>
  );
}
