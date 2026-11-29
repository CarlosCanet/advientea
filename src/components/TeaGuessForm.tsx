"use client";
import Form from "next/form";
import { useActionState, useState } from "react";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { initialTeaGuessActionResponse, PreviousGuessValues, SelectOption } from "@/lib/types";

interface TeaGuessFormProps {
  canUserGuessPerson: boolean;
  canUserGuessTea: boolean;
  dayId: string;
  participants: Array<SelectOption>;
  previousGuess: null | PreviousGuessValues;
  teaTypeOptions: Array<SelectOption>;
}

type GuessFieldValues = { participationId: string; teaName: string; teaType: string };

// An empty field keeps the previous value, so it changes nothing, as on the server.
function isKept(value: string, previousValue: string | undefined): boolean {
  const trimmed = value.trim();
  return trimmed === "" || trimmed === (previousValue ?? "");
}

function toGuessFieldValues(form: HTMLFormElement): GuessFieldValues {
  const formData = new FormData(form);
  const toValue = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  return { participationId: toValue("participationId"), teaName: toValue("teaName"), teaType: toValue("teaType") };
}

export default function TeaGuessForm({
  canUserGuessPerson,
  canUserGuessTea,
  dayId,
  participants,
  previousGuess,
  teaTypeOptions,
}: TeaGuessFormProps) {
  const [state, action, isPending] = useActionState(submitTeaGuess.bind(null, dayId), initialTeaGuessActionResponse);
  // React resets the form after every action, and a reset selects the option marked defaultSelected, which a select
  // gets from defaultValue only when it mounts: a new key per answer remounts the selects with the typed value first.
  const [answerCount, setAnswerCount] = useState(0);
  const [answeredState, setAnsweredState] = useState(state);
  const [typedValues, setTypedValues] = useState<GuessFieldValues | null>(null);

  if (state !== answeredState) {
    setAnsweredState(state);
    setAnswerCount(answerCount + 1);
    setTypedValues(null);
  }

  // Someone removed from the edition since the last guess is no longer an option: the select starts empty.
  const previousParticipant = participants.find((participant) => participant.id === previousGuess?.participationId);
  const previousPersonName = previousGuess?.participationId ? previousParticipant?.name : previousGuess?.personName;
  const defaultValues: GuessFieldValues = {
    participationId: state.inputs?.participationId ?? previousParticipant?.id ?? "",
    teaName: state.inputs?.teaName ?? previousGuess?.teaName ?? "",
    teaType: state.inputs?.teaType ?? previousGuess?.teaType ?? "",
  };
  const currentValues = typedValues ?? defaultValues;
  const isUnchanged =
    previousGuess !== null &&
    (!canUserGuessPerson || isKept(currentValues.participationId, previousGuess.participationId)) &&
    (!canUserGuessTea ||
      (isKept(currentValues.teaName, previousGuess.teaName) && isKept(currentValues.teaType, previousGuess.teaType)));
  const previousTeaTypeName = teaTypeOptions.find((type) => type.id === previousGuess?.teaType)?.name;

  return (
    <Form
      action={action}
      className="w-full flex flex-col gap-2"
      onChange={(event) => setTypedValues(toGuessFieldValues(event.currentTarget))}
    >
      {/* participationId */}
      {canUserGuessPerson && (
        <>
          <label className="floating-label flex items-center gap-2 mb-2 w-full">
            <span className="floating-label bg-base-200">Persona proponenTé</span>
            {/* <FaUser /> */}
            <select
              className="select select-bordered bg-base-200 w-full"
              defaultValue={defaultValues.participationId}
              key={answerCount}
              name="participationId"
            >
              <option disabled={true} value="">
                Elige un nombre
              </option>
              {participants.map((participant) => (
                <option key={participant.id} value={participant.id}>
                  {participant.name}
                </option>
              ))}
            </select>
          </label>
          {state?.errors?.properties?.participationId && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">
              {state.errors.properties.participationId.errors.join(" ")}
            </p>
          )}
        </>
      )}
      {!canUserGuessPerson && previousPersonName && (
        <label className="input input-bordered bg-base-200 floating-label flex items-center gap-2 mb-2 w-full">
          <span className="floating-label bg-base-200">Persona proponenTé</span>
          <input className="w-full" disabled={true} readOnly={true} type="text" value={previousPersonName} />
        </label>
      )}
      {/* teaName */}
      {canUserGuessTea && (
        <>
          <label className="input input-bordered bg-base-200 floating-label flex items-center gap-2 mb-2 w-full">
            <span className="floating-label bg-base-200">Nombre del té</span>
            {/* <FaUser /> */}
            <input
              autoComplete="additional-name"
              className="w-full"
              defaultValue={defaultValues.teaName}
              name="teaName"
              placeholder="Nombre del té"
              type="text"
            />
          </label>
          {state?.errors?.properties?.teaName && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">
              {state.errors.properties.teaName.errors.join(" ")}
            </p>
          )}
          {/* teaType */}
          <label className="floating-label flex items-center gap-2 mb-2 w-full">
            <span className="floating-label bg-base-200">Tipo de Té</span>
            {/* <FaUser /> */}
            <select
              className="select select-bordered bg-base-200 w-full"
              defaultValue={defaultValues.teaType}
              key={answerCount}
              name="teaType"
            >
              <option disabled={true} value="">
                Elige un tipo
              </option>
              {teaTypeOptions.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </label>
          {state?.errors?.properties?.teaType && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">
              {state.errors.properties.teaType.errors.join(" ")}
            </p>
          )}
        </>
      )}
      {!canUserGuessTea && previousGuess?.teaName && (
        <label className="input input-bordered bg-base-200 floating-label flex items-center gap-2 mb-2 w-full">
          <span className="floating-label bg-base-200">Nombre del té</span>
          <input className="w-full" disabled={true} readOnly={true} type="text" value={previousGuess.teaName} />
        </label>
      )}
      {!canUserGuessTea && previousTeaTypeName && (
        <label className="input input-bordered bg-base-200 floating-label flex items-center gap-2 mb-2 w-full">
          <span className="floating-label bg-base-200">Tipo de Té</span>
          <input className="w-full" disabled={true} readOnly={true} type="text" value={previousTeaTypeName} />
        </label>
      )}
      {!state.success && state.message && (
        <p className="text-xs text-error font-bold text-center mb-2">{state.message}</p>
      )}
      <div className="card-actions justify-center mt-4 gap-2">
        <button className="btn btn-primary" disabled={isPending || isUnchanged} type="submit">
          {isPending ? <span className="loading loading-spinner"></span> : "AdivinaTé"}
        </button>
      </div>
    </Form>
  );
}
