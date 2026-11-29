"use client";

import { ArrowLeft } from "lucide-react";
import { createContext, useContext, useId } from "react";

import { Button } from "@/components/ui/button";

interface TeaPreviewContextValue {
  /** Takes the page back to the form. */
  exit: () => void;
  /** The banner's heading, which takes the focus when the preview opens. */
  headingRef: React.Ref<HTMLHeadingElement>;
}

/** Given by the tea form while it shows the preview, which the server built and the banner sits in. */
export const TeaPreviewContext = createContext<null | TeaPreviewContextValue>(null);

/** The honey banner over the preview: what it is, and the way back to the form. */
export default function PreviewBanner() {
  const preview = useContext(TeaPreviewContext);
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="mb-5 flex flex-col gap-3 rounded-2xl bg-honey p-5 text-honey-foreground shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold outline-none" id={headingId} ref={preview?.headingRef} tabIndex={-1}>
          Vista previa
        </h2>
        <p className="text-base">Así verán los demás tu día, con todo desvelado. Solo se ve lo guardado.</p>
      </div>
      {preview && (
        <Button
          className="shrink-0 bg-honey-foreground text-label hover:bg-honey-foreground/85"
          onClick={preview.exit}
          size="lg"
          type="button"
        >
          <ArrowLeft data-icon="inline-start" />
          Volver a editar
        </Button>
      )}
    </section>
  );
}
