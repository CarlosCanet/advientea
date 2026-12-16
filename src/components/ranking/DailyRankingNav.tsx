import { ChevronLeft, ChevronRight, Hourglass } from "lucide-react";
import Link from "next/link";

import BrandText from "@/components/BrandText";
import DailyRankingDayPicker from "@/components/ranking/DailyRankingDayPicker";
import TeaTagIcon from "@/components/ranking/TeaTagIcon";
import { Card } from "@/components/ui/card";
import { HOURS, toHourText } from "@/lib/advientea-rules";
import { type DailyRankingDay } from "@/lib/ranking-days";

interface DailyRankingNavProps {
  dayNumber: number;
  days: ReadonlyArray<DailyRankingDay>;
  relativeLabel: string;
  /** The page of the day shown, with its tea. */
  teaDayHref: string;
}

const STEP_LINK =
  "grid size-11 place-items-center rounded-full outline-none hover:bg-muted focus-visible:focus-ring [&_svg]:size-7";

// The right half of the day pill: the picker is the left one, and the left border is the divider between them.
const TEA_LINK =
  "group relative inline-flex h-11 min-w-11 shrink-0 items-center gap-1 rounded-r-full border border-foreground/45 bg-[color-mix(in_oklab,var(--popover)_45%,white)] pr-3.5 pl-1.5 text-base font-semibold text-foreground outline-none hover:bg-white focus-visible:z-10 focus-visible:bg-white focus-visible:focus-ring";

/** The day of the daily ranking: the nearest ranking already out on each side, a picker for any other, and its tea. */
export default function DailyRankingNav({
  dayNumber,
  days,
  relativeLabel,
  teaDayHref,
}: Readonly<DailyRankingNavProps>) {
  const openDayNumbers = days.filter((day) => day.status === "open").map((day) => day.dayNumber);
  const previous = openDayNumbers
    .filter((open) => open < dayNumber)
    .reduce<null | number>((nearest, open) => (nearest === null || open > nearest ? open : nearest), null);
  const next = openDayNumbers
    .filter((open) => open > dayNumber)
    .reduce<null | number>((nearest, open) => (nearest === null || open < nearest ? open : nearest), null);
  const isNextPending = days.some((day) => day.dayNumber === dayNumber + 1 && day.status === "pending");
  return (
    <Card className="gap-0 p-1.5 shadow-sm ring-0">
      {/* An absent arrow keeps its column, so the day pill stays centred. */}
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-1">
        {previous === null ? (
          <span />
        ) : (
          <Link aria-label={`Ranking del día ${previous}`} className={STEP_LINK} href={`/ranking/day/${previous}`}>
            <ChevronLeft aria-hidden="true" />
          </Link>
        )}
        <div className="flex max-w-full min-w-0 justify-self-center">
          <DailyRankingDayPicker dayNumber={dayNumber} days={days} relativeLabel={relativeLabel} />
          <Link aria-label={`Ver el Té del día ${dayNumber}`} className={TEA_LINK} href={teaDayHref}>
            <TeaTagIcon />
            <BrandText>Té</BrandText>
          </Link>
        </div>
        {next === null ? (
          <span />
        ) : (
          <Link aria-label={`Ranking del día ${next}`} className={STEP_LINK} href={`/ranking/day/${next}`}>
            <ChevronRight aria-hidden="true" />
          </Link>
        )}
      </div>
      {isNextPending && (
        <p className="mx-1.5 mt-1.5 border-t border-muted px-1 pt-2 pb-1 text-center text-sm font-medium text-balance text-muted-foreground">
          <Hourglass aria-hidden="true" className="mr-1.5 inline-block size-4 align-[-0.15em]" />
          El ranking del día {dayNumber + 1} se desvela hoy a las {toHourText(HOURS.TEA)}
        </p>
      )}
    </Card>
  );
}
