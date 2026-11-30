"use client";

import { Eye, Info } from "lucide-react";
import Link from "next/link";
import { useId } from "react";

import BrandText from "@/components/BrandText";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useGoBack } from "@/lib/use-go-back";

/** The row is repeated in every phone tab: the form finds the copy in sight by these. */
export const SAVE_BUTTON_SELECTOR = "[data-tea-save]";
export const PREVIEW_BUTTON_SELECTOR = "[data-tea-preview]";

interface TeaFormActionsProps {
  /** Why the save cannot start: the new images weigh too much. */
  budgetMessage: null | string;
  /** Where "Cancelar" goes when there is no page of this app to go back to, such as a tab opened from a link. */
  cancelHref: string;
  formError: string | undefined;
  isPending: boolean;
  onPreview: () => void;
  /** Why "Ver mi día" cannot open, or null when it can. */
  previewBlockedReason: null | string;
  submitLabel: string;
}

/** The tea form's buttons: stacked on phones, save first; from `lg` one row on the right, save rightmost. */
export default function TeaFormActions({
  budgetMessage,
  cancelHref,
  formError,
  isPending,
  onPreview,
  previewBlockedReason,
  submitLabel,
}: TeaFormActionsProps) {
  const budgetMessageId = useId();
  const reasonId = useId();
  const goBack = useGoBack();
  return (
    <div className="flex flex-col gap-3">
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
      <div className="flex flex-col gap-2">
        {/* Focusable while pending, so the focus is not dropped to the page when the save starts. */}
        <Button
          aria-describedby={budgetMessage ? budgetMessageId : undefined}
          className="data-disabled:opacity-50 data-disabled:active:not-aria-[haspopup]:translate-y-0"
          data-tea-save=""
          disabled={isPending}
          focusableWhenDisabled
          size="lg"
          type="submit"
        >
          {isPending && <Spinner data-icon="inline-start" />}
          {submitLabel}
        </Button>
        <Button
          aria-describedby={previewBlockedReason ? reasonId : undefined}
          className="data-disabled:cursor-not-allowed data-disabled:opacity-60 data-disabled:hover:bg-transparent data-disabled:active:not-aria-[haspopup]:translate-y-0"
          data-tea-preview=""
          disabled={previewBlockedReason !== null}
          focusableWhenDisabled
          onClick={onPreview}
          size="lg"
          type="button"
          variant="outline"
        >
          <Eye data-icon="inline-start" />
          Ver mi día
        </Button>
        <Link className={buttonVariants({ size: "lg", variant: "outline" })} href={cancelHref} onClick={goBack}>
          Cancelar
        </Link>
      </div>
      {previewBlockedReason && (
        <p className="flex items-start gap-1.5 text-sm" id={reasonId}>
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <BrandText>{previewBlockedReason}</BrandText>
        </p>
      )}
    </div>
  );
}
