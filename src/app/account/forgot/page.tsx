import Link from "next/link";
import { Shell, Card, Field, Flash, btnCls } from "@/lib/portal/ui";
import { forgotAction } from "../actions";

export default async function Forgot({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  return (
    <Shell title="Reset your password">
      <Flash sp={sp} />
      <Card>
        <form action={forgotAction} className="space-y-4">
          <Field label="Email" name="email" type="email" required autoComplete="email" />
          <button className={btnCls + " w-full"}>Email me a reset link</button>
        </form>
      </Card>
      <p className="text-sm"><Link href="/account/login" className="text-[#41C8F5] hover:underline">Back to sign-in</Link></p>
    </Shell>
  );
}
