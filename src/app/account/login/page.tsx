import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell, Card, Field, Flash, NotReady } from "@/lib/portal/ui";
import { isPortalConfigured } from "@/lib/portal/db";
import SplashButton from "@/lib/portal/splash-button";
import { currentUser } from "@/lib/portal/auth";
import { loginAction } from "../actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!isPortalConfigured()) return <NotReady />;
  // The database wakes only when someone taps Sign in (or already has a session cookie).
  if (await currentUser()) redirect("/account");
  const sp = await searchParams;
  return (
    <Shell title="Staff sign-in">
      <Flash sp={sp} />
      <Card>
        <form action={loginAction} className="space-y-4">
          <Field label="Email" name="email" type="email" required autoComplete="username" />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          <SplashButton label="Sign in" />
        </form>
        <div className="flex flex-wrap justify-between gap-2 pt-2 text-sm">
          <Link href="/account/forgot" className="text-[#41C8F5] hover:underline">Forgot your password?</Link>
          <Link href="/account/sign-up" className="text-[#41C8F5] hover:underline">New here? Request an account</Link>
        </div>
      </Card>
    </Shell>
  );
}
