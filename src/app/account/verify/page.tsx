import Link from "next/link";
import { Shell, Card, Field, Flash, btnCls } from "@/lib/portal/ui";
import { verifyEmailAction } from "../actions";
import { StripToken } from "@/lib/portal/strip-token";

// Opening the link does nothing on its own (email scanners open links). Confirming takes the
// password chosen at sign-up, so someone who signed up with another person's email can't use it.
export default async function Verify({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const token = sp.token || "";
  return (
    <Shell title="Confirm your email">
      <StripToken />
      <Flash sp={sp} />
      <Card>
        <p>Enter the password you picked when you signed up, then confirm.</p>
        <form action={verifyEmailAction} className="space-y-4">
          <input type="hidden" name="token" value={token} />
          <Field label="Password" name="password" type="password" required autoComplete="current-password" />
          <button className={btnCls + " w-full"}>Confirm my email</button>
        </form>
        <p className="text-sm text-gray-300">Don&apos;t know that password? <Link href="/account/forgot" className="text-[#41C8F5] hover:underline">Reset it</Link>, and that confirms your email too.</p>
      </Card>
    </Shell>
  );
}
