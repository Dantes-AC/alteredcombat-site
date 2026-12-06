import { cityConfigs } from "@/lib/city-configs";
import CityPageTemplate from "@/components/city-page-template";
import { baseOpenGraph } from "@/lib/seo";

const config = cityConfigs["gilbert"];

export const metadata = {
  alternates: { canonical: "/service-areas/gilbert" },
  openGraph: { ...baseOpenGraph, url: "/service-areas/gilbert" },
  title: `Mobile Laser Tag & Party Games in ${config.name}, AZ | Altered Combat`,
  description: `${config.name}'s mobile gaming experts. Tactical laser tag, VR, Nerf wars & water wars. Veteran-owned.`,
};

export default function Page() {
  return <CityPageTemplate config={config} />;
}
