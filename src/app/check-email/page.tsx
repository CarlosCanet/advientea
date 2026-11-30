import Link from "next/link";
import { redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import ResendVerificationForm from "@/components/ResendVerificationForm";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/dal";
import { reportError } from "@/lib/report-error";
import { getClientIP, getRateLimitRemaining } from "@/lib/services/rate-limit-service";
import { readVerificationPending, toResendCooldownSeconds, toResendsLeft } from "@/lib/verification-pending";

// The clock is read here rather than in the component body, which must stay pure (react-hooks/purity).
async function readResendLimits(): Promise<undefined | { cooldownSeconds: number; resendsLeft: number }> {
  const now = Date.now();
  const pending = await readVerificationPending(now);
  if (!pending) {
    return undefined;
  }
  let resendsLeft = toResendsLeft(pending);
  // Capped at what the server still allows, so the page never offers a resend the action would refuse.
  try {
    const serverLeft = await getRateLimitRemaining("verificationResend", {
      email: pending.email,
      ip: await getClientIP(),
    });
    resendsLeft = Math.min(resendsLeft, serverLeft);
  } catch (error) {
    reportError("[check-email] could not read the resend limit", error);
  }
  return { cooldownSeconds: toResendCooldownSeconds(pending, now), resendsLeft };
}

/** Where sign-up and an unverified sign-in land. The address stays in the signed cookie and is never shown. */
export default async function CheckEmailPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }
  const limits = await readResendLimits();
  if (!limits) {
    redirect("/sign-in");
  }
  return (
    <PageContainer outerClassName="sm:pt-16" width="narrow">
      <Card className="w-full shadow-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="font-display text-3xl">Revisa tu correo</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-base">
          <p>Te hemos mandado un email para verificar tu correo.</p>
          <p>
            Pulsa el enlace del email para activar la cuenta. Caduca en una hora; si no lo ves, revisa la carpeta de
            spam.
          </p>
          <p>Si tienes algún problema, habla con quien gestione el calendario este año.</p>
          <ResendVerificationForm cooldownSeconds={limits.cooldownSeconds} resendsLeft={limits.resendsLeft} />
        </CardContent>
        <CardFooter className="justify-center text-center">
          <Link className="text-foreground underline underline-offset-4" href="/sign-in">
            Ir a iniciar sesión
          </Link>
        </CardFooter>
      </Card>
    </PageContainer>
  );
}
