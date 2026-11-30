"use client";

import { cn } from "cn";
import { Check, CircleAlert, CircleCheck, Pencil, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useId } from "react";

import type { TeaProgress, TeaProgressItem, TeaProgressKey, TeaProgressStatus } from "@/lib/tea-progress";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import SideCard from "@/components/day/SideCard";
import MotionScope from "@/components/motion/MotionScope";

const ITEM_LABELS: Record<TeaProgressKey, string> = {
  informate: "InformaTé",
  part1: "Parte 1 (07:00)",
  part2: "Parte 2 (13:00)",
  part3: "Parte 3 (18:00)",
  photos: "Fotos",
  store: "Tienda",
  teaName: "Nombre, tipo e ingredientes",
  video: "Vídeo o música",
};

const STATUS_TEXTS: Record<TeaProgressStatus, string> = {
  empty: "Opcional",
  missing: "Falta",
  saved: "Guardado",
  unsaved: "Sin guardar",
};

// A brief cross-fade when a row's status changes, such as «Sin guardar» turning «Guardado».
const STATUS_FADE = {
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  initial: { opacity: 0 },
  transition: { duration: 0.18, ease: "easeOut" },
} as const;

function StatusMark({ status }: Readonly<{ status: TeaProgressStatus }>) {
  const base = "flex size-7 shrink-0 items-center justify-center rounded-full [&_svg]:size-4";
  if (status === "saved") {
    return (
      <span aria-hidden="true" className={cn(base, "bg-primary text-primary-foreground")}>
        <Check />
      </span>
    );
  }
  if (status === "unsaved") {
    return (
      <span aria-hidden="true" className={cn(base, "bg-honey text-honey-foreground")}>
        <Pencil />
      </span>
    );
  }
  if (status === "missing") {
    return <span aria-hidden="true" className={cn(base, "border-2 border-foreground")} />;
  }
  return (
    <span aria-hidden="true" className={cn(base, "border-2 border-dashed border-foreground/70 text-foreground")}>
      <Plus />
    </span>
  );
}

function ProgressList({
  items,
  onGoTo,
  title,
}: Readonly<{ items: TeaProgressItem[]; onGoTo: (key: TeaProgressKey) => void; title: string }>) {
  const titleId = useId();
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-muted-foreground" id={titleId}>
        {title}
      </h3>
      <ul aria-labelledby={titleId} className="flex flex-col">
        {items.map((item) => (
          <li key={item.key}>
            <button
              className="-mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-1 text-left outline-none hover:bg-popover/60 focus-visible:focus-ring pointer-coarse:min-h-11"
              onClick={() => onGoTo(item.key)}
              type="button"
            >
              {/* The old status leaves out of the flow, so the new one takes its place while both fade. */}
              <span className="relative shrink-0">
                <AnimatePresence initial={false} mode="popLayout">
                  <m.span className="flex" key={item.status} {...STATUS_FADE}>
                    <StatusMark status={item.status} />
                  </m.span>
                </AnimatePresence>
              </span>
              <span className="min-w-0 flex-1 text-base font-medium">{ITEM_LABELS[item.key]}</span>
              <span className="relative shrink-0 text-sm text-muted-foreground">
                <AnimatePresence anchorX="right" initial={false} mode="popLayout">
                  <m.span className="block" key={item.status} {...STATUS_FADE}>
                    <span className="sr-only">: </span>
                    {STATUS_TEXTS[item.status]}
                  </m.span>
                </AnimatePresence>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One line on the whole: a required part missing comes first; then whether anything waits to be saved. A required
 * part that is filled but changed counts as a change, not as missing.
 */
function Verdict({ progress }: Readonly<{ progress: TeaProgress }>) {
  const isMissing = progress.items.some((item) => item.required && item.status === "missing");
  const { Icon, text } = isMissing
    ? { Icon: CircleAlert, text: "Falta lo imprescindible: el nombre, el tipo y cómo prepararlo." }
    : progress.isChanged
      ? { Icon: Pencil, text: "Tienes cambios sin guardar." }
      : { Icon: CircleCheck, text: "Lo imprescindible está guardado." };
  return (
    <p aria-live="polite" className="flex items-start gap-2 text-base font-semibold">
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
      {text}
    </p>
  );
}

interface TeaProgressCardProps {
  /** Save, preview and cancel; shown here from `lg`, at the end of each tab on phones. */
  actions?: React.ReactNode;
  onGoTo: (key: TeaProgressKey) => void;
  progress: TeaProgress;
}

/** "Cómo va tu día": what is saved, what changed, what is missing. In the place of the game. */
export default function TeaProgressCard({ actions, onGoTo, progress }: TeaProgressCardProps) {
  return (
    <MotionScope>
      {/* Sticky from xl, so it scrolls on its own when the screen is shorter than the card. */}
      <SideCard
        className="xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:overscroll-contain"
        headingId={DAY_SECTION_IDS.progress}
        title="Cómo va tu día"
      >
        <Verdict progress={progress} />
        <ProgressList items={progress.items.filter((item) => item.required)} onGoTo={onGoTo} title="Imprescindible" />
        <ProgressList items={progress.items.filter((item) => !item.required)} onGoTo={onGoTo} title="Si te apetece" />
        {actions && <div className="border-t border-foreground/10 pt-4 max-lg:hidden">{actions}</div>}
      </SideCard>
    </MotionScope>
  );
}
