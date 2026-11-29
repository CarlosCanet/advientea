import { Trophy } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

export default function RankingForParticipantsOnly() {
  return (
    <Empty className="rounded-2xl bg-card p-8 text-card-foreground shadow-sm">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Trophy />
        </EmptyMedia>
        <EmptyTitle className="text-base">El ranking es solo para quienes participan en esta edición.</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Link className={buttonVariants()} href="/teaDay">
          Ver el calendario
        </Link>
      </EmptyContent>
    </Empty>
  );
}
