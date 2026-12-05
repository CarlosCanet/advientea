import { Prisma, Role, User } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export type UserBasic = Prisma.UserGetPayload<{ select: { id: true; username: true } }>;
export type UserForManagement = Prisma.UserGetPayload<{
  select: {
    createdAt: true;
    email: true;
    id: true;
    image: true;
    role: true;
    username: true;
  };
}>;

export async function getUserById(id: string): Promise<User> {
  const data = await prisma.user.findUnique({ where: { id } });
  if (!data) {
    throw new Error("The user doesn't exist.");
  }
  return data;
}

export async function getUser(email: string): Promise<User> {
  const data = await prisma.user.findUnique({ where: { email } });
  if (!data) {
    throw new Error("The user doesn't exist.");
  }
  return data;
}

export async function getUsersBasic(): Promise<Array<UserBasic>> {
  const data = await prisma.user.findMany({ orderBy: { username: "asc" }, select: { id: true, username: true } });
  return data;
}

export async function getAllUsers(): Promise<Array<UserForManagement>> {
  const data = await prisma.user.findMany({
    orderBy: { username: "asc" },
    select: {
      createdAt: true,
      email: true,
      id: true,
      image: true,
      role: true,
      username: true,
    },
  });
  return data;
}

export async function createPrismaUser(data: Prisma.UserCreateInput): Promise<User> {
  return await prisma.user.create({ data });
}

export async function editUser(id: string, data: Prisma.UserUpdateInput): Promise<User> {
  const updated = await prisma.user.update({
    data: data,
    where: { id },
  });
  return updated;
}

export async function changeUserRole(id: string, role: Role): Promise<User> {
  const result = await prisma.user.update({
    data: { role },
    where: { id },
  });
  return result;
}

export async function isUsernameTaken(username: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ select: { id: true }, where: { username } });
  return user !== null;
}

export async function markEmailVerified(userId: string): Promise<void> {
  await prisma.user.update({ data: { emailVerified: true }, where: { id: userId } });
}

export async function deleteUser(id: string): Promise<User> {
  const deleted = await prisma.user.delete({ where: { id } });
  return deleted;
}
