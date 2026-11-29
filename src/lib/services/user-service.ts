import { Role } from "@/generated/prisma/enums";
import { EMAIL_VERIFIED_CALLBACK_URL } from "@/lib/sign-in-notice";

import { auth } from "../auth";
import { deleteUser } from "../dal/dal-user";

export interface CreateUserDTO {
  email: string;
  /** The request's, so the verification link points to the deployment the user signed up on. */
  headers?: Headers;
  password: string;
  username: string;
}

export async function createUser(data: CreateUserDTO) {
  const body = {
    callbackURL: EMAIL_VERIFIED_CALLBACK_URL,
    email: data.email,
    name: data.username,
    password: data.password,
    username: data.username,
  };

  const result = await auth.api.signUpEmail({ body, headers: data.headers });
  if (!result?.user?.id) {
    throw new Error("User creation failed");
  }

  return result.user;
}

function canAssignRole(requestedRole: Role, callerRole?: Role): boolean {
  if (requestedRole !== Role.USER && !callerRole) return false;
  if (requestedRole === Role.ADMIN || requestedRole === Role.EXECUTEAVE) {
    return callerRole === Role.ADMIN;
  }
  return true;
}

export async function deleteUserService(id: string, callerRole?: Role) {
  if (callerRole !== Role.ADMIN) throw new Error("Only admins can delete users");
  const result = await deleteUser(id);
  return result;
}
