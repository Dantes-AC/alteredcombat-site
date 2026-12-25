import { redirect } from "next/navigation";

// Crew questions now belong to each event: open an event, then Crew questions.
export default function OldQuestions() {
  redirect("/account/admin/events");
}
