import DayLayoutSkeleton from "@/components/skeletons/DayLayoutSkeleton";
import LoadingRegion from "@/components/skeletons/LoadingRegion";

export default function MyTeaLoading() {
  return (
    <LoadingRegion>
      <DayLayoutSkeleton isForm />
    </LoadingRegion>
  );
}
