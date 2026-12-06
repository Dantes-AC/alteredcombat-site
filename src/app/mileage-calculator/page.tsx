import type { Metadata } from "next";
import MileageCalculatorClient from "./MileageCalculatorClient";
import { baseOpenGraph } from "@/lib/seo";

export const metadata: Metadata = {
  alternates: { canonical: "/mileage-calculator" },
  openGraph: { ...baseOpenGraph, url: "/mileage-calculator" },
  title: "Mileage Calculator | Altered Combat",
  description: "Calculate the travel distance for your Altered Combat event anywhere in Arizona.",
};

export default function MileageCalculatorPage() {
  return <MileageCalculatorClient />;
}
