import { redirect } from "next/navigation";

// Notices now belong to each event: open an event, then Notices.
export default function OldNotices() {
  redirect("/account/admin/events");
}
