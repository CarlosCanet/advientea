import { cn } from "cn";

import { DayFill, DayStripState, DayTime } from "@/lib/edition-view";

const FILL_CLASSES: Record<DayFill, string> = {
  complete: "bg-primary text-primary-foreground",
  free: "border-2 border-dashed border-foreground/60 text-foreground",
  incomplete: "border border-honey-foreground/50 bg-honey text-honey-foreground",
};

const TIME_CLASSES: Record<DayTime, string> = {
  future: "",
  past: "opacity-40",
  today: "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
};

const FILL_NAMES: Record<DayFill, string> = {
  complete: "completo",
  free: "día libre",
  incomplete: "incompleto",
};

const TIME_NAMES: Record<DayTime, string> = {
  future: "",
  past: ", ya abierto",
  today: ", hoy",
};

const SEGMENT = "flex h-7 min-w-0 flex-1 items-center justify-center rounded-md text-xs font-semibold tabular-nums";

interface EditionDayStripProps {
  days: Array<DayStripState>;
  /** Scrolls to a day's row; only offered where the segments are wide enough to tap. */
  onShowDay: (dayNumber: number) => void;
}

/** Days 1 to N at a glance: the fill says how ready each one is, the ring and the fading say when it falls. */
export default function EditionDayStrip({ days, onShowDay }: EditionDayStripProps) {
  if (days.length === 0) {
    return null;
  }
  return (
    <div className="flex w-full flex-col gap-3 rounded-xl bg-popover p-3 text-left text-popover-foreground">
      <ol aria-label="Días de la edición" className="flex w-full flex-wrap justify-center gap-1 lg:gap-1.5">
        {days.map((day) => {
          const label = `Día ${day.dayNumber}: ${FILL_NAMES[day.fill]}${TIME_NAMES[day.time]}`;
          const classes = cn(SEGMENT, FILL_CLASSES[day.fill], TIME_CLASSES[day.time]);
          return (
            <li className="flex max-w-12 min-w-7 flex-1" key={day.dayNumber}>
              <button
                aria-label={label}
                className={cn(classes, "cursor-pointer hover:brightness-95 focus-visible:focus-ring")}
                onClick={() => onShowDay(day.dayNumber)}
                type="button"
              >
                {day.dayNumber}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap justify-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <LegendItem swatch={FILL_CLASSES.complete}>Completo</LegendItem>
        <LegendItem swatch={FILL_CLASSES.incomplete}>Incompleto</LegendItem>
        <LegendItem swatch={FILL_CLASSES.free}>Día libre</LegendItem>
        <LegendItem swatch={cn("bg-primary", TIME_CLASSES.past)}>Ya abierto</LegendItem>
        <LegendItem swatch={cn("bg-primary", TIME_CLASSES.today)}>Hoy</LegendItem>
      </div>
    </div>
  );
}

function LegendItem({ children, swatch }: { children: React.ReactNode; swatch: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className={cn("size-3.5 shrink-0 rounded-sm", swatch)} />
      {children}
    </span>
  );
}
