import { Shell, Card, Flash, btnCls, btnGhostCls, inputCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { createEventAction, importEventAction } from "../../actions";
import EventFields from "../form";

export default async function NewEvent({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireUser("owner");
  const sp = await searchParams;
  return (
    <Shell title="Add an event" back={{ href: "/account/admin/events", label: "Events and shifts" }}>
      <Flash sp={sp} />
      <Card>
        <form action={createEventAction} className="space-y-3">
          <EventFields />
          <button className={btnCls + " w-full sm:w-auto"}>Save as draft</button>
        </form>
      </Card>
      <Card title="Or copy an event from a file">
        <p className="text-sm text-gray-300">Use a file from Download event file on another event. It brings the shifts, titles and pay, roles, questions, and notices, but no people.</p>
        <form action={importEventAction} className="space-y-3">
          <input type="file" name="file" accept=".json,application/json" required className={inputCls + " py-2 text-sm"} />
          <button className={btnGhostCls}>Copy in as a draft</button>
        </form>
      </Card>
    </Shell>
  );
}
