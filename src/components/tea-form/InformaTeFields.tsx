"use client";

import { cn } from "cn";
import { Minus, Plus } from "lucide-react";

import type { TeaFieldHelpers, TeaFieldName } from "@/components/tea-form/tea-form-fields";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import { INFORMATE_SURFACE, InformaTeHeading } from "@/components/day/InformaTe";
import ChoiceGroup from "@/components/tea-form/ChoiceGroup";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Allergen } from "@/generated/prisma/enums";
import { ALLERGEN_LABELS } from "@/lib/utils";

interface InformaTeFieldsProps {
  addMilk: boolean;
  /** The `Allergen` values ticked. */
  allergens: string[];
  canReinfuse: boolean;
  fields: TeaFieldHelpers;
  hasTheine: boolean;
  /** «Sin alérgenos» ticked; never together with an allergen. */
  noAllergens: boolean;
  onAddMilkChange: (addMilk: boolean) => void;
  onAllergensChange: (allergens: string[]) => void;
  onCanReinfuseChange: (canReinfuse: boolean) => void;
  onHasTheineChange: (hasTheine: boolean) => void;
  onNoAllergensChange: (noAllergens: boolean) => void;
  onReinfuseNumberChange: (reinfuseNumber: string) => void;
  reinfuseNumber: string;
  values: { infusionTime: string; moreIndications: string; temperature: string };
}

// The destructive red is 2:1 on the dark panel; its light tint is the token the error border is made of.
const DARK_ERROR = "text-(color:--destructive-border)";
// The fields' edge is popover at half strength: 3.8:1 on the panel.
const DARK_FIELD = "border-2 border-popover/50 bg-popover/10";
const REINFUSE_MIN = 1;
// In the enum's order, the one the EU list follows.
const ALLERGENS = Object.values(Allergen);

interface BigNumberFieldProps {
  fields: TeaFieldHelpers;
  label: string;
  max: number;
  min: number;
  name: Extract<TeaFieldName, "infusionTime" | "temperature">;
  /** What the unit means, for screen readers. */
  unit: string;
  unitLabel: string;
  value: string;
}

/** A brewing number typed as large as the day page shows it, with its unit beside it. */
function BigNumberField({ fields, label, max, min, name, unit, unitLabel, value }: BigNumberFieldProps) {
  const { errorIdOf, errorOf, fieldId, invalidProps } = fields;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label className="text-sm font-medium text-popover/80" htmlFor={fieldId(name)}>
        {label}
        <span className="sr-only">, {unitLabel}</span>
      </label>
      <div
        className={cn(
          DARK_FIELD,
          "flex items-baseline gap-1 rounded-2xl px-3 py-2 has-focus-visible:focus-ring has-aria-invalid:border-(color:--destructive-border)",
        )}
      >
        <input
          {...invalidProps(name)}
          className="w-full min-w-0 bg-transparent text-5xl leading-none font-semibold tracking-tight text-popover tabular-nums outline-none"
          defaultValue={value}
          id={fieldId(name)}
          inputMode="numeric"
          max={max}
          min={min}
          name={name}
          required
          type="number"
        />
        <span aria-hidden="true" className="shrink-0 text-xl font-semibold">
          {unit}
        </span>
      </div>
      <FieldError className={DARK_ERROR} id={errorIdOf(name)}>
        {errorOf(name)}
      </FieldError>
    </div>
  );
}

function toStepped(reinfuseNumber: string, step: -1 | 1): string {
  const current = Number(reinfuseNumber);
  if (!Number.isFinite(current) || current < REINFUSE_MIN) {
    return String(REINFUSE_MIN);
  }
  return String(Math.max(REINFUSE_MIN, Math.floor(current) + step));
}

const STEP_BUTTON =
  "border-2 border-popover/50 bg-transparent text-popover hover:bg-popover/15 hover:text-popover data-disabled:opacity-50 data-disabled:hover:bg-transparent";

const ALLERGEN_CHECKBOX =
  "border-popover/70 data-checked:border-honey data-checked:bg-honey data-checked:text-honey-foreground dark:data-checked:bg-honey";
const ALLERGEN_OPTION = "flex min-h-9 cursor-pointer items-center gap-2.5 text-sm font-medium pointer-coarse:min-h-11";

interface AllergenFieldsProps {
  allergens: string[];
  fields: TeaFieldHelpers;
  noAllergens: boolean;
  onAllergensChange: (allergens: string[]) => void;
  onNoAllergensChange: (noAllergens: boolean) => void;
}

/**
 * «Sin alérgenos» and the 14 allergens as checkboxes, one excluding the other; each ticked allergen is submitted as
 * its own hidden input, as the switches are.
 */
function AllergenFields({
  allergens,
  fields,
  noAllergens,
  onAllergensChange,
  onNoAllergensChange,
}: AllergenFieldsProps) {
  const { errorIdOf, errorOf, fieldId } = fields;
  const hintId = `${fieldId("allergens")}-hint`;
  const error = errorOf("allergens");
  const toggle = (allergen: Allergen, isChecked: boolean) => {
    if (isChecked) {
      onNoAllergensChange(false);
    }
    onAllergensChange(
      isChecked
        ? [...allergens.filter((value) => value !== allergen), allergen]
        : allergens.filter((value) => value !== allergen),
    );
  };
  const toggleNone = (isChecked: boolean) => {
    if (isChecked) {
      onAllergensChange([]);
    }
    onNoAllergensChange(isChecked);
  };
  return (
    // The rule is on a wrapper: a fieldset's own border would run through its legend.
    <div className="border-t border-popover/20 pt-4">
      <fieldset
        aria-describedby={[hintId, error ? errorIdOf("allergens") : undefined].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        aria-required={true}
        className="flex flex-col gap-2"
        id={fieldId("allergens")}
      >
        {/* A legend sits outside the fieldset's flex flow, so its gap is its own margin. */}
        <legend className="mb-2 text-base font-semibold text-popover/80">Alérgenos</legend>
        <p className="text-sm text-popover/80" id={hintId}>
          Copia los alérgenos de la etiqueta, también los de &quot;puede contener trazas&quot;. Marca al menos uno, o
          &quot;Sin alérgenos&quot;.
        </p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
          <label className={ALLERGEN_OPTION}>
            <Checkbox checked={noAllergens} className={ALLERGEN_CHECKBOX} onCheckedChange={toggleNone} />
            Sin alérgenos
          </label>
          {ALLERGENS.map((allergen) => (
            <label className={ALLERGEN_OPTION} key={allergen}>
              <Checkbox
                checked={allergens.includes(allergen)}
                className={ALLERGEN_CHECKBOX}
                onCheckedChange={(isChecked) => toggle(allergen, isChecked)}
              />
              {ALLERGEN_LABELS[allergen]}
            </label>
          ))}
        </div>
        {allergens.map((allergen) => (
          <input key={allergen} name="allergens" type="hidden" value={allergen} />
        ))}
        <input name="noAllergens" type="hidden" value={String(noAllergens)} />
        <FieldError className={DARK_ERROR} id={errorIdOf("allergens")}>
          {error}
        </FieldError>
      </fieldset>
    </div>
  );
}

/** InformaTé being written: the day page's dark panel, with the brewing facts as fields. */
export default function InformaTeFields({
  addMilk,
  allergens,
  canReinfuse,
  fields,
  hasTheine,
  noAllergens,
  onAddMilkChange,
  onAllergensChange,
  onCanReinfuseChange,
  onHasTheineChange,
  onNoAllergensChange,
  onReinfuseNumberChange,
  reinfuseNumber,
  values,
}: InformaTeFieldsProps) {
  const { errorIdOf, errorOf, fieldId, invalidProps } = fields;
  const choiceErrorId = (name: TeaFieldName) => (errorOf(name) ? errorIdOf(name) : undefined);
  const isAtMin = !(Number(reinfuseNumber) > REINFUSE_MIN);

  return (
    <section aria-labelledby={DAY_SECTION_IDS.informate} className={cn(INFORMATE_SURFACE, "flex flex-col gap-5")}>
      <InformaTeHeading />

      <div className="flex flex-col gap-3">
        <h3 className="text-base font-semibold text-popover/80">Cómo infusionarlo</h3>
        <div className="grid grid-cols-2 items-start gap-3">
          <BigNumberField
            fields={fields}
            label="Agua"
            max={150}
            min={30}
            name="temperature"
            unit="°C"
            unitLabel="en grados"
            value={values.temperature}
          />
          <BigNumberField
            fields={fields}
            label="Infusión"
            max={30}
            min={1}
            name="infusionTime"
            unit="min"
            unitLabel="en minutos"
            value={values.infusionTime}
          />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <ChoiceGroup
            errorId={choiceErrorId("hasTheine")}
            legend="Teína"
            name="hasTheine"
            onValueChange={onHasTheineChange}
            options={[
              { label: "Con teína", value: true },
              { label: "Sin teína", value: false },
            ]}
            tone="dark"
            value={hasTheine}
          />
          <FieldError className={DARK_ERROR} id={errorIdOf("hasTheine")}>
            {errorOf("hasTheine")}
          </FieldError>
        </div>
        <div className="flex flex-col gap-1.5">
          <ChoiceGroup
            errorId={choiceErrorId("addMilk")}
            legend="Leche"
            name="addMilk"
            onValueChange={onAddMilkChange}
            options={[
              { label: "Con leche", value: true },
              { label: "Sin leche", value: false },
            ]}
            tone="dark"
            value={addMilk}
          />
          <FieldError className={DARK_ERROR} id={errorIdOf("addMilk")}>
            {errorOf("addMilk")}
          </FieldError>
        </div>
        <div className="flex flex-col gap-1.5">
          <ChoiceGroup
            errorId={choiceErrorId("canReinfuse")}
            legend="¿Admite reinfusiones?"
            name="canReinfuse"
            onValueChange={onCanReinfuseChange}
            options={[
              { label: "Sí", value: true },
              { label: "No", value: false },
            ]}
            tone="dark"
            value={canReinfuse}
          />
          <FieldError className={DARK_ERROR} id={errorIdOf("canReinfuse")}>
            {errorOf("canReinfuse")}
          </FieldError>
          {/* Kept while "No" is chosen, so choosing "Sí" again brings the count back; only submitted under "Sí". */}
          {canReinfuse && (
            <div className="mt-1 ml-5 flex flex-col gap-2 border-l-2 border-honey pl-4">
              <label className="text-sm font-medium text-popover/80" htmlFor={fieldId("reinfuseNumber")}>
                ¿Cuántas veces?
              </label>
              <div className="flex items-center gap-2">
                <Button
                  aria-label="Una vez menos"
                  className={STEP_BUTTON}
                  disabled={isAtMin}
                  focusableWhenDisabled
                  onClick={() => onReinfuseNumberChange(toStepped(reinfuseNumber, -1))}
                  size="icon-lg"
                  type="button"
                  variant="outline"
                >
                  <Minus />
                </Button>
                <div
                  className={cn(
                    DARK_FIELD,
                    "flex h-11 items-center gap-1.5 rounded-full px-4 has-focus-visible:focus-ring has-aria-invalid:border-(color:--destructive-border)",
                  )}
                >
                  <input
                    {...invalidProps("reinfuseNumber")}
                    className="w-10 bg-transparent text-center text-xl font-semibold text-popover tabular-nums outline-none"
                    id={fieldId("reinfuseNumber")}
                    inputMode="numeric"
                    min={REINFUSE_MIN}
                    name="reinfuseNumber"
                    onChange={(event) => onReinfuseNumberChange(event.target.value)}
                    type="number"
                    value={reinfuseNumber}
                  />
                  <span className="text-sm font-medium">veces</span>
                </div>
                <Button
                  aria-label="Una vez más"
                  className={STEP_BUTTON}
                  onClick={() => onReinfuseNumberChange(toStepped(reinfuseNumber, 1))}
                  size="icon-lg"
                  type="button"
                  variant="outline"
                >
                  <Plus />
                </Button>
              </div>
              <FieldError className={DARK_ERROR} id={errorIdOf("reinfuseNumber")}>
                {errorOf("reinfuseNumber")}
              </FieldError>
            </div>
          )}
        </div>
      </div>

      <AllergenFields
        allergens={allergens}
        fields={fields}
        noAllergens={noAllergens}
        onAllergensChange={onAllergensChange}
        onNoAllergensChange={onNoAllergensChange}
      />

      <div className="flex flex-col gap-1.5 border-t border-popover/20 pt-4">
        <label className="text-base font-semibold text-popover/80" htmlFor={fieldId("moreIndications")}>
          Más indicaciones <span className="font-normal">(opcional)</span>
        </label>
        <Textarea
          {...invalidProps("moreIndications")}
          className={cn(
            DARK_FIELD,
            "min-h-20 text-popover placeholder:text-popover/70 aria-invalid:border-(color:--destructive-border) aria-invalid:ring-0",
          )}
          defaultValue={values.moreIndications}
          id={fieldId("moreIndications")}
          name="moreIndications"
          placeholder="Por ejemplo: sin azúcar"
        />
        <FieldError className={DARK_ERROR} id={errorIdOf("moreIndications")}>
          {errorOf("moreIndications")}
        </FieldError>
      </div>
    </section>
  );
}
