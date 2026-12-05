import { cn } from "cn";

import PageContainer from "@/components/PageContainer";
import LoadingRegion from "@/components/skeletons/LoadingRegion";
import { Skeleton } from "@/components/ui/skeleton";

const ON_BRAND = "bg-brand-foreground/15";
const CARD = "rounded-3xl bg-card p-4 shadow-sm sm:p-5";
const TILE_WIDTHS = ["sm:w-32", "sm:w-28", "sm:w-36", "sm:w-44"];
const STRIP_DAYS = 14;
const ROW_COUNT = 6;

function EnrolCardSkeleton({ rows }: Readonly<{ rows: number }>) {
  return (
    <div className={cn(CARD, "flex flex-col gap-3")}>
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-9 w-full rounded-full" />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton className="h-14 w-full rounded-2xl" key={index} />
      ))}
      <Skeleton className="h-9 w-full rounded-full" />
    </div>
  );
}

/** The edition's workspace while it renders, laid out as `EditionWorkspace`: header band, calendar card, enrol column. */
export default function EditionLoading() {
  return (
    <LoadingRegion>
      <PageContainer className="flex flex-col gap-4 xl:max-w-shell" width="wide">
        <div className="flex w-full flex-col items-center gap-2 rounded-2xl bg-brand px-14 py-6 shadow-sm sm:px-16">
          <Skeleton className={cn("h-9 w-48 sm:h-10 sm:w-56", ON_BRAND)} />
          <Skeleton className={cn("h-6 w-40", ON_BRAND)} />
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center">
            {TILE_WIDTHS.map((width) => (
              <Skeleton className={cn("h-11 w-full rounded-full sm:h-9", width, ON_BRAND)} key={width} />
            ))}
          </div>
          <div className="flex w-full flex-col gap-3 rounded-xl bg-popover p-3">
            <div className="flex w-full flex-wrap justify-center gap-1 lg:gap-1.5">
              {Array.from({ length: STRIP_DAYS }, (_, index) => (
                <Skeleton className="h-7 max-w-12 min-w-7 flex-1" key={index} />
              ))}
            </div>
            <Skeleton className="mx-auto h-4 w-4/5 max-w-md" />
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
          <div className={cn(CARD, "flex min-w-0 flex-col gap-3")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Skeleton className="h-7 w-28" />
              <Skeleton className="h-5 w-40" />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Skeleton className="h-11 w-64 rounded-full" />
              <Skeleton className="h-9 w-full rounded-full sm:max-w-64 sm:flex-1" />
            </div>
            <div className="flex flex-col gap-2">
              {Array.from({ length: ROW_COUNT }, (_, index) => (
                <div
                  className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 rounded-2xl bg-popover/50 p-2.5 ring-1 ring-foreground/10 sm:p-3 md:grid-cols-[3rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
                  key={index}
                >
                  <Skeleton className="size-12 rounded-xl" />
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                  <div className="col-start-2 flex min-w-0 flex-col gap-1.5 md:col-start-auto">
                    <Skeleton className="h-4 w-4/5" />
                    <Skeleton className="h-5 w-32 rounded-full" />
                  </div>
                  <div className="col-span-2 flex justify-end gap-2 md:col-span-1">
                    <Skeleton className="h-8 w-28 rounded-full" />
                    <Skeleton className="size-8 rounded-full" />
                    <Skeleton className="size-8 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="hidden flex-col gap-4 lg:flex">
            <EnrolCardSkeleton rows={5} />
            <EnrolCardSkeleton rows={1} />
          </div>
        </div>

        {/* The phone's enrol bar, fixed as the real one, with its spacer. */}
        <div className="h-16 lg:hidden" />
        <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-foreground/10 bg-card/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
          <Skeleton className="h-11 flex-1 rounded-full" />
          <Skeleton className="h-11 flex-1 rounded-full" />
        </div>
      </PageContainer>
    </LoadingRegion>
  );
}
