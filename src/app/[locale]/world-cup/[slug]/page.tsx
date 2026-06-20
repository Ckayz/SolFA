import { WorldCupDetailView } from "@/components/markets/WorldCupView/WorldCupDetailView";

export default async function WorldCupFixturePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <WorldCupDetailView slug={decodeURIComponent(slug)} />;
}
