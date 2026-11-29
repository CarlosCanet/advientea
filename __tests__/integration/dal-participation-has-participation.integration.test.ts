import { describe, expect, it } from "vitest";

import { EditionStatus } from "@/generated/prisma/enums";
import { enrolGuest, enrolUser, hasParticipation, upsertEdition } from "@/lib/dal";
import { prisma } from "@/lib/prisma";

// The seed gives 2025 five participants: the manager, ana, sony and miko with accounts, and the guest "Anónimo".
// The admin has an account and no participation anywhere.
async function userNamed(username: string) {
  return prisma.user.findFirstOrThrow({ where: { username } });
}

describe("hasParticipation", () => {
  it("is true for a user who takes part in that edition", async () => {
    const ana = await userNamed("Ñita");

    expect(await hasParticipation(ana.id, 2025)).toBe(true);
  });

  it("is true for a manager who takes part in that edition", async () => {
    const manager = await userNamed("Deinos");

    expect(await hasParticipation(manager.id, 2025)).toBe(true);
  });

  it("is false for a user with no participation in any edition", async () => {
    const admin = await userNamed("CarlosC");

    expect(await hasParticipation(admin.id, 2025)).toBe(false);
  });

  it("is true for someone enrolled without a day yet", async () => {
    const admin = await userNamed("CarlosC");
    await enrolUser(2025, admin.id);

    expect(await hasParticipation(admin.id, 2025)).toBe(true);
  });

  it("does not count a participation in another edition", async () => {
    const ana = await userNamed("Ñita");
    const admin = await userNamed("CarlosC");
    await upsertEdition(2030, EditionStatus.PREPARING);
    await enrolUser(2030, admin.id);

    expect(await hasParticipation(ana.id, 2030)).toBe(false);
    expect(await hasParticipation(admin.id, 2025)).toBe(false);
    expect(await hasParticipation(admin.id, 2030)).toBe(true);
  });

  it("is false for a year with no edition at all", async () => {
    const ana = await userNamed("Ñita");

    expect(await hasParticipation(ana.id, 2031)).toBe(false);
  });

  it("is false for an id that names no user, even with guests in the edition", async () => {
    await enrolGuest(2025, "Prima Lejana");

    expect(await hasParticipation("no-such-user", 2025)).toBe(false);
  });
});
