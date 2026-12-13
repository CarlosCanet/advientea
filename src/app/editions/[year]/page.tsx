import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import EditionWorkspace, {
  EditionCalendarDay,
  EditionCandidate,
  EditionParticipant,
  OutsideDay,
} from "@/components/editions/EditionWorkspace";
import RecalculateBadgesButton from "@/components/editions/RecalculateBadgesButton";
import PageContainer from "@/components/PageContainer";
import { EditionStatus, Role } from "@/generated/prisma/enums";
import { canEditTea, getDaySchedule } from "@/lib/advientea-rules";
import { getNow, toDateNumber, toEditionDate, toMadridDateTime } from "@/lib/advientea-time";
import { toEditionBadgeKeys } from "@/lib/badge-rules";
import {
  getAllUsers,
  getDaysForEdition,
  getEdition,
  getEditionInfo,
  getParticipationsForEdition,
  getSession,
} from "@/lib/dal";
import { TEA_FIELDS, TeaCompleteness, toDayStripState, toTeaCompleteness } from "@/lib/edition-view";
import { toEditionYear } from "@/lib/schemas/edition";
import { toParticipantName } from "@/lib/utils";

const DELETED_ACCOUNT = "Cuenta borrada";

const ARCHIVED_TEA: TeaCompleteness = { filled: TEA_FIELDS.length, label: "Completo", missing: [], status: "complete" };

export default async function EditionPage({ params }: { params: Promise<{ year: string }> }) {
  const session = await getSession();
  if (!session) {
    redirect("/");
  }
  if (session.user.role !== Role.ADMIN && session.user.role !== Role.EXECUTEAVE) {
    notFound();
  }
  const year = toEditionYear((await params).year);
  if (year === null) {
    notFound();
  }
  const edition = await getEdition(year);
  if (!edition) {
    notFound();
  }
  const [days, editionInfo, participations, users] = await Promise.all([
    getDaysForEdition(year),
    getEditionInfo(year),
    getParticipationsForEdition(year),
    getAllUsers(),
  ]);
  const now = getNow();

  // A day that has opened or has guesses cannot change hands, and whoever holds it cannot be removed.
  const guessCounts = new Map(days.map((day) => [day.dayNumber, day._count.guesses]));
  const isDayLocked = (dayNumber: number) =>
    getDaySchedule(dayNumber, editionInfo, now).isReleased || (guessCounts.get(dayNumber) ?? 0) > 0;
  const acceptsEnrolments = edition.status !== EditionStatus.ARCHIVED;

  const calendarLength = participations.length;
  const isAdmin = session.user.role === Role.ADMIN;
  const emails = new Map(users.map((user) => [user.id, user.email]));

  const enrolled: Array<EditionParticipant> = participations.map((participation) => {
    const dayNumber = participation.day?.dayNumber ?? null;
    const isOwnDayLocked = dayNumber !== null && isDayLocked(dayNumber);
    const isGuest = participation.userId === null && participation.guestName !== null;
    const mayEditTea = canEditTea(session.user.role, {
      editionStatus: edition.status,
      isDayPlayed: isOwnDayLocked,
      isOwn: participation.userId === session.user.id,
    });
    const { tea } = participation;
    return {
      canUnenrol: acceptsEnrolments && !isOwnDayLocked,
      dayId: participation.day?.id ?? null,
      dayNumber,
      editableTeaId: tea !== null && mayEditTea ? tea.id : null,
      email: participation.userId === null ? null : (emails.get(participation.userId) ?? null),
      // A guest's link opens their tea, so it is handed out only while that tea can still be saved.
      guestLink: isGuest && acceptsEnrolments ? { token: participation.guestToken } : null,
      id: participation.id,
      isGuest,
      isOwnDayLocked,
      name: toParticipantName(participation) ?? DELETED_ACCOUNT,
      // An archived edition is over: its teas are what they were, and 2025's predate the type and the ingredients.
      tea:
        tea !== null && !acceptsEnrolments
          ? ARCHIVED_TEA
          : toTeaCompleteness(
              tea === null
                ? null
                : {
                    infusionTime: tea.infusionTime,
                    ingredientCount: tea._count.ingredients,
                    name: tea.name,
                    teaType: tea.teaType,
                    temperature: tea.temperature,
                  },
            ),
      teaName: tea?.name ?? null,
    };
  });

  const today = toDateNumber(toMadridDateTime(now));
  const todayNumber =
    edition.status === EditionStatus.ACTIVE
      ? (Array.from({ length: calendarLength }, (_, index) => index + 1).find(
          (dayNumber) => toDateNumber(toEditionDate(year, dayNumber)) === today,
        ) ?? null)
      : null;

  // The calendar runs from 1 to N, N being the number of participants; a day row exists only once someone was placed.
  const holders = new Map(
    enrolled.flatMap((person) => (person.dayNumber === null ? [] : [[person.dayNumber, person]])),
  );
  const dayRows = new Map(days.map((day) => [day.dayNumber, day]));
  const calendar: Array<EditionCalendarDay> = Array.from({ length: calendarLength }, (_, index) => {
    const dayNumber = index + 1;
    const holder = holders.get(dayNumber) ?? null;
    const isOpened = getDaySchedule(dayNumber, editionInfo, now).isReleased;
    return {
      dayId: dayRows.get(dayNumber)?.id ?? null,
      dayNumber,
      guessCount: guessCounts.get(dayNumber) ?? 0,
      holder,
      isLocked: isDayLocked(dayNumber),
      isOpened,
      strip: toDayStripState(
        { dayNumber, isHeld: holder !== null, isOpened, teaStatus: holder?.tea.status ?? "missing" },
        todayNumber,
      ),
    };
  });

  // Without a day, or with a leftover day above the calendar: both still need a place in it.
  const unplaced = enrolled
    .filter((person) => person.dayNumber === null || person.dayNumber > calendarLength)
    .toSorted((first, second) => first.name.localeCompare(second.name, "es"));

  // Day rows above the calendar that nobody holds. Only an admin deletes them, so nobody else is shown them.
  const outsideDays: Array<OutsideDay> = isAdmin
    ? days
        .filter((day) => day.dayNumber > calendarLength && !holders.has(day.dayNumber))
        .map((day) => ({
          dayId: day.id,
          dayNumber: day.dayNumber,
          guessCount: day._count.guesses,
          isReleased: getDaySchedule(day.dayNumber, editionInfo, now).isReleased,
        }))
    : [];

  // Convenience only: the action authorises the admin and the service demands an active edition.
  const showsBadgeRecalculation =
    isAdmin && edition.status === EditionStatus.ACTIVE && toEditionBadgeKeys(year).length > 0;

  const enrolledUserIds = new Set(participations.map((participation) => participation.userId));
  const candidates: Array<EditionCandidate> = users
    .filter((user) => !enrolledUserIds.has(user.id))
    .map((user) => ({ email: user.email, name: user.username, userId: user.id }))
    .toSorted((first, second) => first.name.localeCompare(second.name, "es"));

  return (
    <PageContainer className="flex flex-col gap-4 xl:max-w-shell" width="wide">
      <EditionWorkspace
        acceptsEnrolments={acceptsEnrolments}
        backLink={
          <Link
            aria-label="Volver a ediciones"
            className="grid size-11 shrink-0 place-items-center rounded-full text-brand-foreground hover:bg-brand-foreground/10 focus-visible:focus-ring"
            href="/editions"
          >
            <ChevronLeft aria-hidden="true" className="size-7" />
          </Link>
        }
        calendar={calendar}
        candidates={candidates}
        editionName={edition.name}
        enrolledCount={enrolled.length}
        outsideDays={outsideDays}
        status={edition.status}
        unplaced={unplaced}
        year={year}
      />
      {showsBadgeRecalculation && (
        // An active edition always has the phone's fixed bar, and the workspace's spacer for it now sits above this.
        <section
          aria-labelledby="edition-badges"
          className="mb-16 flex flex-col items-start gap-3 rounded-3xl bg-card p-4 text-card-foreground shadow-sm sm:p-5 lg:mb-0"
        >
          <h2 className="text-lg font-semibold" id="edition-badges">
            Logros
          </h2>
          <p className="text-sm text-muted-foreground">
            Recalcula los logros con lo revelado hasta ahora. Se puede repetir: nunca baja un nivel.
          </p>
          <RecalculateBadgesButton year={year} />
        </section>
      )}
    </PageContainer>
  );
}
