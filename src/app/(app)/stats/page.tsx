import { Suspense } from "react";
import { PnlStatsView } from "@/components/pnl-stats-view";
import { PageHeader, PageSkeleton } from "@/components/ui";
import { getPnlStats } from "@/lib/data";

export const metadata = { title: "Thống kê" };

export default function StatsPage() {
  return (
    <>
      <PageHeader title="Thống kê lãi/lỗ" subtitle="Lời cao nhất, lỗ sâu nhất mỗi phiên, gộp theo tháng và năm" />
      <Suspense fallback={<PageSkeleton />}>
        <Stats />
      </Suspense>
    </>
  );
}

async function Stats() {
  return <PnlStatsView {...await getPnlStats()} />;
}
