"use client";

import { WorldCupView } from "@/components/markets/WorldCupView/WorldCupView";
import type { WorldCupFixtureCluster } from "@/lib/markets/worldCup";
import { useRouter } from "@/i18n/routing";

export default function HomePage() {
  const router = useRouter();

  const goToFixture = (cluster: WorldCupFixtureCluster, sel?: string) => {
    const slug = cluster.eventKey ?? cluster.id;
    if (!slug) return;
    const query = sel ? `?sel=${encodeURIComponent(sel)}` : "";
    router.push(`/world-cup/${encodeURIComponent(slug)}${query}`);
  };

  return (
    <WorldCupView
      onCardClick={goToFixture}
      onOpenOutright={(slug) => {
        if (slug) router.push(`/world-cup/${encodeURIComponent(slug)}`);
      }}
    />
  );
}
