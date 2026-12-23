import { redirect } from "next/navigation";
import { Shell, Card, Field, Flash, btnCls } from "@/lib/portal/ui";
import { pendingMfaUser } from "@/lib/portal/auth";
import { twoStepAction, logoutAction } from "../actions";

export default async function TwoStep({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!(await pendingMfaUser())) redirect("/account");
  const sp = await searchParams;
  return (
    <Shell title="Two-step sign-in">
      <Flash sp={sp} />
      <Card>
        <p>Open your authenticator app and enter the 6-digit code for Altered Combat. You can also use one of your recovery codes.</p>
        <form action={twoStepAction} className="space-y-4">
          <Field label="Code" name="code" required autoComplete="one-time-code" />
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="remember" defaultChecked className="h-5 w-5" />
            <span>Remember this device for 30 days. Leave it unticked on a shared computer.</span>
          </label>
          <button className={btnCls + " w-full"}>Continue</button>
        </form>
        <form action={logoutAction}><button className="text-sm text-gray-400 hover:underline">Cancel and sign out</button></form>
      </Card>
    </Shell>
  );
}
