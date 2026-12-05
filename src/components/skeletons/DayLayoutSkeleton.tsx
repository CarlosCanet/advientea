import { cn } from "cn";

import DayLayout, { toDayTabs } from "@/components/day/DayLayout";
import { DayTabsProvider } from "@/components/day/DayTabs";
import TinLabel from "@/components/day/TinLabel";
import { Skeleton } from "@/components/ui/skeleton";

// One block colour per surface, each dark or light enough to show on it.
const ON_BRAND = "bg-brand-foreground/15";
const ON_DARK = "bg-popover/15";
const ON_LABEL = "bg-label-line/35";

function DayTitleSkeleton() {
  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <Skeleton className={cn("h-15 w-40 sm:h-18 sm:w-48", ON_BRAND)} />
      <Skeleton className={cn("h-5 w-44 sm:h-6", ON_BRAND)} />
    </div>
  );
}

function TeaLabelSkeleton() {
  return (
    <TinLabel className="lg:flex-1">
      <Skeleton className={cn("h-8 w-36 sm:h-9", ON_LABEL)} />
      <Skeleton className={cn("h-5 w-24", ON_LABEL)} />
      <Skeleton className={cn("h-5 w-40", ON_LABEL)} />
    </TinLabel>
  );
}

function FieldSkeleton({ className, field = "h-11 rounded-full" }: Readonly<{ className?: string; field?: string }>) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Skeleton className={cn("h-4 w-28", ON_LABEL)} />
      <Skeleton className={cn("w-full", field, ON_LABEL)} />
    </div>
  );
}

function TeaLabelFieldsSkeleton() {
  return (
    <TinLabel className="w-full">
      <div className="grid w-full gap-4 md:grid-cols-2">
        <FieldSkeleton field="h-11 rounded-2xl" />
        <FieldSkeleton />
        <FieldSkeleton className="md:col-span-2" field="h-16 rounded-2xl" />
        <FieldSkeleton className="md:col-span-2" />
        <FieldSkeleton />
        <FieldSkeleton />
      </div>
    </TinLabel>
  );
}

/** The dark InformaTé surface keeps its own colours, so the switch to the real section does not flash. */
function InformaTeSkeleton({ isForm }: Readonly<{ isForm: boolean }>) {
  return (
    <div className="flex flex-col gap-5 rounded-3xl bg-foreground p-5 shadow-lg sm:p-6">
      <Skeleton className={cn("h-9 w-40", ON_DARK)} />
      <Skeleton className={cn("h-5 w-36", ON_DARK)} />
      {isForm ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className={cn("h-19 rounded-2xl", ON_DARK)} />
            <Skeleton className={cn("h-19 rounded-2xl", ON_DARK)} />
          </div>
          {Array.from({ length: 3 }, (_, index) => (
            <div className="flex flex-col gap-2" key={index}>
              <Skeleton className={cn("h-4 w-24", ON_DARK)} />
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className={cn("h-11 rounded-full", ON_DARK)} />
                <Skeleton className={cn("h-11 rounded-full", ON_DARK)} />
              </div>
            </div>
          ))}
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className={cn("h-4 w-12", ON_DARK)} />
              <Skeleton className={cn("h-12 w-24", ON_DARK)} />
              <Skeleton className={cn("h-4 w-14", ON_DARK)} />
              <Skeleton className={cn("h-12 w-20", ON_DARK)} />
            </div>
            <Skeleton className={cn("size-36 shrink-0 rounded-full", ON_DARK)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton className={cn("h-8 w-26 rounded-full", ON_DARK)} />
            <Skeleton className={cn("h-8 w-26 rounded-full", ON_DARK)} />
            <Skeleton className={cn("h-8 w-44 rounded-full", ON_DARK)} />
          </div>
          <Skeleton className={cn("h-9 w-full rounded-full", ON_DARK)} />
        </>
      )}
    </div>
  );
}

function StorySkeleton({ isForm }: Readonly<{ isForm: boolean }>) {
  return (
    <div className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-sm sm:p-6">
      <Skeleton className="h-8 w-36" />
      <div className="flex flex-col divide-y divide-foreground/15">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0" key={index}>
            <Skeleton className="h-5 w-16" />
            {isForm ? (
              <Skeleton className="h-24 w-full rounded-2xl" />
            ) : (
              <>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function ButtonsSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-9 w-full rounded-full" />
      <Skeleton className="h-9 w-full rounded-full" />
      <Skeleton className="h-9 w-full rounded-full" />
    </div>
  );
}

/** The day's side card: a brand band over a light card, the game on the day page and the progress on the form. */
function SideCardSkeleton({ isForm }: Readonly<{ isForm: boolean }>) {
  return (
    <div className="w-full overflow-hidden rounded-3xl bg-card shadow-sm">
      <div className="bg-brand px-5 py-3 sm:px-6">
        <Skeleton className={cn("h-9 w-40", ON_BRAND)} />
      </div>
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        {isForm ? (
          <>
            <Skeleton className="h-6 w-full" />
            {Array.from({ length: 6 }, (_, index) => (
              <div className="flex items-center gap-3" key={index}>
                <Skeleton className="size-7 shrink-0 rounded-full" />
                <Skeleton className="h-5 flex-1" />
              </div>
            ))}
            <div className="hidden lg:block">
              <ButtonsSkeleton />
            </div>
          </>
        ) : (
          <>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-full rounded-full" />
            <Skeleton className="h-9 w-full rounded-full" />
            <Skeleton className="mx-auto h-4 w-4/5" />
            <Skeleton className="h-10 w-full rounded-full" />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * The day page's skeleton, or the tea form's with `isForm`, laid out by the same `DayLayout` and with the same phone
 * tabs, so the columns, widths and the tab bar are those of the page that replaces it.
 */
export default function DayLayoutSkeleton({ isForm = false }: Readonly<{ isForm?: boolean }>) {
  return (
    <DayTabsProvider defaultTab="informate" tabs={toDayTabs(true, isForm ? "progress" : "guess")}>
      <DayLayout
        isBandStacked={isForm}
        label={isForm ? <TeaLabelFieldsSkeleton /> : <TeaLabelSkeleton />}
        sections={{
          actions: isForm && <ButtonsSkeleton />,
          informate: <InformaTeSkeleton isForm={isForm} />,
          isInformateSticky: !isForm,
          isSideFirstAtLg: isForm,
          side: <SideCardSkeleton isForm={isForm} />,
          sideTab: isForm ? "progress" : "guess",
          story: <StorySkeleton isForm={isForm} />,
        }}
        titleStart={<DayTitleSkeleton />}
      />
    </DayTabsProvider>
  );
}
