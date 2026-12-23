import { Shell, Card, btnCls } from "@/lib/portal/ui";
import { verifyEmailAction } from "../actions";

// Opening the link does nothing on its own (email scanners open links). The button confirms.
export default async function Verify({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { token = "" } = await searchParams;
  return (
    <Shell title="Confirm your email">
      <Card>
        <p>Tap the button to confirm this email address.</p>
        <form action={verifyEmailAction}>
          <input type="hidden" name="token" value={token} />
          <button className={btnCls + " w-full"}>Confirm my email</button>
        </form>
      </Card>
    </Shell>
  );
}
