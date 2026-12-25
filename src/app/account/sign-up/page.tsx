import { QuestionFields } from "@/lib/portal/question-fields";
import { eventQuestions } from "@/lib/portal/questions";
import Link from "next/link";
import { Shell, Card, Field, Flash, NotReady, PhoneField } from "@/lib/portal/ui";
import { isPortalConfigured, db } from "@/lib/portal/db";
import { createChallenge } from "@/lib/portal/pow";
import { signUpAction } from "../actions";
import PowField from "./pow-field";

export default async function SignUp({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (!isPortalConfigured()) return <NotReady />;
  const s = await db(); // loads the signing key used by the puzzle
  const sp = await searchParams;
  const code = typeof sp.event === "string" ? sp.event.slice(0, 40) : "";
  const [ev] = code
    ? await s<{ id: string; title: string }[]>`select id, title from portal_events where signup_code = ${code}
        and published_at is not null and ends_on >= (now() at time zone 'America/Phoenix')::date`
    : [];
  return (
    <Shell title="Request a staff account">
      <Flash sp={sp} />
      {!sp.ok && (
        <Card>
          {ev && <p className="text-sm text-[#41C8F5]">Signing up to crew {ev.title}.</p>}
          <p className="text-sm text-gray-300">Already invited? Use the link in your invite email instead.</p>
          <form action={signUpAction} className="space-y-4">
            <Field label="Your name" name="name" required autoComplete="name" />
            <Field label="Email" name="email" type="email" required autoComplete="email" />
            <PhoneField warnIfOff />
            <QuestionFields questions={await eventQuestions(ev?.id)} />
            {ev && <input type="hidden" name="event" value={code} />}
            <Field label="Password" name="password" type="password" required autoComplete="new-password"
              hint="At least 15 characters. A short phrase works well, like three or four words." />
            {/* Hidden trap field: people never see it, bots fill it in. */}
            <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
              <label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
            </div>
            <PowField challenge={createChallenge()} />
          </form>
          <p className="text-sm text-gray-400">New accounts can&apos;t see anything until they&apos;re approved.</p>
        </Card>
      )}
      <p className="text-sm"><Link href="/account/login" className="text-[#41C8F5] hover:underline">Back to sign-in</Link></p>
    </Shell>
  );
}
