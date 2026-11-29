// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "@/lib/auth";
import { changeUserRole, editUser } from "@/lib/dal";
import { createUser } from "@/lib/services/user-service";

const { prismaTouched } = vi.hoisted(() => ({ prismaTouched: vi.fn() }));

vi.mock("@/lib/auth", () => ({ auth: { api: { signUpEmail: vi.fn() } } }));
// Any use of the Prisma client is recorded: creating an account must not write anything of its own.
vi.mock("@/lib/prisma", () => ({
  prisma: new Proxy(
    {},
    {
      get: (_target, prop) => {
        prismaTouched(String(prop));
        return new Proxy(() => undefined, { get: () => () => Promise.resolve(null) });
      },
    },
  ),
}));
vi.mock("@/lib/dal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dal")>()),
  changeUserRole: vi.fn(),
  editUser: vi.fn(),
}));
vi.mock("@/lib/cloudinary", () => ({ deleteAsset: vi.fn(), uploadImage: vi.fn() }));

const CALLBACK_URL = "/sign-in?email-verified=ok";
const INPUT = { email: "ana@example.com", password: "Secreto123!", username: "Ana" };

type SignUpArgument = { body: Record<string, unknown>; headers?: Headers };

function signUpArgument(): SignUpArgument {
  expect(auth.api.signUpEmail).toHaveBeenCalledOnce();
  return vi.mocked(auth.api.signUpEmail).mock.calls[0][0] as unknown as SignUpArgument;
}

describe("createUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth.api.signUpEmail).mockResolvedValue({
      token: null,
      user: { email: INPUT.email, emailVerified: false, id: "user-1", name: INPUT.username },
    } as never);
  });

  it("signs up with the email, the password and the verification callback", async () => {
    await createUser({ ...INPUT, headers: new Headers() });

    expect(signUpArgument().body).toEqual(
      expect.objectContaining({ callbackURL: CALLBACK_URL, email: INPUT.email, password: INPUT.password }),
    );
  });

  it("hands better-auth the request's own headers, so the link points to the host that was asked", async () => {
    const requestHeaders = new Headers({ host: "staging-adviente.vercel.app" });

    await createUser({ ...INPUT, headers: requestHeaders });

    expect(signUpArgument().headers).toBe(requestHeaders);
  });

  it("still signs up without headers, with the verification callback", async () => {
    await createUser(INPUT);

    expect(signUpArgument().body).toEqual(expect.objectContaining({ callbackURL: CALLBACK_URL, email: INPUT.email }));
  });

  it("sends neither an image nor a role to better-auth, even when the caller passes them", async () => {
    const withExtras = { ...INPUT, headers: new Headers(), image: "advientea-local/avatars/x", role: "ADMIN" };

    await createUser(withExtras as unknown as Parameters<typeof createUser>[0]);

    expect(signUpArgument().body).not.toHaveProperty("image");
    expect(signUpArgument().body).not.toHaveProperty("role");
  });

  it("never changes a role, nor writes anything after better-auth answers", async () => {
    const withRole = { ...INPUT, headers: new Headers(), role: "ADMIN" };

    await createUser(withRole as unknown as Parameters<typeof createUser>[0]);

    expect(changeUserRole).not.toHaveBeenCalled();
    expect(editUser).not.toHaveBeenCalled();
    expect(prismaTouched).not.toHaveBeenCalled();
  });

  it("writes nothing for the synthetic user better-auth answers for a taken email", async () => {
    vi.mocked(auth.api.signUpEmail).mockResolvedValue({
      token: null,
      user: { email: INPUT.email, emailVerified: false, id: "synthetic-id-never-stored", name: INPUT.username },
    } as never);

    await createUser({ ...INPUT, headers: new Headers() });

    expect(changeUserRole).not.toHaveBeenCalled();
    expect(editUser).not.toHaveBeenCalled();
    expect(prismaTouched).not.toHaveBeenCalled();
  });

  it("sends no image to better-auth", async () => {
    await createUser({ ...INPUT, headers: new Headers() });

    expect(signUpArgument().body).not.toHaveProperty("image");
  });
});
