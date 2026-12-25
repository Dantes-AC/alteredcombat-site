import type { Metadata } from "next";
import { saira } from "@/lib/fonts";

export const metadata: Metadata = {
  title: "Signed Waivers | Altered Combat",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default function WaiversLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${saira.className} bg-[#0B0F14] px-4 pb-16 pt-28`}>
      <div className="mx-auto w-full max-w-3xl">{children}</div>
    </div>
  );
}
