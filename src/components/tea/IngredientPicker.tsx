"use client";

import { cn } from "cn";
import { AnimatePresence } from "motion/react";
import { useMemo } from "react";

import MotionScope from "@/components/motion/MotionScope";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { IngredientCategory } from "@/generated/prisma/enums";
import { IngredientOption } from "@/lib/types";
import { INGREDIENT_CATEGORY_LABELS } from "@/lib/utils";

interface IngredientGroup {
  category: IngredientCategory;
  items: IngredientOption[];
}

interface IngredientPickerProps {
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: boolean;
  catalogue: IngredientOption[];
  /** The id of the search box, for the field's label. */
  id: string;
  /** Styles of the search box itself, such as its placeholder's ink. */
  inputClassName?: string;
  /** At most this many can be chosen; no limit when left out. */
  max?: number;
  /** Each chosen id is submitted as a hidden input of this name. */
  name: string;
  onValueChange: (ingredientIds: string[]) => void;
  /** Styles of the box that holds the chips and the search, such as the tin label's ink. */
  chipsClassName?: string;
  placeholder?: string;
  /** The chosen ids. */
  value: string[];
}

const CATEGORY_ORDER = Object.values(IngredientCategory);

/** The catalogue by category, in the enum's order, each one alphabetical. */
function toIngredientGroups(catalogue: IngredientOption[]): IngredientGroup[] {
  return CATEGORY_ORDER.map((category) => ({
    category,
    items: catalogue
      .filter((ingredient) => ingredient.category === category)
      .toSorted((first, second) => first.name.localeCompare(second.name, "es")),
  })).filter((group) => group.items.length > 0);
}

/**
 * A search over the ingredient catalogue that picks several, shown as removable chips. The chosen ids go out as
 * hidden inputs, one per id, so the form sends them whatever the combobox renders.
 */
export default function IngredientPicker({
  catalogue,
  chipsClassName,
  id,
  inputClassName,
  max,
  name,
  onValueChange,
  placeholder = "Busca un ingrediente",
  value,
  ...aria
}: IngredientPickerProps) {
  const anchor = useComboboxAnchor();
  const groups = useMemo(() => toIngredientGroups(catalogue), [catalogue]);
  const byId = useMemo(() => new Map(catalogue.map((ingredient) => [ingredient.id, ingredient])), [catalogue]);
  // An id that left the catalogue cannot be shown or sent again.
  const selected = value.flatMap((ingredientId) => byId.get(ingredientId) ?? []);
  const isFull = max !== undefined && selected.length >= max;

  return (
    <MotionScope>
      <Combobox
        autoHighlight
        isItemEqualToValue={(item: IngredientOption, chosen: IngredientOption) => item.id === chosen.id}
        items={groups}
        itemToStringLabel={(item: IngredientOption) => item.name}
        itemToStringValue={(item: IngredientOption) => item.id}
        locale="es"
        multiple
        onValueChange={(next: IngredientOption[]) => {
          if (max !== undefined && next.length > max) {
            return;
          }
          onValueChange(next.map((ingredient) => ingredient.id));
        }}
        value={selected}
      >
        {/* Relative, so a chip that leaves is taken out of the flow in place while the others close the gap. */}
        <ComboboxChips className={cn("relative", chipsClassName)} ref={anchor}>
          <AnimatePresence initial={false} mode="popLayout">
            {selected.map((ingredient) => (
              <ComboboxChip key={ingredient.id} removeLabel={`Quitar ${ingredient.name}`}>
                {ingredient.name}
              </ComboboxChip>
            ))}
          </AnimatePresence>
          <ComboboxChipsInput
            {...aria}
            className={inputClassName}
            id={id}
            placeholder={selected.length === 0 ? placeholder : "Añade otro"}
          />
        </ComboboxChips>
        <ComboboxContent anchor={anchor}>
          <ComboboxEmpty>No hay ningún ingrediente con ese nombre.</ComboboxEmpty>
          <ComboboxList>
            {(group: IngredientGroup) => (
              <ComboboxGroup items={group.items} key={group.category}>
                <ComboboxLabel>{INGREDIENT_CATEGORY_LABELS[group.category]}</ComboboxLabel>
                <ComboboxCollection>
                  {(ingredient: IngredientOption) => (
                    <ComboboxItem
                      // A full list still lets the chosen ones be unticked.
                      disabled={isFull && !value.includes(ingredient.id)}
                      key={ingredient.id}
                      value={ingredient}
                    >
                      {ingredient.name}
                    </ComboboxItem>
                  )}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {selected.map((ingredient) => (
        <input key={ingredient.id} name={name} type="hidden" value={ingredient.id} />
      ))}
    </MotionScope>
  );
}

/** «3 de 10», announced politely as it changes. */
export function IngredientCounter({
  className,
  count,
  id,
  max,
}: Readonly<{ className?: string; count: number; id?: string; max: number }>) {
  return (
    <p aria-live="polite" className={cn("text-sm tabular-nums", className)} id={id}>
      {count} de {max}
      <span className="sr-only"> ingredientes elegidos</span>
    </p>
  );
}
