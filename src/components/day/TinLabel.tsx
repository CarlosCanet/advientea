import { cn } from "cn";

/**
 * A tea tin's label on the brand band: cream paper with a gold double rule. The day's tea and the tea form share it,
 * so the two cannot drift. Honey-foreground on the cream is 10:1.
 */
export default function TinLabel({ children, className }: Readonly<{ children: React.ReactNode; className?: string }>) {
  return (
    <div className={cn("min-w-0 rounded-2xl bg-label p-1.5 text-honey-foreground shadow-sm", className)}>
      <div className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl border-2 border-label-line px-4 py-3.5 text-center outline-1 -outline-offset-6 outline-label-line sm:px-6">
        {children}
      </div>
    </div>
  );
}
