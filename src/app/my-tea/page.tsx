import { redirect } from "next/navigation";

import { saveMyTeaAction } from "@/app/actions/teaInfoActions";
import TeaInfoForm from "@/components/TeaInfoForm";
import TeaLockedBanner from "@/components/ui/TeaLockedBanner";
import { canEditTea } from "@/lib/advientea-rules";
import { getOpenParticipationByUserId, getSession, isParticipationDayPlayed } from "@/lib/dal";

function MyTeaNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col justify-center items-center mx-5 mt-5 gap-3">
      <div className="card w-full max-w-xl bg-neutral text-neutral-content card-xl shadow-sm">
        <div className="card-body items-center text-center gap-4">{children}</div>
      </div>
    </div>
  );
}

export default async function MyTeaPage() {
  const session = await getSession();
  if (!session) {
    redirect("/sign-in");
  }
  const participation = await getOpenParticipationByUserId(session.user.id);
  if (!participation) {
    return (
      <MyTeaNotice>
        <p className="font-[Griffy] text-2xl">
          Todavía no estás inscrito en ninguna edición. Cuando el Geren<span className="italic">Té</span> te inscriba,
          podrás subir aquí tu té.
        </p>
      </MyTeaNotice>
    );
  }

  const mayEdit = canEditTea(session.user.role, {
    editionStatus: participation.edition.status,
    // A played day only protects a tea that exists: one still missing can be uploaded late.
    isDayPlayed: participation.tea !== null && (await isParticipationDayPlayed(participation.id)),
    isOwn: true,
  });
  const heading = `Tu té · ${participation.edition.name}`;
  const subheading = participation.day
    ? `Día ${participation.day.dayNumber}`
    : "Aún no tienes día: el té se queda contigo cuando te lo den.";
  if (!mayEdit) {
    return (
      <div className="flex flex-col">
        <TeaLockedBanner dayId={participation.day?.id} />
        <div className="flex justify-center">
          <TeaInfoForm heading={heading} readOnly subheading={subheading} tea={participation.tea} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center">
      <TeaInfoForm action={saveMyTeaAction} heading={heading} subheading={subheading} tea={participation.tea} />
    </div>
  );
}
