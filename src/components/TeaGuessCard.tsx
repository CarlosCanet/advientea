import { cn } from "cn";
import { ChevronDown, LogIn, Trophy, UserPlus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import SideCard from "@/components/day/SideCard";
import { buttonVariants } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { getAdvienteaDayState, getDaySchedule, HOURS, toHourLabel } from "@/lib/advientea-rules";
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
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { PreviousGuessValues, SelectOption } from "@/lib/types";
import { toIngredientOptions, toParticipantName, toTeaTypeOptions } from "@/lib/utils";

import TeaGuessForm from "./TeaGuessForm";

interface TeaGuessCardProps {
  dayId: string;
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
      <CollapsibleContent className="flex flex-col gap-2 rounded-xl bg-muted px-4 py-3 text-sm text-pretty text-foreground">
        <p>Nombre del té, hasta 250 puntos: cuenta cada palabra acertada, y se perdona alguna errata.</p>
        <p>Tipo, 100. Ingredientes, hasta 250: cuentan los aciertos y restan los que sobran.</p>
        <p>Autor, 200; se suman el último día, cuando se revelan los nombres.</p>
        <p>
          Si aciertas pronto, sumas más: hasta 200 extra antes de las 13:00, 140 hasta las 18:00 y 80 hasta las{" "}
          {toHourLabel(HOURS.TEA)}, en proporción a lo que aciertes del té.
        </p>
        <p>Cuenta tu último intento. Lo que no cambies conserva la hora a la que lo respondiste.</p>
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
          {isGuessingOver ? "Ya no se puede adivinar en este día." : "Entra para jugar"}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link className={buttonVariants()} href="/sign-in">
            <LogIn data-icon="inline-start" />
            Entrar
          </Link>
          <Link className={buttonVariants({ variant: "outline" })} href="/sign-up">
            <UserPlus data-icon="inline-start" />
            Crear cuenta
          </Link>
        </div>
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
    .map((participation) => ({ id: participation.id, name: toParticipantName(participation) ?? "" }))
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

  // A 2025 tea may have none: there is nothing to guess then.
  const hasIngredients = (dayForGuessing?.participation?.tea?.ingredients.length ?? 0) > 0;
  const ingredientCatalogue = toIngredientOptions(catalogue);

  const deadlineNote =
    cardState === "open"
      ? `Hasta las ${toHourLabel(HOURS.TEA)} puedes adivinar el té.`
      : "El té ya se ha desvelado. Aún puedes adivinar quién lo propone.";

  return (
    <GuessCardFrame>
      {cardState === "assignee" && (
        <div className="text-center">
          <p className="mb-2 text-lg font-semibold">¡Gracias por aportar tu granito de té!</p>
          <p className="text-base">Hoy el té lo propones tú, así que no juegas.</p>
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
          <GuessCardNote>{deadlineNote}</GuessCardNote>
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
          href={`/ranking/${dayId}`}
        >
          <Trophy data-icon="inline-start" />
          Ranking de hoy
        </Link>
      )}
    </GuessCardFrame>
  );
}
