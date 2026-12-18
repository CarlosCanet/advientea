import { Hourglass } from "lucide-react";
import { redirect } from "next/navigation";

import { saveMyStoryPartsAction, saveMyTeaAction } from "@/app/actions/teaInfoActions";
import PageContainer from "@/components/PageContainer";
import StoryPartsForm from "@/components/tea-form/StoryPartsForm";
import TeaDayPreview from "@/components/tea-form/TeaDayPreview";
import TeaLockedBanner from "@/components/tea-form/TeaLockedBanner";
import TeaInfoForm, { NO_DAY_TEXT } from "@/components/TeaInfoForm";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Role } from "@/generated/prisma/enums";
import { canEditTea, getAdvienteaDayState, toOpenStoryParts } from "@/lib/advientea-rules";
import {
  getAllIngredients,
  getEditionInfo,
  getOpenParticipationByUserId,
  getSession,
  isParticipationDayPlayed,
} from "@/lib/dal";
import { toPlayedGuessText } from "@/lib/day-view";
import { toIngredientOptions } from "@/lib/utils";

interface MyTeaNoticeProps {
  children: React.ReactNode;
  icon: React.ReactNode;
  title: string;
}

function MyTeaNotice({ children, icon, title }: MyTeaNoticeProps) {
  return (
    <PageContainer width="narrow">
      <Empty className="w-full rounded-2xl bg-card p-6 text-card-foreground shadow-sm sm:p-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">{icon}</EmptyMedia>
          <EmptyTitle>
            <h1 className="font-display text-3xl">{title}</h1>
          </EmptyTitle>
          <EmptyDescription className="text-base text-foreground">{children}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    </PageContainer>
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
        podrás subir aquí tu <span className="italic">té</span>.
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
    if (!participation.tea) {
      return (
        <PageContainer width="reading">
          <TeaLockedBanner dayId={participation.day?.id} />
        </PageContainer>
      );
    }
    const { day, tea } = participation;
    const schedule = day
      ? getAdvienteaDayState(day.dayNumber, await getEditionInfo(day.year), Role.USER)
      : {
          isPart1Released: true,
          isPart2Released: true,
          isPart3Released: true,
          isPersonNameReleased: true,
          isTeaReleased: true,
        };
    const openStoryParts = toOpenStoryParts(schedule);
    return (
      <TeaDayPreview
        bringerName={session.user.username}
        day={day}
        guessText={toPlayedGuessText(schedule)}
        notice={
          <>
            <TeaLockedBanner dayId={day?.id} openStoryParts={openStoryParts} />
            {openStoryParts.length > 0 && (
              <StoryPartsForm
                action={saveMyStoryPartsAction}
                openParts={openStoryParts}
                values={{ storyPart2: tea.story?.storyPart2 ?? "", storyPart3: tea.story?.storyPart3 ?? "" }}
              />
            )}
          </>
        }
        tea={tea}
      />
    );
  }

  return (
    <TeaInfoForm
      action={saveMyTeaAction}
      cancelHref="/"
      day={participation.day}
      ingredientCatalogue={toIngredientOptions(await getAllIngredients())}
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
