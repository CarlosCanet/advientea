"use client";

import { CircleAlert, Eye, EyeOff, KeyRound } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useActionState, useId, useState } from "react";

import { resetPasswordAction } from "@/app/actions/authActions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { initialResetPasswordActionResponse } from "@/lib/types";

interface ResetPasswordFormProps {
  token: string;
}

export default function ResetPasswordForm({ token }: ResetPasswordFormProps) {
  const [state, action, isPending] = useActionState(resetPasswordAction, initialResetPasswordActionResponse);
  // Kept in state: React resets the form after every action, and a rejected password must not be typed twice.
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirmation, setNewPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const id = useId();
  const newPasswordId = `${id}-new-password`;
  const confirmationId = `${id}-new-password-confirmation`;
  const tokenError = state.errors?.token?.join(", ");
  const newPasswordError = state.errors?.newPassword?.join(", ");
  const newPasswordConfirmationError = state.errors?.newPasswordConfirmation?.join(", ");
  const formError = !state.success && !state.errors && state.message;

  return (
    <Card className="my-10 w-full max-w-md shadow-sm sm:my-16">
      <CardHeader>
        <CardTitle>
          <h1 className="font-display text-3xl">Elige una contraseña nueva</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Form action={action} className="flex flex-col gap-6">
          <input name="token" type="hidden" value={token} />
          {/* Mounted from the start, so a screen reader announces each answer; the visible ones appear with it. */}
          <p aria-live="polite" className="sr-only">
            {state.message}
          </p>
          {tokenError ? (
            // A rejected link never works again: only the way to ask for another is left.
            <Alert role={undefined} variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{tokenError}</AlertTitle>
              <AlertDescription>
                <Link className="text-destructive" href="/reset-password">
                  Pedir un enlace nuevo
                </Link>
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <FieldGroup className="gap-5">
                <Field data-invalid={!!newPasswordError || undefined}>
                  <FieldLabel htmlFor={newPasswordId}>Contraseña nueva</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      aria-describedby={newPasswordError ? `${newPasswordId}-error` : undefined}
                      aria-invalid={!!newPasswordError || undefined}
                      autoComplete="new-password"
                      id={newPasswordId}
                      name="newPassword"
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      type={showPassword ? "text" : "password"}
                      value={newPassword}
                    />
                    <InputGroupAddon>
                      <KeyRound />
                    </InputGroupAddon>
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        aria-controls={`${newPasswordId} ${confirmationId}`}
                        aria-label="Mostrar la contraseña"
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword(!showPassword)}
                        size="icon-xs"
                      >
                        {showPassword ? <EyeOff /> : <Eye />}
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldError id={`${newPasswordId}-error`}>{newPasswordError}</FieldError>
                </Field>

                <Field data-invalid={!!newPasswordConfirmationError || undefined}>
                  <FieldLabel htmlFor={confirmationId}>Repite la contraseña nueva</FieldLabel>
                  <InputGroup>
                    <InputGroupInput
                      aria-describedby={newPasswordConfirmationError ? `${confirmationId}-error` : undefined}
                      aria-invalid={!!newPasswordConfirmationError || undefined}
                      autoComplete="new-password"
                      id={confirmationId}
                      name="newPasswordConfirmation"
                      onChange={(e) => setNewPasswordConfirmation(e.target.value)}
                      required
                      type={showPassword ? "text" : "password"}
                      value={newPasswordConfirmation}
                    />
                    <InputGroupAddon>
                      <KeyRound />
                    </InputGroupAddon>
                  </InputGroup>
                  <FieldError id={`${confirmationId}-error`}>{newPasswordConfirmationError}</FieldError>
                </Field>
              </FieldGroup>

              {formError && (
                <Alert role={undefined} variant="destructive">
                  <CircleAlert aria-hidden="true" />
                  <AlertTitle>{formError}</AlertTitle>
                </Alert>
              )}

              <Button className="w-full" disabled={isPending} size="lg" type="submit">
                {isPending && <Spinner data-icon="inline-start" />}
                Cambiar la contraseña
              </Button>
            </>
          )}
        </Form>
      </CardContent>
    </Card>
  );
}
