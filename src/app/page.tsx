import type { LucideIcon } from "lucide-react";

import { cn } from "cn";
import { MoonStar, Sun, Sunrise, Sunset } from "lucide-react";
import Link from "next/link";

import PageContainer from "@/components/PageContainer";
import AvatarNudge from "@/components/profile/AvatarNudge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { HOURS, toHourLabel } from "@/lib/advientea-rules";
import { getActiveEdition, getOpenParticipationByUserId, getSession } from "@/lib/dal";
import { needsProfilePhoto } from "@/lib/types";

const HEADER_ACTION =
  "h-auto min-h-11 px-8 py-3 text-center text-lg font-semibold whitespace-normal shadow-xl pointer-coarse:h-auto";
// "Ahora no" hands the focus here: the nudge leaves with the button that had it.
const HOME_TITLE_ID = "home-title";
const HONEY_ACTION = "bg-honey text-honey-foreground hover:bg-honey/85";
// Outline's own border is grass 12 and its hover a solid muted fill; on brand the border follows the text and the hover is the light veil of the navbar (7.35:1).
const ON_BRAND_OUTLINE = "border-brand-foreground text-brand-foreground hover:bg-white/25 hover:text-brand-foreground";

type Moment = { description: string; hour: number; icon: LucideIcon; name: string };

const MOMENTS: Array<Moment> = [
  {
    description:
      "Temperatura y tiempo de infusión, así como si hay o no cafeína presente. Y un primer copo de nieve de inspiración, con sus imágenes y su vídeo si los hay.",
    hour: HOURS.PART1,
    icon: Sunrise,
    name: "Madrugón",
  },
  {
    description: "Un segundo copo de nieve de inspiración, para hacer el día más llevadero.",
    hour: HOURS.PART2,
    icon: Sun,
    name: "Mediodía",
  },
  {
    description:
      "El último copo de nieve de inspiración: un toque de energía hasta que llegue el ansiado momento del descanso.",
    hour: HOURS.PART3,
    icon: Sunset,
    name: "Tarde",
  },
  {
    description: "Infusión seleccionada y lugar de compra (por si a alguien se le antoja).",
    hour: HOURS.TEA,
    icon: MoonStar,
    name: "Noche nocturna",
  },
];

export default async function Home() {
  const [session, edition] = await Promise.all([getSession(), getActiveEdition()]);
  const isSignedIn = session !== null;
  const isEditionActive = edition !== null;
  // Without an edition the header already offers signing in, or the participant's tea: the card does not repeat it.
  const showSignInBelow = !isSignedIn && isEditionActive;
  const showMyTeaBelow = isSignedIn && isEditionActive;
  // Off season only someone enrolled in the edition in preparation has a tea to prepare.
  const hasTeaToPrepare =
    isSignedIn && !isEditionActive && (await getOpenParticipationByUserId(session.user.id)) !== null;

  return (
    <PageContainer className="flex flex-col gap-6" outerClassName="sm:pt-16" width="narrow">
      {isSignedIn && needsProfilePhoto(session.user.image) && (
        <AvatarNudge focusAfterDismissId={HOME_TITLE_ID} userId={session.user.id} />
      )}
      <header className="relative overflow-hidden rounded-2xl bg-brand text-brand-foreground shadow-lg before:content-[''] before:absolute before:inset-0 before:bg-[url('/BackgroundSemiCircleLeaves.svg')] before:-scale-x-100 before:bg-no-repeat before:bg-left before:bg-size-[auto_100%] before:opacity-10 before:[mask-image:linear-gradient(to_right,black_15%,transparent_65%)] before:pointer-events-none">
        <div className="relative flex flex-col gap-2 p-6">
          <h1
            className="mb-4 text-center font-display text-4xl font-semibold text-brand-foreground outline-none"
            id={HOME_TITLE_ID}
            tabIndex={-1}
          >
            Advien<i>té</i>
          </h1>
          <p className="mb-6 text-center font-display text-lg">
            Bienvenides, bienvenidas, bienvenidos, a este lugar de té e infusiones, con la excusa del frío, del fin del
            otoño y de un diciembre acelerado.
          </p>
          <p className="mb-6 text-center font-display text-lg">
            Esta web nos va a servir para compartir las temperaturas y tiempos máximos de las infusiones que hemos
            decidido compartir con el resto del mundo, y también para que compartamos y disfrutemos de aquellos retazos
            de inspiración que nos acunan mientras cogemos la taza caliente con las manos frías.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {isEditionActive ? (
              <Link className={cn(buttonVariants(), HEADER_ACTION, HONEY_ACTION)} href="/teaDay">
                <span>
                  Pasa<span className="italic">Té</span> por
                  <br />
                  el Calendario
                </span>
              </Link>
            ) : isSignedIn ? (
              hasTeaToPrepare && (
                <Link className={cn(buttonVariants(), HEADER_ACTION, HONEY_ACTION)} href="/my-tea">
                  Prepara tu té
                </Link>
              )
            ) : (
              <>
                <Link className={cn(buttonVariants(), HEADER_ACTION, HONEY_ACTION)} href="/sign-in">
                  Entrar
                </Link>
                <Link
                  className={cn(buttonVariants({ variant: "outline" }), HEADER_ACTION, ON_BRAND_OUTLINE)}
                  href="/sign-up"
                >
                  Crear cuenta
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <Card className="w-full text-center">
        <CardContent className="flex flex-col gap-6">
          <p className="text-base">
            Día a día se irá publicando la información relevante a las distintas infusiones que hemos seleccionado, con
            este orden:
          </p>
          <ol className="flex flex-col divide-y divide-foreground/10 text-left">
            {MOMENTS.map(({ description, hour, icon: Icon, name }) => (
              <li className="flex items-center gap-4 py-4 first:pt-0 last:pb-0" key={name}>
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <div className="flex flex-col gap-1">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-base font-semibold">{name}</span>
                    <time className="text-sm font-medium tabular-nums" dateTime={toHourLabel(hour)}>
                      {toHourLabel(hour)}
                    </time>
                  </p>
                  <p className="text-sm">{description}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-base">Mi idea es no desvelar quién ha elegido qué infusión hasta el último día.</p>
        </CardContent>
        {(showSignInBelow || showMyTeaBelow) && (
          <CardFooter className="flex-wrap justify-center gap-3">
            {showSignInBelow && (
              <>
                <Link className={buttonVariants()} href="/sign-in">
                  Entrar
                </Link>
                <Link className={buttonVariants({ variant: "outline" })} href="/sign-up">
                  Crear cuenta
                </Link>
              </>
            )}
            {showMyTeaBelow && (
              <Link className={buttonVariants({ variant: "outline" })} href="/my-tea">
                Mi té
              </Link>
            )}
          </CardFooter>
        )}
      </Card>
    </PageContainer>
  );
}
