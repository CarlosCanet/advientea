import { describe, expect, it } from "vitest";

import { EditionStatus } from "@/generated/prisma/enums";
import { enrolGuest, enrolUser, getParticipantUserIds, upsertEdition } from "@/lib/dal";
import { prisma } from "@/lib/prisma";

// The seed gives 2025 five participants: the manager, ana, sony and miko with accounts, and the guest "Anónimo".
// The admin has an account and no participation anywhere.
async function idsOf(...usernames: string[]) {
  const users = await prisma.user.findMany({ where: { username: { in: usernames } } });
  expect(users).toHaveLength(usernames.length);
  return users.map(({ id }) => id).toSorted();
}

describe("getParticipantUserIds", () => {
  it("lists every account with a participation in that edition, the manager included, and no guest", async () => {
    const ids = await getParticipantUserIds(2025);

    expect(ids.toSorted()).toEqual(await idsOf("Deinos", "Ñita", "Sony", "mikoalilla"));
    expect(ids).not.toContain(null);
  });

  it("lists each user once", async () => {
    const ids = await getParticipantUserIds(2025);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("leaves out the account with no participation", async () => {
    const [admin] = await idsOf("CarlosC");

    expect(await getParticipantUserIds(2025)).not.toContain(admin);
  });

  it("counts someone enrolled without a day yet", async () => {
    const [admin] = await idsOf("CarlosC");
    await enrolUser(2025, admin);

    expect(await getParticipantUserIds(2025)).toContain(admin);
  });

  it("adds nothing for another guest", async () => {
    const before = await getParticipantUserIds(2025);
    await enrolGuest(2025, "Prima Lejana");

    expect((await getParticipantUserIds(2025)).toSorted()).toEqual(before.toSorted());
  });

  it("does not count a participation in another edition", async () => {
    const [admin] = await idsOf("CarlosC");
    await upsertEdition(2030, EditionStatus.PREPARING);
    await enrolUser(2030, admin);
    await enrolGuest(2030, "Prima Lejana");

    expect(await getParticipantUserIds(2030)).toEqual([admin]);
    expect(await getParticipantUserIds(2025)).not.toContain(admin);
  });

  it("is empty for a year with no edition at all", async () => {
    expect(await getParticipantUserIds(2031)).toEqual([]);
  });
});
