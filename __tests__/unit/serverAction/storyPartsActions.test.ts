import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { saveGuestStoryPartsAction, saveMyStoryPartsAction } from "@/app/actions/teaInfoActions";
import { EditionStatus, Role } from "@/generated/prisma/enums";
import { deleteAsset, uploadImage } from "@/lib/cloudinary";
import { getGuestParticipationByToken, getOpenParticipationByUserId, requireSession } from "@/lib/dal";
import { ConflictError, ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import { saveStoryPartsForParticipation, saveTeaForParticipation } from "@/lib/services/participation-tea-service";

const { cookieJar, DAL_EXPORTS } = vi.hoisted(() => ({
  // The cookies of the request, by name.
  cookieJar: new Map<string, string>(),
  // Every DAL export the action modules import, as the authorization sweep lists them, plus the guards.
  DAL_EXPORTS: [
    "addStoryTea",
    "addTea",
    "changeEditionStatus",
    "changeUserRole",
    "createEdition",
    "createTeaGuess",
    "deleteDay",
    "deleteEdition",
    "editUser",
    "enrolGuest",
    "enrolUser",
    "getActiveEdition",
    "getGuestParticipationByToken",
    "getOpenParticipationByUserId",
    "getParticipationByUserId",
    "getTeaById",
    "placeParticipant",
    "regenerateGuestToken",
    "replaceStoryImages",
    "requireRole",
    "requireSession",
    "saveParticipationStoryParts",
    "saveParticipationTea",
    "swapParticipants",
    "unenrolParticipant",
    "unplaceParticipant",
    "verifySession",
  ] as const,
}));

vi.mock("@/lib/dal", () => {
  const mocks: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const name of DAL_EXPORTS) {
    mocks[name] = vi.fn();
  }
  return mocks;
});
vi.mock("@/lib/services/participation-tea-service", () => ({
  saveStoryPartsForParticipation: vi.fn(),
  saveTeaForParticipation: vi.fn(),
}));
vi.mock("@/lib/services/tea-edit-service", () => ({ userCanEditTea: vi.fn() }));
vi.mock("@/lib/cloudinary", () => ({ deleteAsset: vi.fn(), uploadImage: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn().mockResolvedValue(null) } } }));
vi.mock("@/lib/report-error", () => ({ reportError: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    getAll: () => [...cookieJar].map(([name, value]) => ({ name, value })),
    has: (name: string) => cookieJar.has(name),
  })),
  headers: vi.fn().mockResolvedValue(new Headers()),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

type OpenParticipation = NonNullable<Awaited<ReturnType<typeof getOpenParticipationByUserId>>>;
type GuestParticipation = NonNullable<Awaited<ReturnType<typeof getGuestParticipationByToken>>>;

const NOT_SIGNED_IN = new UnauthenticatedError().message;
const NOT_ENROLLED = "No estás inscrito en ninguna edición abierta.";
const INVALID_LINK = "Este enlace no es válido o ha caducado. Pide uno nuevo al GerenTé.";
const SAVED = "Relato guardado.";
const COULD_NOT_SAVE = "No se pudo guardar el relato. Inténtalo de nuevo.";
const PART_2_OUT = "La parte 2 del relato ya se ha publicado y ya no se puede cambiar.";
const GUEST_COOKIE = "advientea-guest";

const session = {
  isAuth: true as const,
  role: Role.USER,
  user: {
    createdAt: new Date(),
    email: "ana@example.com",
    emailVerified: true,
    id: "ana-id",
    name: "Ana",
    role: Role.USER,
    updatedAt: new Date(),
    username: "Ana",
  },
  userId: "ana-id",
};

const managerSession = {
  ...session,
  role: Role.EXECUTEAVE,
  user: { ...session.user, id: "boss-id", role: Role.EXECUTEAVE },
  userId: "boss-id",
};

const openParticipation = {
  day: { dayNumber: 3, id: "ana-day-id" },
  dayId: "ana-day-id",
  edition: { name: "Advienté 2026", status: EditionStatus.ACTIVE, year: 2026 },
  id: "open-participation-id",
  tea: { id: "tea-id" },
  userId: "ana-id",
  year: 2026,
} as unknown as OpenParticipation;

const guestParticipation = {
  day: { dayNumber: 7, id: "guest-day-id" },
  dayId: "guest-day-id",
  edition: { name: "Advienté 2026", status: EditionStatus.ACTIVE, year: 2026 },
  guestName: "Prima Lejana",
  id: "guest-participation-id",
  tea: { id: "guest-tea-id" },
  userId: null,
  year: 2026,
} as unknown as GuestParticipation;

/** The story form as the page sends it: both late parts. */
function partsForm(parts: Record<string, string> = { storyPart2: "un té", storyPart3: "que nadie adivinó" }) {
  const form = new FormData();
  for (const [name, value] of Object.entries(parts)) {
    form.set(name, value);
  }
  return form;
}

/** The arguments the service was called with. */
function serviceCall() {
  expect(saveStoryPartsForParticipation).toHaveBeenCalledTimes(1);
  const [actor, participationId, parts] = vi.mocked(saveStoryPartsForParticipation).mock.calls[0];
  return { actor, participationId, parts };
}

function expectNothingSaved() {
  expect(saveStoryPartsForParticipation).not.toHaveBeenCalled();
  expect(saveTeaForParticipation).not.toHaveBeenCalled();
  expect(uploadImage).not.toHaveBeenCalled();
  expect(deleteAsset).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

const revalidatedPaths = () => vi.mocked(revalidatePath).mock.calls.map(([path]) => path);

/** How each action reads the form: the same for both, whoever the caller is. */
const ACTIONS = [
  {
    arrange: () => {
      vi.mocked(requireSession).mockResolvedValue(session);
      vi.mocked(getOpenParticipationByUserId).mockResolvedValue(openParticipation);
    },
    name: "saveMyStoryPartsAction",
    refreshed: ["/my-tea", "/teaDay/ana-day-id"],
    run: (form: FormData) => saveMyStoryPartsAction(null, form),
  },
  {
    arrange: () => {
      cookieJar.clear();
      cookieJar.set(GUEST_COOKIE, "cookie-token");
      vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());
      vi.mocked(getGuestParticipationByToken).mockResolvedValue(guestParticipation);
    },
    name: "saveGuestStoryPartsAction",
    refreshed: ["/invitado", "/teaDay/guest-day-id"],
    run: (form: FormData) => saveGuestStoryPartsAction(null, form),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(saveStoryPartsForParticipation).mockResolvedValue(undefined);
});

describe.each(ACTIONS)("$name: reading the form", ({ arrange, run }) => {
  beforeEach(() => {
    arrange();
  });

  it("hands the service both parts as typed", async () => {
    await run(partsForm());

    expect(serviceCall().parts).toEqual({ storyPart2: "un té", storyPart3: "que nadie adivinó" });
  });

  it("leaves out a part the form does not carry", async () => {
    await run(partsForm({ storyPart3: "que nadie adivinó" }));

    const { parts } = serviceCall();
    expect(parts).toEqual({ storyPart3: "que nadie adivinó" });
    expect(parts).not.toHaveProperty("storyPart2");
  });

  it("hands on an empty part as the empty string it is, so that it can be cleared", async () => {
    await run(partsForm({ storyPart2: "" }));

    const { parts } = serviceCall();
    expect(parts).toEqual({ storyPart2: "" });
    expect(parts).not.toHaveProperty("storyPart3");
  });

  it("hands on a part with its spaces as typed", async () => {
    await run(partsForm({ storyPart2: "  un té  " }));

    expect(serviceCall().parts).toEqual({ storyPart2: "  un té  " });
  });

  it("treats a file sent as a part as absent", async () => {
    const form = partsForm({ storyPart3: "que nadie adivinó" });
    form.set("storyPart2", new File(["un té"], "part.txt", { type: "text/plain" }));

    await run(form);

    const { parts } = serviceCall();
    expect(parts).toEqual({ storyPart3: "que nadie adivinó" });
    expect(parts).not.toHaveProperty("storyPart2");
  });

  it("hands on no part for a form without either", async () => {
    await run(new FormData());

    expect(serviceCall().parts).toEqual({});
  });

  it("reads nothing else from the form: not part 1, the video, the tea or a participation", async () => {
    const form = partsForm();
    form.set("storyPart1", "Érase una vez");
    form.set("youtubeURL", "https://www.youtube.com/watch?v=jfKfPfyJRdk");
    form.set("onlyMusic", "on");
    form.set("teaName", "Otro té");
    form.set("participationId", "someone-elses-participation-id");
    form.set("token", "form-token");

    await run(form);

    const { participationId, parts } = serviceCall();
    expect(parts).toEqual({ storyPart2: "un té", storyPart3: "que nadie adivinó" });
    expect(participationId).not.toBe("someone-elses-participation-id");
  });
});

describe.each(ACTIONS)("$name: answers", ({ arrange, refreshed, run }) => {
  beforeEach(() => {
    arrange();
  });

  it("says the story was saved and refreshes the pages", async () => {
    const result = await run(partsForm());

    expect(result).toEqual({ message: SAVED, success: true });
    expect([...new Set(revalidatedPaths())].toSorted()).toEqual(refreshed.toSorted());
  });

  // The page shows again with the parts that are still open, so what was typed in those is not lost.
  it.each([
    { error: new ConflictError(PART_2_OUT), kind: "a part already published" },
    { error: new ConflictError("Primero tienes que subir tu té."), kind: "a missing tea" },
    { error: new ConflictError("Esa inscripción ya no existe."), kind: "a participation that is gone" },
  ])(
    "passes $kind of the service on as it is, with a warning and no report, and refreshes the same pages as a save",
    async ({ error }) => {
      vi.mocked(saveStoryPartsForParticipation).mockRejectedValue(error);

      const result = await run(partsForm());

      expect(result).toEqual({ message: error.message, success: false });
      expect(console.warn).toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
      expect([...new Set(revalidatedPaths())].toSorted()).toEqual(refreshed.toSorted());
    },
  );

  it.each([
    { error: new ForbiddenError("No puedes editar este té."), kind: "a refusal" },
    { error: new UnauthenticatedError(), kind: "a lost session" },
  ])("passes $kind of the service on as it is, with a warning, no report and no refresh", async ({ error }) => {
    vi.mocked(saveStoryPartsForParticipation).mockRejectedValue(error);

    const result = await run(partsForm());

    expect(result).toEqual({ message: error.message, success: false });
    expect(console.warn).toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("reports an unexpected failure and answers with a generic message", async () => {
    vi.mocked(saveStoryPartsForParticipation).mockRejectedValue(new Error("connection lost to db.internal:5432"));

    const result = await run(partsForm());

    expect(result).toEqual({ message: COULD_NOT_SAVE, success: false });
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("saveMyStoryPartsAction", () => {
  beforeEach(() => {
    vi.mocked(requireSession).mockResolvedValue(session);
    vi.mocked(getOpenParticipationByUserId).mockResolvedValue(openParticipation);
  });

  it("answers someone without a session with the message of the guard and looks nothing up", async () => {
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());

    const result = await saveMyStoryPartsAction(null, partsForm());

    expect(result).toEqual({ message: NOT_SIGNED_IN, success: false });
    expect(getOpenParticipationByUserId).not.toHaveBeenCalled();
    expectNothingSaved();
  });

  it("refuses someone who is enrolled in no open edition", async () => {
    vi.mocked(getOpenParticipationByUserId).mockResolvedValue(null);

    const result = await saveMyStoryPartsAction(null, partsForm());

    expect(result).toEqual({ message: NOT_ENROLLED, success: false });
    expect(getOpenParticipationByUserId).toHaveBeenCalledWith("ana-id");
    expectNothingSaved();
  });

  it("saves as the user of the session, for their open participation", async () => {
    await saveMyStoryPartsAction(null, partsForm());

    expect(getOpenParticipationByUserId).toHaveBeenCalledWith("ana-id");
    const { actor, participationId } = serviceCall();
    expect(actor).toEqual({ id: "ana-id", kind: "user", role: Role.USER });
    expect(participationId).toBe("open-participation-id");
  });

  it("saves with the role of the session, whichever it is", async () => {
    vi.mocked(requireSession).mockResolvedValue(managerSession);

    await saveMyStoryPartsAction(null, partsForm());

    expect(getOpenParticipationByUserId).toHaveBeenCalledWith("boss-id");
    expect(serviceCall().actor).toEqual({ id: "boss-id", kind: "user", role: Role.EXECUTEAVE });
  });

  it("refreshes the page of the participant and the page of their day", async () => {
    await saveMyStoryPartsAction(null, partsForm());

    expect(revalidatePath).toHaveBeenCalledWith("/my-tea");
    expect(revalidatePath).toHaveBeenCalledWith("/teaDay/ana-day-id");
  });

  it("refreshes only the page of the participant when they hold no day", async () => {
    vi.mocked(getOpenParticipationByUserId).mockResolvedValue({
      ...openParticipation,
      day: null,
      dayId: null,
    } as unknown as OpenParticipation);

    const result = await saveMyStoryPartsAction(null, partsForm());

    expect(result).toEqual({ message: SAVED, success: true });
    expect(revalidatedPaths()).toContain("/my-tea");
    expect(revalidatedPaths().some((path) => path.startsWith("/teaDay"))).toBe(false);
  });
});

describe("saveGuestStoryPartsAction", () => {
  beforeEach(() => {
    cookieJar.clear();
    cookieJar.set(GUEST_COOKIE, "cookie-token");
    // A guest has no account: asking for a session would turn them away.
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());
    vi.mocked(getGuestParticipationByToken).mockResolvedValue(guestParticipation);
  });

  it("refuses a visitor without the cookie, whatever token the form carries", async () => {
    cookieJar.clear();
    const form = partsForm();
    form.set("token", "form-token");
    form.set("guestToken", "form-token");

    const result = await saveGuestStoryPartsAction(null, form);

    expect(result).toEqual({ message: INVALID_LINK, success: false });
    expect(getGuestParticipationByToken).not.toHaveBeenCalledWith("form-token");
    expectNothingSaved();
  });

  it("refuses a cookie whose token matches no guest", async () => {
    vi.mocked(getGuestParticipationByToken).mockResolvedValue(null);

    const result = await saveGuestStoryPartsAction(null, partsForm());

    expect(result).toEqual({ message: INVALID_LINK, success: false });
    expect(getGuestParticipationByToken).toHaveBeenCalledWith("cookie-token");
    expectNothingSaved();
  });

  it("saves, without a session, as the guest of the cookie and for their participation only", async () => {
    const form = partsForm();
    form.set("token", "form-token");

    const result = await saveGuestStoryPartsAction(null, form);

    expect(result).toEqual({ message: SAVED, success: true });
    expect(getGuestParticipationByToken).toHaveBeenCalledWith("cookie-token");
    expect(getGuestParticipationByToken).not.toHaveBeenCalledWith("form-token");
    const { actor, participationId } = serviceCall();
    expect(actor).toEqual({ kind: "guest", participationId: "guest-participation-id" });
    expect(participationId).toBe("guest-participation-id");
  });

  it("refreshes the guest page and the page of their day", async () => {
    await saveGuestStoryPartsAction(null, partsForm());

    expect(revalidatePath).toHaveBeenCalledWith("/invitado");
    expect(revalidatePath).toHaveBeenCalledWith("/teaDay/guest-day-id");
  });

  it("refreshes only the guest page when the guest holds no day", async () => {
    vi.mocked(getGuestParticipationByToken).mockResolvedValue({
      ...guestParticipation,
      day: null,
      dayId: null,
    } as unknown as GuestParticipation);

    await saveGuestStoryPartsAction(null, partsForm());

    expect(revalidatedPaths()).toContain("/invitado");
    expect(revalidatedPaths().some((path) => path.startsWith("/teaDay"))).toBe(false);
  });
});

describe("a refused story save without a day", () => {
  it("refreshes only the participant's page for saveMyStoryPartsAction", async () => {
    vi.mocked(requireSession).mockResolvedValue(session);
    vi.mocked(getOpenParticipationByUserId).mockResolvedValue({
      ...openParticipation,
      day: null,
      dayId: null,
    } as unknown as OpenParticipation);
    vi.mocked(saveStoryPartsForParticipation).mockRejectedValue(new ConflictError("Primero tienes que subir tu té."));

    await saveMyStoryPartsAction(null, partsForm());

    expect([...new Set(revalidatedPaths())]).toEqual(["/my-tea"]);
  });

  it("refreshes only the guest page for saveGuestStoryPartsAction", async () => {
    cookieJar.clear();
    cookieJar.set(GUEST_COOKIE, "cookie-token");
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());
    vi.mocked(getGuestParticipationByToken).mockResolvedValue({
      ...guestParticipation,
      day: null,
      dayId: null,
    } as unknown as GuestParticipation);
    vi.mocked(saveStoryPartsForParticipation).mockRejectedValue(new ConflictError("Primero tienes que subir tu té."));

    await saveGuestStoryPartsAction(null, partsForm());

    expect([...new Set(revalidatedPaths())]).toEqual(["/invitado"]);
  });
});
