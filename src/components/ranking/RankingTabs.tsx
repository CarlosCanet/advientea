import { cn } from "cn";
import { CalendarDays, Trophy } from "lucide-react";
import Link from "next/link";

type RankingTab = "daily" | "edition";

const TABS: ReadonlyArray<{ href: string; icon: React.ReactNode; key: RankingTab; label: string }> = [
  { href: "/ranking", icon: <Trophy aria-hidden="true" className="size-4.5" />, key: "edition", label: "Edición" },
  {
    href: "/ranking/day",
    icon: <CalendarDays aria-hidden="true" className="size-4.5" />,
    key: "daily",
    label: "Diario",
  },
];

/** The edition and the daily rankings as two links on the band: a rail whose current segment is a light pill. */
export default function RankingTabs({ current }: Readonly<{ current: RankingTab }>) {
  return (
    <nav aria-label="Rankings" className="mt-2 w-full max-w-80">
      <ul className="grid grid-cols-2 gap-1 rounded-full bg-brand-foreground/9 p-1 ring-1 ring-brand-foreground/22 ring-inset">
        {TABS.map((tab) => {
          const isCurrent = tab.key === current;
          return (
            <li className="flex" key={tab.key}>
              <Link
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-3 font-medium outline-none focus-visible:focus-ring",
                  isCurrent ? "bg-popover font-semibold text-popover-foreground shadow-sm" : "hover:bg-white/25",
                )}
                href={tab.href}
              >
                {tab.icon}
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
