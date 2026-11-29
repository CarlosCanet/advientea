import { Hourglass } from "lucide-react";
import { redirect } from "next/navigation";

import { saveMyTeaAction } from "@/app/actions/teaInfoActions";
import TeaDayPreview from "@/components/tea-form/TeaDayPreview";
import TeaLockedBanner from "@/components/tea-form/TeaLockedBanner";
import TeaInfoForm, { NO_DAY_TEXT } from "@/components/TeaInfoForm";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { canEditTea } from "@/lib/advientea-rules";
import { getOpenParticipationByUserId, getSession, isParticipationDayPlayed } from "@/lib/dal";

interface MyTeaNoticeProps {
  children: React.ReactNode;
  icon: React.ReactNode;
  title: string;
}

function MyTeaNotice({ children, icon, title }: MyTeaNoticeProps) {
  return (
    <div className="flex flex-col justify-center items-center mx-5 mt-5 gap-3">
      <Empty className="max-w-xl rounded-2xl bg-card p-6 text-card-foreground shadow-sm sm:p-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">{icon}</EmptyMedia>
          <EmptyTitle>
            <h1 className="font-display text-3xl">{title}</h1>
          </EmptyTitle>
          <EmptyDescription className="text-base text-foreground">{children}</EmptyDescription>
        </EmptyHeader>
      </Empty>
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
      <MyTeaNotice icon={<Hourglass />} title="Sin inscripción">
        Todavía no estás inscrito en ninguna edición. Cuando el Geren<span className="italic">Té</span> te inscriba,
        podrás subir aquí tu té.
      </MyTeaNotice>
    );
  }

  const mayEdit = canEditTea(session.user.role, {
    editionStatus: participation.edition.status,
    // A played day only protects a tea that exists: one still missing can be uploaded late.
    isDayPlayed: participation.tea !== null && (await isParticipationDayPlayed(participation.id)),
    isOwn: true,
  });
  if (!mayEdit) {
    const banner = <TeaLockedBanner dayId={participation.day?.id} />;
    return participation.tea ? (
      <TeaDayPreview
        bringerName={session.user.username}
        day={participation.day}
        notice={banner}
        tea={participation.tea}
      />
    ) : (
      <div className="mx-auto w-full max-w-xl px-4 pt-5 sm:px-5">{banner}</div>
    );
  }

  return (
    <TeaInfoForm
      action={saveMyTeaAction}
      day={participation.day}
      noDayText={NO_DAY_TEXT}
      preview={
        participation.tea && (
          <TeaDayPreview bringerName={session.user.username} day={participation.day} tea={participation.tea} />
        )
      }
      tea={participation.tea}
    />
  );
}
