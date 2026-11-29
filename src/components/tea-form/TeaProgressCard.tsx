"use client";

import { cn } from "cn";
import { Check, CircleAlert, CircleCheck, Eye, Info, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import type { TeaProgress, TeaProgressItem, TeaProgressKey, TeaProgressStatus } from "@/lib/tea-progress";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import SideCard from "@/components/day/SideCard";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useGoBack } from "@/lib/use-go-back";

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
              <StatusMark status={item.status} />
              <span className="min-w-0 flex-1 text-base font-medium">{ITEM_LABELS[item.key]}</span>
              <span className="shrink-0 text-sm text-muted-foreground">
                <span className="sr-only">: </span>
                {STATUS_TEXTS[item.status]}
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
  /** Why the save cannot start: the new images weigh too much. */
  budgetMessage: null | string;
  budgetMessageId: string;
  /** Where "Cancelar" goes when there is no page of this app to go back to, such as a tab opened from a link. */
  cancelHref: string;
  formError: string | undefined;
  isPending: boolean;
  onGoTo: (key: TeaProgressKey) => void;
  onPreview: () => void;
  /** Why "Ver mi día" cannot open, or null when it can. */
  previewBlockedReason: null | string;
  previewButtonRef: React.Ref<HTMLButtonElement>;
  progress: TeaProgress;
  saveButtonRef: React.Ref<HTMLButtonElement>;
  submitLabel: string;
}

/** "Cómo va tu día": what is saved, what changed, what is missing; and the form's buttons. In the place of the game. */
export default function TeaProgressCard({
  budgetMessage,
  budgetMessageId,
  cancelHref,
  formError,
  isPending,
  onGoTo,
  onPreview,
  previewBlockedReason,
  previewButtonRef,
  progress,
  saveButtonRef,
  submitLabel,
}: TeaProgressCardProps) {
  const reasonId = useId();
  const goBack = useGoBack();
  return (
    // Sticky from xl, so it scrolls on its own when the screen is shorter than the card.
    <SideCard
      className="xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:overscroll-contain"
      headingId={DAY_SECTION_IDS.progress}
      title="Cómo va tu día"
    >
      <Verdict progress={progress} />
      <ProgressList items={progress.items.filter((item) => item.required)} onGoTo={onGoTo} title="Imprescindible" />
      <ProgressList items={progress.items.filter((item) => !item.required)} onGoTo={onGoTo} title="Si te apetece" />

      {formError && (
        <p className="text-sm text-destructive" role="alert">
          {formError}
        </p>
      )}
      {budgetMessage && (
        <p className="text-sm text-destructive" id={budgetMessageId}>
          {budgetMessage}
        </p>
      )}

      <div className="flex flex-col gap-2 border-t border-foreground/15 pt-4">
        {/* Focusable while pending, so the focus is not dropped to the page when the save starts. */}
        <Button
          aria-describedby={budgetMessage ? budgetMessageId : undefined}
          className="w-full data-disabled:opacity-50 data-disabled:active:not-aria-[haspopup]:translate-y-0"
          disabled={isPending}
          focusableWhenDisabled
          ref={saveButtonRef}
          size="lg"
          type="submit"
        >
          {isPending && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Link className={buttonVariants({ size: "lg", variant: "outline" })} href={cancelHref} onClick={goBack}>
            Cancelar
          </Link>
          <Button
            aria-describedby={previewBlockedReason ? reasonId : undefined}
            className="data-disabled:cursor-not-allowed data-disabled:opacity-60 data-disabled:hover:bg-transparent data-disabled:active:not-aria-[haspopup]:translate-y-0"
            disabled={previewBlockedReason !== null}
            focusableWhenDisabled
            onClick={onPreview}
            ref={previewButtonRef}
            size="lg"
            type="button"
            variant="outline"
          >
            <Eye data-icon="inline-start" />
            Ver mi día
          </Button>
        </div>
        {previewBlockedReason && (
          <p className="flex items-start gap-1.5 text-sm" id={reasonId}>
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {previewBlockedReason}
          </p>
        )}
      </div>
    </SideCard>
  );
}
