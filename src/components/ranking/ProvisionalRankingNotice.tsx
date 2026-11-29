import { Info } from "lucide-react";

import { Alert, AlertTitle } from "@/components/ui/alert";

export default function ProvisionalRankingNotice() {
  return (
    <Alert className="rounded-2xl shadow-sm" role="status">
      <Info aria-hidden="true" />
      <AlertTitle className="font-normal text-pretty">
        Ranking provisional: los puntos por acertar quién propuso cada té se suman el último día, cuando se revelan los
        nombres.
      </AlertTitle>
    </Alert>
  );
}
