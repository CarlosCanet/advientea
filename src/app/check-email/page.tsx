import Link from "next/link";
import { redirect } from "next/navigation";

import ResendVerificationForm from "@/components/ResendVerificationForm";
import { getSession } from "@/lib/dal";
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
    console.error("[check-email] could not read the resend limit", error);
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
    <div className="flex justify-center mx-5">
      <div className="card w-full max-w-xl bg-base-100 shadow-xl mt-20 mb-20">
        <div className="card-body">
          <h2 className="card-title">Revisa tu correo</h2>
          <p>Te hemos mandado un email para verificar tu correo.</p>
          <p>
            Pulsa el enlace del email para activar la cuenta. Caduca en una hora; si no lo ves, revisa la carpeta de
            spam.
          </p>
          <p>Si tienes algún problema, habla con quien gestione el calendario este año.</p>
          <ResendVerificationForm cooldownSeconds={limits.cooldownSeconds} resendsLeft={limits.resendsLeft} />
          <div className="divider"></div>
          <div className="flex justify-center">
            <Link className="link-neutral" href="/sign-in">
              Ir a iniciar sesión
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
