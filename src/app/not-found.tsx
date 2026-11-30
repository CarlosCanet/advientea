import Image from "next/image";
import Link from "next/link";

import PageContainer from "@/components/PageContainer";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

function notFound() {
  return (
    <PageContainer width="narrow">
      <Empty className="w-full rounded-2xl bg-card p-6 text-card-foreground shadow-sm sm:p-10">
        <EmptyHeader>
          <EmptyMedia>
            <Image alt="" className="h-auto w-48 rounded-xl" height={480} priority src="/notFound.gif" width={332} />
          </EmptyMedia>
          <EmptyTitle>
            <h1 className="font-display text-3xl">
              Parece que no <span className="italic">Té</span> encuentras
            </h1>
          </EmptyTitle>
          <EmptyDescription className="text-base text-foreground">Error 404</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link className={buttonVariants()} href="/">
            Volver al inicio
          </Link>
        </EmptyContent>
      </Empty>
    </PageContainer>
  );
}
export default notFound;
