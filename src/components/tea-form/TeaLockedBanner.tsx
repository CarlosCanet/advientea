import { cn } from "cn";
import { Lock } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

interface TeaLockedBannerProps {
  /** The participant's day, to link to it; none when they hold no day. */
  dayId?: string;
  /** A line above the title, such as the guest's greeting. */
  greeting?: string;
}

/** The preview's honey banner for a played tea: the day shows read-only under it, since the tea can no longer change. */
export default function TeaLockedBanner({ dayId, greeting }: TeaLockedBannerProps) {
  return (
    <section
      className="mb-5 flex flex-col gap-3 rounded-2xl bg-honey p-5 text-honey-foreground shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-6"
      role="status"
    >
      <div className="flex gap-3">
        <Lock aria-hidden="true" className="mt-1 size-5 shrink-0" />
        <div className="flex flex-col gap-1">
          {greeting && <p className="text-base">{greeting}</p>}
          <h2 className="text-xl font-semibold">Ya no se puede cambiar</h2>
          <p className="text-base">
            Tu día ya ha abierto y tu <span className="italic">té</span> ya no se puede cambiar. Si hay un error, avisa
            al Geren
            <span className="italic">Té</span>.
          </p>
        </div>
      </div>
      {dayId && (
        <Link
          className={cn(
            buttonVariants({ size: "lg" }),
            "shrink-0 bg-honey-foreground text-label hover:bg-honey-foreground/85",
          )}
          href={`/teaDay/${dayId}`}
        >
          Ver tu día
        </Link>
      )}
    </section>
  );
}
