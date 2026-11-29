"use client";

import { cn } from "cn";
import { useEffect, useId, useRef, useState } from "react";

interface ClampedTextProps {
  className?: string;
  text: string;
  toggleClassName?: string;
}

/** A text cut at five lines with a "Leer todo" toggle, offered only when the text is longer than that. */
export default function ClampedText({ className, text, toggleClassName }: ClampedTextProps) {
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
      if (!element.classList.contains("line-clamp-5")) {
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
    <div className="flex flex-col items-start gap-1">
      <p className={cn("whitespace-pre-line", !isExpanded && "line-clamp-5", className)} id={textId} ref={textRef}>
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
          {isExpanded ? "Leer menos" : "Leer todo"}
        </button>
      )}
    </div>
  );
}
