import { Trophy } from "lucide-react";

import LoadingRegion from "@/components/skeletons/LoadingRegion";
import RankingSkeleton from "@/components/skeletons/RankingSkeleton";

export default function OverallRankingLoading() {
  return (
    <LoadingRegion>
      <RankingSkeleton icon={<Trophy />} title="Salón de la Taza" />
    </LoadingRegion>
  );
}
