"use client";

import { cn } from "cn";
import {
  CalendarPlus,
  ChevronDown,
  ListTodo,
  Lock,
  LucideIcon,
  Search,
  Shuffle,
  UserPlus,
  Users,
  UsersRound,
  UserX,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { placeParticipantAction, swapParticipantsAction } from "@/app/actions/editionActions";
import BrandText from "@/components/BrandText";
import DeleteDayButton from "@/components/editions/DeleteDayButton";
import EditionDayStrip from "@/components/editions/EditionDayStrip";
import {
  CalendarRow,
  EditionCalendarDay,
  EditionParticipant,
  RowHandlers,
  toDayRowId,
  TrayRow,
} from "@/components/editions/EditionRows";
import EditionStatusBadge from "@/components/editions/EditionStatusBadge";
import EnrolGuestForm from "@/components/editions/EnrolGuestForm";
import EnrolUsersPanel, { EditionCandidate } from "@/components/editions/EnrolUsersPanel";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { EditionStatus } from "@/generated/prisma/enums";
import { toActionResponse } from "@/lib/action-response";
import { showActionToast } from "@/lib/action-toast";
import { toSearchable } from "@/lib/search";
import { ActionResponse } from "@/lib/types";

export type { EditionCalendarDay, EditionCandidate, EditionParticipant };

/** A day row above the calendar that nobody holds: only an admin is shown it, to delete it. */
export interface OutsideDay {
  dayId: string;
  dayNumber: number;
  guessCount: number;
  isReleased: boolean;
}

type CalendarFilter = "all" | "guests" | "pending";

interface EditionWorkspaceProps {
  acceptsEnrolments: boolean;
  backLink: React.ReactNode;
  /** Days 1..N, N being the number of participants. */
  calendar: Array<EditionCalendarDay>;
  candidates: Array<EditionCandidate>;
  editionName: string;
  enrolledCount: number;
  outsideDays: Array<OutsideDay>;
  status: EditionStatus;
  /** Enrolled without a day, or with one above the calendar. */
  unplaced: Array<EditionParticipant>;
  year: number;
}

const TRAY_HEADING_ID = "edition-tray";
const CALENDAR_HEADING_ID = "edition-calendar";
const MOVE_BANNER_ID = "edition-move-banner";
const PLACE_FAILURE = "No se pudo cambiar el día. Inténtalo de nuevo.";
const CARD = "rounded-3xl bg-card p-4 text-card-foreground shadow-sm sm:p-5";

function toCount(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

function toDayList(dayNumbers: Array<number>): string {
  if (dayNumbers.length > 5) {
    return `${dayNumbers.length} días libres`;
  }
  const days = dayNumbers.map((dayNumber) => `el ${dayNumber}`);
  return days.length <= 1 ? days.join("") : `${days.slice(0, -1).join(", ")} y ${days[days.length - 1]}`;
}

function isPending(day: EditionCalendarDay): boolean {
  return day.holder === null || day.holder.tea.status !== "complete";
}

function toShuffled<T>(items: Array<T>): Array<T> {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function focusMoveTrigger(participationId: string) {
  focusLater(() => document.querySelector<HTMLElement>(`[data-move-trigger="${CSS.escape(participationId)}"]`));
}

/** Once the refreshed rows have rendered. */
function focusLater(find: () => HTMLElement | null) {
  requestAnimationFrame(() => {
    const target = find();
    target?.scrollIntoView({ block: "nearest" });
    target?.focus({ preventScroll: true });
  });
}

export default function EditionWorkspace({
  acceptsEnrolments,
  backLink,
  calendar,
  candidates,
  editionName,
  enrolledCount,
  outsideDays,
  status,
  unplaced,
  year,
}: EditionWorkspaceProps) {
  const [moving, setMoving] = useState<EditionParticipant | null>(null);
  const [filter, setFilter] = useState<CalendarFilter>("all");
  const [query, setQuery] = useState("");
  const [isPastOpen, setIsPastOpen] = useState(false);
  const [openSheet, setOpenSheet] = useState<"enrol" | "guest" | null>(null);
  const [isBusy, startTransition] = useTransition();
  // Where focus goes once the refreshed rows arrive: a row can remount (a free day becomes a held one), and the
  // action's answer and the refresh land in either order, so both try.
  const pendingFocus = useRef<(() => HTMLElement | null) | null>(null);
  const asideRef = useRef<HTMLElement>(null);
  const [asideFits, setAsideFits] = useState(true);

  // A sticky column taller than the viewport would hide its own end, so it sticks only while it fits.
  useEffect(() => {
    const aside = asideRef.current;
    if (aside === null) {
      return;
    }
    const measure = () => {
      // The sticky top: the navbar's 4rem and 1rem of air.
      const stickyTop = parseFloat(getComputedStyle(document.documentElement).fontSize) * 5;
      setAsideFits(aside.offsetHeight + stickyTop <= window.innerHeight);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(aside);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    if (pendingFocus.current !== null) {
      focusLater(pendingFocus.current);
      pendingFocus.current = null;
    }
  }, [calendar, unplaced]);

  const freeDays = calendar.filter((day) => day.holder === null);
  const placeableDays = freeDays.filter((day) => !day.isLocked).map((day) => day.dayNumber);
  const holders = calendar.flatMap((day) => (day.holder === null ? [] : [day.holder]));
  const everyone = [...holders, ...unplaced];
  const teasToComplete = everyone.filter((participant) => participant.tea.status !== "complete");

  const cancelMove = () => {
    setMoving(null);
    if (moving !== null) {
      focusMoveTrigger(moving.id);
    }
  };

  useEffect(() => {
    if (moving === null) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // A menu or a dialog closing on Escape has already handled it.
      if (event.key === "Escape" && !event.defaultPrevented) {
        setMoving(null);
        focusMoveTrigger(moving.id);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [moving]);

  const run = (action: () => Promise<ActionResponse>, failure: string, focusTarget: () => HTMLElement | null) => {
    startTransition(async () => {
      const result = await toActionResponse(action(), failure);
      showActionToast(result);
      if (result.success) {
        setMoving(null);
        pendingFocus.current = focusTarget;
        focusLater(focusTarget);
      }
    });
  };

  const handlers: RowHandlers = {
    isBusy,
    moving,
    onCancelMove: cancelMove,
    onPlace: (participant, dayNumber) =>
      run(
        () => placeParticipantAction(participant.id, dayNumber),
        PLACE_FAILURE,
        () => document.getElementById(toDayRowId(dayNumber)),
      ),
    onStartMove: (participant) => {
      setMoving(participant);
      focusLater(() => document.getElementById(MOVE_BANNER_ID));
    },
    onSwap: (holder) => {
      if (moving === null || holder.dayNumber === null) {
        return;
      }
      const mover = moving;
      const target = holder.dayNumber;
      run(
        () => swapParticipantsAction(mover.id, holder.id),
        "No se pudo intercambiar. Inténtalo de nuevo.",
        () => document.getElementById(toDayRowId(target)),
      );
    },
    onUnplace: (participant) =>
      run(
        () => placeParticipantAction(participant.id, null),
        PLACE_FAILURE,
        () => document.getElementById(TRAY_HEADING_ID),
      ),
  };

  // Whoever holds a locked day above the calendar cannot be moved: the server would refuse them a free day.
  const placeable = unplaced.filter((participant) => !participant.isOwnDayLocked);
  const distribute = () => {
    const pairs = toShuffled(placeable)
      .slice(0, placeableDays.length)
      .map((participant, index) => ({ dayNumber: placeableDays[index], participant }));
    startTransition(async () => {
      let placed = 0;
      // One at a time: each placement takes the edition's lock.
      for (const { dayNumber, participant } of pairs) {
        const result = await toActionResponse(placeParticipantAction(participant.id, dayNumber), PLACE_FAILURE);
        if (result.success) {
          placed += 1;
        }
      }
      const failed = pairs.length - placed;
      const message = `${toCount(placed, "persona colocada", "personas colocadas")}${failed > 0 ? `, ${toCount(failed, "fallo", "fallos")}` : ""}.`;
      if (failed === 0) {
        toast.success(message);
      } else if (placed === 0) {
        toast.error(message);
      } else {
        toast.warning(message);
      }
      focusLater(() => document.getElementById(CALENDAR_HEADING_ID));
    });
  };

  const showDay = (dayNumber: number) => {
    const day = calendar.find((candidate) => candidate.dayNumber === dayNumber);
    if (day?.strip.time === "past") {
      setIsPastOpen(true);
    }
    setFilter("all");
    setQuery("");
    focusLater(() => {
      const row = document.getElementById(toDayRowId(dayNumber));
      row?.scrollIntoView({ block: "start" });
      return row;
    });
  };

  const showPendingTeas = () => {
    setFilter("pending");
    setQuery("");
    focusLater(() => document.getElementById(CALENDAR_HEADING_ID));
  };

  // The list.
  const needle = toSearchable(query.trim());
  const shown = calendar.filter((day) => {
    if (filter === "pending" && !isPending(day)) {
      return false;
    }
    if (filter === "guests" && !day.holder?.isGuest) {
      return false;
    }
    if (needle === "") {
      return true;
    }
    return String(day.dayNumber) === needle || (day.holder !== null && toSearchable(day.holder.name).includes(needle));
  });
  const pastDays = calendar.filter((day) => day.strip.time === "past");
  const canFold = filter === "all" && needle === "" && pastDays.length > 1;
  const isFolded = canFold && !isPastOpen;
  const rows = isFolded ? shown.filter((day) => day.strip.time !== "past") : shown;
  const pastGuesses = pastDays.reduce((total, day) => total + day.guessCount, 0);
  const guestCount = holders.filter((holder) => holder.isGuest).length;

  const filters: Array<{ count: number; label: string; value: CalendarFilter }> = [
    { count: calendar.length, label: "Todo", value: "all" },
    { count: calendar.filter(isPending).length, label: "Pendiente", value: "pending" },
    { count: guestCount, label: "Invitados", value: "guests" },
  ];

  const enrolUsers = (onEnrolled?: () => void) => (
    <EnrolUsersPanel candidates={candidates} onEnrolled={onEnrolled} year={year} />
  );
  const guestDescription = (
    <p className="text-sm text-muted-foreground">
      <BrandText>Para quien no tiene cuenta: rellena su té con un enlace privado que copias desde su fila.</BrandText>
    </p>
  );

  return (
    <>
      <PageHeader
        leading={backLink}
        subtitle={
          <p className="flex flex-wrap items-center justify-center gap-2 text-sm">
            Edición {year}
            <EditionStatusBadge status={status} />
          </p>
        }
        title={editionName}
      >
        <ul aria-label="Resumen" className="grid w-full grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-center">
          <CounterTile count={enrolledCount} icon={Users} label="inscritos" />
          <CounterTile
            count={unplaced.length}
            icon={UserX}
            label="sin día"
            onJump={() => focusLater(() => document.getElementById(TRAY_HEADING_ID))}
          />
          <CounterTile
            count={freeDays.length}
            icon={CalendarPlus}
            label={freeDays.length === 1 ? "día libre" : "días libres"}
            onJump={() => freeDays[0] && showDay(freeDays[0].dayNumber)}
          />
          <CounterTile
            count={teasToComplete.length}
            icon={ListTodo}
            label="tés por completar"
            onJump={showPendingTeas}
            phoneLabel="por completar"
          />
        </ul>
        <EditionDayStrip days={calendar.map((day) => day.strip)} onShowDay={showDay} />
      </PageHeader>

      {!acceptsEnrolments && (
        <p className="text-sm">La edición está archivada: se puede consultar, pero ya no admite cambios de días.</p>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          {unplaced.length > 0 && (
            <section
              aria-labelledby={TRAY_HEADING_ID}
              className="flex flex-col gap-3 rounded-3xl border-2 border-dashed border-honey-foreground/40 bg-label p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2
                    className="rounded-sm text-lg font-semibold focus-visible:focus-ring"
                    id={TRAY_HEADING_ID}
                    tabIndex={-1}
                  >
                    Por colocar
                  </h2>
                  <p className="text-sm">
                    {`${toCount(unplaced.length, "persona", "personas")} sin día`}
                    {placeableDays.length > 0
                      ? ` y ${toCount(placeableDays.length, "día libre", "días libres")}: ${toDayList(placeableDays)}.`
                      : ", y ningún día libre."}
                  </p>
                </div>
                {acceptsEnrolments && placeableDays.length > 0 && placeable.length > 0 && moving === null && (
                  <Button disabled={isBusy} onClick={distribute} size="sm" type="button" variant="outline">
                    <Shuffle aria-hidden="true" />
                    Repartir al azar
                  </Button>
                )}
              </div>
              <ul className="flex flex-col gap-2">
                {unplaced.map((participant) => (
                  <TrayRow
                    acceptsEnrolments={acceptsEnrolments}
                    handlers={handlers}
                    key={participant.id}
                    participant={participant}
                    suggestedDay={placeableDays[placeable.indexOf(participant)] ?? null}
                  />
                ))}
              </ul>
            </section>
          )}

          <section aria-labelledby={CALENDAR_HEADING_ID} className={cn(CARD, "flex flex-col gap-3")}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2
                className="rounded-sm text-lg font-semibold focus-visible:focus-ring"
                id={CALENDAR_HEADING_ID}
                tabIndex={-1}
              >
                Calendario
              </h2>
              <p className="text-sm text-muted-foreground">
                {calendar.length === 0 ? "Sin participantes todavía" : `${calendar.length} días, uno por persona`}
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div aria-label="Mostrar" className="flex gap-1 self-start rounded-full bg-muted p-1" role="group">
                {filters.map((option) => (
                  <Button
                    aria-pressed={filter === option.value}
                    className="rounded-full"
                    key={option.value}
                    onClick={() => setFilter(option.value)}
                    size="sm"
                    type="button"
                    variant={filter === option.value ? "default" : "ghost"}
                  >
                    {option.label}
                    <span className="tabular-nums opacity-80">{option.count}</span>
                  </Button>
                ))}
              </div>
              <InputGroup className="bg-popover sm:max-w-64 sm:flex-1">
                <InputGroupInput
                  aria-label="Buscar por nombre o número de día"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Buscar nombre o día"
                  type="search"
                  value={query}
                />
                <InputGroupAddon>
                  <Search aria-hidden="true" />
                </InputGroupAddon>
              </InputGroup>
            </div>

            {moving !== null && (
              <div
                aria-live="polite"
                className="sticky top-[calc(var(--navbar-height)+0.5rem)] z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-foreground p-3 text-background shadow-md outline-none focus-visible:focus-ring"
                id={MOVE_BANNER_ID}
                tabIndex={-1}
              >
                <p className="text-sm">
                  {`Cambiando el día de ${moving.name}: elige un día libre o a alguien con quien intercambiar.`}
                </p>
                <Button
                  className="bg-background text-foreground hover:bg-background/90"
                  onClick={cancelMove}
                  size="sm"
                  type="button"
                >
                  Cancelar
                </Button>
              </div>
            )}

            {calendar.length === 0 ? (
              <p className="text-base">El calendario tendrá un día por cada persona inscrita.</p>
            ) : rows.length === 0 && !isFolded ? (
              <p className="text-base">
                {needle === "" ? "No hay nada pendiente." : `Nada coincide con «${query.trim()}».`}
              </p>
            ) : (
              <ol className="flex flex-col gap-2">
                {canFold && (
                  <li>
                    <button
                      aria-expanded={!isFolded}
                      className="grid w-full cursor-pointer grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-popover/50 p-2.5 text-left ring-1 ring-foreground/10 hover:bg-popover/80 focus-visible:focus-ring sm:p-3"
                      onClick={() => setIsPastOpen((current) => !current)}
                      type="button"
                    >
                      <span className="relative grid size-12 place-items-center rounded-xl bg-card font-display text-lg leading-none">
                        {`${pastDays[0].dayNumber}–${pastDays[pastDays.length - 1].dayNumber}`}
                        <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-foreground text-background">
                          <Lock aria-hidden="true" className="size-3" />
                        </span>
                      </span>
                      <span className="flex min-w-0 flex-col">
                        <span className="font-semibold">Días ya abiertos</span>
                        <span className="text-xs text-muted-foreground">
                          {`Bloqueados, ${toCount(pastGuesses, "adivinación", "adivinaciones")}`}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 text-sm font-medium">
                        {isFolded ? "Ver" : "Ocultar"}
                        <ChevronDown
                          aria-hidden="true"
                          className={cn("size-4 transition-transform", !isFolded && "rotate-180")}
                        />
                      </span>
                    </button>
                  </li>
                )}
                {rows.map((day) => (
                  <CalendarRow
                    acceptsEnrolments={acceptsEnrolments}
                    day={day}
                    handlers={handlers}
                    key={day.dayNumber}
                    unplaced={unplaced}
                  />
                ))}
              </ol>
            )}

            {outsideDays.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-foreground/10 pt-3">
                <h3 className="text-base font-semibold">Fuera del calendario</h3>
                <p className="text-sm text-muted-foreground">
                  Filas de días que no tiene nadie, por encima del último día. Borrarlas no cambia el calendario.
                </p>
                <ul className="flex flex-col gap-2">
                  {outsideDays.map((day) => (
                    <li className="flex items-center justify-between gap-2" key={day.dayId}>
                      <span className="font-semibold">{`Día ${day.dayNumber}`}</span>
                      <DeleteDayButton
                        dayId={day.dayId}
                        dayNumber={day.dayNumber}
                        guessCount={day.guessCount}
                        isReleased={day.isReleased}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {acceptsEnrolments && (
          <aside
            className={cn("hidden flex-col gap-4 lg:flex", asideFits && "sticky top-[calc(var(--navbar-height)+1rem)]")}
            ref={asideRef}
          >
            <section aria-labelledby="edition-enrol-users" className={cn(CARD, "flex flex-col gap-3")}>
              <h2 className="text-lg font-semibold" id="edition-enrol-users">
                Inscribir usuarios
              </h2>
              {enrolUsers()}
            </section>
            <section aria-labelledby="edition-add-guest" className={cn(CARD, "flex flex-col gap-3")}>
              <h2 className="text-lg font-semibold" id="edition-add-guest">
                Añadir invitado
              </h2>
              {guestDescription}
              <EnrolGuestForm year={year} />
            </section>
          </aside>
        )}
      </div>

      {acceptsEnrolments && (
        <>
          {/* Keeps the end of the page clear of the fixed bar. */}
          <div aria-hidden="true" className="h-16 lg:hidden" />
          <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-foreground/10 bg-card/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
            <Sheet onOpenChange={(open) => setOpenSheet(open ? "enrol" : null)} open={openSheet === "enrol"}>
              <SheetTrigger render={<Button className="h-11 flex-1" type="button" />}>
                <UsersRound aria-hidden="true" />
                Inscribir usuarios
              </SheetTrigger>
              <SheetContent className="max-h-[85dvh] overflow-y-auto rounded-t-3xl" side="bottom">
                <SheetHeader>
                  <SheetTitle>Inscribir usuarios</SheetTitle>
                </SheetHeader>
                <div className="px-4 pb-4">{enrolUsers(() => setOpenSheet(null))}</div>
              </SheetContent>
            </Sheet>
            <Sheet onOpenChange={(open) => setOpenSheet(open ? "guest" : null)} open={openSheet === "guest"}>
              <SheetTrigger render={<Button className="h-11 flex-1" type="button" variant="outline" />}>
                <UserPlus aria-hidden="true" />
                Añadir invitado
              </SheetTrigger>
              <SheetContent className="max-h-[85dvh] rounded-t-3xl" side="bottom">
                <SheetHeader>
                  <SheetTitle>Añadir invitado</SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-3 px-4 pb-6">
                  {guestDescription}
                  <EnrolGuestForm year={year} />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </>
      )}
    </>
  );
}

function CounterTile({
  count,
  icon: Icon,
  label,
  onJump,
  phoneLabel,
}: {
  count: number;
  icon: LucideIcon;
  label: string;
  onJump?: () => void;
  /** A shorter label where half the phone's width cannot hold the full one. */
  phoneLabel?: string;
}) {
  const isHoney = onJump !== undefined && count > 0;
  const content = (
    <>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="font-semibold tabular-nums">{count}</span>
      <span className={cn("truncate", phoneLabel && "sr-only sm:not-sr-only")}>
        <BrandText>{label}</BrandText>
      </span>
      {phoneLabel && (
        <span aria-hidden="true" className="truncate sm:hidden">
          {phoneLabel}
        </span>
      )}
    </>
  );
  const box = "flex h-11 w-full items-center gap-1.5 rounded-full px-3 text-left text-sm sm:h-9 sm:gap-2 sm:px-3.5";
  if (!isHoney) {
    return (
      <li>
        <div className={cn(box, "bg-card text-card-foreground")}>{content}</div>
      </li>
    );
  }
  return (
    <li>
      <button
        className={cn(
          box,
          "cursor-pointer bg-honey text-honey-foreground shadow-sm hover:brightness-95 focus-visible:focus-ring",
        )}
        onClick={onJump}
        type="button"
      >
        {content}
      </button>
    </li>
  );
}
