import { notFound, redirect } from "next/navigation";

import { editTeaInfoAction } from "@/app/actions/teaInfoActions";
import TeaDayPreview from "@/components/tea-form/TeaDayPreview";
import TeaInfoForm from "@/components/TeaInfoForm";
import { Role } from "@/generated/prisma/enums";
import { getSession, getTeaById, getUsernameAssignedToTea } from "@/lib/dal";
import { userCanEditTea } from "@/lib/services/tea-edit-service";

/** The managers' editor for any tea. A participant edits their own on /my-tea. */
async function EditTeaInfoDayPage({ params }: { params: Promise<{ teaId: string }> }) {
  const { teaId } = await params;
  const session = await getSession();
  if (!session) {
    redirect("/");
  }
  if (session.user.role === Role.USER) {
    redirect("/my-tea");
  }
  const tea = await getTeaById(teaId);
  if (!tea || !(await userCanEditTea(session.user, tea))) {
    notFound();
  }
  const name = await getUsernameAssignedToTea(teaId);

  return (
    <TeaInfoForm
      action={editTeaInfoAction}
      cancelHref={`/editions/${tea.participation.year}`}
      day={tea.participation.day}
      heading={`Té de ${name ?? "Cuenta borrada"}`}
      noDayTitle="Sin día"
      preview={
        <TeaDayPreview
          bannerText={`Así verán los demás ${name ? `el día de ${name}` : "este día"}, con todo desvelado. Solo se ve lo guardado.`}
          bringerName={name}
          day={tea.participation.day}
          guessText="Aquí los demás adivinarán el té y quién lo trae."
          noDayTitle="Sin día"
          tea={tea}
        />
      }
      submitLabel="Guardar cambios"
      tea={tea}
      teaId={teaId}
    />
  );
}
export default EditTeaInfoDayPage;
