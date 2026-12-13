"use client";

import { useTransition } from "react";

import { recalculateEditionBadgesAction } from "@/app/actions/editionActions";
import { Button } from "@/components/ui/button";
import { toActionResponse } from "@/lib/action-response";
import { showActionToast } from "@/lib/action-toast";

/** No confirmation: recalculating again changes nothing that was already earned. */
export default function RecalculateBadgesButton({ year }: { year: number }) {
  const [isPending, startTransition] = useTransition();

  const recalculate = () => {
    startTransition(async () => {
      showActionToast(
        await toActionResponse(
          recalculateEditionBadgesAction(year),
          "No se pudieron recalcular los logros. Inténtalo de nuevo.",
        ),
      );
    });
  };

  return (
    <Button disabled={isPending} onClick={recalculate} type="button" variant="outline">
      {isPending ? "Recalculando…" : "Recalcular logros"}
    </Button>
  );
}
