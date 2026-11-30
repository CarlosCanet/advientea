"use client";
import { cn } from "cn";
import Form from "next/form";
import { useActionState, useId, useState } from "react";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import IngredientPicker, { IngredientCounter } from "@/components/tea/IngredientPicker";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { MAX_GUESSED_INGREDIENTS, MAX_TEA_NAME_LENGTH } from "@/lib/guess-limits";
import { IngredientOption, initialTeaGuessActionResponse, PreviousGuessValues, SelectOption } from "@/lib/types";

interface TeaGuessFormProps {
  canUserGuessPerson: boolean;
  canUserGuessTea: boolean;
  dayId: string;
  /** Whether the day's tea lists ingredients: a tea without them has nothing to guess there. */
  hasIngredients: boolean;
  ingredientCatalogue: Array<IngredientOption>;
  /** The edition's participations but the viewer's, by id, sorted by name. */
  participants: Array<SelectOption>;
  previousGuess?: null | PreviousGuessValues;
  teaTypeOptions: Array<SelectOption>;
}

/** What the user changed since the form was filled from the previous attempt; a missing key still shows that attempt. */
type GuessEdits = {
  ingredientIds?: string[];
  participationId?: null | string;
  teaName?: string;
  teaType?: null | string;
};

// An empty field keeps the previous value, so it changes nothing, as on the server.
function isKept(value: null | string, previousValue: string | undefined): boolean {
  const trimmed = (value ?? "").trim();
  return trimmed === "" || trimmed === (previousValue ?? "");
}

// The server compares the ingredients as a set, and an empty choice keeps the previous one.
function isKeptSet(ids: string[], previousIds: string[] | undefined): boolean {
  if (ids.length === 0) {
    return true;
  }
  const previous = new Set(previousIds ?? []);
  const current = new Set(ids);
  return current.size === previous.size && [...current].every((id) => previous.has(id));
}

const READ_ONLY_INPUT = "bg-muted text-foreground";

/** The ingredients of an attempt that can no longer change: shown, never sent. */
function ReadOnlyIngredients({ labelId, names }: Readonly<{ labelId: string; names: string[] }>) {
  return (
    <ul aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
      {names.map((name) => (
        <li className="rounded-full bg-muted px-2.5 py-1 text-sm font-medium" key={name}>
          {name}
        </li>
      ))}
    </ul>
  );
}

export default function TeaGuessForm({
  canUserGuessPerson,
  canUserGuessTea,
  dayId,
  hasIngredients,
  ingredientCatalogue,
  participants,
  previousGuess = null,
  teaTypeOptions,
}: TeaGuessFormProps) {
  const [state, action, isPending] = useActionState(submitTeaGuess.bind(null, dayId), initialTeaGuessActionResponse);
  const fieldId = useId();
  // Controlled, because React resets the form after the action and a failed guess must keep what was typed. After a
  // saved one the edits go, and the fields follow the previous attempt again, which the page now sends as the new one.
  const [edits, setEdits] = useState<GuessEdits>({});
  // The answer's message speaks of what was sent: it goes with the first change and returns with the next answer.
  const [isMessageHidden, setIsMessageHidden] = useState(false);
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    setIsMessageHidden(false);
    if (state.success) {
      setEdits({});
    }
  }
  function edit(change: GuessEdits) {
    setEdits((current) => ({ ...current, ...change }));
    setIsMessageHidden(true);
  }

  // An author who left the edition is no longer an option: the select starts empty rather than on someone else.
  const previousParticipant = participants.find((participant) => participant.id === previousGuess?.participationId);
  const participationId =
    edits.participationId !== undefined ? edits.participationId : (previousParticipant?.id ?? null);
  const teaName = edits.teaName ?? previousGuess?.teaName ?? "";
  const teaType = edits.teaType !== undefined ? edits.teaType : (previousGuess?.teaType ?? null);
  const ingredientIds = edits.ingredientIds ?? previousGuess?.ingredientIds ?? [];

  // With no previous attempt an empty form counts as unchanged too: the server refuses it either way.
  const isUnchanged =
    (!canUserGuessPerson || isKept(participationId, previousGuess?.participationId)) &&
    (!canUserGuessTea ||
      (isKept(teaName, previousGuess?.teaName) &&
        isKept(teaType, previousGuess?.teaType) &&
        (!hasIngredients || isKeptSet(ingredientIds, previousGuess?.ingredientIds))));

  // What can no longer change still shows, read-only and without a name, so it is never sent.
  const previousTeaTypeName = teaTypeOptions.find((type) => type.id === previousGuess?.teaType)?.name;
  const readOnlyTeaType = !canUserGuessTea ? previousTeaTypeName : undefined;
  const readOnlyTeaName = !canUserGuessTea ? previousGuess?.teaName : undefined;
  const readOnlyIngredientNames =
    !canUserGuessTea && hasIngredients
      ? (previousGuess?.ingredientIds ?? []).flatMap(
          (id) => ingredientCatalogue.find((ingredient) => ingredient.id === id)?.name ?? [],
        )
      : [];
  // A 2025 guess named the author by name, with no participation behind it.
  const previousPersonName = previousGuess?.participationId ? previousParticipant?.name : previousGuess?.personName;
  const readOnlyPersonName = !canUserGuessPerson ? previousPersonName : undefined;
  const hasTeaTypeColumn = canUserGuessTea || Boolean(readOnlyTeaType);
  const hasPersonColumn = canUserGuessPerson || Boolean(readOnlyPersonName);

  const errors = state?.errors?.properties;
  const participationIdErrors = errors?.participationId?.errors;
  const teaNameErrors = errors?.teaName?.errors;
  const teaTypeErrors = errors?.teaType?.errors;
  const ingredientIdsErrors = errors?.ingredientIds?.errors;
  // A refusal shows its message with the errors of the whole form: the schema puts «at least one guess» under root.
  const generalErrors =
    !state.success && !isMessageHidden
      ? [...new Set([state.message, ...(state.errors?.errors ?? []), ...(errors?.root?.errors ?? [])])].filter(Boolean)
      : [];
  const successMessage = state.success && !isMessageHidden ? state.message : "";

  const ingredientsLabelId = `${fieldId}-ingredientIds-label`;
  const ingredientsCounterId = `${fieldId}-ingredientIds-counter`;
  const ingredientsErrorId = `${fieldId}-ingredientIds-error`;

  return (
    <Form action={action} className="@container flex w-full flex-col gap-4">
      {/* Side by side once the card is wide enough; alone, a field keeps the whole width. */}
      <div className={cn("grid gap-4", hasTeaTypeColumn && hasPersonColumn && "@md:grid-cols-2")}>
        {/* teaType */}
        {canUserGuessTea && (
          <Field data-invalid={teaTypeErrors ? true : undefined}>
            <FieldLabel htmlFor={`${fieldId}-teaType`}>
              Tipo de <span className="italic">Té</span>
            </FieldLabel>
            <Select
              items={teaTypeOptions.map((type) => ({ label: type.name, value: type.id }))}
              name="teaType"
              onValueChange={(value) => edit({ teaType: value })}
              value={teaType}
            >
              <SelectTrigger
                aria-describedby={teaTypeErrors ? `${fieldId}-teaType-error` : undefined}
                aria-invalid={teaTypeErrors ? true : undefined}
                className="w-full bg-popover"
                id={`${fieldId}-teaType`}
              >
                <SelectValue placeholder="Elige un tipo" />
              </SelectTrigger>
              <SelectContent>
                {teaTypeOptions.map((type) => (
                  <SelectItem key={type.id} value={type.id}>
                    {type.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id={`${fieldId}-teaType-error`}>{teaTypeErrors?.join(" ")}</FieldError>
          </Field>
        )}
        {readOnlyTeaType && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-teaType`}>
              Tipo de <span className="italic">Té</span>
            </FieldLabel>
            <Input className={READ_ONLY_INPUT} id={`${fieldId}-teaType`} readOnly type="text" value={readOnlyTeaType} />
          </Field>
        )}
        {/* participationId */}
        {canUserGuessPerson && (
          <Field data-invalid={participationIdErrors ? true : undefined}>
            <FieldLabel htmlFor={`${fieldId}-participationId`}>
              Proponen<span className="italic">Té</span>
            </FieldLabel>
            <Select
              items={participants.map((participant) => ({ label: participant.name, value: participant.id }))}
              name="participationId"
              onValueChange={(value) => edit({ participationId: value })}
              value={participationId}
            >
              <SelectTrigger
                aria-describedby={participationIdErrors ? `${fieldId}-participationId-error` : undefined}
                aria-invalid={participationIdErrors ? true : undefined}
                className="w-full bg-popover"
                id={`${fieldId}-participationId`}
              >
                <SelectValue placeholder="Elige un nombre" />
              </SelectTrigger>
              <SelectContent>
                {participants.map((participant) => (
                  <SelectItem key={participant.id} value={participant.id}>
                    {participant.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id={`${fieldId}-participationId-error`}>{participationIdErrors?.join(" ")}</FieldError>
          </Field>
        )}
        {readOnlyPersonName && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-participationId`}>
              Proponen<span className="italic">Té</span>
            </FieldLabel>
            <Input
              className={READ_ONLY_INPUT}
              id={`${fieldId}-participationId`}
              readOnly
              type="text"
              value={readOnlyPersonName}
            />
          </Field>
        )}
      </div>
      {/* teaName */}
      {canUserGuessTea && (
        <Field data-invalid={teaNameErrors ? true : undefined}>
          <FieldLabel htmlFor={`${fieldId}-teaName`}>
            Nombre del <span className="italic">Té</span>
          </FieldLabel>
          <Input
            aria-describedby={teaNameErrors ? `${fieldId}-teaName-error` : undefined}
            aria-invalid={teaNameErrors ? true : undefined}
            autoComplete="off"
            className="bg-popover"
            id={`${fieldId}-teaName`}
            maxLength={MAX_TEA_NAME_LENGTH}
            name="teaName"
            onChange={(event) => edit({ teaName: event.target.value })}
            placeholder="Nombre del Té"
            type="text"
            value={teaName}
          />
          <FieldError id={`${fieldId}-teaName-error`}>{teaNameErrors?.join(" ")}</FieldError>
        </Field>
      )}
      {readOnlyTeaName && (
        <Field>
          <FieldLabel htmlFor={`${fieldId}-teaName`}>
            Nombre del <span className="italic">Té</span>
          </FieldLabel>
          <Input className={READ_ONLY_INPUT} id={`${fieldId}-teaName`} readOnly type="text" value={readOnlyTeaName} />
        </Field>
      )}
      {/* ingredientIds */}
      {canUserGuessTea && hasIngredients && (
        <Field data-invalid={ingredientIdsErrors ? true : undefined}>
          <div className="flex items-baseline justify-between gap-3">
            <FieldLabel htmlFor={`${fieldId}-ingredientIds`} id={ingredientsLabelId}>
              Ingredientes
            </FieldLabel>
            <IngredientCounter
              className="text-muted-foreground"
              count={ingredientIds.length}
              id={ingredientsCounterId}
              max={MAX_GUESSED_INGREDIENTS}
            />
          </div>
          <IngredientPicker
            aria-describedby={[ingredientsCounterId, ingredientIdsErrors ? ingredientsErrorId : undefined]
              .filter(Boolean)
              .join(" ")}
            aria-invalid={ingredientIdsErrors ? true : undefined}
            catalogue={ingredientCatalogue}
            chipsClassName="bg-popover"
            id={`${fieldId}-ingredientIds`}
            max={MAX_GUESSED_INGREDIENTS}
            name="ingredientIds"
            onValueChange={(ids) => edit({ ingredientIds: ids })}
            value={ingredientIds}
          />
          <FieldError id={ingredientsErrorId}>{ingredientIdsErrors?.join(" ")}</FieldError>
        </Field>
      )}
      {readOnlyIngredientNames.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium" id={ingredientsLabelId}>
            Ingredientes
          </p>
          <ReadOnlyIngredients labelId={ingredientsLabelId} names={readOnlyIngredientNames} />
        </div>
      )}
      {generalErrors.length > 0 && (
        <div className="text-center text-sm text-destructive" role="alert">
          {generalErrors.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      )}
      {successMessage && (
        <p className="text-center text-sm text-foreground" role="status">
          {successMessage}
        </p>
      )}
      <div className="mt-1">
        <Button className="w-full" disabled={isPending || isUnchanged} size="lg" type="submit">
          {isPending && <Spinner data-icon="inline-start" />}
          AdivinaTé
        </Button>
      </div>
    </Form>
  );
}
