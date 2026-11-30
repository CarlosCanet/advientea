"use client";

import { cn } from "cn";
import {
  ArrowUpDown,
  Check,
  CircleAlert,
  Ellipsis,
  Eye,
  Link2,
  Lock,
  Pencil,
  RefreshCw,
  UserMinus,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import BrandText from "@/components/BrandText";
import { ManualGuestLink, useGuestLink } from "@/components/editions/GuestLinkButtons";
import { useUnenrolParticipant } from "@/components/editions/UnenrolParticipantButton";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DayStripState, TeaCompleteness } from "@/lib/edition-view";

export interface EditionParticipant {
  canUnenrol: boolean;
  /** The id of the day row, when the participant holds one. */
  dayId: null | string;
  /** The day held: null for none, and it may be a leftover above the calendar. */
  dayNumber: null | number;
  /** The tea to edit, only when the viewer may edit it. */
  editableTeaId: null | string;
  email: null | string;
  /** Present for a guest whose link can still be handed out; its token is null when they have none yet. */
  guestLink: null | { token: null | string };
  id: string;
  isGuest: boolean;
  isOwnDayLocked: boolean;
  name: string;
  tea: TeaCompleteness;
  teaName: null | string;
}

export interface EditionCalendarDay {
  /** The day row, when one exists: an admin may delete it while nobody holds it. */
  dayId: null | string;
  dayNumber: number;
  guessCount: number;
  holder: EditionParticipant | null;
  /** It has opened or has guesses: nobody can be placed on it, and its holder cannot move. */
  isLocked: boolean;
  isOpened: boolean;
  strip: DayStripState;
}

/** What the calendar's rows hand back to the workspace, which owns the move mode and runs the actions. */
export interface RowHandlers {
  isBusy: boolean;
  moving: EditionParticipant | null;
  onCancelMove: () => void;
  onPlace: (participant: EditionParticipant, dayNumber: number) => void;
  onStartMove: (participant: EditionParticipant) => void;
  onSwap: (holder: EditionParticipant) => void;
  onUnplace: (participant: EditionParticipant) => void;
}

export function toDayRowId(dayNumber: number): string {
  return `edition-day-${dayNumber}`;
}

const ROW =
  "scroll-mt-[calc(var(--navbar-height)+5rem)] rounded-2xl p-2.5 outline-none focus-visible:focus-ring sm:p-3";
const ROW_GRID =
  "grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 md:grid-cols-[3.25rem_minmax(0,1fr)_minmax(0,1fr)_15rem]";
const ACTIONS = "col-span-2 flex flex-wrap items-center justify-end gap-1 md:col-span-1";

function toLockLabel(day: Pick<EditionCalendarDay, "isOpened">): string {
  return day.isOpened ? "Abierto" : "Con adivinaciones";
}

export function DayNumberBox({
  dayNumber,
  isFree = false,
  isLocked,
}: {
  dayNumber: number;
  isFree?: boolean;
  isLocked: boolean;
}) {
  return (
    <span
      className={cn(
        "relative grid size-12 place-items-center rounded-xl font-display text-2xl leading-none tabular-nums",
        isFree ? "border-2 border-dashed border-honey-foreground/50 text-honey-foreground" : "bg-card",
      )}
    >
      {dayNumber}
      {isLocked && (
        <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-foreground text-background">
          <Lock aria-hidden="true" className="size-3" />
          <span className="sr-only">, bloqueado</span>
        </span>
      )}
    </span>
  );
}

type GuestLink = ReturnType<typeof useGuestLink>;

/** The row's guest link and the «⋯» button its confirmation hands focus back to. */
function useRowGuestLink(participant: EditionParticipant) {
  // Menu items are gone by the time a confirmation closes, so focus goes back to the "⋯" button.
  const triggerRef = useRef<HTMLButtonElement>(null);
  const link = useGuestLink({
    finalFocus: triggerRef,
    name: participant.name,
    participationId: participant.id,
    token: participant.guestLink?.token ?? null,
  });
  return { link, triggerRef };
}

function PersonSummary({ link, participant }: { link: GuestLink; participant: EditionParticipant }) {
  return (
    <div className="flex min-w-0 flex-col items-start">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 leading-snug font-semibold">
        <span className="min-w-0 break-words">{participant.name}</span>
        {participant.isGuest && <Badge variant="secondary">Invitado</Badge>}
      </span>
      {participant.email !== null && (
        <span className="max-w-full truncate text-xs text-muted-foreground" title={participant.email}>
          {participant.email}
        </span>
      )}
      {participant.guestLink !== null && link.hasLink && (
        <Button
          aria-label={`Copiar enlace de ${participant.name}`}
          className="-ml-2"
          onClick={link.copy}
          size="xs"
          type="button"
          variant="ghost"
        >
          <Link2 aria-hidden="true" />
          Copiar enlace
        </Button>
      )}
      {link.manualLink !== null && (
        <ManualGuestLink className="h-9 w-full text-sm md:text-sm" link={link.manualLink} name={participant.name} />
      )}
    </div>
  );
}

const FILLED_WIDTHS = ["w-0", "w-1/5", "w-2/5", "w-3/5", "w-4/5", "w-full"];

function TeaSummary({ className, tea, teaName }: { className?: string; tea: TeaCompleteness; teaName: null | string }) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="flex min-w-0 items-center gap-2 text-sm">
        {/* Each required field is a fifth of the bar; the words below say which ones are missing. */}
        <span
          aria-label={`${tea.filled * 20} % completo`}
          className="h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-foreground/15"
          role="img"
        >
          <span
            className={cn(
              "block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none",
              FILLED_WIDTHS[tea.filled] ?? "w-0",
              tea.status === "complete" ? "bg-primary" : "bg-honey-foreground/70",
            )}
          />
        </span>
        {teaName !== null && <span className="min-w-0 truncate font-medium">{teaName}</span>}
      </span>
      {tea.status === "complete" ? (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          <Check aria-hidden="true" className="size-3.5" />
          Completo
        </span>
      ) : (
        <span className="flex w-fit items-center gap-1 rounded-full bg-honey px-2 py-0.5 text-xs font-semibold text-honey-foreground">
          <CircleAlert aria-hidden="true" className="size-3.5 shrink-0" />
          <span>
            <BrandText>{tea.label}</BrandText>
          </span>
        </span>
      )}
    </div>
  );
}

function LockNote({ label }: { label: string }) {
  return (
    <span className="flex h-8 items-center gap-1 px-2 text-sm text-muted-foreground">
      <Lock aria-hidden="true" className="size-3.5" />
      {label}
    </span>
  );
}

/** «Editar té»: a link while the viewer may edit it, otherwise disabled with the reason on hover and for readers. */
function EditTeaAction({ participant }: { participant: EditionParticipant }) {
  if (participant.editableTeaId !== null) {
    return (
      <Link
        aria-label={`Editar el té de ${participant.name}`}
        className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
        href={`/edit-tea-info/${participant.editableTeaId}`}
        title="Editar té"
      >
        <Pencil aria-hidden="true" />
      </Link>
    );
  }
  const reason = participant.teaName === null ? "Aún no ha subido su té" : "No puedes editar este té";
  return (
    <span title={reason}>
      <Button aria-label={`Editar el té de ${participant.name}: ${reason}`} disabled size="icon-sm" variant="ghost">
        <Pencil aria-hidden="true" />
      </Button>
    </span>
  );
}

interface ParticipantActionsProps {
  className?: string;
  /** Shown before the rest: the tray's «Al día N», or «Cambiar día» in the calendar. */
  lead: React.ReactNode;
  link: GuestLink;
  participant: EditionParticipant;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  unplace: () => void;
}

/** The row's quick actions and its «⋯» menu, shared by the calendar and the tray. */
function ParticipantActions({ className, lead, link, participant, triggerRef, unplace }: ParticipantActionsProps) {
  const unenrol = useUnenrolParticipant({
    finalFocus: triggerRef,
    name: participant.name,
    origin: triggerRef,
    participationId: participant.id,
    teaName: participant.teaName,
  });
  const canUnplace = participant.dayNumber !== null && !participant.isOwnDayLocked && participant.canUnenrol;
  const hasMenu = participant.guestLink !== null || canUnplace || participant.canUnenrol;

  return (
    <div className={cn(ACTIONS, className)}>
      {lead}
      {participant.dayId !== null && (
        <Link
          aria-label={`Ver el día de ${participant.name}`}
          className={buttonVariants({ size: "icon-sm", variant: "ghost" })}
          href={`/teaDay/${participant.dayId}?simulated=true`}
          title="Ver día"
        >
          <Eye aria-hidden="true" />
        </Link>
      )}
      <EditTeaAction participant={participant} />
      {hasMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger
            ref={triggerRef}
            render={
              <Button
                aria-label={`Más acciones de ${participant.name}`}
                data-row-action
                size="icon-sm"
                type="button"
                variant="ghost"
              />
            }
          >
            <Ellipsis aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {(participant.guestLink !== null || canUnplace) && (
              <DropdownMenuGroup>
                {participant.guestLink !== null && (
                  <DropdownMenuItem disabled={link.isPending} onClick={link.requestNewLink}>
                    <RefreshCw aria-hidden="true" />
                    Nuevo enlace
                  </DropdownMenuItem>
                )}
                {canUnplace && (
                  <DropdownMenuItem onClick={unplace}>
                    <X aria-hidden="true" />
                    Dejar sin día
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            )}
            {participant.canUnenrol && (
              <>
                {(participant.guestLink !== null || canUnplace) && <DropdownMenuSeparator />}
                <DropdownMenuItem disabled={unenrol.isPending} onClick={unenrol.requestUnenrol} variant="destructive">
                  <UserMinus aria-hidden="true" />
                  Quitar de la edición
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {link.confirmDialog}
      {unenrol.confirmDialog}
    </div>
  );
}

/** What a row offers while someone is being moved: a target, a lock, or the way out for the one moving. */
function MoveTargets({
  className,
  day,
  handlers,
}: {
  className?: string;
  day: EditionCalendarDay;
  handlers: RowHandlers;
}) {
  const { isBusy, moving } = handlers;
  if (moving === null) {
    return null;
  }
  const actions = cn(ACTIONS, className);
  if (day.holder?.id === moving.id) {
    return (
      <div className={actions}>
        {!moving.isOwnDayLocked && (
          <Button
            disabled={isBusy}
            onClick={() => handlers.onUnplace(moving)}
            size="sm"
            type="button"
            variant="outline"
          >
            <X aria-hidden="true" />
            Dejar sin día
          </Button>
        )}
        <Button onClick={handlers.onCancelMove} size="sm" type="button" variant="ghost">
          Cancelar
        </Button>
      </div>
    );
  }
  if (day.isLocked) {
    return (
      <div className={actions}>
        <LockNote label={toLockLabel(day)} />
      </div>
    );
  }
  if (day.holder === null) {
    return (
      <div className={actions}>
        <Button
          aria-label={`Poner a ${moving.name} en el día ${day.dayNumber}`}
          disabled={isBusy}
          onClick={() => handlers.onPlace(moving, day.dayNumber)}
          size="sm"
          type="button"
        >
          Poner aquí
        </Button>
      </div>
    );
  }
  const holder = day.holder;
  return (
    <div className={actions}>
      <Button
        aria-label={`Intercambiar a ${moving.name} con ${holder.name}`}
        disabled={isBusy}
        onClick={() => handlers.onSwap(holder)}
        size="sm"
        type="button"
        variant="outline"
      >
        <ArrowUpDown aria-hidden="true" />
        Intercambiar
      </Button>
    </div>
  );
}

interface CalendarRowProps {
  acceptsEnrolments: boolean;
  day: EditionCalendarDay;
  handlers: RowHandlers;
  /** Those still without a day, offered as chips on a free day. */
  unplaced: Array<EditionParticipant>;
}

export function CalendarRow({ acceptsEnrolments, day, handlers, unplaced }: CalendarRowProps) {
  const { holder } = day;
  if (holder !== null) {
    return <HeldDayRow acceptsEnrolments={acceptsEnrolments} day={day} handlers={handlers} holder={holder} />;
  }
  const isMoving = handlers.moving !== null;
  const canPlace = acceptsEnrolments && !day.isLocked;
  return (
    <li
      aria-label={`Día ${day.dayNumber}, libre`}
      className={cn(ROW, ROW_GRID, "border-2 border-dashed border-honey-foreground/40 bg-label")}
      id={toDayRowId(day.dayNumber)}
      tabIndex={-1}
    >
      <DayNumberBox dayNumber={day.dayNumber} isFree isLocked={day.isLocked} />
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold text-honey-foreground">Libre</span>
        <span className="text-xs text-muted-foreground">Nadie tiene este día</span>
      </div>
      {isMoving ? (
        <MoveTargets className="md:col-span-2" day={day} handlers={handlers} />
      ) : (
        <div className="col-span-2 flex flex-wrap items-center justify-end gap-1.5 md:col-span-2">
          {day.isLocked && <LockNote label={toLockLabel(day)} />}
          {canPlace && unplaced.length > 0 && (
            <>
              <span className="text-xs text-muted-foreground">Poner aquí a</span>
              {unplaced.map((participant) => (
                <Button
                  aria-label={`Poner a ${participant.name} en el día ${day.dayNumber}`}
                  className="max-w-40 bg-popover"
                  disabled={handlers.isBusy}
                  key={participant.id}
                  onClick={() => handlers.onPlace(participant, day.dayNumber)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <span className="truncate">{participant.name}</span>
                </Button>
              ))}
            </>
          )}
        </div>
      )}
    </li>
  );
}

function HeldDayRow({
  acceptsEnrolments,
  day,
  handlers,
  holder,
}: {
  acceptsEnrolments: boolean;
  day: EditionCalendarDay;
  handlers: RowHandlers;
  holder: EditionParticipant;
}) {
  const { link, triggerRef } = useRowGuestLink(holder);
  const isMoving = handlers.moving !== null;
  const isMovingThis = handlers.moving?.id === holder.id;
  return (
    <li
      aria-label={`Día ${day.dayNumber}, ${holder.name}`}
      className={cn(
        ROW,
        ROW_GRID,
        isMovingThis ? "bg-honey/40 ring-2 ring-foreground" : "bg-popover/70 ring-1 ring-foreground/5",
      )}
      data-participant-row={holder.id}
      id={toDayRowId(day.dayNumber)}
      tabIndex={-1}
    >
      <DayNumberBox dayNumber={day.dayNumber} isLocked={day.isLocked} />
      <PersonSummary link={link} participant={holder} />
      <TeaSummary className="col-start-2 md:col-start-auto" tea={holder.tea} teaName={holder.teaName} />
      {isMoving ? (
        <MoveTargets day={day} handlers={handlers} />
      ) : (
        <ParticipantActions
          lead={
            day.isLocked || !acceptsEnrolments ? (
              <LockNote label={toLockLabel(day)} />
            ) : (
              <Button
                data-move-trigger={holder.id}
                disabled={handlers.isBusy}
                onClick={() => handlers.onStartMove(holder)}
                size="sm"
                type="button"
                variant="outline"
              >
                <ArrowUpDown aria-hidden="true" />
                Cambiar día
              </Button>
            )
          }
          link={link}
          participant={holder}
          triggerRef={triggerRef}
          unplace={() => handlers.onUnplace(holder)}
        />
      )}
    </li>
  );
}

interface TrayRowProps {
  acceptsEnrolments: boolean;
  handlers: RowHandlers;
  participant: EditionParticipant;
  /** The free day «Al día N» offers this person, if one is left for them. */
  suggestedDay: null | number;
}

export function TrayRow({ acceptsEnrolments, handlers, participant, suggestedDay }: TrayRowProps) {
  const { link, triggerRef } = useRowGuestLink(participant);
  const isMovingThis = handlers.moving?.id === participant.id;
  return (
    <li
      className={cn(
        ROW,
        "grid grid-cols-1 items-center gap-x-3 gap-y-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_15rem]",
        isMovingThis ? "bg-honey/40 ring-2 ring-foreground" : "bg-popover",
      )}
      data-participant-row={participant.id}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <PersonSummary link={link} participant={participant} />
        {participant.dayNumber !== null && (
          <span className="text-xs text-muted-foreground">{`Tiene el día ${participant.dayNumber}, fuera del calendario`}</span>
        )}
      </div>
      <TeaSummary tea={participant.tea} teaName={participant.teaName} />
      {isMovingThis ? (
        <div className={cn(ACTIONS, "col-span-1")}>
          <span className="text-sm text-muted-foreground">Elige un día en el calendario</span>
          <Button onClick={handlers.onCancelMove} size="sm" type="button" variant="ghost">
            Cancelar
          </Button>
        </div>
      ) : (
        <ParticipantActions
          className="col-span-1"
          lead={
            acceptsEnrolments && handlers.moving === null && !participant.isOwnDayLocked ? (
              <>
                {suggestedDay !== null && (
                  <Button
                    aria-label={`Poner a ${participant.name} en el día ${suggestedDay}`}
                    disabled={handlers.isBusy}
                    onClick={() => handlers.onPlace(participant, suggestedDay)}
                    size="sm"
                    type="button"
                  >
                    {`Al día ${suggestedDay}`}
                  </Button>
                )}
                <Button
                  data-move-trigger={participant.id}
                  disabled={handlers.isBusy}
                  onClick={() => handlers.onStartMove(participant)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Elegir día
                </Button>
              </>
            ) : null
          }
          link={link}
          participant={participant}
          triggerRef={triggerRef}
          unplace={() => handlers.onUnplace(participant)}
        />
      )}
    </li>
  );
}
