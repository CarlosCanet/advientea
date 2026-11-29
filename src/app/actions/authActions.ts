"use server";
import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { Prisma } from "@/generated/prisma/client";
import { Role } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";
import { deleteAsset, uploadImage } from "@/lib/cloudinary";
import { changeUserRole, editUser, isUsernameTaken, requireRole, requireSession } from "@/lib/dal";
import { ForbiddenError, RateLimitError, UnauthenticatedError } from "@/lib/errors";
import { toNormalizedPassword } from "@/lib/password";
import { reportError } from "@/lib/report-error";
import {
  requestPasswordResetFormSchema,
  resetPasswordFormSchema,
  signupFormSchema,
  updateProfileFormSchema,
} from "@/lib/schemas/auth";
import { assertWithinRateLimit, getClientIP, getRateLimitRemaining } from "@/lib/services/rate-limit-service";
import { createUser } from "@/lib/services/user-service";
import { EMAIL_VERIFIED_CALLBACK_URL } from "@/lib/sign-in-notice";
import {
  ActionResponse,
  RequestPasswordResetActionResponse,
  RequestPasswordResetFormData,
  ResendVerificationActionResponse,
  ResetPasswordActionResponse,
  ResetPasswordFormData,
  SignInActionResponse,
  SignInFormData,
  SignUpActionResponse,
  SignUpFormData,
  UpdateProfileActionResponse,
  UpdateProfileFormData,
} from "@/lib/types";
import {
  readVerificationPending,
  toNewVerificationPending,
  toResendCooldownSeconds,
  toResendsLeft,
  writeVerificationPending,
} from "@/lib/verification-pending";
import { MAX_RESENDS, RESEND_COOLDOWN_SECONDS } from "@/lib/verification-resend";

import { getFormFiles, getFormString } from "./commonActions";

const USERNAME_TAKEN_MESSAGE = "Ese nombre de usuario ya está cogido. Elige otro.";

export async function signup(
  prevState: null | SignUpActionResponse,
  formData: FormData,
): Promise<SignUpActionResponse> {
  const rawData: SignUpFormData = {
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
    passwordConfirmation: getFormString(formData, "passwordConfirmation"),
    username: getFormString(formData, "username"),
  };
  try {
    const validatedFields = signupFormSchema.safeParse(rawData);

    if (!validatedFields.success) {
      return {
        errors: z.treeifyError(validatedFields.error),
        inputs: { email: rawData.email, username: rawData.username },
        message: "Hay errores en el formulario",
        success: false,
      };
    }
    const { email, password, username } = validatedFields.data;
    // After validation, so a form with errors costs no attempt.
    await assertWithinRateLimit("signup", { ip: await getClientIP() });
    // Checked before better-auth, which answers a taken email before inserting anything: a taken username failing
    // only for new emails would tell whoever knows a public username whether an email has an account.
    if (await isUsernameTaken(username)) {
      console.warn("[signup] rejected: username taken");
      return {
        errors: { errors: [], properties: { username: { errors: [USERNAME_TAKEN_MESSAGE] } } },
        inputs: { email, username },
        message: USERNAME_TAKEN_MESSAGE,
        success: false,
      };
    }
    // Only after the username check, so retrying taken usernames never locks the email out of its own sign-up.
    await assertWithinRateLimit("signup", { email });
    // A taken email gets the same answer as a new one: better-auth creates nothing and emails the owner instead.
    await createUser({ email, headers: await headers(), password, username });
    const now = Date.now();
    await writeVerificationPending(toNewVerificationPending(email, now), now);
  } catch (error) {
    const isRateLimited = error instanceof RateLimitError;
    if (isRateLimited) {
      console.warn("[signup] rejected: rate limit");
    } else {
      reportError("[signup] unexpected error", error);
    }
    const message = isRateLimited ? error.message : "No se pudo crear la cuenta. Inténtalo de nuevo.";
    return {
      errors: { errors: [message] },
      inputs: { email: rawData.email, username: rawData.username },
      message,
      success: false,
    };
  }

  redirect("/check-email");
}

const SIGNIN_FAILED_MESSAGE = "No se pudo iniciar sesión. Inténtalo de nuevo.";

export async function signin(
  prevState: null | SignInActionResponse,
  formData: FormData,
): Promise<SignInActionResponse> {
  const rawData: SignInFormData = {
    email: getFormString(formData, "email"),
    // Normalised as when it was set (sign-up, profile, reset), or the same keystrokes would not match the hash.
    password: toNormalizedPassword(getFormString(formData, "password")),
  };
  // Checked on its own: the catch below turns every error into wrong credentials, and a broken limiter must
  // neither let the attempt through nor pass for a wrong password.
  try {
    await assertWithinRateLimit("signin", { email: rawData.email, ip: await getClientIP() });
  } catch (error) {
    const isRateLimited = error instanceof RateLimitError;
    if (isRateLimited) {
      console.warn("[signin] rejected: rate limit");
    } else {
      reportError("[signin] rate limit check failed", error);
    }
    const message = isRateLimited ? error.message : SIGNIN_FAILED_MESSAGE;
    return { errors: { password: [message] }, inputs: { email: rawData.email }, message, success: false };
  }

  let isEmailNotVerified = false;
  try {
    // Both shape the new verification link better-auth emails to an unverified account: the headers pick the
    // deployment it points to, the callbackURL the page it lands on.
    await auth.api.signInEmail({
      body: {
        callbackURL: EMAIL_VERIFIED_CALLBACK_URL,
        email: rawData.email,
        password: rawData.password,
      },
      headers: await headers(),
    });
  } catch (error) {
    // better-auth checks the password first, so only the account's owner ever gets this answer.
    if (error instanceof APIError && error.body?.code === "EMAIL_NOT_VERIFIED") {
      console.warn("[signin] rejected: email not verified");
      isEmailNotVerified = true;
    } else {
      // A 4xx is better-auth refusing the attempt (wrong credentials, malformed email…), not a failure.
      if (error instanceof APIError && error.statusCode < 500) {
        console.warn(`[signin] rejected: ${error.body?.code}`);
      } else {
        reportError("[signin] unexpected error", error);
      }
      return {
        errors: {
          password: ["Usuario o contraseña incorrectos"],
        },
        inputs: { email: rawData.email },
        message: "Usuario o contraseña incorrectos",
        success: false,
      };
    }
  }

  if (isEmailNotVerified) {
    try {
      const now = Date.now();
      await writeVerificationPending(toNewVerificationPending(rawData.email, now), now);
    } catch (error) {
      reportError("[signin] could not save the pending verification", error);
      return {
        errors: { password: [SIGNIN_FAILED_MESSAGE] },
        inputs: { email: rawData.email },
        message: SIGNIN_FAILED_MESSAGE,
        success: false,
      };
    }
    redirect("/check-email");
  }

  redirect("/");
}

const RESEND_FAILED_MESSAGE = "No se pudo reenviar el enlace. Inténtalo de nuevo.";

// useActionState hands every action the previous state and the form data; this one needs neither.
/* eslint-disable @typescript-eslint/no-unused-vars */
/**
 * Public on purpose: the account cannot sign in until its email is confirmed. Only the signed cookie written at
 * sign-up or sign-in authorises it, and the address comes from that cookie, never from the form.
 */
export async function resendVerificationEmailAction(
  prevState: ResendVerificationActionResponse,
  formData: FormData,
): Promise<ResendVerificationActionResponse> {
  /* eslint-enable @typescript-eslint/no-unused-vars */
  const now = Date.now();
  const pending = await readVerificationPending(now);
  if (!pending) {
    console.warn("[resendVerificationEmailAction] rejected: no pending verification");
    return {
      cooldownSeconds: 0,
      expired: true,
      message: "Esta página ha caducado. Inicia sesión con tu email y tu contraseña y te enviaremos otro enlace.",
      resendsLeft: 0,
      success: false,
    };
  }
  let serverLeft: number | undefined;
  try {
    serverLeft = await getRateLimitRemaining("verificationResend", {
      email: pending.email,
      ip: await getClientIP(),
    });
  } catch (error) {
    reportError("[resendVerificationEmailAction] could not read the resend limit", error);
  }
  const resendsLeft = serverLeft === undefined ? toResendsLeft(pending) : Math.min(toResendsLeft(pending), serverLeft);
  // The cookie's counters and the shared limit are only read up to here, so a refused click consumes no row.
  if (resendsLeft === 0) {
    console.warn("[resendVerificationEmailAction] rejected: too many resends");
    return {
      cooldownSeconds: 0,
      message: "Demasiados intentos. Vuelve a intentarlo dentro de una hora.",
      resendsLeft: 0,
      success: false,
    };
  }
  const cooldownSeconds = toResendCooldownSeconds(pending, now);
  if (cooldownSeconds > 0) {
    console.warn("[resendVerificationEmailAction] rejected: cooldown");
    return {
      cooldownSeconds,
      message: "Espera a que termine la cuenta atrás para pedir otro enlace.",
      resendsLeft,
      success: false,
    };
  }

  let limitConsumed = false;
  try {
    await assertWithinRateLimit("verificationResend", { email: pending.email, ip: await getClientIP() });
    limitConsumed = true;
    // Without the cookie header better-auth always takes its signed-out branch: the same answer and the same
    // 500 ms floor whether the account exists or is already verified, and it emails only an unverified account.
    const requestHeaders = new Headers(await headers());
    requestHeaders.delete("cookie");
    await auth.api.sendVerificationEmail({
      body: { callbackURL: EMAIL_VERIFIED_CALLBACK_URL, email: pending.email },
      headers: requestHeaders,
    });
    await writeVerificationPending({ ...pending, resends: pending.resends + 1, sentAt: now }, now);
  } catch (error) {
    if (error instanceof RateLimitError) {
      console.warn("[resendVerificationEmailAction] rejected: rate limit");
      return { cooldownSeconds: 0, message: error.message, resendsLeft: 0, success: false };
    }
    reportError("[resendVerificationEmailAction] unexpected error", error);
    // Once the limit has let the attempt through it has counted it, even though no email went out.
    const resendsLeftAfterFailure =
      limitConsumed && serverLeft !== undefined
        ? Math.max(0, Math.min(toResendsLeft(pending), serverLeft - 1))
        : resendsLeft;
    return {
      cooldownSeconds: toResendCooldownSeconds(pending, now),
      message: RESEND_FAILED_MESSAGE,
      resendsLeft: resendsLeftAfterFailure,
      success: false,
    };
  }

  const cookieLeftAfterSend = MAX_RESENDS - (pending.resends + 1);
  // The send has just consumed one unit of what the server still allowed.
  const resendsLeftAfterSend =
    serverLeft === undefined ? cookieLeftAfterSend : Math.min(cookieLeftAfterSend, serverLeft - 1);
  return {
    cooldownSeconds: RESEND_COOLDOWN_SECONDS,
    message: "Te hemos enviado un enlace nuevo. Si no lo ves, revisa la carpeta de spam.",
    resendsLeft: Math.max(0, resendsLeftAfterSend),
    success: true,
  };
}

export async function requestPasswordResetAction(
  prevState: null | RequestPasswordResetActionResponse,
  formData: FormData,
): Promise<RequestPasswordResetActionResponse> {
  const rawData: RequestPasswordResetFormData = { email: getFormString(formData, "email") };
  const validatedFields = requestPasswordResetFormSchema.safeParse(rawData);
  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      inputs: rawData,
      message: "Hay errores en el formulario",
      success: false,
    };
  }
  const { email } = validatedFields.data;

  try {
    await assertWithinRateLimit("passwordReset", { email, ip: await getClientIP() });
    // The request headers let better-auth build the link for the host the user is on (staging, a preview).
    await auth.api.requestPasswordReset({
      body: { email, redirectTo: "/reset-password" },
      headers: await headers(),
    });
  } catch (error) {
    if (error instanceof RateLimitError) {
      console.warn("[requestPasswordResetAction] rejected: rate limit");
      return { inputs: rawData, message: error.message, success: false };
    }
    reportError("[requestPasswordResetAction] unexpected error", error);
    return { inputs: rawData, message: "No se pudo enviar el enlace. Inténtalo de nuevo.", success: false };
  }

  // Same answer whether or not the account exists, so the form cannot be used to find out who is registered.
  return {
    message:
      "Si existe una cuenta con ese email, te hemos enviado un enlace para elegir una contraseña nueva. Revisa también la carpeta de spam.",
    success: true,
  };
}

const INVALID_RESET_LINK = "El enlace no es válido o ha caducado. Pide uno nuevo.";

export async function resetPasswordAction(
  prevState: null | ResetPasswordActionResponse,
  formData: FormData,
): Promise<ResetPasswordActionResponse> {
  const rawData: ResetPasswordFormData = {
    newPassword: getFormString(formData, "newPassword"),
    newPasswordConfirmation: getFormString(formData, "newPasswordConfirmation"),
    token: getFormString(formData, "token"),
  };
  const validatedFields = resetPasswordFormSchema.safeParse(rawData);
  if (!validatedFields.success) {
    return {
      errors: z.flattenError(validatedFields.error).fieldErrors,
      message: "Hay errores en el formulario",
      success: false,
    };
  }

  try {
    await auth.api.resetPassword({
      body: { newPassword: validatedFields.data.newPassword, token: validatedFields.data.token },
    });
  } catch (error) {
    // USER_NOT_FOUND means the account was deleted after the link was sent: to the user it is just a dead link.
    const isInvalidLink =
      error instanceof APIError && (error.body?.code === "INVALID_TOKEN" || error.body?.code === "USER_NOT_FOUND");
    if (isInvalidLink) {
      console.warn("[resetPasswordAction] rejected: invalid token");
      return { errors: { token: [INVALID_RESET_LINK] }, message: INVALID_RESET_LINK, success: false };
    }
    reportError("[resetPasswordAction] unexpected error", error);
    return { message: "No se pudo cambiar la contraseña. Inténtalo de nuevo.", success: false };
  }

  redirect("/sign-in?password-reset=ok");
}

export async function signout() {
  await auth.api.signOut({
    headers: await headers(),
  });

  redirect("/");
}

export async function changeRoleAction(id: string, role: Role): Promise<ActionResponse> {
  try {
    const session = await requireRole(Role.ADMIN);
    if (!Object.values(Role).includes(role)) {
      throw new ForbiddenError("Rol no válido");
    }
    // An admin cannot change their own role: the last admin would lock themselves out.
    if (session.userId === id) {
      throw new ForbiddenError("No puedes cambiar tu propio rol");
    }
    await changeUserRole(id, role);
    revalidatePath("/users");
    return { message: "Rol actualizado", success: true };
  } catch (error: unknown) {
    const isGuardError = error instanceof UnauthenticatedError || error instanceof ForbiddenError;
    if (isGuardError) {
      console.warn(
        `[changeRoleAction] rejected: ${error.name} — target=${JSON.stringify(id)} role=${JSON.stringify(role)} — ${error.message}`,
      );
    } else {
      reportError("[changeRoleAction] unexpected error", error);
    }
    return {
      message: isGuardError ? error.message : "No se pudo cambiar el rol. Inténtalo de nuevo.",
      success: false,
    };
  }
}

export async function updateUserProfile(
  prevState: null | UpdateProfileActionResponse,
  formData: FormData,
): Promise<UpdateProfileActionResponse> {
  let newImageId: null | string = null;
  let passwordChanged = false;
  let profilePersisted = false;
  // Read before the session check, so even an expired session answers with what was typed.
  const inputs = { username: getFormString(formData, "username") };
  try {
    const session = await requireSession();

    const user = session.user;
    const currentImageId: null | string = user.image ?? null;

    const rawData: UpdateProfileFormData = {
      username: inputs.username,
      // email: getFormString(formData, "email"),
      currentPassword: getFormString(formData, "currentPassword"),
      image: getFormFiles(formData, "image")[0],
      newPassword: getFormString(formData, "newPassword"),
      newPasswordConfirmation: getFormString(formData, "newPasswordConfirmation"),
    };
    const validatedFields = updateProfileFormSchema.safeParse(rawData);

    if (!validatedFields.success) {
      return {
        errors: z.treeifyError(validatedFields.error),
        inputs,
        message: "Hay errores en el formulario",
        success: false,
      };
    }

    if (validatedFields.data.currentPassword && validatedFields.data.newPassword) {
      // Before the avatar upload, so a refused attempt leaves no orphan asset behind.
      await assertWithinRateLimit("changePassword", { userId: session.userId });
    }

    // The avatar goes up first: a failed upload changes nothing, while a password change cannot be undone.
    if (validatedFields.data.image) {
      newImageId = (await uploadImage(validatedFields.data.image, { kind: "avatars" })) ?? null;
      if (!newImageId) {
        return {
          inputs,
          message: "No se pudo subir la imagen. Inténtalo de nuevo.",
          success: false,
        };
      }
    }

    if (validatedFields.data.currentPassword && validatedFields.data.newPassword) {
      await auth.api.changePassword({
        body: {
          currentPassword: validatedFields.data.currentPassword,
          newPassword: validatedFields.data.newPassword,
          revokeOtherSessions: true,
        },
        headers: await headers(),
      });
      passwordChanged = true;
    }
    await editUser(session.userId, {
      username: validatedFields.data.username,
      ...(newImageId ? { image: newImageId } : {}),
    });
    profilePersisted = true;
    // Only now is the old avatar unreferenced; deleting it earlier would leave a broken image if editUser failed.
    if (newImageId && currentImageId) {
      await deleteAsset(currentImageId);
    }
    revalidatePath("/profile");
    // The navbar avatar and the home page's photo nudge read the profile on every page.
    revalidatePath("/", "layout");
    return { message: "Perfil actualizado", success: true };
  } catch (error: unknown) {
    const isGuardError = error instanceof UnauthenticatedError || error instanceof ForbiddenError;
    const isWrongPassword =
      error instanceof APIError &&
      typeof error.body?.code === "string" &&
      error.body.code.startsWith("INVALID_PASSWORD");
    const isDuplicateUsername = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    const isRateLimited = error instanceof RateLimitError;
    if (isGuardError || isWrongPassword || isDuplicateUsername || isRateLimited) {
      console.warn(`[updateUserProfile] rejected: ${error.name} — ${error.message}`);
    } else {
      reportError("[updateUserProfile] unexpected error", error);
    }
    if (newImageId && !profilePersisted) {
      await deleteAsset(newImageId);
    }
    let message = "No se pudo actualizar el perfil. Inténtalo de nuevo.";
    let field: "currentPassword" | "username" | undefined;
    if (isGuardError || isRateLimited) {
      message = error.message;
    } else if (isWrongPassword) {
      message = "La contraseña actual no es correcta.";
      field = "currentPassword";
    } else if (isDuplicateUsername) {
      message = "Ese nombre de usuario ya está en uso.";
      field = "username";
    }
    const errors: UpdateProfileActionResponse["errors"] = field
      ? { errors: [], properties: { [field]: { errors: [message] } } }
      : undefined;
    if (passwordChanged) {
      message = `Contraseña actualizada, pero el resto del perfil no se pudo guardar: ${message}`;
    }
    return {
      ...(errors ? { errors } : {}),
      inputs,
      message,
      // The old password is no longer valid, so the form must not send it again.
      ...(passwordChanged ? { passwordChanged } : {}),
      success: false,
    };
  }
}
