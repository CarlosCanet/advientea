import DayLayoutSkeleton from "@/components/skeletons/DayLayoutSkeleton";
import LoadingRegion from "@/components/skeletons/LoadingRegion";

export default function TeaDayLoading() {
  return (
    <LoadingRegion>
      <DayLayoutSkeleton />
    </LoadingRegion>
  );
}
