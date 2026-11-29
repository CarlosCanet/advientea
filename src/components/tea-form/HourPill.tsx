import { Clock } from "lucide-react";

/** When a part of the story starts to show on the day, as a pill under its heading. */
export default function HourPill({ children, id }: Readonly<{ children: React.ReactNode; id?: string }>) {
  return (
    <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-popover px-3 py-1 text-sm font-medium" id={id}>
      <Clock aria-hidden="true" className="size-4 shrink-0 text-primary" />
      {children}
    </p>
  );
}
