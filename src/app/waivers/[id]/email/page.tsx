import Link from "next/link";
import { notFound } from "next/navigation";
import { emailPreview } from "@/lib/email/template";
import { ownerOnly } from "@/lib/waiver/store/guard";
import { proofEmail, SUBJECT } from "@/lib/waiver/store/mail";
import { getWaivers } from "@/lib/waiver/store/store";
import { emailFileName } from "@/lib/waiver/store/words";
import { cardCls, headingCls } from "../../../play/parts";

const linkCls = "text-[#41C8F5] underline underline-offset-2";

/** Exactly what the player's email says, whether or not it was sent. */
export default async function EmailPage({ params }: { params: Promise<{ id: string }> }) {
  await ownerOnly();
  const [w] = await getWaivers([(await params).id]);
  if (!w) notFound();
  return (
    <>
      <h1 className={headingCls}>The player&apos;s emailed copy</h1>
      <section className={`mt-5 space-y-3 ${cardCls} text-[#ECECEC]`}>
        <p><strong className="text-white">To:</strong> {w.email}</p>
        <p><strong className="text-white">Subject:</strong> {SUBJECT}</p>
        <iframe className="h-[46rem] w-full rounded-lg border-0 bg-white" sandbox="" srcDoc={await emailPreview(proofEmail(w))} title="The email the player gets" />
        <p className="border-t border-white/15 pt-3"><strong className="text-white">Attached:</strong> <a className={linkCls} href={`/waivers/${w.id}/pdf?for=player`} target="_blank">{emailFileName(w)}</a></p>
      </section>
      <p className="mt-5"><Link className={linkCls} href="/waivers">Back to signed waivers</Link></p>
    </>
  );
}
