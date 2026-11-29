import type { CalendarDoorContent } from "@/components/tea/CalendarDoor";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import RevealRefresh from "@/components/RevealRefresh";
import NoActiveEdition from "@/components/states/NoActiveEdition";
import CalendarDoor from "@/components/tea/CalendarDoor";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, getDaySchedule, HOURS, toHourLabel, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getActiveEdition, getAllDays, getEditionInfo, getSession } from "@/lib/dal";
import { getTodayDayNumber, toDayOpeningLabel } from "@/lib/day-view";
import { isEditionInsider, toViewer, toViewerRole } from "@/lib/services/edition-access-service";

export default async function DaysList() {
  const now = getNow();
  const session = await getSession();

  const edition = await getActiveEdition();
  if (!edition) {
    return <NoActiveEdition />;
  }

  const days = await getAllDays(edition.year);
  const editionInfo = await getEditionInfo(edition.year);
  const viewer = toViewer(session);
  const viewerRole = toViewerRole(viewer, await isEditionInsider(viewer, edition.year));
  const todayDayNumber = getTodayDayNumber(editionInfo, now);
  const revealTime = toHourLabel(HOURS.TEA);
  const daysByNumber = new Map(days.map((day) => [day.dayNumber, day]));
  // Every day of the calendar is a door, the ones not open yet too: they show only their number, and stay shut for
  // everyone, managers included (they preview a day from its edition, with `?simulated=true`). Doors run to the
  // edition's length, and past it only to a day someone still holds: unenrolling can leave a holder beyond the length
  // (`holdersOutsideCalendar`), while a row nobody holds there is a leftover (see getEditionInfo).
  const lastDayNumber = Math.max(
    editionInfo.lastDayNumber,
    ...days.filter((day) => day.participation !== null).map((day) => day.dayNumber),
  );

  return (
    <PageContainer className="flex flex-col items-center gap-3 lg:max-w-wide" width="reading">
      {editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
        <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
      )}
      <PageHeader title="Calendario de Advienté" />
      <ol className="grid w-full grid-cols-3 gap-2 rounded-2xl bg-card p-2 text-card-foreground shadow-sm ring-1 ring-foreground/10 sm:grid-cols-4 sm:gap-3 sm:p-3 lg:grid-cols-5">
        {Array.from({ length: lastDayNumber }, (_, index) => index + 1).map((dayNumber) => {
          const isToday = dayNumber === todayDayNumber;
          const day = daysByNumber.get(dayNumber);
          const hasOpened = getDaySchedule(dayNumber, editionInfo, now).isReleased;
          if (!day || !hasOpened) {
            const lockedMessage = hasOpened
              ? `El día ${dayNumber} no tiene té.`
              : `El día ${dayNumber} ${toLowerFirst(toDayOpeningLabel(edition.year, dayNumber))}.`;
            return (
              <li key={dayNumber}>
                <CalendarDoor dayNumber={dayNumber} href={null} isToday={isToday} lockedMessage={lockedMessage} />
              </li>
            );
          }
          const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, viewerRole, false, now);
          const content: CalendarDoorContent = advienteaDayState.isTeaReleased
            ? { kind: "tea", name: day.participation?.tea?.name ?? "Falta el té" }
            : { kind: "teaAt", time: revealTime };
          return (
            <li key={dayNumber}>
              <CalendarDoor content={content} dayNumber={dayNumber} href={`/teaDay/${day.id}`} isToday={isToday} />
            </li>
          );
        })}
      </ol>
    </PageContainer>
  );
}

function toLowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
