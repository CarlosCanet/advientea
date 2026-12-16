"use client";

import { cn } from "cn";
import { ChevronDown, Hourglass } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { HOURS, toHourText } from "@/lib/advientea-rules";
import { type DailyRankingDay, getPendingDayNumber } from "@/lib/ranking-days";

interface DailyRankingDayPickerProps {
  dayNumber: number;
  days: ReadonlyArray<DailyRankingDay>;
  relativeLabel: string;
}

const CELL = "mx-auto grid h-11 w-full max-w-11 place-items-center rounded-full tabular-nums";

/** The day shown, as a button that opens every day of the edition: a link for each ranking already out. */
export default function DailyRankingDayPicker({
  dayNumber,
  days,
  relativeLabel,
}: Readonly<DailyRankingDayPickerProps>) {
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const pendingDayNumber = getPendingDayNumber(days);
  const revealHour = toHourText(HOURS.TEA);
  return (
    <Popover onOpenChange={setIsOpen} open={isOpen}>
      <PopoverTrigger
        aria-label={`Día ${dayNumber}, ${relativeLabel}. Elegir otro día`}
        className="relative inline-flex h-11 min-w-0 items-center gap-2 rounded-l-full border border-r-0 border-foreground/45 bg-popover pr-2.5 pl-4.5 whitespace-nowrap text-popover-foreground outline-none hover:bg-white focus-visible:z-10 focus-visible:focus-ring aria-expanded:bg-white"
      >
        <span className="shrink-0 text-lg leading-none font-bold">Día {dayNumber}</span>
        <span className="truncate font-medium text-muted-foreground">· {relativeLabel}</span>
        <ChevronDown aria-hidden="true" className="size-4.5 shrink-0" />
      </PopoverTrigger>
      <PopoverContent
        aria-labelledby={titleId}
        className="w-[min(calc(100vw-2rem),23rem)] max-w-none rounded-2xl bg-popover p-3 text-sm text-popover-foreground shadow-lg"
        side="bottom"
      >
        <p className="mx-1 mb-2.5 font-semibold" id={titleId}>
          Ranking diario · elige un día
        </p>
        <ul className="grid grid-cols-7 gap-1">
          {days.map((day) => (
            <li className="grid" key={day.dayNumber}>
              {day.status === "open" ? (
                <Link
                  aria-current={day.dayNumber === dayNumber ? "page" : undefined}
                  className={cn(
                    CELL,
                    "outline-none focus-visible:focus-ring",
                    day.dayNumber === dayNumber
                      ? "bg-primary font-bold text-primary-foreground"
                      : "bg-card font-semibold ring-1 ring-primary ring-inset hover:bg-muted",
                  )}
                  href={`/ranking/day/${day.dayNumber}`}
                  onClick={() => setIsOpen(false)}
                >
                  <span className="sr-only">Día </span>
                  {day.dayNumber}
                </Link>
              ) : day.status === "pending" ? (
                <span
                  className={cn(
                    CELL,
                    "border-[1.5px] border-dashed border-muted-foreground font-semibold text-muted-foreground",
                  )}
                >
                  <span className="sr-only">Día </span>
                  {day.dayNumber}
                  <span className="sr-only">: se desvela hoy a las {revealHour}</span>
                </span>
              ) : (
                <span className={cn(CELL, "text-muted-foreground")}>
                  <span className="sr-only">Día </span>
                  {day.dayNumber}
                  <span className="sr-only">: aún sin ranking</span>
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="mx-1 mt-2.5 flex items-center gap-2 font-normal text-pretty text-muted-foreground">
          <Hourglass aria-hidden="true" className="size-4 shrink-0" />
          {pendingDayNumber === null
            ? `Cada ranking se desvela a las ${revealHour} de su día.`
            : `El de hoy (día ${pendingDayNumber}) se desvela a las ${revealHour}.`}
        </p>
      </PopoverContent>
    </Popover>
  );
}
