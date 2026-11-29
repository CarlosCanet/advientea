"use client";

import { cn } from "cn";
import { Check, Circle } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

interface ChoiceOption {
  label: string;
  value: boolean;
}

interface ChoiceGroupProps {
  /** The id of the element that shows this group's error, when it has one. */
  errorId?: string;
  legend: string;
  /** The field it submits, as "true" or "false". */
  name: string;
  onValueChange: (value: boolean) => void;
  /** The two options, in the order they show. */
  options: readonly [ChoiceOption, ChoiceOption];
  /** The surface it sits on: honey on InformaTé's dark panel, dark green on a light card. */
  tone: "dark" | "light";
  value: boolean;
}

const TONES = {
  dark: {
    checked: "border-honey bg-honey text-honey-foreground",
    legend: "text-popover/80",
    unchecked: "border-popover/50 text-popover hover:bg-popover/15",
  },
  light: {
    checked: "border-foreground bg-foreground text-popover",
    legend: "text-foreground",
    unchecked: "border-foreground/60 bg-popover/60 text-foreground hover:bg-popover",
  },
} as const;

/**
 * A yes/no question as two segmented options. The chosen one is filled with a check, the other an outline with an
 * empty circle, so the two read apart without colour. It submits through its own hidden input, as the switches did.
 */
export default function ChoiceGroup({ errorId, legend, name, onValueChange, options, tone, value }: ChoiceGroupProps) {
  const legendId = useId();
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const colours = TONES[tone];
  // React's reset after a form action puts each radio's hidden input back to its first state behind Base UI's back,
  // and a click on an input that is already checked changes nothing. Runs after every commit, the reset's too.
  useLayoutEffect(() => {
    inputs.current.forEach((input, optionValue) => {
      const isChecked = optionValue === String(value);
      if (input.checked !== isChecked) {
        input.checked = isChecked;
      }
    });
  });
  return (
    <fieldset className="flex min-w-0 flex-col">
      <legend className={cn("mb-2 text-sm font-medium", colours.legend)} id={legendId}>
        {legend}
      </legend>
      <RadioGroup
        aria-describedby={errorId}
        aria-invalid={errorId ? true : undefined}
        aria-labelledby={legendId}
        className="grid-cols-2"
        onValueChange={(next) => onValueChange(next === "true")}
        value={String(value)}
      >
        {options.map((option) => {
          const optionValue = String(option.value);
          const isChecked = option.value === value;
          return (
            <RadioGroupItem
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border-2 px-3 py-1.5 text-center text-sm font-semibold transition-colors motion-reduce:transition-none [&_svg]:size-4 [&_svg]:shrink-0",
                isChecked ? colours.checked : colours.unchecked,
              )}
              inputRef={(element: HTMLInputElement | null) => {
                if (element) {
                  inputs.current.set(optionValue, element);
                }
                return () => {
                  inputs.current.delete(optionValue);
                };
              }}
              key={optionValue}
              value={optionValue}
            >
              {isChecked ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}
              {option.label}
            </RadioGroupItem>
          );
        })}
      </RadioGroup>
      <input name={name} type="hidden" value={value ? "true" : "false"} />
    </fieldset>
  );
}
