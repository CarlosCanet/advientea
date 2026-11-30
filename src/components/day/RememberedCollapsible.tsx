"use client";

import { ChevronDown } from "lucide-react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useRememberedOpen } from "@/lib/use-remembered-open";

interface RememberedCollapsibleProps {
  children: React.ReactNode;
  dayId: string;
  section: string;
  /** The `h3` that opens and folds it. */
  title: React.ReactNode;
}

/** A part of a day's story that folds under its heading and stays as the reader left it on that day. */
export default function RememberedCollapsible({ children, dayId, section, title }: RememberedCollapsibleProps) {
  const [isOpen, setIsOpen] = useRememberedOpen(dayId, section);
  return (
    <Collapsible onOpenChange={setIsOpen} open={isOpen}>
      <h3>
        <CollapsibleTrigger className="group/trigger -mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-2 rounded-xl px-2 text-left text-base font-semibold outline-none hover:bg-popover/60 focus-visible:focus-ring">
          <span className="min-w-0 flex-1">{title}</span>
          <ChevronDown
            aria-hidden="true"
            className="size-5 shrink-0 text-primary transition-transform group-data-panel-open/trigger:rotate-180 motion-reduce:transition-none"
          />
        </CollapsibleTrigger>
      </h3>
      {/* `hidden="until-found"` keeps the panel's box, so its spacing lives inside. */}
      <CollapsibleContent hiddenUntilFound={true}>
        <div className="pt-2 pb-1">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
