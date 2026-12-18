import type { Metadata } from "next";

import * as Sentry from "@sentry/nextjs";
import { Unlink } from "lucide-react";
import { cookies } from "next/headers";

import { saveGuestStoryPartsAction, saveGuestTeaAction } from "@/app/actions/teaInfoActions";
import PageContainer from "@/components/PageContainer";
import StoryPartsForm from "@/components/tea-form/StoryPartsForm";
import TeaDayPreview from "@/components/tea-form/TeaDayPreview";
import TeaLockedBanner from "@/components/tea-form/TeaLockedBanner";
import TeaInfoForm, { NO_DAY_TEXT } from "@/components/TeaInfoForm";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Role } from "@/generated/prisma/enums";
import { getAdvienteaDayState, toOpenStoryParts } from "@/lib/advientea-rules";
import { getAllIngredients, getEditionInfo, getGuestParticipationByToken, isParticipationDayPlayed } from "@/lib/dal";
import { toPlayedGuessText } from "@/lib/day-view";
import { GUEST_COOKIE } from "@/lib/guest-cookie";
import { toIngredientOptions } from "@/lib/utils";

export const metadata: Metadata = {
  robots: { follow: false, index: false },
};

function GuestNotice({ children, icon, title }: { children: React.ReactNode; icon: React.ReactNode; title: string }) {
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

/** A guest's tea, opened by the cookie their secret link left. The token itself is never rendered. */
export default async function GuestPage() {
  const token = (await cookies()).get(GUEST_COOKIE)?.value;
  const participation = token ? await getGuestParticipationByToken(token) : null;
  if (!participation) {
    return (
      <GuestNotice icon={<Unlink />} title="Enlace no válido">
        Este enlace no es válido o ha caducado. Pide uno nuevo al Geren<span className="italic">Té</span>.
      </GuestNotice>
    );
  }
  // A guest has no account: the participation is what tells their errors apart.
  Sentry.setUser({ id: `guest:${participation.id}` });

  // A played day only protects a tea that exists: one still missing can be uploaded late.
  if (participation.tea !== null && (await isParticipationDayPlayed(participation.id))) {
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
        bringerName={participation.guestName}
        day={day}
        guessText={toPlayedGuessText(schedule)}
        notice={
          <>
            <TeaLockedBanner
              dayId={day?.id}
              greeting={`Hola, ${participation.guestName}.`}
              openStoryParts={openStoryParts}
            />
            {openStoryParts.length > 0 && (
              <StoryPartsForm
                action={saveGuestStoryPartsAction}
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
      action={saveGuestTeaAction}
      cancelHref="/"
      day={participation.day}
      greeting={`Hola, ${participation.guestName}.`}
      ingredientCatalogue={toIngredientOptions(await getAllIngredients())}
      noDayText={NO_DAY_TEXT}
      preview={
        participation.tea && (
          <TeaDayPreview bringerName={participation.guestName} day={participation.day} tea={participation.tea} />
        )
      }
      tea={participation.tea}
    />
  );
}
