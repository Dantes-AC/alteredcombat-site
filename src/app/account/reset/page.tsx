import { Shell, Card, Field, Flash, btnCls } from "@/lib/portal/ui";
import { resetAction } from "../actions";
import { StripToken } from "@/lib/portal/strip-token";

export default async function Reset({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  return (
    <Shell title="Choose a new password">
      <StripToken />
      <Flash sp={sp} />
      <Card>
        <form action={resetAction} className="space-y-4">
          <input type="hidden" name="token" value={sp.token || ""} />
          <Field label="New password" name="password" type="password" required autoComplete="new-password" hint="At least 15 characters, or 8 if two-step sign-in is on." />
          <Field label="New password again" name="password2" type="password" required autoComplete="new-password" />
          <button className={btnCls + " w-full"}>Save new password</button>
        </form>
      </Card>
    </Shell>
  );
}
