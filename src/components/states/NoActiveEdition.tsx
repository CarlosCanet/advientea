import { Hourglass } from "lucide-react";
import Link from "next/link";

import PageContainer from "@/components/PageContainer";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { getOpenParticipationByUserId, getSession } from "@/lib/dal";

/** Empty state for every page that needs an active edition: says what is going on and when to come back. */
export default async function NoActiveEdition() {
  const session = await getSession();
  // Only someone enrolled in the edition in preparation has a tea to prepare; anyone else would land on "no estás inscrito".
  const hasTeaToPrepare = session !== null && (await getOpenParticipationByUserId(session.user.id)) !== null;
  return (
    <PageContainer width="narrow">
      <Empty className="w-full rounded-2xl bg-card p-6 text-card-foreground shadow-sm sm:p-10">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Hourglass />
          </EmptyMedia>
          <EmptyTitle>
            <h1 className="font-display text-3xl">
              Advien<span className="italic">té</span> está en preparación
            </h1>
          </EmptyTitle>
          <EmptyDescription className="text-base text-foreground">
            <p>Estamos infusionando la próxima edición.</p>
            <p>El calendario vuelve a abrirse el 1 de diciembre.</p>
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center gap-3">
          {hasTeaToPrepare && (
            <Link className={buttonVariants()} href="/my-tea">
              Mientras tanto, prepara tu <span className="italic">Té</span>
            </Link>
          )}
          <Link className={buttonVariants({ variant: hasTeaToPrepare ? "outline" : "default" })} href="/">
            Volver al inicio
          </Link>
        </EmptyContent>
      </Empty>
    </PageContainer>
  );
}
