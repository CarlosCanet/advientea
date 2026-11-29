import { cn } from "cn";

interface SideCardProps {
  children: React.ReactNode;
  className?: string;
  headingId: string;
  title: React.ReactNode;
}

/** The day's side card, a light card under a brand band: the game on the day page, the progress on the tea form. */
export default function SideCard({ children, className, headingId, title }: SideCardProps) {
  return (
    <section
      aria-labelledby={headingId}
      className={cn("w-full overflow-hidden rounded-3xl bg-card text-card-foreground shadow-sm", className)}
    >
      <div className="bg-brand px-5 py-3 text-brand-foreground sm:px-6">
        <h2 className="font-display text-3xl leading-tight" id={headingId}>
          {title}
        </h2>
      </div>
      <div className="flex flex-col gap-4 p-5 sm:p-6">{children}</div>
    </section>
  );
}
