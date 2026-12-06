import type { Metadata } from "next";
import type { ReactNode } from "react";
import { baseOpenGraph } from "@/lib/seo";

export const metadata: Metadata = {
  alternates: { canonical: "/privacy-policy" },
  openGraph: { ...baseOpenGraph, url: "/privacy-policy" },
  title: "Privacy Policy | Altered Combat",
  description:
    "Altered Combat Privacy Policy. Learn how we collect, use, and protect your personal information.",
};

export default function PrivacyPolicyLayout({
  children,
}: {
  children: ReactNode;
}) {
  return children;
}
