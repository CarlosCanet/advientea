import { cn } from "cn";

import PageContainer from "@/components/PageContainer";
import { Skeleton } from "@/components/ui/skeleton";

const ON_BRAND = "bg-brand-foreground/15";
const ON_HONEY = "bg-honey-foreground/15";

// Ordered as the podium stands: second on the left, first in the middle, third on the right.
const PODIUM = [
  { avatar: "size-12", step: "h-14", surface: "bg-card" },
  { avatar: "size-16", step: "h-20", surface: "bg-honey" },
  { avatar: "size-12", step: "h-10", surface: "bg-card" },
];

const ROW_COUNT = 5;

/**
 * The overall and the daily ranking while they render: the header band (the static parts of its title as text, the
 * rest as blocks), the podium and the first rows of the list, with `RankingList`'s sizes.
 */
export default function RankingSkeleton({
  icon,
  subtitle,
  title,
}: Readonly<{ icon: React.ReactNode; subtitle?: string; title?: string }>) {
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      <div className="flex w-full flex-col items-center gap-2 rounded-2xl bg-brand px-14 py-6 text-center text-brand-foreground shadow-sm sm:px-16">
        <span className="[&_svg]:size-7">{icon}</span>
        {title ? (
          <p className="font-display text-3xl text-balance sm:text-4xl">{title}</p>
        ) : (
          <Skeleton className={cn("h-9 w-40 sm:h-10", ON_BRAND)} />
        )}
        {subtitle ? (
          <p className="text-lg font-medium text-balance">{subtitle}</p>
        ) : (
          <Skeleton className={cn("my-0.5 h-6 w-32", ON_BRAND)} />
        )}
      </div>
      <div className="grid grid-cols-3 items-end gap-2 sm:gap-3">
        {PODIUM.map((place, index) => {
          const blockColour = place.surface === "bg-honey" ? ON_HONEY : undefined;
          return (
            <div
              className={cn(
                "flex min-w-0 flex-col items-center gap-1.5 rounded-t-2xl rounded-b-md px-1.5 pt-4 shadow-sm",
                place.surface,
              )}
              key={index}
            >
              <Skeleton className={cn("rounded-full", place.avatar, blockColour)} />
              <Skeleton className={cn("mt-1.5 h-5 w-4/5", blockColour)} />
              <Skeleton className={cn("h-4 w-1/2", blockColour)} />
              <div className={cn("flex items-center", place.step)}>
                <Skeleton className={cn("h-7 w-10", blockColour)} />
              </div>
            </div>
          );
        })}
        {Array.from({ length: ROW_COUNT }, (_, index) => (
          <div
            className={cn(
              "col-span-3 flex items-center gap-3.5 rounded-2xl bg-card px-3.5 py-3 shadow-sm",
              index === 0 && "mt-2",
            )}
            key={index}
          >
            <Skeleton className="h-6 w-9 shrink-0" />
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className="h-5 w-2/5" />
              <Skeleton className="h-4 w-1/4 sm:hidden" />
            </div>
            <Skeleton className="hidden h-5 w-20 shrink-0 sm:block" />
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
