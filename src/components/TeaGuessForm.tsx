"use client";
import { cn } from "cn";
import Form from "next/form";
import { useActionState, useEffect, useId, useState } from "react";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { showActionToast } from "@/lib/action-toast";
import { initialTeaGuessActionResponse, PreviousGuessValues, SelectOption } from "@/lib/types";

interface TeaGuessFormProps {
  canUserGuessPerson: boolean;
  canUserGuessTea: boolean;
  dayId: string;
  previousGuess?: null | PreviousGuessValues;
  teaTypeOptions: Array<SelectOption>;
  users: Array<SelectOption>;
}

/** What the user changed since the form was filled from the previous attempt; a missing key still shows that attempt. */
type GuessEdits = { personName?: null | string; teaName?: string; teaType?: null | string };

// An empty field keeps the previous value, so it changes nothing, as on the server.
function isKept(value: null | string, previousValue: string | undefined): boolean {
  const trimmed = (value ?? "").trim();
  return trimmed === "" || trimmed === (previousValue ?? "");
}

const READ_ONLY_INPUT = "bg-muted text-foreground";

export default function TeaGuessForm({
  canUserGuessPerson,
  canUserGuessTea,
  dayId,
  previousGuess = null,
  teaTypeOptions,
  users,
}: TeaGuessFormProps) {
  const [state, action, isPending] = useActionState(submitTeaGuess.bind(null, dayId), initialTeaGuessActionResponse);
  const fieldId = useId();
  // Controlled, because React resets the form after the action and a failed guess must keep what was typed. After a
  // saved one the edits go, and the fields follow the previous attempt again, which the page now sends as the new one.
  const [edits, setEdits] = useState<GuessEdits>({});
  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (state.success) {
      setEdits({});
    }
  }
  useEffect(() => {
    if (state.message) {
      showActionToast(state);
    }
  }, [state]);

  // An author who left or was renamed is no longer an option: the select starts empty rather than on someone else.
  const previousPersonName =
    previousGuess?.personName && users.some((user) => user.name === previousGuess.personName)
      ? previousGuess.personName
      : null;
  const personName = edits.personName !== undefined ? edits.personName : previousPersonName;
  const teaName = edits.teaName ?? previousGuess?.teaName ?? "";
  const teaType = edits.teaType !== undefined ? edits.teaType : (previousGuess?.teaType ?? null);

  // With no previous attempt an empty form counts as unchanged too: the server refuses it either way.
  const isUnchanged =
    (!canUserGuessPerson || isKept(personName, previousGuess?.personName)) &&
    (!canUserGuessTea || (isKept(teaName, previousGuess?.teaName) && isKept(teaType, previousGuess?.teaType)));

  // What can no longer change still shows, read-only and without a name, so it is never sent.
  const previousTeaTypeName = teaTypeOptions.find((type) => type.id === previousGuess?.teaType)?.name;
  const readOnlyTeaType = !canUserGuessTea ? previousTeaTypeName : undefined;
  const readOnlyTeaName = !canUserGuessTea ? previousGuess?.teaName : undefined;
  const readOnlyPersonName = !canUserGuessPerson ? previousGuess?.personName : undefined;
  const hasTeaTypeColumn = canUserGuessTea || Boolean(readOnlyTeaType);
  const hasPersonColumn = canUserGuessPerson || Boolean(readOnlyPersonName);

  const personNameErrors = state?.errors?.properties?.personName?.errors;
  const teaNameErrors = state?.errors?.properties?.teaName?.errors;
  const teaTypeErrors = state?.errors?.properties?.teaType?.errors;
  const formErrors = state?.errors?.errors;

  return (
    <Form action={action} className="@container flex w-full flex-col gap-4">
      {/* Side by side once the card is wide enough; alone, a field keeps the whole width. */}
      <div className={cn("grid gap-4", hasTeaTypeColumn && hasPersonColumn && "@md:grid-cols-2")}>
        {/* teaType */}
        {canUserGuessTea && (
          <Field data-invalid={teaTypeErrors ? true : undefined}>
            <FieldLabel htmlFor={`${fieldId}-teaType`}>Tipo de Té</FieldLabel>
            <Select
              items={teaTypeOptions.map((type) => ({ label: type.name, value: type.id }))}
              name="teaType"
              onValueChange={(value) => setEdits((current) => ({ ...current, teaType: value }))}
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
            <FieldLabel htmlFor={`${fieldId}-teaType`}>Tipo de Té</FieldLabel>
            <Input className={READ_ONLY_INPUT} id={`${fieldId}-teaType`} readOnly type="text" value={readOnlyTeaType} />
          </Field>
        )}
        {/* personName */}
        {canUserGuessPerson && (
          <Field data-invalid={personNameErrors ? true : undefined}>
            <FieldLabel htmlFor={`${fieldId}-personName`}>Persona proponenTé</FieldLabel>
            <Select
              items={users.map((user) => ({ label: user.name, value: user.name }))}
              name="personName"
              onValueChange={(value) => setEdits((current) => ({ ...current, personName: value }))}
              value={personName}
            >
              <SelectTrigger
                aria-describedby={personNameErrors ? `${fieldId}-personName-error` : undefined}
                aria-invalid={personNameErrors ? true : undefined}
                className="w-full bg-popover"
                id={`${fieldId}-personName`}
              >
                <SelectValue placeholder="Elige un nombre" />
              </SelectTrigger>
              <SelectContent>
                {users.map((user, index) => (
                  <SelectItem key={index} value={user.name}>
                    {user.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError id={`${fieldId}-personName-error`}>{personNameErrors?.join(" ")}</FieldError>
          </Field>
        )}
        {readOnlyPersonName && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-personName`}>Persona proponenTé</FieldLabel>
            <Input
              className={READ_ONLY_INPUT}
              id={`${fieldId}-personName`}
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
          <FieldLabel htmlFor={`${fieldId}-teaName`}>Nombre del té</FieldLabel>
          <Input
            aria-describedby={teaNameErrors ? `${fieldId}-teaName-error` : undefined}
            aria-invalid={teaNameErrors ? true : undefined}
            autoComplete="off"
            className="bg-popover"
            id={`${fieldId}-teaName`}
            name="teaName"
            onChange={(event) => setEdits((current) => ({ ...current, teaName: event.target.value }))}
            placeholder="Nombre del té"
            type="text"
            value={teaName}
          />
          <FieldError id={`${fieldId}-teaName-error`}>{teaNameErrors?.join(" ")}</FieldError>
        </Field>
      )}
      {readOnlyTeaName && (
        <Field>
          <FieldLabel htmlFor={`${fieldId}-teaName`}>Nombre del té</FieldLabel>
          <Input className={READ_ONLY_INPUT} id={`${fieldId}-teaName`} readOnly type="text" value={readOnlyTeaName} />
        </Field>
      )}
      {formErrors && formErrors.length > 0 && (
        <p className="text-center text-sm text-destructive" role="alert">
          {formErrors.join(" ")}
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
