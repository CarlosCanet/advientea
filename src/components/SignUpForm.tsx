"use client";

import { Eye, EyeOff, KeyRound, Mail, User } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useActionState, useId, useState } from "react";

import { signup } from "@/app/actions/authActions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { initialSignUpActionResponse } from "@/lib/types";

export default function SignUpForm() {
  const [state, action, isPending] = useActionState(signup, initialSignUpActionResponse);
  // Kept in state: React resets the form after the action, and the server never sends passwords back.
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const id = useId();
  const usernameId = `${id}-username`;
  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const confirmationId = `${id}-password-confirmation`;

  const passwordMismatch =
    password && passwordConfirmation && password !== passwordConfirmation ? "Las contraseñas no coinciden." : "";

  const fieldErrors = state.errors?.properties;
  const usernameError = fieldErrors?.username?.errors.join(" ");
  const emailError = fieldErrors?.email?.errors.join(" ");
  const passwordError = fieldErrors?.password?.errors.join(" ");
  const confirmationError = passwordMismatch || fieldErrors?.passwordConfirmation?.errors.join(" ");
  const formError = state.errors?.errors.join(" ");
  // A message a field already shows is announced there (FieldError is an alert), so the live region skips it.
  const isMessageOnAField = [confirmationError, emailError, passwordError, usernameError].includes(state.message);

  const describedBy = (fieldId: string, error?: string) => (error ? `${fieldId}-error` : undefined);

  return (
    <Card className="w-full shadow-sm">
      <CardHeader>
        <CardTitle>
          <h1 className="font-display text-3xl">Crear cuenta</h1>
        </CardTitle>
        <CardDescription className="text-base text-foreground">
          Con tu cuenta podrás adivinar los <span className="italic">tés</span> y contar la historia del tuyo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form action={action} className="flex flex-col gap-6">
          {/* Mounted from the start, so a screen reader announces each answer; the visible ones appear with it. */}
          <p aria-live="polite" className="sr-only">
            {isMessageOnAField ? "" : state.message}
          </p>
          <FieldGroup className="gap-5">
            <Field data-invalid={!!usernameError || undefined}>
              <FieldLabel htmlFor={usernameId}>Nombre de usuario</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  aria-describedby={describedBy(usernameId, usernameError)}
                  aria-invalid={!!usernameError || undefined}
                  defaultValue={state?.inputs?.username ?? ""}
                  id={usernameId}
                  name="username"
                  required
                  type="text"
                />
                <InputGroupAddon>
                  <User />
                </InputGroupAddon>
              </InputGroup>
              <FieldError id={`${usernameId}-error`}>{usernameError}</FieldError>
            </Field>

            <Field data-invalid={!!emailError || undefined}>
              <FieldLabel htmlFor={emailId}>Email</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  aria-describedby={describedBy(emailId, emailError)}
                  aria-invalid={!!emailError || undefined}
                  autoComplete="username"
                  defaultValue={state?.inputs?.email ?? ""}
                  id={emailId}
                  name="email"
                  required
                  type="email"
                />
                <InputGroupAddon>
                  <Mail />
                </InputGroupAddon>
              </InputGroup>
              <FieldError id={`${emailId}-error`}>{emailError}</FieldError>
            </Field>

            <Field data-invalid={!!passwordError || undefined}>
              <FieldLabel htmlFor={passwordId}>Contraseña</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  aria-describedby={describedBy(passwordId, passwordError)}
                  aria-invalid={!!passwordError || undefined}
                  autoComplete="new-password"
                  id={passwordId}
                  name="password"
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  type={showPassword ? "text" : "password"}
                  value={password}
                />
                <InputGroupAddon>
                  <KeyRound />
                </InputGroupAddon>
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    aria-controls={`${passwordId} ${confirmationId}`}
                    aria-label="Mostrar contraseña"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(!showPassword)}
                    size="icon-xs"
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <FieldError id={`${passwordId}-error`}>{passwordError}</FieldError>
            </Field>

            <Field data-invalid={!!confirmationError || undefined}>
              <FieldLabel htmlFor={confirmationId}>Confirma la contraseña</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  aria-describedby={describedBy(confirmationId, confirmationError)}
                  aria-invalid={!!confirmationError || undefined}
                  autoComplete="new-password"
                  id={confirmationId}
                  name="passwordConfirmation"
                  onChange={(e) => setPasswordConfirmation(e.target.value)}
                  required
                  type={showPassword ? "text" : "password"}
                  value={passwordConfirmation}
                />
                <InputGroupAddon>
                  <KeyRound />
                </InputGroupAddon>
              </InputGroup>
              <FieldError id={`${confirmationId}-error`}>{confirmationError}</FieldError>
            </Field>
          </FieldGroup>

          {formError && <p className="text-sm text-destructive">{formError}</p>}

          <Button className="w-full" disabled={isPending || !!passwordMismatch} size="lg" type="submit">
            {isPending && <Spinner data-icon="inline-start" />}
            Crear cuenta
          </Button>
        </Form>
      </CardContent>
      <CardFooter className="justify-center text-center">
        <p>
          ¿Ya tienes cuenta?{" "}
          <Link className="font-medium text-foreground underline underline-offset-4" href="/sign-in">
            Entra
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
