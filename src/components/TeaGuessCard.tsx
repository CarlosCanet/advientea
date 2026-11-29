import { cn } from "cn";
import { LogIn, Trophy, UserPlus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import { buttonVariants } from "@/components/ui/button";
import { TeaType } from "@/generated/prisma/enums";
import { getAdvienteaDayState, getDaySchedule, HOURS, toHourLabel } from "@/lib/advientea-rules";
import { getNow } from "@/lib/advientea-time";
import { getAllIngredients, getAssignees, getDayById, getDayForGuessing, getEditionInfo, getSession } from "@/lib/dal";
import { getGuessCardState } from "@/lib/day-view";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { SelectOption } from "@/lib/types";
import { TEA_TYPE_LABELS, toParticipantName } from "@/lib/utils";

import TeaGuessForm from "./TeaGuessForm";

interface TeaGuessCardProps {
  dayId: string;
}

/** The card's frame: a brand band with the title, then a light body. */
function GuessCardFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <section
      aria-labelledby={DAY_SECTION_IDS.guess}
      className="w-full overflow-hidden rounded-3xl bg-card text-card-foreground shadow-sm"
    >
      <div className="bg-brand px-5 py-3 text-brand-foreground sm:px-6">
        <h2 className="font-display text-3xl leading-tight" id={DAY_SECTION_IDS.guess}>
          Adivina<span className="pr-[0.2em] italic">Té</span>
        </h2>
      </div>
      <div className="flex flex-col gap-4 p-5 sm:p-6">{children}</div>
    </section>
  );
}

/** The quiet line under the card's main action. */
function GuessCardNote({ children }: Readonly<{ children: React.ReactNode }>) {
  return <p className="text-center text-sm text-foreground">{children}</p>;
}
export default async function TeaGuessCard({ dayId }: TeaGuessCardProps) {
  const session = await getSession();
  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  const editionInfo = await getEditionInfo(day.year);
  if (!session) {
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

  const teaTypeOptions: SelectOption[] = Object.values(TeaType)
    .map((val) => ({
      id: val,
      name: TEA_TYPE_LABELS[val] ?? val,
    }))
    .toSorted((type1, type2) => type1.name.localeCompare(type2.name));

  const [ingredients, dayForGuessing, users] = await Promise.all([
    getAllIngredients(),
    getDayForGuessing(dayId),
    getAssignees(day.year),
  ]);

  const ingredientList: Array<SelectOption> =
    ingredients?.map((ingredient) => ({ id: ingredient.id, name: ingredient.name })) ?? [];
  const teaHasIngredients: boolean = (dayForGuessing?.participation?.tea?.ingredients.length ?? 0) > 0;
  const userList: Array<SelectOption> = users
    .map((user) => ({ id: user.userId ?? "", name: toParticipantName(user) ?? "" }))
    .toSorted((user1, user2) => user1.name.localeCompare(user2.name));
  const canGuessTea = await canUserGuessTea(dayId, session.user.id);
  const canGuessPerson = await canUserGuessPerson(dayId, session.user.id);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, session.user.role, false);
  const isAssignee = dayForGuessing?.participation?.user?.id === session.user.id;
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
            ingredients={ingredientList}
            teaHasIngredients={teaHasIngredients}
            teaTypeOptions={teaTypeOptions}
            users={userList}
          />
          <GuessCardNote>{deadlineNote}</GuessCardNote>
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
