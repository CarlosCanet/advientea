import { Hourglass } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function ProvisionalRankingNotice() {
  return (
    <Alert className="rounded-2xl bg-label shadow-sm" role="status" variant="warning">
      <Hourglass aria-hidden="true" />
      <AlertTitle className="font-semibold">Ranking provisional</AlertTitle>
      <AlertDescription className="text-pretty">
        Los puntos por acertar el Proponen<span className="italic">Té</span> de cada <span className="italic">té</span>{" "}
        se suman el último día, cuando se revelan los nombres.
      </AlertDescription>
    </Alert>
  );
}
