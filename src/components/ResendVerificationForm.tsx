"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import { resendVerificationEmailAction } from "@/app/actions/authActions";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toCountdownLabel, toResendButtonState } from "@/lib/verification-resend";

interface ResendVerificationFormProps {
  /** Seconds until the first resend is allowed, as the server counts them. */
  cooldownSeconds: number;
  resendsLeft: number;
}

export default function ResendVerificationForm({ cooldownSeconds, resendsLeft }: ResendVerificationFormProps) {
  const [state, action, isPending] = useActionState(resendVerificationEmailAction, {
    cooldownSeconds,
    message: "",
    resendsLeft,
    success: false,
  });
  const [secondsLeft, setSecondsLeft] = useState(state.cooldownSeconds);
  // Restarted during render rather than in the effect, so a fresh answer never shows the button ready for a tick.
  const [countedState, setCountedState] = useState(state);
  if (countedState !== state) {
    setCountedState(state);
    setSecondsLeft(state.cooldownSeconds);
  }

  useEffect(() => {
    if (state.cooldownSeconds <= 0) {
      return;
    }
    // A deadline rather than a decrement: timers in a background tab fire late, the clock does not.
    const deadline = Date.now() + state.cooldownSeconds * 1000;
    const interval = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) {
        clearInterval(interval);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [state]);

  const buttonState = toResendButtonState({
    expired: !!state.expired,
    isPending,
    resendsLeft: state.resendsLeft,
    secondsLeft,
  });

  return (
    <Form action={action} className="mt-2 flex flex-col gap-4">
      {/* Mounted from the start, so a screen reader announces each answer; the countdown stays out of it. */}
      <p aria-live="polite" className="sr-only">
        {state.message}
      </p>
      {state.message && (
        <Alert role={undefined} variant={state.success ? "default" : "destructive"}>
          {state.success ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
          <AlertTitle>{state.message}</AlertTitle>
        </Alert>
      )}
      {buttonState === "ready" && (
        <Button className="w-full" size="lg" type="submit">
          Reenviar enlace
        </Button>
      )}
      {buttonState === "waiting" && (
        <Button className="w-full" disabled size="lg" type="submit">
          {`Reenviar enlace en ${toCountdownLabel(secondsLeft)}`}
        </Button>
      )}
      {buttonState === "pending" && (
        <Button className="w-full" disabled size="lg" type="submit">
          <Spinner data-icon="inline-start" />
          Enviando…
        </Button>
      )}
      {buttonState === "exhausted" && <p>Has pedido demasiados enlaces. Vuelve a intentarlo dentro de una hora.</p>}
      {buttonState === "expired" && (
        <Link className={buttonVariants({ className: "w-full", size: "lg", variant: "outline" })} href="/sign-in">
          Iniciar sesión
        </Link>
      )}
    </Form>
  );
}
