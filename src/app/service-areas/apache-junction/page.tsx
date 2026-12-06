import { cityConfigs } from "@/lib/city-configs";
import CityPageTemplate from "@/components/city-page-template";
import { baseOpenGraph } from "@/lib/seo";

const config = cityConfigs["apache-junction"];

export const metadata = {
  alternates: { canonical: "/service-areas/apache-junction" },
  openGraph: { ...baseOpenGraph, url: "/service-areas/apache-junction" },
  title: `Mobile Laser Tag & Party Games in ${config.name}, AZ | Altered Combat`,
  description: `${config.name}'s mobile gaming experts. Tactical laser tag, VR, Nerf wars & water wars. Veteran-owned.`,
};

export default function Page() {
  return <CityPageTemplate config={config} />;
}
