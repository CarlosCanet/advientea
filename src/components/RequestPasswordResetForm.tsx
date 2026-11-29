"use client";

import { CircleAlert, CircleCheck, Mail, TriangleAlert } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useActionState, useId } from "react";

import { requestPasswordResetAction } from "@/app/actions/authActions";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { initialRequestPasswordResetActionResponse } from "@/lib/types";

interface RequestPasswordResetFormProps {
  /** Shown above the form, such as why the previous link no longer works. */
  notice?: string;
}

export default function RequestPasswordResetForm({ notice }: RequestPasswordResetFormProps) {
  const [state, action, isPending] = useActionState(
    requestPasswordResetAction,
    initialRequestPasswordResetActionResponse,
  );
  const id = useId();
  const emailId = `${id}-email`;
  const emailError = state.errors?.email?.join(", ");
  const formError = !state.success && !state.errors && state.message;

  return (
    <Card className="my-10 w-full max-w-md shadow-sm sm:my-16">
      <CardHeader>
        <CardTitle>
          <h1 className="font-display text-3xl">Recuperar la contraseña</h1>
        </CardTitle>
        <CardDescription className="text-base text-foreground">
          Escribe el email de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {notice && !state.success && (
          <Alert variant="warning">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>{notice}</AlertTitle>
          </Alert>
        )}
        <Form action={action} className="flex flex-col gap-6">
          {/* Mounted from the start, so a screen reader announces each answer; the visible ones appear with it. */}
          <p aria-live="polite" className="sr-only">
            {state.message}
          </p>
          <FieldGroup className="gap-5">
            <Field data-invalid={!!emailError || undefined}>
              <FieldLabel htmlFor={emailId}>Email</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  aria-describedby={emailError ? `${emailId}-error` : undefined}
                  aria-invalid={!!emailError || undefined}
                  autoComplete="email"
                  defaultValue={state.inputs?.email}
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
          </FieldGroup>

          {state.success && (
            <Alert role={undefined}>
              <CircleCheck aria-hidden="true" />
              <AlertTitle>{state.message}</AlertTitle>
            </Alert>
          )}
          {formError && (
            <Alert role={undefined} variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{formError}</AlertTitle>
            </Alert>
          )}

          <Button className="w-full" disabled={isPending} size="lg" type="submit">
            {isPending && <Spinner data-icon="inline-start" />}
            Enviar el enlace
          </Button>
        </Form>
      </CardContent>
      <CardFooter className="justify-center text-center">
        <Link className="text-foreground underline underline-offset-4" href="/sign-in">
          Volver al login
        </Link>
      </CardFooter>
    </Card>
  );
}
