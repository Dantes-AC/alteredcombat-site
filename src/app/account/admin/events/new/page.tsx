import { Shell, Card, Flash, btnCls } from "@/lib/portal/ui";
import { requireUser } from "@/lib/portal/auth";
import { createEventAction } from "../../actions";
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
    </Shell>
  );
}
