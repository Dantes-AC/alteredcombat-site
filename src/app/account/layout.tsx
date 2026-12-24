import type { Metadata } from "next";
import { saira, brandFontCls } from "@/lib/fonts";

export const metadata: Metadata = {
  title: "Staff Portal | Altered Combat",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${saira.variable} ${brandFontCls}`}>{children}</div>;
}
