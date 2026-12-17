import { cn } from "cn";
import {
  AlarmClock,
  ChevronDown,
  Flower2,
  Leaf,
  type LucideIcon,
  Repeat,
  Sprout,
  Trophy,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import BrandText from "@/components/BrandText";
import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import SideCard from "@/components/day/SideCard";
import { buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, getDaySchedule, HOURS, toHourText } from "@/lib/advientea-rules";
import { getNow } from "@/lib/advientea-time";
import {
  getAllIngredients,
  getAssignees,
  getDayById,
  getDayForGuessing,
  getEditionInfo,
  getLastGuess,
  getSession,
} from "@/lib/dal";
import { getGuessCardState } from "@/lib/day-view";
import { toDayRankingLinkText } from "@/lib/ranking-days";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { PreviousGuessValues, SelectOption } from "@/lib/types";
import { toIngredientOptions, toParticipantName, toTeaTypeOptions } from "@/lib/utils";

import TeaGuessForm from "./TeaGuessForm";

interface TeaGuessCardProps {
  dayId: string;
}

/** Before 07:00 the game is not open yet: the card only says when it opens. */
export function GuessOpensSoonCard() {
  return (
    <GuessCardFrame>
      <p className="text-center text-lg font-medium">Podrás adivinar a partir de las {toHourText(HOURS.PART1)}.</p>
    </GuessCardFrame>
  );
}

function GuessCardFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <SideCard
      headingId={DAY_SECTION_IDS.guess}
      title={
        <>
          Adivina<span className="pr-[0.2em] italic">Té</span>
        </>
      }
    >
      {children}
    </SideCard>
  );
}

function GuessCardNote({ children }: Readonly<{ children: React.ReactNode }>) {
  return <p className="text-center text-sm text-foreground">{children}</p>;
}

// Written from `src/lib/tea-guess-scoring.ts` as it scores today; change both together.

/** The scoring help: one honey bullet per way to score, with «té» always in italics as everywhere in the brand. */
const SCORING_LINES: Array<{ detail?: React.ReactNode; icon: LucideIcon; points?: string; title: React.ReactNode }> = [
  {
    detail: "cuenta cada palabra acertada y perdona alguna errata",
    icon: Leaf,
    points: "0-250 puntos",
    title: (
      <>
        Nombre del <span className="italic">Té</span>
      </>
    ),
  },
  {
    icon: Sprout,
    points: "0-100 puntos",
    title: (
      <>
        Tipo de <span className="italic">Té</span>
      </>
    ),
  },
  {
    detail: "suman los aciertos y restan los que sobran",
    icon: Flower2,
    points: "0-250 puntos",
    title: "Ingredientes",
  },
  {
    detail: "se suman el último día",
    icon: UserRound,
    points: "0-200 puntos",
    title: (
      <>
        Proponen<span className="italic">Té</span>
      </>
    ),
  },
  {
    detail: "cuanto antes aciertes, más",
    icon: AlarmClock,
    points: "0-200 puntos",
    title: "Bonus de hora",
  },
  {
    icon: Repeat,
    title: "Puedes adivinar tantas veces como quieras: solo cuenta tu último intento.",
  },
];

function GuessScoringHelp() {
  return (
    <Collapsible className="-mt-1">
      <CollapsibleTrigger className="group/trigger mx-auto flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium outline-none hover:underline focus-visible:focus-ring">
        ¿Cómo se puntúa?
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-data-panel-open/trigger:rotate-180 motion-reduce:transition-none"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="rounded-xl bg-muted px-4 py-3 text-sm text-pretty text-foreground">
        <p className="mb-3 text-center font-display text-xl">0-1000 puntos</p>
        <ul className="flex flex-col gap-2.5">
          {SCORING_LINES.map(({ detail, icon: Icon, points, title }, i) => (
            <li className="flex items-start gap-2.5" key={i}>
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-honey text-honey-foreground"
              >
                <Icon className="size-3.5" />
              </span>
              <span>
                <span className="font-semibold">{title}</span>
                {points && <span className="tabular-nums">: {points}</span>}
                {detail && <span className="text-muted-foreground"> ({detail})</span>}
              </span>
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

export default async function TeaGuessCard({ dayId }: TeaGuessCardProps) {
  const viewer = toViewer(await getSession());
  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  const editionInfo = await getEditionInfo(day.year);
  if (!viewer) {
    // The raw schedule, because the anonymous view hides names and would close the card while users still guess the author.
    const schedule = getDaySchedule(day.dayNumber, editionInfo, getNow());
    const isGuessingOver = schedule.isTeaReleased && schedule.isPersonNameReleased;
    return (
      <GuessCardFrame>
        <p className="text-center text-lg font-medium">
          {isGuessingOver ? "Ya no se puede adivinar en este día." : "Juegan quienes participan en esta edición."}
        </p>
      </GuessCardFrame>
    );
  }
  if (!(await isEditionInsider(viewer, day.year))) {
    return null;
  }

  const teaTypeOptions = toTeaTypeOptions();

  const [dayForGuessing, participations, lastGuess, catalogue] = await Promise.all([
    getDayForGuessing(dayId),
    getAssignees(day.year),
    getLastGuess(viewer.userId, dayId),
    getAllIngredients(),
  ]);
  const previousGuess: null | PreviousGuessValues = lastGuess && {
    ingredientIds: lastGuess.guessedIngredients.map((ingredient) => ingredient.id),
    participationId: lastGuess.guessedParticipationId ?? undefined,
    personName: lastGuess.guessedPersonName ?? undefined,
    teaName: lastGuess.guessedTeaName ?? undefined,
    teaType: lastGuess.guessedTeaType ?? undefined,
  };

  const participantOptions: Array<SelectOption> = participations
    .filter((participation) => participation.userId !== viewer.userId)
    .map((participation) => ({ id: participation.id, name: toParticipantName(participation) ?? "Cuenta borrada" }))
    .toSorted((participant1, participant2) => participant1.name.localeCompare(participant2.name));
  const canGuessTea = await canUserGuessTea(dayId, viewer);
  const canGuessPerson = await canUserGuessPerson(dayId, viewer);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, viewer.role, false);
  const isAssignee = dayForGuessing?.participation?.user?.id === viewer.userId;
  const cardState = getGuessCardState({
    canGuessPerson,
    canGuessTea,
    hasTea: Boolean(dayForGuessing?.participation?.tea),
    isAssignee,
    isSignedIn: true,
  });
  if (cardState === "noTea") {
    return null;
  }
  // Before part 1 nobody can guess yet; «Podrás adivinar» is for whoever will, the author gets their own card.
  if (!advienteaDayState.isPart1Released && cardState !== "assignee") {
    return <GuessOpensSoonCard />;
  }

  // A 2025 tea may have none: there is nothing to guess then.
  const hasIngredients = (dayForGuessing?.participation?.tea?.ingredients.length ?? 0) > 0;
  const ingredientCatalogue = toIngredientOptions(catalogue);

  const deadlineNote =
    cardState === "open"
      ? `Hasta las ${toHourText(HOURS.TEA)} puedes adivinar el té.`
      : "El té ya se ha desvelado. Aún puedes adivinar su ProponenTé.";

  return (
    <GuessCardFrame>
      {cardState === "assignee" && (
        <div className="text-center">
          <p className="mb-2 text-lg font-semibold">
            ¡Gracias por aportar tu granito de <span className="italic">té</span>!
          </p>
          <p className="text-base">
            Hoy el Proponen<span className="italic">Té</span> eres tú, así que no juegas.
          </p>
        </div>
      )}
      {(cardState === "open" || cardState === "authorOnly") && (
        <>
          <TeaGuessForm
            canUserGuessPerson={canGuessPerson}
            canUserGuessTea={canGuessTea}
            dayId={dayId}
            hasIngredients={hasIngredients}
            ingredientCatalogue={ingredientCatalogue}
            participants={participantOptions}
            previousGuess={previousGuess}
            teaTypeOptions={teaTypeOptions}
          />
          <GuessCardNote>
            <BrandText>{deadlineNote}</BrandText>
          </GuessCardNote>
          <GuessScoringHelp />
        </>
      )}
      {cardState === "closed" && <p className="text-center text-lg font-medium">Ya no se puede adivinar</p>}
      {advienteaDayState.isTeaReleased && (
        <Link
          className={cn(
            buttonVariants({ size: "lg", variant: cardState === "closed" ? "default" : "outline" }),
            "w-full",
          )}
          href={editionInfo.status === EditionStatus.ACTIVE ? `/ranking/day/${day.dayNumber}` : `/ranking/${dayId}`}
        >
          <Trophy data-icon="inline-start" />
          {toDayRankingLinkText(day.year, day.dayNumber, getNow())}
        </Link>
      )}
    </GuessCardFrame>
  );
}
