import { revalidatePath } from "next/cache";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { editTeaInfoAction, saveGuestTeaAction, saveMyTeaAction } from "@/app/actions/teaInfoActions";
import { Allergen, EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import { deleteAsset, uploadImage } from "@/lib/cloudinary";
import { getGuestParticipationByToken, getOpenParticipationByUserId, getTeaById, requireSession } from "@/lib/dal";
import { ConflictError, ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { MAX_IMAGE_BYTES } from "@/lib/image-budget";
import { saveTeaForParticipation } from "@/lib/services/participation-tea-service";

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

type LoadedTea = NonNullable<Awaited<ReturnType<typeof getTeaById>>>;
type OpenParticipation = NonNullable<Awaited<ReturnType<typeof getOpenParticipationByUserId>>>;
type GuestParticipation = NonNullable<Awaited<ReturnType<typeof getGuestParticipationByToken>>>;

const INVALID_FORM = "Hay errores en el formulario";
const TEA_TYPE_MESSAGE = "Elige el tipo de té.";
const DESCRIPTION_MESSAGE = "La descripción admite hasta 120 caracteres.";
const NOT_SIGNED_IN = new UnauthenticatedError().message;

const session = {
  isAuth: true as const,
  role: Role.USER,
  user: {
    createdAt: new Date(),
    email: "ana@example.com",
    emailVerified: false,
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

// The tea of someone else, as far as the action can tell: whether the session may save it is the service's answer.
const loadedTea = {
  id: "tea-id",
  participation: { day: { dayNumber: 3 }, id: "participation-id", userId: "sony-id", year: 2026 },
  story: null,
} as unknown as LoadedTea;

const openParticipation = {
  day: null,
  edition: { name: "Advienté 2026", status: EditionStatus.PREPARING, year: 2026 },
  id: "open-participation-id",
  tea: null,
  userId: "ana-id",
  year: 2026,
} as unknown as OpenParticipation;

const GUEST_COOKIE = "advientea-guest";
const INVALID_LINK = "Este enlace no es válido o ha caducado. Pide uno nuevo al GerenTé.";

const guestParticipation = {
  day: { dayNumber: 7, id: "day-id" },
  edition: { name: "Advienté 2026", status: EditionStatus.ACTIVE, year: 2026 },
  guestName: "Prima Lejana",
  id: "guest-participation-id",
  tea: null,
  userId: null,
  year: 2026,
} as unknown as GuestParticipation;

/** The tea form as the page sends it, with every text and number field, the type and two ingredients filled in,
 * «Sin alérgenos» ticked and no image. */
function teaForm() {
  const form = new FormData();
  form.set("teaName", "Té editado");
  form.set("teaType", TeaType.GREEN);
  form.set("description", "Con canela y vainilla");
  form.append("ingredientIds", "mint-id");
  form.append("ingredientIds", "ginger-id");
  form.set("infusionTime", "4");
  form.set("temperature", "85");
  form.set("moreIndications", "Sin azúcar");
  form.set("noAllergens", "true");
  form.set("storeName", "La tienda de las especias");
  form.set("urlStore", "https://www.example.com/te-editado");
  form.set("storyPart1", "Érase una vez");
  form.set("storyPart2", "un té");
  form.set("storyPart3", "que nadie adivinó");
  form.set("youtubeURL", "https://www.youtube.com/watch?v=jfKfPfyJRdk");
  return form;
}

function editForm(teaId = "tea-id") {
  const form = teaForm();
  form.set("tea_id", teaId);
  return form;
}

/** A form valid in everything but its type. */
function withTeaType(form: FormData, teaType: null | string) {
  if (teaType === null) {
    form.delete("teaType");
  } else {
    form.set("teaType", teaType);
  }
  return form;
}

/** A form valid in everything but its description, or without one when null. */
function withDescription(form: FormData, description: null | string) {
  if (description === null) {
    form.delete("description");
  } else {
    form.set("description", description);
  }
  return form;
}

/** A form the shared rules reject: no tea name and a temperature that is not a number. */
function invalid(form: FormData) {
  form.set("teaName", "");
  form.set("temperature", "caliente");
  return form;
}

function png(name: string) {
  return new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
}

/** A PNG of exactly `size` bytes. */
function pngOfSize(size: number, name = "big.png") {
  const bytes = new Uint8Array(size);
  bytes.set([137, 80, 78, 71]);
  return new File([bytes], name, { type: "image/png" });
}

const TOO_LARGE = "Tamaño de imagen demasiado grande (max 2 MB).";

/** `teaForm()` with the three checkboxes ticked, the number of infusions, two allergens, a new image and an image
 * already saved. */
function typedForm(image: File = png("new.png")) {
  const form = teaForm();
  form.set("noAllergens", "false");
  form.append("allergens", Allergen.MILK);
  form.append("allergens", Allergen.SOY);
  form.set("hasTheine", "on");
  form.set("addMilk", "on");
  form.set("canReinfuse", "on");
  form.set("reinfuseNumber", "2");
  form.append("kept_images", "kept-one");
  form.append("kept_images_order", "1");
  form.append("image_0", image);
  form.append("images_order", "0");
  return form;
}

function typedEditForm(teaId = "tea-id") {
  const form = typedForm();
  form.set("tea_id", teaId);
  return form;
}

/** What `typedForm()` carries, as the form reads it back after a refused save. */
const TYPED = {
  addMilk: true,
  allergens: [Allergen.MILK, Allergen.SOY],
  canReinfuse: true,
  hasTheine: true,
  infusionTime: 4,
  ingredientIds: ["mint-id", "ginger-id"],
  moreIndications: "Sin azúcar",
  noAllergens: false,
  onlyMusic: false,
  reinfuseNumber: 2,
  storeName: "La tienda de las especias",
  storyPart1: "Érase una vez",
  storyPart2: "un té",
  storyPart3: "que nadie adivinó",
  teaName: "Té editado",
  teaType: TeaType.GREEN,
  temperature: 85,
  urlStore: "https://www.example.com/te-editado",
  youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
};

const IMAGE_FIELDS = ["images", "imagesOrder", "keptImages", "keptImagesOrder"] as const;

/** The images stay in the browser: an answer never sends them back, nor their order. */
function expectNoImagesIn(inputs: object | undefined) {
  for (const field of IMAGE_FIELDS) {
    expect(inputs ?? {}, `inputs carry ${field}`).not.toHaveProperty(field);
  }
  const values = Object.values(inputs ?? {}).flat();
  expect(values.some((value) => value instanceof Blob)).toBe(false);
}

/** `TYPED` without the fields `invalid()` breaks, whose value after the conversion is not what was typed. */
const TYPED_BUT_INVALID = Object.fromEntries(
  Object.entries(TYPED).filter(([field]) => field !== "teaName" && field !== "temperature"),
);

function expectTyped(inputs: object | undefined) {
  expect(inputs).toMatchObject(TYPED);
  expectNoImagesIn(inputs);
}

/** A refusal path of an action: how to reach it, the form it is reached with and the message it answers. */
interface Refusal {
  arrange?: () => void;
  form: () => FormData;
  kind: string;
  message: string;
}

/** The arguments the service was called with. */
function serviceCall() {
  expect(saveTeaForParticipation).toHaveBeenCalledTimes(1);
  const [actor, participationId, submission] = vi.mocked(saveTeaForParticipation).mock.calls[0];
  return { actor, participationId, submission };
}

const WRITES = { deleteAsset, saveTeaForParticipation, uploadImage };

function expectNoWrites(actionName: string) {
  for (const [name, write] of Object.entries(WRITES)) {
    expect(write, `${actionName} reached ${name}`).not.toHaveBeenCalled();
  }
}

beforeAll(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("editTeaInfoAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireSession).mockResolvedValue(session);
    vi.mocked(getTeaById).mockResolvedValue(loadedTea);
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: false });
  });

  it("answers someone without a session with the message of the guard and never loads the tea", async () => {
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());

    const result = await editTeaInfoAction(null, editForm());

    expect(result).toMatchObject({ message: NOT_SIGNED_IN, success: false });
    expect(getTeaById).not.toHaveBeenCalled();
    expectNoWrites("editTeaInfoAction");
  });

  it("says the tea no longer exists when the form names none", async () => {
    const result = await editTeaInfoAction(null, teaForm());

    expect(result).toMatchObject({ message: "Ese té ya no existe.", success: false });
    expectNoWrites("editTeaInfoAction");
  });

  it("says the tea no longer exists when the tea it names is not there", async () => {
    vi.mocked(getTeaById).mockResolvedValue(null);

    const result = await editTeaInfoAction(null, editForm("gone-tea-id"));

    expect(getTeaById).toHaveBeenCalledWith("gone-tea-id");
    expect(result).toMatchObject({ message: "Ese té ya no existe.", success: false });
    expectNoWrites("editTeaInfoAction");
  });

  it("saves through the service for the user of the session and the participation of the tea", async () => {
    await editTeaInfoAction(null, editForm());

    expect(getTeaById).toHaveBeenCalledWith("tea-id");
    const { actor, participationId } = serviceCall();
    expect(actor).toEqual({ id: "ana-id", kind: "user", role: Role.USER });
    expect(participationId).toBe("participation-id");
  });

  it("saves with the role of the session, whichever it is", async () => {
    vi.mocked(requireSession).mockResolvedValue(managerSession);

    await editTeaInfoAction(null, editForm());

    expect(serviceCall().actor).toEqual({ id: "boss-id", kind: "user", role: Role.EXECUTEAVE });
  });

  it("hands the service the tea, the story and the images of the form", async () => {
    const form = editForm();
    form.append("kept_images", "kept-one");
    form.append("kept_images_order", "2");
    form.append("kept_images", "kept-two");
    form.append("kept_images_order", "0");
    form.append("image_0", png("new.png"));
    form.append("images_order", "1");

    await editTeaInfoAction(null, form);

    const { submission } = serviceCall();
    expect(submission.content).toMatchObject({
      description: "Con canela y vainilla",
      infusionTime: 4,
      moreIndications: "Sin azúcar",
      name: "Té editado",
      storeName: "La tienda de las especias",
      teaType: TeaType.GREEN,
      temperature: 85,
      url: "https://www.example.com/te-editado",
    });
    expect(submission.story).toMatchObject({
      storyPart1: "Érase una vez",
      storyPart2: "un té",
      storyPart3: "que nadie adivinó",
      youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    });
    expect(submission.keptImages.toSorted((a, b) => a.order - b.order)).toEqual([
      { id: "kept-two", order: 0 },
      { id: "kept-one", order: 2 },
    ]);
    expect(submission.newImages).toHaveLength(1);
    expect(submission.newImages[0].order).toBe(1);
    expect(submission.newImages[0].file.name).toBe("new.png");
  });

  it("needs neither a person name nor a day number", async () => {
    const form = editForm();
    expect(form.has("personName")).toBe(false);
    expect(form.has("dayNumber")).toBe(false);

    const result = await editTeaInfoAction(null, form);

    expect(result.success).toBe(true);
    expect(saveTeaForParticipation).toHaveBeenCalledTimes(1);
  });

  it("answers an invalid form with its errors and what was typed, and never calls the service", async () => {
    const result = await editTeaInfoAction(null, invalid(editForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors).toBeDefined();
    expect(result.inputs).toBeDefined();
    expectNoWrites("editTeaInfoAction");
  });

  it.each(Object.values(TeaType))("hands the service the type %s chosen in the form", async (teaType) => {
    await editTeaInfoAction(null, withTeaType(editForm(), teaType));

    expect(serviceCall().submission.content.teaType).toBe(teaType);
  });

  it.each([
    { teaType: null, what: "no type" },
    { teaType: "", what: "an empty type" },
    { teaType: "PURPLE", what: "an unknown type" },
  ])("refuses a form with $what, with the error at teaType, and never calls the service", async ({ teaType }) => {
    const result = await editTeaInfoAction(null, withTeaType(editForm(), teaType));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.teaType?.errors).toEqual([TEA_TYPE_MESSAGE]);
    expectNoWrites("editTeaInfoAction");
  });

  it("echoes the type sent when the form is invalid, so the form keeps it", async () => {
    const result = await editTeaInfoAction(null, withTeaType(invalid(editForm()), "OOLONG"));

    expect(result.success).toBe(false);
    expect(result.inputs?.teaType).toBe("OOLONG");
  });

  it("echoes an unknown type as it was sent", async () => {
    const result = await editTeaInfoAction(null, withTeaType(editForm(), "PURPLE"));

    expect(result.success).toBe(false);
    expect(result.inputs?.teaType).toBe("PURPLE");
  });

  it("hands the service the description trimmed", async () => {
    await editTeaInfoAction(null, withDescription(editForm(), "  Rooibos con canela  "));

    expect(serviceCall().submission.content.description).toBe("Rooibos con canela");
  });

  it.each([
    { description: null, what: "without a description" },
    { description: "", what: "with an empty description" },
  ])("saves a form $what", async ({ description }) => {
    const result = await editTeaInfoAction(null, withDescription(editForm(), description));

    expect(result.success).toBe(true);
    expect(saveTeaForParticipation).toHaveBeenCalledTimes(1);
  });

  it("refuses a description longer than 120 characters, with the error at description, and never calls the service", async () => {
    const result = await editTeaInfoAction(null, withDescription(editForm(), "a".repeat(121)));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.description?.errors).toEqual([DESCRIPTION_MESSAGE]);
    expectNoWrites("editTeaInfoAction");
  });

  it("echoes the description sent when the form is invalid, so the form keeps it", async () => {
    const result = await editTeaInfoAction(null, withDescription(invalid(editForm()), "Con jengibre"));

    expect(result.success).toBe(false);
    expect(result.inputs?.description).toBe("Con jengibre");
  });

  it("echoes a description that is too long as it was sent", async () => {
    const tooLong = "b".repeat(121);

    const result = await editTeaInfoAction(null, withDescription(editForm(), tooLong));

    expect(result.inputs?.description).toBe(tooLong);
  });

  it("says the tea was updated and refreshes the pages that show it", async () => {
    const result = await editTeaInfoAction(null, editForm());

    expect(result).toMatchObject({ message: "Té actualizado.", success: true });
    expect(revalidatePath).toHaveBeenCalledWith("/my-tea");
    expect(revalidatePath).toHaveBeenCalledWith("/editions/2026");
  });

  it("says the tea was saved if the service created it", async () => {
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: true });

    const result = await editTeaInfoAction(null, editForm());

    expect(result).toMatchObject({ message: "Té guardado.", success: true });
  });

  it.each([
    { error: new ForbiddenError("No puedes editar este té."), kind: "a refusal" },
    {
      error: new ConflictError(
        "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
      ),
      kind: "a conflict",
    },
    { error: new UnauthenticatedError(), kind: "a lost session" },
  ])("passes $kind of the service on as it is", async ({ error }) => {
    vi.mocked(saveTeaForParticipation).mockRejectedValue(error);

    const result = await editTeaInfoAction(null, editForm());

    expect(result).toMatchObject({ message: error.message, success: false });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers an unexpected failure with a generic message", async () => {
    vi.mocked(saveTeaForParticipation).mockRejectedValue(new Error("connection lost to db.internal:5432"));

    const result = await editTeaInfoAction(null, editForm());

    expect(result).toMatchObject({ message: "No se pudo actualizar el té. Inténtalo de nuevo.", success: false });
  });

  it.each<Refusal>([
    {
      arrange: () => vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError()),
      form: typedEditForm,
      kind: "a session that expired or never existed",
      message: NOT_SIGNED_IN,
    },
    { form: typedForm, kind: "a form that names no tea", message: "Ese té ya no existe." },
    {
      arrange: () => vi.mocked(getTeaById).mockResolvedValue(null),
      form: () => typedEditForm("gone-tea-id"),
      kind: "a tea that is gone",
      message: "Ese té ya no existe.",
    },
    {
      arrange: () =>
        vi.mocked(saveTeaForParticipation).mockRejectedValue(new ForbiddenError("No puedes editar este té.")),
      form: typedEditForm,
      kind: "a refusal of the service",
      message: "No puedes editar este té.",
    },
    {
      arrange: () =>
        vi.mocked(saveTeaForParticipation).mockRejectedValue(new ConflictError("Esa inscripción ya no existe.")),
      form: typedEditForm,
      kind: "a conflict of the service",
      message: "Esa inscripción ya no existe.",
    },
    {
      arrange: () => vi.mocked(saveTeaForParticipation).mockRejectedValue(new UnauthenticatedError()),
      form: typedEditForm,
      kind: "a session lost inside the service",
      message: NOT_SIGNED_IN,
    },
    {
      arrange: () => vi.mocked(saveTeaForParticipation).mockRejectedValue(new Error("connection lost")),
      form: typedEditForm,
      kind: "an unexpected failure",
      message: "No se pudo actualizar el té. Inténtalo de nuevo.",
    },
  ])("answers $kind with what was typed and without the images", async ({ arrange, form, message }) => {
    arrange?.();

    const result = await editTeaInfoAction(null, form());

    expect(result).toMatchObject({ message, success: false });
    expectTyped(result.inputs);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers an invalid form with images with what was typed and without the images", async () => {
    const result = await editTeaInfoAction(null, invalid(typedEditForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors).toBeDefined();
    expect(result.inputs).toMatchObject(TYPED_BUT_INVALID);
    expectNoImagesIn(result.inputs);
    expectNoWrites("editTeaInfoAction");
  });

  it("answers a save with images as before, never sending the images back", async () => {
    const result = await editTeaInfoAction(null, typedEditForm());

    expect(result).toMatchObject({ message: "Té actualizado.", success: true });
    expectNoImagesIn(result.inputs);
  });
});

describe("saveMyTeaAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireSession).mockResolvedValue(session);
    vi.mocked(getOpenParticipationByUserId).mockResolvedValue(openParticipation);
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: true });
  });

  it("answers someone without a session with the message of the guard and looks nothing up", async () => {
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());

    const result = await saveMyTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: NOT_SIGNED_IN, success: false });
    expect(getOpenParticipationByUserId).not.toHaveBeenCalled();
    expectNoWrites("saveMyTeaAction");
  });

  it("refuses someone who is enrolled in no open edition", async () => {
    vi.mocked(getOpenParticipationByUserId).mockResolvedValue(null);

    const result = await saveMyTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "No estás inscrito en ninguna edición abierta.", success: false });
    expectNoWrites("saveMyTeaAction");
  });

  it("saves through the service for the user of the session and their open participation", async () => {
    await saveMyTeaAction(null, teaForm());

    expect(getOpenParticipationByUserId).toHaveBeenCalledWith("ana-id");
    const { actor, participationId } = serviceCall();
    expect(actor).toEqual({ id: "ana-id", kind: "user", role: Role.USER });
    expect(participationId).toBe("open-participation-id");
  });

  it("saves with the role of the session, whichever it is", async () => {
    vi.mocked(requireSession).mockResolvedValue(managerSession);

    await saveMyTeaAction(null, teaForm());

    expect(getOpenParticipationByUserId).toHaveBeenCalledWith("boss-id");
    expect(serviceCall().actor).toEqual({ id: "boss-id", kind: "user", role: Role.EXECUTEAVE });
  });

  it("takes the participation from the session, never from the form", async () => {
    const form = teaForm();
    form.set("participationId", "someone-elses-participation");
    form.set("participation_id", "someone-elses-participation");
    form.set("tea_id", "someone-elses-tea");

    await saveMyTeaAction(null, form);

    expect(serviceCall().participationId).toBe("open-participation-id");
    expect(getTeaById).not.toHaveBeenCalled();
  });

  it("hands the service the tea and the story of the form", async () => {
    await saveMyTeaAction(null, teaForm());

    const { submission } = serviceCall();
    expect(submission.content).toMatchObject({
      description: "Con canela y vainilla",
      infusionTime: 4,
      name: "Té editado",
      teaType: TeaType.GREEN,
      temperature: 85,
    });
    expect(submission.story).toMatchObject({ storyPart1: "Érase una vez" });
    expect(submission.keptImages).toEqual([]);
    expect(submission.newImages).toEqual([]);
  });

  it("answers an invalid form with its errors and what was typed, and never calls the service", async () => {
    const result = await saveMyTeaAction(null, invalid(teaForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors).toBeDefined();
    expect(result.inputs).toBeDefined();
    expectNoWrites("saveMyTeaAction");
  });

  it.each(Object.values(TeaType))("hands the service the type %s chosen in the form", async (teaType) => {
    await saveMyTeaAction(null, withTeaType(teaForm(), teaType));

    expect(serviceCall().submission.content.teaType).toBe(teaType);
  });

  it.each([
    { teaType: null, what: "no type" },
    { teaType: "", what: "an empty type" },
    { teaType: "PURPLE", what: "an unknown type" },
  ])("refuses a form with $what, with the error at teaType, and never calls the service", async ({ teaType }) => {
    const result = await saveMyTeaAction(null, withTeaType(teaForm(), teaType));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.teaType?.errors).toEqual([TEA_TYPE_MESSAGE]);
    expectNoWrites("saveMyTeaAction");
  });

  it("echoes the type sent when the form is invalid, so the form keeps it", async () => {
    const result = await saveMyTeaAction(null, withTeaType(invalid(teaForm()), "OOLONG"));

    expect(result.success).toBe(false);
    expect(result.inputs?.teaType).toBe("OOLONG");
  });

  it("echoes an unknown type as it was sent", async () => {
    const result = await saveMyTeaAction(null, withTeaType(teaForm(), "PURPLE"));

    expect(result.success).toBe(false);
    expect(result.inputs?.teaType).toBe("PURPLE");
  });

  it("hands the service the description trimmed", async () => {
    await saveMyTeaAction(null, withDescription(teaForm(), "  Rooibos con canela  "));

    expect(serviceCall().submission.content.description).toBe("Rooibos con canela");
  });

  it.each([
    { description: null, what: "without a description" },
    { description: "", what: "with an empty description" },
  ])("saves a form $what", async ({ description }) => {
    const result = await saveMyTeaAction(null, withDescription(teaForm(), description));

    expect(result.success).toBe(true);
    expect(saveTeaForParticipation).toHaveBeenCalledTimes(1);
  });

  it("refuses a description longer than 120 characters, with the error at description, and never calls the service", async () => {
    const result = await saveMyTeaAction(null, withDescription(teaForm(), "a".repeat(121)));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.description?.errors).toEqual([DESCRIPTION_MESSAGE]);
    expectNoWrites("saveMyTeaAction");
  });

  it("echoes the description sent when the form is invalid, so the form keeps it", async () => {
    const result = await saveMyTeaAction(null, withDescription(invalid(teaForm()), "Con jengibre"));

    expect(result.success).toBe(false);
    expect(result.inputs?.description).toBe("Con jengibre");
  });

  it("echoes a description that is too long as it was sent", async () => {
    const tooLong = "b".repeat(121);

    const result = await saveMyTeaAction(null, withDescription(teaForm(), tooLong));

    expect(result.inputs?.description).toBe(tooLong);
  });

  it("says the tea was saved when it was created, and refreshes the page", async () => {
    const result = await saveMyTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "Té guardado.", success: true });
    expect(revalidatePath).toHaveBeenCalledWith("/my-tea");
  });

  it("says the tea was updated when it already existed", async () => {
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: false });

    const result = await saveMyTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "Té actualizado.", success: true });
  });

  it.each([
    {
      error: new ConflictError(
        "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
      ),
      kind: "a conflict",
    },
    { error: new ConflictError("Esa inscripción ya no existe."), kind: "a participation that is gone" },
    { error: new ForbiddenError("No puedes editar este té."), kind: "a refusal" },
  ])("passes $kind of the service on as it is", async ({ error }) => {
    vi.mocked(saveTeaForParticipation).mockRejectedValue(error);

    const result = await saveMyTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: error.message, success: false });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers an unexpected failure with a generic message", async () => {
    vi.mocked(saveTeaForParticipation).mockRejectedValue(new Error("connection lost to db.internal:5432"));

    const result = await saveMyTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "No se pudo guardar el té. Inténtalo de nuevo.", success: false });
  });

  it.each<Refusal>([
    {
      arrange: () => vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError()),
      form: typedForm,
      kind: "a session that expired or never existed",
      message: NOT_SIGNED_IN,
    },
    {
      arrange: () => vi.mocked(getOpenParticipationByUserId).mockResolvedValue(null),
      form: typedForm,
      kind: "someone enrolled in no open edition",
      message: "No estás inscrito en ninguna edición abierta.",
    },
    {
      arrange: () =>
        vi.mocked(saveTeaForParticipation).mockRejectedValue(new ForbiddenError("No puedes editar este té.")),
      form: typedForm,
      kind: "a refusal of the service",
      message: "No puedes editar este té.",
    },
    {
      arrange: () =>
        vi
          .mocked(saveTeaForParticipation)
          .mockRejectedValue(
            new ConflictError(
              "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
            ),
          ),
      form: typedForm,
      kind: "a conflict of the service",
      message:
        "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
    },
    {
      arrange: () => vi.mocked(saveTeaForParticipation).mockRejectedValue(new UnauthenticatedError()),
      form: typedForm,
      kind: "a session lost inside the service",
      message: NOT_SIGNED_IN,
    },
    {
      arrange: () => vi.mocked(saveTeaForParticipation).mockRejectedValue(new Error("connection lost")),
      form: typedForm,
      kind: "an unexpected failure",
      message: "No se pudo guardar el té. Inténtalo de nuevo.",
    },
  ])("answers $kind with what was typed and without the images", async ({ arrange, form, message }) => {
    arrange?.();

    const result = await saveMyTeaAction(null, form());

    expect(result).toMatchObject({ message, success: false });
    expectTyped(result.inputs);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers an invalid form with images with what was typed and without the images", async () => {
    const result = await saveMyTeaAction(null, invalid(typedForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors).toBeDefined();
    expect(result.inputs).toMatchObject(TYPED_BUT_INVALID);
    expectNoImagesIn(result.inputs);
    expectNoWrites("saveMyTeaAction");
  });

  it("answers a save with images as before, never sending the images back", async () => {
    const result = await saveMyTeaAction(null, typedForm());

    expect(result).toMatchObject({ message: "Té guardado.", success: true });
    expectNoImagesIn(result.inputs);
  });

  it("accepts an image of exactly the size limit", async () => {
    const result = await saveMyTeaAction(null, typedForm(pngOfSize(MAX_IMAGE_BYTES)));

    expect(result).toMatchObject({ success: true });
    const { submission } = serviceCall();
    expect(submission.newImages).toHaveLength(1);
    expect(submission.newImages[0].file.size).toBe(MAX_IMAGE_BYTES);
  });

  it("refuses an image one byte over the size limit with the size message, keeping what was typed", async () => {
    const result = await saveMyTeaAction(null, typedForm(pngOfSize(MAX_IMAGE_BYTES + 1)));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(JSON.stringify(result.errors)).toContain(TOO_LARGE);
    expectTyped(result.inputs);
    expectNoWrites("saveMyTeaAction");
  });

  it("states in the size message the limit that MAX_IMAGE_BYTES sets", () => {
    expect(TOO_LARGE).toContain(`max ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
  });
});

describe("saveGuestTeaAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookieJar.clear();
    cookieJar.set(GUEST_COOKIE, "cookie-token");
    // A guest has no account: asking for a session would turn them away.
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());
    vi.mocked(getGuestParticipationByToken).mockResolvedValue(guestParticipation);
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: true });
  });

  it("refuses a visitor without the cookie, whatever token the form carries", async () => {
    cookieJar.clear();
    const form = teaForm();
    form.set("token", "form-token");
    form.set("guestToken", "form-token");

    const result = await saveGuestTeaAction(null, form);

    expect(result).toMatchObject({ message: INVALID_LINK, success: false });
    expect(getGuestParticipationByToken).not.toHaveBeenCalledWith("form-token");
    expectNoWrites("saveGuestTeaAction");
  });

  it("refuses a cookie whose token matches no guest", async () => {
    vi.mocked(getGuestParticipationByToken).mockResolvedValue(null);

    const result = await saveGuestTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: INVALID_LINK, success: false });
    expectNoWrites("saveGuestTeaAction");
  });

  it("saves, without a session, as the guest of the cookie and for their participation only", async () => {
    const form = teaForm();
    form.set("token", "form-token");
    form.set("participationId", "someone-elses-participation");
    form.set("tea_id", "someone-elses-tea");

    await saveGuestTeaAction(null, form);

    expect(getGuestParticipationByToken).toHaveBeenCalledWith("cookie-token");
    expect(getGuestParticipationByToken).not.toHaveBeenCalledWith("form-token");
    const { actor, participationId } = serviceCall();
    expect(actor).toEqual({ kind: "guest", participationId: "guest-participation-id" });
    expect(participationId).toBe("guest-participation-id");
    expect(getTeaById).not.toHaveBeenCalled();
  });

  it("hands the service the tea and the story of the form", async () => {
    await saveGuestTeaAction(null, teaForm());

    const { submission } = serviceCall();
    expect(submission.content).toMatchObject({
      description: "Con canela y vainilla",
      infusionTime: 4,
      name: "Té editado",
      teaType: TeaType.GREEN,
      temperature: 85,
    });
    expect(submission.story).toMatchObject({ storyPart1: "Érase una vez" });
  });

  it("answers an invalid form with its errors and what was typed, and never calls the service", async () => {
    const result = await saveGuestTeaAction(null, invalid(teaForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors).toBeDefined();
    expect(result.inputs).toBeDefined();
    expectNoWrites("saveGuestTeaAction");
  });

  it.each(Object.values(TeaType))("hands the service the type %s chosen in the form", async (teaType) => {
    await saveGuestTeaAction(null, withTeaType(teaForm(), teaType));

    expect(serviceCall().submission.content.teaType).toBe(teaType);
  });

  it.each([
    { teaType: null, what: "no type" },
    { teaType: "", what: "an empty type" },
    { teaType: "PURPLE", what: "an unknown type" },
  ])("refuses a form with $what, with the error at teaType, and never calls the service", async ({ teaType }) => {
    const result = await saveGuestTeaAction(null, withTeaType(teaForm(), teaType));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.teaType?.errors).toEqual([TEA_TYPE_MESSAGE]);
    expectNoWrites("saveGuestTeaAction");
  });

  it("echoes the type sent when the form is invalid, so the form keeps it", async () => {
    const result = await saveGuestTeaAction(null, withTeaType(invalid(teaForm()), "OOLONG"));

    expect(result.success).toBe(false);
    expect(result.inputs?.teaType).toBe("OOLONG");
  });

  it("echoes an unknown type as it was sent", async () => {
    const result = await saveGuestTeaAction(null, withTeaType(teaForm(), "PURPLE"));

    expect(result.success).toBe(false);
    expect(result.inputs?.teaType).toBe("PURPLE");
  });

  it("hands the service the description trimmed", async () => {
    await saveGuestTeaAction(null, withDescription(teaForm(), "  Rooibos con canela  "));

    expect(serviceCall().submission.content.description).toBe("Rooibos con canela");
  });

  it.each([
    { description: null, what: "without a description" },
    { description: "", what: "with an empty description" },
  ])("saves a form $what", async ({ description }) => {
    const result = await saveGuestTeaAction(null, withDescription(teaForm(), description));

    expect(result.success).toBe(true);
    expect(saveTeaForParticipation).toHaveBeenCalledTimes(1);
  });

  it("refuses a description longer than 120 characters, with the error at description, and never calls the service", async () => {
    const result = await saveGuestTeaAction(null, withDescription(teaForm(), "a".repeat(121)));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.description?.errors).toEqual([DESCRIPTION_MESSAGE]);
    expectNoWrites("saveGuestTeaAction");
  });

  it("echoes the description sent when the form is invalid, so the form keeps it", async () => {
    const result = await saveGuestTeaAction(null, withDescription(invalid(teaForm()), "Con jengibre"));

    expect(result.success).toBe(false);
    expect(result.inputs?.description).toBe("Con jengibre");
  });

  it("echoes a description that is too long as it was sent", async () => {
    const tooLong = "b".repeat(121);

    const result = await saveGuestTeaAction(null, withDescription(teaForm(), tooLong));

    expect(result.inputs?.description).toBe(tooLong);
  });

  it("says the tea was saved when it was created, and refreshes the guest page", async () => {
    const result = await saveGuestTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "Té guardado.", success: true });
    expect(revalidatePath).toHaveBeenCalledWith("/invitado");
  });

  it("says the tea was updated when it already existed", async () => {
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: false });

    const result = await saveGuestTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "Té actualizado.", success: true });
  });

  it("passes a conflict of the service on as it is", async () => {
    const error = new ConflictError(
      "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
    );
    vi.mocked(saveTeaForParticipation).mockRejectedValue(error);

    const result = await saveGuestTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: error.message, success: false });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers an unexpected failure with a generic message", async () => {
    vi.mocked(saveTeaForParticipation).mockRejectedValue(new Error("connection lost to db.internal:5432"));

    const result = await saveGuestTeaAction(null, teaForm());

    expect(result).toMatchObject({ message: "No se pudo guardar el té. Inténtalo de nuevo.", success: false });
  });

  it.each<Refusal>([
    {
      arrange: () => cookieJar.clear(),
      form: typedForm,
      kind: "a visitor without the cookie",
      message: INVALID_LINK,
    },
    {
      arrange: () => vi.mocked(getGuestParticipationByToken).mockResolvedValue(null),
      form: typedForm,
      kind: "a cookie whose token matches no guest",
      message: INVALID_LINK,
    },
    {
      arrange: () =>
        vi
          .mocked(saveTeaForParticipation)
          .mockRejectedValue(
            new ConflictError(
              "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
            ),
          ),
      form: typedForm,
      kind: "a conflict of the service",
      message:
        "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
    },
    {
      arrange: () =>
        vi.mocked(saveTeaForParticipation).mockRejectedValue(new ForbiddenError("No puedes editar este té.")),
      form: typedForm,
      kind: "a refusal of the service",
      message: "No puedes editar este té.",
    },
    {
      arrange: () => vi.mocked(saveTeaForParticipation).mockRejectedValue(new Error("connection lost")),
      form: typedForm,
      kind: "an unexpected failure",
      message: "No se pudo guardar el té. Inténtalo de nuevo.",
    },
  ])("answers $kind with what was typed and without the images", async ({ arrange, form, message }) => {
    arrange?.();

    const result = await saveGuestTeaAction(null, form());

    expect(result).toMatchObject({ message, success: false });
    expectTyped(result.inputs);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("answers an invalid form with images with what was typed and without the images", async () => {
    const result = await saveGuestTeaAction(null, invalid(typedForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors).toBeDefined();
    expect(result.inputs).toMatchObject(TYPED_BUT_INVALID);
    expectNoImagesIn(result.inputs);
    expectNoWrites("saveGuestTeaAction");
  });

  it("answers a save with images as before, never sending the images back", async () => {
    const result = await saveGuestTeaAction(null, typedForm());

    expect(result).toMatchObject({ message: "Té guardado.", success: true });
    expectNoImagesIn(result.inputs);
  });
});

const NO_TYPE = "Elige el tipo de té.";
const NO_INGREDIENT = "Elige al menos un ingrediente.";
const BAD_ALLERGEN = "Algún alérgeno no es válido.";
const NEITHER_ALLERGENS = "Marca los alérgenos o «Sin alérgenos».";
const BOTH_ALLERGENS = '"Sin alérgenos" no se puede combinar con otros alérgenos.';
const NOT_IN_CATALOGUE = "Algún ingrediente no está en el catálogo.";

/** Each action that saves the tea form, with what it needs to reach the service. */
const SAVING_ACTIONS = [
  {
    arrange: () => {
      vi.mocked(requireSession).mockResolvedValue(session);
      vi.mocked(getTeaById).mockResolvedValue(loadedTea);
    },
    name: "editTeaInfoAction",
    run: (form: FormData) => {
      form.set("tea_id", "tea-id");
      return editTeaInfoAction(null, form);
    },
  },
  {
    arrange: () => {
      vi.mocked(requireSession).mockResolvedValue(session);
      vi.mocked(getOpenParticipationByUserId).mockResolvedValue(openParticipation);
    },
    name: "saveMyTeaAction",
    run: (form: FormData) => saveMyTeaAction(null, form),
  },
  {
    arrange: () => {
      cookieJar.clear();
      cookieJar.set(GUEST_COOKIE, "cookie-token");
      vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());
      vi.mocked(getGuestParticipationByToken).mockResolvedValue(guestParticipation);
    },
    name: "saveGuestTeaAction",
    run: (form: FormData) => saveGuestTeaAction(null, form),
  },
];

describe.each(SAVING_ACTIONS)("$name: the type, the ingredients and the allergens", ({ arrange, name, run }) => {
  beforeEach(() => {
    vi.clearAllMocks();
    arrange();
    vi.mocked(saveTeaForParticipation).mockResolvedValue({ created: true });
  });

  /** The refused answer of an invalid form: the message, the field message among the errors, and nothing written. */
  function expectRefused(result: Awaited<ReturnType<typeof run>>, fieldMessage: string) {
    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(JSON.stringify(result.errors)).toContain(fieldMessage);
    expectNoWrites(name);
    expect(revalidatePath).not.toHaveBeenCalled();
  }

  it("hands the service the type, the ingredients and the allergens of the form", async () => {
    const result = await run(typedForm());

    expect(result.success).toBe(true);
    const { content } = serviceCall().submission;
    expect(content.teaType).toBe(TeaType.GREEN);
    expect(content.ingredientIds.toSorted()).toEqual(["ginger-id", "mint-id"]);
    expect(content.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
  });

  it.each(Object.values(TeaType))("accepts the type %s", async (teaType) => {
    const form = teaForm();
    form.set("teaType", teaType);

    const result = await run(form);

    expect(result.success).toBe(true);
    expect(serviceCall().submission.content.teaType).toBe(teaType);
  });

  it("accepts every allergen, and none at all", async () => {
    const withAll = teaForm();
    withAll.set("noAllergens", "false");
    for (const allergen of Object.values(Allergen)) {
      withAll.append("allergens", allergen);
    }

    expect((await run(withAll)).success).toBe(true);
    expect(serviceCall().submission.content.allergens.toSorted()).toEqual(Object.values(Allergen).toSorted());

    vi.mocked(saveTeaForParticipation).mockClear();
    expect((await run(teaForm())).success).toBe(true);
    expect(serviceCall().submission.content.allergens).toEqual([]);
  });

  it("drops the empty ingredient ids and the repeated ones, and the repeated allergens, without a word", async () => {
    const form = teaForm();
    form.delete("ingredientIds");
    for (const id of ["mint-id", "", "ginger-id", "mint-id", "", "ginger-id"]) {
      form.append("ingredientIds", id);
    }
    form.set("noAllergens", "false");
    for (const allergen of [Allergen.MILK, Allergen.SOY, Allergen.MILK]) {
      form.append("allergens", allergen);
    }

    const result = await run(form);

    expect(result.success).toBe(true);
    const { content } = serviceCall().submission;
    expect(content.ingredientIds.toSorted()).toEqual(["ginger-id", "mint-id"]);
    expect(content.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
  });

  it("accepts a single ingredient", async () => {
    const form = teaForm();
    form.delete("ingredientIds");
    form.append("ingredientIds", "mint-id");

    expect((await run(form)).success).toBe(true);
    expect(serviceCall().submission.content.ingredientIds).toEqual(["mint-id"]);
  });

  it.each([
    { kind: "no type", value: null },
    { kind: "an empty type", value: "" },
    { kind: "an unknown type", value: "PURPLE" },
    { kind: "a type in the wrong case", value: "green" },
  ])("refuses $kind, keeping the ingredients and the allergens typed", async ({ value }) => {
    const form = typedForm();
    if (value === null) {
      form.delete("teaType");
    } else {
      form.set("teaType", value);
    }

    const result = await run(form);

    expectRefused(result, NO_TYPE);
    expect(result.inputs).toMatchObject({ ingredientIds: TYPED.ingredientIds, teaName: TYPED.teaName });
    expect(result.inputs?.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
    expectNoImagesIn(result.inputs);
  });

  it.each([
    { ids: [], kind: "no ingredient" },
    { ids: [""], kind: "only an empty ingredient id" },
    { ids: ["", ""], kind: "only empty ingredient ids" },
  ])("refuses $kind, keeping the type and the allergens typed", async ({ ids }) => {
    const form = typedForm();
    form.delete("ingredientIds");
    for (const id of ids) {
      form.append("ingredientIds", id);
    }

    const result = await run(form);

    expectRefused(result, NO_INGREDIENT);
    expect(result.inputs).toMatchObject({ teaName: TYPED.teaName, teaType: TeaType.GREEN });
    expect(result.inputs?.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
    expectNoImagesIn(result.inputs);
  });

  it.each([
    { allergens: ["PEANUT"], kind: "an unknown allergen" },
    { allergens: [Allergen.MILK, "milk"], kind: "an allergen in the wrong case next to a valid one" },
  ])("refuses $kind, keeping the type and the ingredients typed", async ({ allergens }) => {
    const form = teaForm();
    form.set("noAllergens", "false");
    for (const allergen of allergens) {
      form.append("allergens", allergen);
    }

    const result = await run(form);

    expectRefused(result, BAD_ALLERGEN);
    expect(result.inputs).toMatchObject({ teaType: TeaType.GREEN });
    expect(result.inputs?.ingredientIds.toSorted()).toEqual(["ginger-id", "mint-id"]);
  });

  it("names every field that is wrong at once", async () => {
    const form = teaForm();
    form.set("teaType", "");
    form.delete("ingredientIds");
    form.set("noAllergens", "false");
    form.append("allergens", "PEANUT");

    const result = await run(form);

    expectRefused(result, NO_TYPE);
    expect(JSON.stringify(result.errors)).toContain(NO_INGREDIENT);
    expect(JSON.stringify(result.errors)).toContain(BAD_ALLERGEN);
  });

  it("hands the service no allergens and noAllergens true when «Sin alérgenos» is ticked", async () => {
    const result = await run(teaForm());

    expect(result.success).toBe(true);
    const { content } = serviceCall().submission;
    expect(content.allergens).toEqual([]);
    expect(content.noAllergens).toBe(true);
  });

  it("hands the service the allergens and noAllergens false when allergens are chosen", async () => {
    const result = await run(typedForm());

    expect(result.success).toBe(true);
    const { content } = serviceCall().submission;
    expect(content.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
    expect(content.noAllergens).toBe(false);
  });

  it("refuses a form with neither an allergen nor «Sin alérgenos», echoing noAllergens", async () => {
    const form = teaForm();
    form.set("noAllergens", "false");

    const result = await run(form);

    expectRefused(result, NEITHER_ALLERGENS);
    expect(result.errors?.properties?.allergens?.errors).toEqual([NEITHER_ALLERGENS]);
    expect(result.inputs?.noAllergens).toBe(false);
    expect(result.inputs?.allergens).toEqual([]);
  });

  it("refuses «Sin alérgenos» together with an allergen, echoing both", async () => {
    const form = teaForm();
    form.append("allergens", Allergen.MILK);

    const result = await run(form);

    // Not through expectRefused: the message has quotes, which JSON escapes.
    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.errors?.properties?.allergens?.errors).toEqual([BOTH_ALLERGENS]);
    expectNoWrites(name);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(result.inputs?.noAllergens).toBe(true);
    expect(result.inputs?.allergens).toEqual([Allergen.MILK]);
  });

  it("echoes «Sin alérgenos» when the rest of the form is invalid", async () => {
    const result = await run(invalid(teaForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.inputs?.noAllergens).toBe(true);
    expectNoWrites(name);
  });

  it("keeps the type, the ingredients and the allergens when the rest of the form is invalid", async () => {
    const result = await run(invalid(typedForm()));

    expect(result).toMatchObject({ message: INVALID_FORM, success: false });
    expect(result.inputs).toMatchObject({ teaType: TeaType.GREEN });
    expect(result.inputs?.ingredientIds.toSorted()).toEqual(["ginger-id", "mint-id"]);
    expect(result.inputs?.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
    expectNoWrites(name);
  });

  it("passes the catalogue refusal of the service on as it is, with what was typed and without the images", async () => {
    vi.mocked(saveTeaForParticipation).mockRejectedValue(new ConflictError(NOT_IN_CATALOGUE));

    const result = await run(typedForm());

    expect(result).toMatchObject({ message: NOT_IN_CATALOGUE, success: false });
    expectTyped(result.inputs);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
