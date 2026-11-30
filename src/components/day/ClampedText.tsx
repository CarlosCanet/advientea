"use client";

import { cn } from "cn";
import { useEffect, useId, useRef, useState } from "react";

interface ClampedTextProps {
  className?: string;
  /** Where and how far it is cut: five lines unless told otherwise, such as two on phones only. */
  clampClassName?: string;
  /** The toggle's label while folded. */
  moreLabel?: string;
  text: string;
  toggleClassName?: string;
  wrapperClassName?: string;
}

/** A text cut at five lines with a "Leer todo" toggle, offered only when the text is longer than that. */
export default function ClampedText({
  clampClassName = "line-clamp-5",
  className,
  moreLabel = "Leer todo",
  text,
  toggleClassName,
  wrapperClassName,
}: ClampedTextProps) {
  const textId = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useEffect(() => {
    const element = textRef.current;
    if (!element) {
      return;
    }
    // Measured only while clamped: once expanded, the toggle must stay to fold it back.
    const observer = new ResizeObserver(() => {
      if (element.dataset.clamped !== "true") {
        return;
      }
      setIsOverflowing(element.scrollHeight > element.clientHeight + 1);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <div className={cn("flex flex-col items-start gap-1", wrapperClassName)}>
      <p
        className={cn("whitespace-pre-line", !isExpanded && clampClassName, className)}
        data-clamped={!isExpanded}
        id={textId}
        ref={textRef}
      >
        {text}
      </p>
      {isOverflowing && (
        <button
          aria-controls={textId}
          aria-expanded={isExpanded}
          className={cn(
            "min-h-8 rounded-md font-semibold underline underline-offset-4 outline-none focus-visible:focus-ring pointer-coarse:min-h-11",
            toggleClassName,
          )}
          onClick={() => setIsExpanded(!isExpanded)}
          type="button"
        >
          {isExpanded ? "Leer menos" : moreLabel}
        </button>
      )}
    </div>
  );
}
