import { Award } from "lucide-react";

import LoadingRegion from "@/components/skeletons/LoadingRegion";
import RankingSkeleton from "@/components/skeletons/RankingSkeleton";

export default function DayRankingLoading() {
  return (
    <LoadingRegion>
      <RankingSkeleton icon={<Award />} subtitle="Ranking diario" />
    </LoadingRegion>
  );
}
