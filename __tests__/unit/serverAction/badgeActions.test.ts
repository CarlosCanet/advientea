import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { markBadgeSeenAction } from "@/app/actions/badgeActions";
import { Role } from "@/generated/prisma/enums";
import { requireSession } from "@/lib/dal";
import { ConflictError, UnauthenticatedError } from "@/lib/errors";
import { markBadgeSeen } from "@/lib/services/badge-service";

const { captureException, flush } = vi.hoisted(() => ({
  captureException: vi.fn(),
  flush: vi.fn().mockResolvedValue(true),
}));

vi.mock("@sentry/nextjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sentry/nextjs")>()),
  captureException,
  flush,
}));
vi.mock("@/lib/dal", () => ({
  hasParticipation: vi.fn(),
  markBadgeSeen: vi.fn(),
  requireRole: vi.fn(),
  requireSession: vi.fn(),
  verifySession: vi.fn(),
}));
vi.mock("@/lib/services/badge-service", () => ({ markBadgeSeen: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

type Session = Awaited<ReturnType<typeof requireSession>>;

function sessionOf(userId: string, role: Role = Role.USER): Session {
  return {
    isAuth: true,
    role,
    user: {
      createdAt: new Date("2026-11-01T00:00:00Z"),
      email: `${userId}@example.com`,
      emailVerified: true,
      id: userId,
      name: userId,
      role,
      updatedAt: new Date("2026-11-01T00:00:00Z"),
      username: userId,
    },
    userId,
  } as unknown as Session;
}

describe("markBadgeSeenAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.mocked(requireSession).mockResolvedValue(sessionOf("ana-id"));
    vi.mocked(markBadgeSeen).mockResolvedValue(undefined);
  });

  it("marks the badge seen for the user of the session, with that year and key, and answers with an empty message", async () => {
    const result = await markBadgeSeenAction(2026, "tea-type");

    expect(result).toEqual({ message: "", success: true });
    expect(markBadgeSeen).toHaveBeenCalledOnce();
    expect(markBadgeSeen).toHaveBeenCalledWith(expect.objectContaining({ userId: "ana-id" }), 2026, "tea-type");
  });

  it("asks for a session before marking anything, and for no role", async () => {
    await markBadgeSeenAction(2026, "tea-type");

    expect(requireSession).toHaveBeenCalled();
    expect(vi.mocked(requireSession).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(markBadgeSeen).mock.invocationCallOrder[0],
    );
  });

  it.each([Role.USER, Role.EXECUTEAVE, Role.ADMIN])("lets a %s mark their own badge", async (role) => {
    vi.mocked(requireSession).mockResolvedValue(sessionOf("someone-id", role));

    const result = await markBadgeSeenAction(2026, "author");

    expect(result.success).toBe(true);
    expect(markBadgeSeen).toHaveBeenCalledWith(expect.objectContaining({ userId: "someone-id" }), 2026, "author");
  });

  it("takes the user from the session even when the call carries another id", async () => {
    vi.mocked(requireSession).mockResolvedValue(sessionOf("ana-id"));
    const callWithExtraArgument = markBadgeSeenAction as unknown as (...args: Array<unknown>) => Promise<unknown>;

    await callWithExtraArgument(2026, "tea-type", "bea-id", { userId: "bea-id" });

    expect(markBadgeSeen).toHaveBeenCalledOnce();
    const [viewer] = vi.mocked(markBadgeSeen).mock.calls[0];
    expect(viewer.userId).toBe("ana-id");
    expect(JSON.stringify(vi.mocked(markBadgeSeen).mock.calls[0])).not.toContain("bea-id");
  });

  it("refreshes /achievements once after marking, so going back does not bring the dot from the cache", async () => {
    await markBadgeSeenAction(2026, "tea-type");

    expect(revalidatePath).toHaveBeenCalledOnce();
    expect(revalidatePath).toHaveBeenCalledWith("/achievements");
    expect(vi.mocked(markBadgeSeen).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(revalidatePath).mock.invocationCallOrder[0],
    );
  });

  it("answers someone without a session with the message of the refusal and marks nothing", async () => {
    const refusal = new UnauthenticatedError();
    vi.mocked(requireSession).mockRejectedValue(refusal);

    const result = await markBadgeSeenAction(2026, "tea-type");

    expect(result).toEqual({ message: refusal.message, success: false });
    expect(markBadgeSeen).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("asks for the session before looking at the arguments: a refusal wins over a key that is not valid", async () => {
    const refusal = new UnauthenticatedError();
    vi.mocked(requireSession).mockRejectedValue(refusal);

    const result = await markBadgeSeenAction(2026.5, "made-up-badge");

    expect(result).toEqual({ message: refusal.message, success: false });
    expect(markBadgeSeen).not.toHaveBeenCalled();
  });

  it.each([
    2026.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    2023,
    2101,
    -2026,
    "2026" as unknown as number,
    undefined as unknown as number,
    null as unknown as number,
  ])("refuses the year %j without marking anything", async (year) => {
    const result = await markBadgeSeenAction(year, "tea-type");

    expect(result.success).toBe(false);
    expect(markBadgeSeen).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([2024, 2100])("accepts the year %i at the edge of the range", async (year) => {
    const result = await markBadgeSeenAction(year, "participant");

    expect(result.success).toBe(true);
    expect(markBadgeSeen).toHaveBeenCalledWith(expect.objectContaining({ userId: "ana-id" }), year, "participant");
  });

  it.each([
    "made-up-badge",
    "",
    "Tea-Type",
    " tea-type",
    "tea_type",
    "constructor",
    "__proto__",
    7 as unknown as string,
    undefined as unknown as string,
    null as unknown as string,
  ])("refuses the badge key %j without marking anything", async (badgeKey) => {
    const result = await markBadgeSeenAction(2026, badgeKey);

    expect(result.success).toBe(false);
    expect(markBadgeSeen).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    "participant",
    "guess-days",
    "tea-type",
    "tea-name",
    "ingredients",
    "whole-tea",
    "early-guess",
    "author",
    "daily-leader",
    "unguessed-tea",
  ])("accepts the badge key %s", async (badgeKey) => {
    const result = await markBadgeSeenAction(2026, badgeKey);

    expect(result).toEqual({ message: "", success: true });
    expect(markBadgeSeen).toHaveBeenCalledWith(expect.objectContaining({ userId: "ana-id" }), 2026, badgeKey);
  });

  it("shows a conflict from the service as it is and reports nothing", async () => {
    vi.mocked(markBadgeSeen).mockRejectedValue(new ConflictError("La edición 2026 no existe."));

    const result = await markBadgeSeenAction(2026, "tea-type");

    expect(result).toEqual({ message: "La edición 2026 no existe.", success: false });
    expect(captureException).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hides an unexpected error behind a message of its own and reports it once", async () => {
    const failure = new Error("connection refused");
    vi.mocked(markBadgeSeen).mockRejectedValue(failure);

    const result = await markBadgeSeenAction(2026, "tea-type");

    expect(result.success).toBe(false);
    expect(result.message).not.toBe("");
    expect(result.message).not.toContain("connection refused");
    expect(captureException).toHaveBeenCalledOnce();
    expect(captureException.mock.calls[0][0]).toBe(failure);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers without throwing when the session check fails for another reason, and marks nothing", async () => {
    vi.mocked(requireSession).mockRejectedValue(new Error("connection refused"));

    const result = await markBadgeSeenAction(2026, "tea-type");

    expect(result.success).toBe(false);
    expect(result.message).not.toContain("connection refused");
    expect(markBadgeSeen).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledOnce();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
