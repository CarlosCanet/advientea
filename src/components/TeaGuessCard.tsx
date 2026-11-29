import Link from "next/link";
import { notFound } from "next/navigation";
import { BsFillPatchQuestionFill } from "react-icons/bs";

import { TeaType } from "@/generated/prisma/enums";
import { getAdvienteaDayState } from "@/lib/advientea-rules";
import { getAllIngredients, getAssignees, getDayById, getDayForGuessing, getEditionInfo, getSession } from "@/lib/dal";
import { isEditionInsider } from "@/lib/services/edition-access-service";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { SelectOption } from "@/lib/types";
import { TEA_TYPE_LABELS, toParticipantName } from "@/lib/utils";

import TeaGuessForm from "./TeaGuessForm";

interface TeaGuessCardProps {
  dayId: string;
}
export default async function TeaGuessCard({ dayId }: TeaGuessCardProps) {
  const session = await getSession();
  if (!session) {
    return null;
  }
  const viewer = { role: session.user.role, userId: session.user.id };

  const teaTypeOptions: SelectOption[] = Object.values(TeaType)
    .map((val) => ({
      id: val,
      name: TEA_TYPE_LABELS[val] ?? val,
    }))
    .toSorted((type1, type2) => type1.name.localeCompare(type2.name));

  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  if (!(await isEditionInsider(viewer, day.year))) {
    return null;
  }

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
  const canGuessTea = await canUserGuessTea(dayId, viewer);
  const canGuessPerson = await canUserGuessPerson(dayId, viewer);
  const advienteaDayState = getAdvienteaDayState(
    day.dayNumber,
    await getEditionInfo(day.year),
    session.user.role,
    false,
  );
  const isAssignee = dayForGuessing?.participation?.user?.id === session.user.id;

  return (
    <div className="card w-full max-w-xl bg-base-200 card-xl shadow-md border border-primary/20 mb-5">
      <div className="card-body items-center">
        <h2 className="card-title font-semibold gap-4 text-4xl items">
          <BsFillPatchQuestionFill />
          <div className="flex gap-0">
            Adivina<span className="italic">Té</span>
          </div>
          <BsFillPatchQuestionFill />
        </h2>

        {isAssignee ? (
          <div className="text-center p-4">
            <div className="text-xl font-bold mb-2">¡Gracias por aportar tu granito de té!</div>
            <p className="text-md">
              Como eres le proponen<span className="italic">Té</span> de hoy, no puedes participar en el juego.
            </p>
          </div>
        ) : (
          <>
            <div className="font-[Griffy] text-lg">¡ Vamos a jugar !</div>
            <TeaGuessForm
              canUserGuessPerson={canGuessPerson}
              canUserGuessTea={canGuessTea}
              dayId={dayId}
              ingredients={ingredientList}
              teaHasIngredients={teaHasIngredients}
              teaTypeOptions={teaTypeOptions}
              users={userList}
            />
          </>
        )}
        {advienteaDayState.isTeaReleased && (
          <Link className="mt-6" href={`/ranking/${dayId}`}>
            <button className="btn btn-success">Ranking de hoy</button>
          </Link>
        )}
      </div>
    </div>
  );
}
