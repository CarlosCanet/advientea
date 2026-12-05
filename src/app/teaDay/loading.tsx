import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import LoadingRegion from "@/components/skeletons/LoadingRegion";
import { Skeleton } from "@/components/ui/skeleton";

// Two weeks of doors: enough to fill a phone's screen, whatever the edition's length.
const DOOR_COUNT = 14;

export default function CalendarLoading() {
  return (
    <LoadingRegion>
      <PageContainer className="flex flex-col items-center gap-3 lg:max-w-wide" width="reading">
        <PageHeader title="Calendario de Advienté" />
        <div className="grid w-full grid-cols-4 gap-2 rounded-2xl bg-card p-2 shadow-sm ring-1 ring-foreground/10 sm:grid-cols-5 sm:gap-3 sm:p-3 lg:grid-cols-7">
          {Array.from({ length: DOOR_COUNT }, (_, index) => (
            <Skeleton className="h-30 rounded-xl bg-foreground/15" key={index} />
          ))}
        </div>
      </PageContainer>
    </LoadingRegion>
  );
}
