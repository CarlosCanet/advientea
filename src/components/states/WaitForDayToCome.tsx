import { CalendarDays } from "lucide-react";
import Link from "next/link";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { toDayOpeningLabel } from "@/lib/day-view";

interface WaitForDayToComeProps {
  dayNumber: number;
  year: number;
}
export default function WaitForDayToCome({ dayNumber, year }: WaitForDayToComeProps) {
  return (
    <PageContainer className="flex flex-col items-center gap-4" width="narrow">
      <PageHeader subtitle={toDayOpeningLabel(year, dayNumber)} title={`Día ${dayNumber}`} />
      <Link className={buttonVariants({ className: "bg-card", variant: "outline" })} href="/teaDay">
        <CalendarDays data-icon="inline-start" />
        Volver al calendario
      </Link>
    </PageContainer>
  );
}
