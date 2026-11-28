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
import { changeUserRole, editUser, requireRole, requireSession } from "@/lib/dal";
import { ForbiddenError, RateLimitError, UnauthenticatedError } from "@/lib/errors";
import { signupFormSchema, updateProfileFormSchema } from "@/lib/schemas/auth";
import { assertWithinRateLimit, getClientIP } from "@/lib/services/rate-limit-service";
import { createUser } from "@/lib/services/user-service";
import {
  ActionResponse,
  SignInActionResponse,
  SignInFormData,
  SignUpActionResponse,
  SignUpFormData,
  SignUpFormInputs,
  UpdateProfileActionResponse,
  UpdateProfileFormData,
} from "@/lib/types";

import { getFormFiles, getFormString } from "./commonActions";

export async function signup(
  prevState: null | SignUpActionResponse,
  formData: FormData,
): Promise<SignUpActionResponse> {
  // The form is reset after the action, so every failure sends back what was typed.
  const inputs: SignUpFormInputs = {
    email: getFormString(formData, "email"),
    username: getFormString(formData, "username"),
  };
  try {
    const rawData: SignUpFormData = {
      ...inputs,
      image: getFormFiles(formData, "image")[0],
      password: getFormString(formData, "password"),
      passwordConfirmation: getFormString(formData, "passwordConfirmation"),
    };
    const validatedFields = signupFormSchema.safeParse(rawData);

    if (!validatedFields.success) {
      return {
        errors: z.treeifyError(validatedFields.error),
        inputs,
        message: "Hay errores en el formulario",
        success: false,
      };
    }
    // After validation, so a form with errors costs no attempt.
    await assertWithinRateLimit("signup", { ip: await getClientIP() });
    // Create the account first: uploading before it exists lets anonymous retries pile up orphan assets.
    const user = await createUser({
      email: validatedFields.data.email,
      password: validatedFields.data.password,
      username: validatedFields.data.username,
    });
    if (validatedFields.data.image) {
      const imgPublicId = await uploadImage(validatedFields.data.image, { kind: "avatars" });
      if (imgPublicId) {
        try {
          await editUser(user.id, { image: imgPublicId });
        } catch (error) {
          await deleteAsset(imgPublicId);
          throw error;
        }
      }
    }
  } catch (error) {
    const isRateLimited = error instanceof RateLimitError;
    // Match the stable error code, not the message; startsWith covers both USER_ALREADY_EXISTS variants.
    const isDuplicateUser =
      error instanceof APIError &&
      typeof error.body?.code === "string" &&
      error.body.code.startsWith("USER_ALREADY_EXISTS");
    if (isRateLimited) {
      console.warn("[signup] rejected: rate limit");
    } else if (isDuplicateUser) {
      console.warn("[signup] rejected: email already registered");
    } else {
      console.error("[signup] unexpected error", error);
    }
    let message = "No se pudo crear la cuenta. Inténtalo de nuevo.";
    if (isRateLimited) {
      message = error.message;
    } else if (isDuplicateUser) {
      message = "Ya existe una cuenta con ese email";
    }
    return {
      errors: { errors: [message] },
      inputs,
      message,
      success: false,
    };
  }

  redirect("/");
}

export async function signin(
  prevState: null | SignInActionResponse,
  formData: FormData,
): Promise<SignInActionResponse> {
  const rawData: SignInFormData = {
    email: getFormString(formData, "email"),
    password: getFormString(formData, "password"),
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
      console.error("[signin] rate limit check failed", error);
    }
    const message = isRateLimited ? error.message : "No se pudo iniciar sesión. Inténtalo de nuevo.";
    return { errors: { password: [message] }, message, success: false };
  }

  try {
    await auth.api.signInEmail({
      body: {
        callbackURL: "/profile",
        email: rawData.email,
        password: rawData.password,
      },
    });
  } catch (error) {
    console.error(error);
    return {
      errors: {
        password: ["Usuario o contraseña incorrectos"],
      },
      message: "Usuario o contraseña incorrectos",
      success: false,
    };
  }

  redirect("/");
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
      console.error("[changeRoleAction] unexpected error", error);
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
  try {
    const session = await requireSession();

    const user = session.user;
    const currentImageId: null | string = user.image ?? null;

    const rawData: UpdateProfileFormData = {
      username: getFormString(formData, "username"),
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
        return { message: "No se pudo subir la imagen. Inténtalo de nuevo.", success: false };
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
      console.error("[updateUserProfile] unexpected error", error);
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
      message,
      // The old password is no longer valid, so the form must not send it again.
      ...(passwordChanged ? { passwordChanged } : {}),
      success: false,
    };
  }
}
