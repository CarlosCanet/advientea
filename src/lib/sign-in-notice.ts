/**
 * Where the emailed verification link lands. better-auth redirects here once the email is confirmed, and appends
 * `&error=<code>` when the link is expired or invalid.
 */
export const EMAIL_VERIFIED_CALLBACK_URL = "/sign-in?email-verified=ok";

export interface SignInNotice {
  text: string;
  tone: "error" | "success";
}

/** The message /sign-in shows for the query it was opened with, if any. */
export function toSignInNotice(params: Record<string, string | string[] | undefined>): SignInNotice | undefined {
  const toFirst = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  if (toFirst(params["email-verified"]) === "ok") {
    if (toFirst(params.error) !== undefined) {
      return {
        text: "El enlace para confirmar el email no es válido o ha caducado. Inicia sesión y te enviaremos otro.",
        tone: "error",
      };
    }
    return { text: "Email confirmado. Ya puedes iniciar sesión.", tone: "success" };
  }
  if (toFirst(params["password-reset"]) === "ok") {
    return { text: "Contraseña cambiada. Inicia sesión con la nueva.", tone: "success" };
  }
  return undefined;
}
