"use client";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cn } from "cn";

function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  return <RadioGroupPrimitive className={cn("grid w-full gap-2", className)} data-slot="radio-group" {...props} />;
}

/** One option: Base UI's radio, a `span` with the radio role and a hidden input beside it. Its look is the caller's. */
function RadioGroupItem({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root
      className={cn("outline-none focus-visible:focus-ring data-disabled:opacity-50", className)}
      data-slot="radio-group-item"
      {...props}
    />
  );
}

export { RadioGroup, RadioGroupItem };
