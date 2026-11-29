import { afterEach, describe, expect, it, vi } from "vitest";

import { Role } from "@/generated/prisma/enums";
import { hasParticipation } from "@/lib/dal";
import { isEditionInsider, toViewerRole } from "@/lib/services/edition-access-service";

vi.mock("@/lib/dal", () => ({
  hasParticipation: vi.fn(),
}));

describe("edition-access-service", () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  describe("isEditionInsider", () => {
    it.each([
      { name: "null", viewer: null },
      { name: "undefined", viewer: undefined },
    ])("is false without a viewer ($name) and asks nothing", async ({ viewer }) => {
      expect(await isEditionInsider(viewer, 2026)).toBe(false);
      expect(hasParticipation).not.toHaveBeenCalled();
    });

    it.each([Role.ADMIN, Role.EXECUTEAVE])("is true for %s without looking for a participation", async (role) => {
      vi.mocked(hasParticipation).mockResolvedValue(false);

      expect(await isEditionInsider({ role, userId: "manager-id" }, 2026)).toBe(true);
      expect(hasParticipation).not.toHaveBeenCalled();
    });

    it("is true for a USER who takes part in that edition, asked with their id and that year", async () => {
      vi.mocked(hasParticipation).mockResolvedValue(true);

      expect(await isEditionInsider({ role: Role.USER, userId: "user-id" }, 2026)).toBe(true);
      expect(hasParticipation).toHaveBeenCalledWith("user-id", 2026);
    });

    it("is false for a USER who does not take part in that edition", async () => {
      vi.mocked(hasParticipation).mockResolvedValue(false);

      expect(await isEditionInsider({ role: Role.USER, userId: "user-id" }, 2025)).toBe(false);
      expect(hasParticipation).toHaveBeenCalledWith("user-id", 2025);
    });

    it("passes the year it is given, not another edition's", async () => {
      vi.mocked(hasParticipation).mockImplementation(async (_userId, year) => year === 2025);

      expect(await isEditionInsider({ role: Role.USER, userId: "user-id" }, 2025)).toBe(true);
      expect(await isEditionInsider({ role: Role.USER, userId: "user-id" }, 2026)).toBe(false);
      expect(vi.mocked(hasParticipation).mock.calls).toEqual([
        ["user-id", 2025],
        ["user-id", 2026],
      ]);
    });
  });

  describe("toViewerRole", () => {
    it.each([Role.ADMIN, Role.EXECUTEAVE, Role.USER])("gives the role of an insider (%s)", (role) => {
      expect(toViewerRole({ role }, true)).toBe(role);
    });

    it.each([Role.ADMIN, Role.EXECUTEAVE, Role.USER])("gives no role to an outsider (%s)", (role) => {
      expect(toViewerRole({ role }, false)).toBeUndefined();
    });

    it.each([
      { isInsider: true, viewer: null },
      { isInsider: false, viewer: null },
      { isInsider: true, viewer: undefined },
      { isInsider: false, viewer: undefined },
    ])("gives no role without a viewer ($viewer, insider: $isInsider)", ({ isInsider, viewer }) => {
      expect(toViewerRole(viewer, isInsider)).toBeUndefined();
    });
  });
});
