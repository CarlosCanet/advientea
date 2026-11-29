"use client";

import { cn } from "cn";
import { Store } from "lucide-react";

import type { TeaFieldHelpers, TeaTextFields } from "@/components/tea-form/tea-form-fields";
import type { IngredientOption } from "@/lib/types";

import TinLabel from "@/components/day/TinLabel";
import IngredientPicker from "@/components/tea/IngredientPicker";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HOURS, toHourText } from "@/lib/advientea-rules";
import { MAX_TEA_DESCRIPTION_LENGTH } from "@/lib/schemas/tea";
import { toTeaTypeOptions } from "@/lib/utils";

interface TeaLabelFieldsProps {
  /** How long the description is now, for its counter. */
  descriptionLength: number;
  fields: TeaFieldHelpers;
  ingredientCatalogue: IngredientOption[];
  ingredientIds: string[];
  onIngredientIdsChange: (ingredientIds: string[]) => void;
  onTeaTypeChange: (teaType: null | string) => void;
  teaType: null | string;
  values: Pick<TeaTextFields, "description" | "storeName" | "teaName" | "urlStore">;
}

const TEA_TYPE_OPTIONS = toTeaTypeOptions();

// Fields on the cream paper: a honey-foreground rule (10:1) and the label's own ink.
const CREAM_FIELD = "border-honey-foreground bg-transparent text-honey-foreground placeholder:text-honey-foreground/75";

function Optional() {
  return <span className="font-normal">(opcional)</span>;
}

/** The name is one line of the label: a line break typed or pasted into it becomes a space. */
function keepOnOneLine(event: React.ChangeEvent<HTMLTextAreaElement>) {
  const field = event.currentTarget;
  if (/[\r\n]/.test(field.value)) {
    field.value = field.value.replace(/[\r\n]+/g, " ");
  }
}

/** Enter submits, as it does in a one-line field, instead of breaking the line. */
function submitOnEnter(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

/** The tin's label with its fields where the day page shows the tea: name, type, description, ingredients and shop. */
export default function TeaLabelFields({
  descriptionLength,
  fields,
  ingredientCatalogue,
  ingredientIds,
  onIngredientIdsChange,
  onTeaTypeChange,
  teaType,
  values,
}: TeaLabelFieldsProps) {
  const { errorIdOf, errorOf, fieldId, invalidProps } = fields;
  const nameHintId = `${fieldId("teaName")}-hint`;
  const teaTypeHintId = `${fieldId("teaType")}-hint`;
  const counterId = `${fieldId("description")}-counter`;
  const ingredientsHintId = `${fieldId("ingredientIds")}-hint`;
  return (
    <TinLabel className="w-full">
      <div className="grid w-full gap-4 text-left md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="text-sm font-semibold" htmlFor={fieldId("teaName")}>
            Nombre del <span className="italic">Té</span>
          </label>
          {/* A textarea so that a long name wraps, as it does on the label; it still holds one line of text. */}
          <Textarea
            {...invalidProps("teaName", nameHintId)}
            autoComplete="off"
            className={cn(CREAM_FIELD, "min-h-11 rounded-2xl py-1.5 font-display text-2xl leading-tight md:text-2xl")}
            defaultValue={values.teaName}
            id={fieldId("teaName")}
            name="teaName"
            onChange={keepOnOneLine}
            onKeyDown={submitOnEnter}
            required
            rows={1}
          />
          <p className="text-sm" id={nameHintId}>
            Solo el nombre; lo demás, en la descripción.
          </p>
          <FieldError id={errorIdOf("teaName")}>{errorOf("teaName")}</FieldError>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label className="text-sm font-semibold" htmlFor={fieldId("teaType")}>
            Tipo de <span className="italic">Té</span>
          </label>
          {/* Its own hidden input, as the switches had: React's reset after a save leaves it alone. */}
          <Select
            items={TEA_TYPE_OPTIONS.map((option) => ({ label: option.name, value: option.id }))}
            onValueChange={(value) => onTeaTypeChange(value)}
            value={teaType}
          >
            <SelectTrigger
              {...invalidProps("teaType", teaTypeHintId)}
              aria-required={true}
              className="w-full border-honey-foreground text-base text-honey-foreground data-placeholder:text-honey-foreground/80 data-[size=default]:h-11 md:text-base"
              id={fieldId("teaType")}
            >
              <SelectValue placeholder="Elige el tipo" />
            </SelectTrigger>
            <SelectContent>
              {TEA_TYPE_OPTIONS.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <input name="teaType" type="hidden" value={teaType ?? ""} />
          <p className="text-sm" id={teaTypeHintId}>
            Elige lo que domina en tu <span className="italic">té</span>. Si es una mezcla en la que no manda ninguno,
            elige Mezcla.
          </p>
          <FieldError id={errorIdOf("teaType")}>{errorOf("teaType")}</FieldError>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5 md:col-span-2">
          <label className="text-sm font-semibold" htmlFor={fieldId("description")}>
            Descripción <Optional />
          </label>
          <Textarea
            {...invalidProps("description", counterId)}
            className={CREAM_FIELD}
            defaultValue={values.description}
            id={fieldId("description")}
            maxLength={MAX_TEA_DESCRIPTION_LENGTH}
            name="description"
            placeholder="Por ejemplo: Té Pu-Erh con chocolate blanco y violetas"
            rows={2}
          />
          <p className="self-end text-sm text-honey-foreground/80 tabular-nums" id={counterId}>
            <span className="sr-only">Caracteres: </span>
            {descriptionLength} / {MAX_TEA_DESCRIPTION_LENGTH}
          </p>
          <FieldError id={errorIdOf("description")}>{errorOf("description")}</FieldError>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5 md:col-span-2">
          <label className="text-sm font-semibold" htmlFor={fieldId("ingredientIds")}>
            Ingredientes
          </label>
          <IngredientPicker
            {...invalidProps("ingredientIds", ingredientsHintId)}
            aria-required={true}
            catalogue={ingredientCatalogue}
            chipsClassName="border-honey-foreground text-honey-foreground"
            id={fieldId("ingredientIds")}
            inputClassName="placeholder:text-honey-foreground/75"
            name="ingredientIds"
            onValueChange={onIngredientIdsChange}
            value={ingredientIds}
          />
          <p className="text-sm" id={ingredientsHintId}>
            Marca todo lo que dice la etiqueta, también la base (Rooibos, <span className="italic">Té</span> negro…).
            &quot;Aroma de X&quot; cuenta como X; un &quot;aroma&quot; sin más no se marca.
          </p>
          <FieldError id={errorIdOf("ingredientIds")}>{errorOf("ingredientIds")}</FieldError>
        </div>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2 md:col-span-2">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label className="flex items-center gap-1.5 text-sm font-semibold" htmlFor={fieldId("storeName")}>
              <Store aria-hidden="true" className="size-4 shrink-0" />
              Tienda <Optional />
            </label>
            <Input
              {...invalidProps("storeName")}
              className={CREAM_FIELD}
              defaultValue={values.storeName}
              id={fieldId("storeName")}
              name="storeName"
              type="text"
            />
            <FieldError id={errorIdOf("storeName")}>{errorOf("storeName")}</FieldError>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <label className="text-sm font-semibold" htmlFor={fieldId("urlStore")}>
              Web de la tienda <Optional />
            </label>
            <Input
              {...invalidProps("urlStore")}
              className={CREAM_FIELD}
              defaultValue={values.urlStore}
              id={fieldId("urlStore")}
              inputMode="url"
              name="urlStore"
              placeholder="https://"
              type="text"
            />
            <FieldError id={errorIdOf("urlStore")}>{errorOf("urlStore")}</FieldError>
          </div>
        </div>
      </div>

      <p className="mt-1 text-sm text-honey-foreground/80">Se desvela a las {toHourText(HOURS.TEA)}</p>
    </TinLabel>
  );
}
