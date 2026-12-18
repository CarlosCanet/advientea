import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { Allergen, EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import { deleteAsset, uploadImage } from "@/lib/cloudinary";
import {
  getEdition,
  getExistingIngredientIds,
  getParticipationById,
  isParticipationDayPlayed,
  saveParticipationStoryParts,
  saveParticipationTea,
} from "@/lib/dal";
import { ConflictError, ForbiddenError } from "@/lib/errors";
import {
  saveStoryPartsForParticipation,
  saveTeaForParticipation,
  type TeaActor,
  type TeaSubmission,
} from "@/lib/services/participation-tea-service";

vi.mock("@/lib/dal", () => ({
  getEdition: vi.fn(),
  getExistingIngredientIds: vi.fn(),
  getParticipationById: vi.fn(),
  isParticipationDayPlayed: vi.fn(),
  saveParticipationStoryParts: vi.fn(),
  saveParticipationTea: vi.fn(),
}));
vi.mock("@/lib/cloudinary", () => ({ deleteAsset: vi.fn(), uploadImage: vi.fn() }));

type LoadedParticipation = NonNullable<Awaited<ReturnType<typeof getParticipationById>>>;
type LoadedEdition = NonNullable<Awaited<ReturnType<typeof getEdition>>>;

const NO_LONGER_ENROLLED = "Esa inscripción ya no existe.";
const MAY_NOT_EDIT = "No puedes editar este té.";
const DAY_PLAYED =
  "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.";
const NOT_IN_CATALOGUE = "Algún ingrediente no está en el catálogo.";

const ana = { id: "ana-id", kind: "user", role: Role.USER } satisfies TeaActor;
const manager = { id: "boss-id", kind: "user", role: Role.EXECUTEAVE } satisfies TeaActor;
const admin = { id: "root-id", kind: "user", role: Role.ADMIN } satisfies TeaActor;
const guest = { kind: "guest", participationId: "participation-id" } satisfies TeaActor;

function participationOf(userId: null | string, year = 2026, options: { hasTea?: boolean } = {}) {
  return {
    day: null,
    dayId: null,
    guestName: userId === null ? "Prima Lejana" : null,
    id: "participation-id",
    tea: options.hasTea ? { id: "tea-id" } : null,
    userId,
    year,
  } as unknown as LoadedParticipation;
}

function editionIs(status: EditionStatus, year = 2026) {
  vi.mocked(getEdition).mockResolvedValue({ name: `Advienté ${year}`, status, year } as LoadedEdition);
}

function imageFile(name: string) {
  return new File([new Uint8Array([137, 80, 78, 71])], name, { type: "image/png" });
}

/** Each file uploads to a public id named after it, unless told otherwise. */
function uploadsByName(overrides: Record<string, () => Promise<string | undefined>> = {}) {
  vi.mocked(uploadImage).mockImplementation(async (file: File) => {
    const override = overrides[file.name];
    return override ? override() : `advientea-local/2026/teaDay/${file.name}`;
  });
}

const publicIdOf = (name: string) => `advientea-local/2026/teaDay/${name}`;

const content: TeaSubmission["content"] = {
  addMilk: false,
  allergens: [Allergen.MILK, Allergen.SOY],
  canReinfuse: true,
  description: "Con canela y vainilla",
  hasTheine: true,
  infusionTime: 4,
  ingredientIds: ["mint-id", "ginger-id"],
  moreIndications: "Sin azúcar",
  name: "Té de la casa",
  noAllergens: false,
  reinfuseNumber: 2,
  storeName: "La tetera azul",
  teaType: TeaType.GREEN,
  temperature: 85,
  url: "https://www.example.com/te",
};

const story: TeaSubmission["story"] = { onlyMusic: false, storyPart1: "Érase una vez" };

function submission(overrides: Partial<TeaSubmission> = {}): TeaSubmission {
  return { content, keptImages: [], newImages: [], story, ...overrides };
}

/** The first three arguments the DAL was called with: participation, input and options. */
function savedWith() {
  expect(saveParticipationTea).toHaveBeenCalledTimes(1);
  const [participationId, input, options] = vi.mocked(saveParticipationTea).mock.calls[0];
  return { input, options, participationId };
}

async function rejectionOf(call: Promise<unknown>) {
  return call.then(
    () => {
      throw new Error("the call was expected to fail");
    },
    (reason: unknown) => reason,
  );
}

describe("saveTeaForParticipation", () => {
  beforeAll(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getParticipationById).mockResolvedValue(participationOf("ana-id"));
    editionIs(EditionStatus.PREPARING);
    uploadsByName();
    vi.mocked(deleteAsset).mockResolvedValue({ result: "ok" } as never);
    vi.mocked(isParticipationDayPlayed).mockResolvedValue(false);
    vi.mocked(saveParticipationTea).mockResolvedValue({ created: true, removedPublicIds: [], teaId: "tea-id" });
    // Every ingredient asked about is in the catalogue, unless a test says otherwise.
    vi.mocked(getExistingIngredientIds).mockImplementation(async (ids) => [...ids]);
  });

  describe("who may save", () => {
    it("loads the participation and the edition of its year", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf("ana-id", 2027));
      editionIs(EditionStatus.PREPARING, 2027);

      await saveTeaForParticipation(ana, "participation-id", submission());

      expect(getParticipationById).toHaveBeenCalledWith("participation-id");
      expect(getEdition).toHaveBeenCalledWith(2027);
    });

    it("refuses a participation that does not exist as a conflict, uploading and writing nothing", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(null);

      const error = await rejectionOf(
        saveTeaForParticipation(
          ana,
          "participation-id",
          submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] }),
        ),
      );

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as Error).message).toBe(NO_LONGER_ENROLLED);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it("refuses a participation whose edition does not exist as a conflict, uploading and writing nothing", async () => {
      vi.mocked(getEdition).mockResolvedValue(null);

      const error = await rejectionOf(
        saveTeaForParticipation(
          ana,
          "participation-id",
          submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] }),
        ),
      );

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as Error).message).toBe(NO_LONGER_ENROLLED);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it("refuses a user the tea of someone else before uploading anything", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf("sony-id"));

      const error = await rejectionOf(
        saveTeaForParticipation(
          ana,
          "participation-id",
          submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] }),
        ),
      );

      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as Error).message).toBe(MAY_NOT_EDIT);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
      expect(deleteAsset).not.toHaveBeenCalled();
    });

    it("refuses a user the tea of a guest", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf(null));

      const error = await rejectionOf(saveTeaForParticipation(ana, "participation-id", submission()));

      expect(error).toBeInstanceOf(ForbiddenError);
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it("refuses a user and a calendar manager a tea of an archived edition before uploading anything", async () => {
      editionIs(EditionStatus.ARCHIVED);
      const withImage = () => submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] });

      const userError = await rejectionOf(saveTeaForParticipation(ana, "participation-id", withImage()));
      const managerError = await rejectionOf(saveTeaForParticipation(manager, "participation-id", withImage()));

      expect(userError).toBeInstanceOf(ForbiddenError);
      expect(managerError).toBeInstanceOf(ForbiddenError);
      expect((managerError as Error).message).toBe(MAY_NOT_EDIT);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it("lets a calendar manager save the tea of anyone, a guest included", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf(null));
      editionIs(EditionStatus.ACTIVE);

      await saveTeaForParticipation(manager, "participation-id", submission());

      expect(saveParticipationTea).toHaveBeenCalledTimes(1);
    });

    it("saves for an admin even on an archived edition, without asking the DAL to refuse it", async () => {
      editionIs(EditionStatus.ARCHIVED);
      vi.mocked(saveParticipationTea).mockResolvedValue({ created: false, removedPublicIds: [], teaId: "tea-id" });

      expect(await saveTeaForParticipation(admin, "participation-id", submission())).toEqual({ created: false });
      expect(savedWith().options).toMatchObject({ refuseArchivedEdition: false });
    });

    it("lets a guest save their own participation, asking the DAL to refuse an archived edition and a played day", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf(null));

      expect(await saveTeaForParticipation(guest, "participation-id", submission())).toEqual({ created: true });
      expect(savedWith()).toMatchObject({
        options: { refuseArchivedEdition: true, refusePlayedDay: true },
        participationId: "participation-id",
      });
    });

    it.each([
      {
        actor: { kind: "guest", participationId: "other-participation-id" } as const,
        archived: false,
        what: "another participation",
      },
      { actor: guest, archived: true, what: "their own participation in an archived edition" },
    ])("refuses a guest $what before uploading anything", async ({ actor, archived }) => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf(null));
      if (archived) {
        editionIs(EditionStatus.ARCHIVED);
      }

      const error = await rejectionOf(
        saveTeaForParticipation(
          actor,
          "participation-id",
          submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] }),
        ),
      );

      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as Error).message).toBe(MAY_NOT_EDIT);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });
  });

  describe("the played day", () => {
    const withImage = () => submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] });

    it("refuses a user and a guest whose tea exists and whose day is played, before uploading anything", async () => {
      vi.mocked(isParticipationDayPlayed).mockResolvedValue(true);

      vi.mocked(getParticipationById).mockResolvedValue(participationOf("ana-id", 2026, { hasTea: true }));
      const userError = await rejectionOf(saveTeaForParticipation(ana, "participation-id", withImage()));
      vi.mocked(getParticipationById).mockResolvedValue(participationOf(null, 2026, { hasTea: true }));
      const guestError = await rejectionOf(saveTeaForParticipation(guest, "participation-id", withImage()));

      for (const error of [userError, guestError]) {
        expect(error).toBeInstanceOf(ConflictError);
        expect((error as Error).message).toBe(DAY_PLAYED);
      }
      expect(isParticipationDayPlayed).toHaveBeenCalledWith("participation-id");
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it("lets a user create the missing tea of a played day", async () => {
      vi.mocked(isParticipationDayPlayed).mockResolvedValue(true);

      await saveTeaForParticipation(ana, "participation-id", withImage());

      expect(uploadImage).toHaveBeenCalledTimes(1);
      expect(saveParticipationTea).toHaveBeenCalledTimes(1);
    });

    it("lets a calendar manager and an admin change the tea of a played day", async () => {
      vi.mocked(isParticipationDayPlayed).mockResolvedValue(true);
      vi.mocked(getParticipationById).mockResolvedValue(participationOf("sony-id", 2026, { hasTea: true }));

      await saveTeaForParticipation(manager, "participation-id", withImage());
      await saveTeaForParticipation(admin, "participation-id", withImage());

      expect(uploadImage).toHaveBeenCalledTimes(2);
      expect(saveParticipationTea).toHaveBeenCalledTimes(2);
    });
  });

  describe("what it saves", () => {
    it("saves the content and the story of the submission for that participation", async () => {
      await saveTeaForParticipation(ana, "participation-id", submission());

      const { input, participationId } = savedWith();
      expect(participationId).toBe("participation-id");
      expect(input).toEqual({ content, images: [], story });
    });

    it("saves the description of the submission", async () => {
      await saveTeaForParticipation(
        ana,
        "participation-id",
        submission({ content: { ...content, description: "Rooibos ahumado" } }),
      );

      expect(savedWith().input.content.description).toBe("Rooibos ahumado");
    });

    it.each(Object.values(TeaType))("saves the type %s of the submission", async (teaType) => {
      await saveTeaForParticipation(ana, "participation-id", submission({ content: { ...content, teaType } }));

      expect(savedWith().input.content.teaType).toBe(teaType);
    });

    it.each([
      { actor: ana, refuseArchivedEdition: true, refusePlayedDay: true, role: "a user" },
      { actor: manager, refuseArchivedEdition: true, refusePlayedDay: false, role: "a calendar manager" },
      { actor: admin, refuseArchivedEdition: false, refusePlayedDay: false, role: "an admin" },
    ])(
      "asks the DAL to refuse an archived edition unless admin and a played day only for a user: $role",
      async ({ actor, refuseArchivedEdition, refusePlayedDay }) => {
        vi.mocked(getParticipationById).mockResolvedValue(participationOf(actor.id));

        await saveTeaForParticipation(actor, "participation-id", submission());

        expect(savedWith().options).toEqual({ refuseArchivedEdition, refusePlayedDay });
      },
    );

    it("answers whether the DAL created the tea", async () => {
      expect(await saveTeaForParticipation(ana, "participation-id", submission())).toEqual({ created: true });

      vi.mocked(saveParticipationTea).mockResolvedValue({ created: false, removedPublicIds: [], teaId: "tea-id" });

      expect(await saveTeaForParticipation(ana, "participation-id", submission())).toEqual({ created: false });
    });

    it("uploads no file when there is no new image", async () => {
      await saveTeaForParticipation(ana, "participation-id", submission({ keptImages: [{ id: "kept", order: 0 }] }));

      expect(uploadImage).not.toHaveBeenCalled();
      expect(savedWith().input.images).toEqual([{ id: "kept", kind: "existing" }]);
    });

    it("uploads every new file to the folder of the edition's year", async () => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf("ana-id", 2027));
      editionIs(EditionStatus.PREPARING, 2027);
      const first = imageFile("first.png");
      const second = imageFile("second.png");

      await saveTeaForParticipation(
        ana,
        "participation-id",
        submission({
          newImages: [
            { file: first, order: 0 },
            { file: second, order: 1 },
          ],
        }),
      );

      expect(uploadImage).toHaveBeenCalledTimes(2);
      expect(uploadImage).toHaveBeenCalledWith(first, { kind: "teaDay", year: 2027 });
      expect(uploadImage).toHaveBeenCalledWith(second, { kind: "teaDay", year: 2027 });
    });

    it("places kept and new images by their order, whatever order they come in", async () => {
      await saveTeaForParticipation(
        ana,
        "participation-id",
        submission({
          keptImages: [
            { id: "kept-at-two", order: 2 },
            { id: "kept-at-zero", order: 0 },
          ],
          newImages: [
            { file: imageFile("new-at-three.png"), order: 3 },
            { file: imageFile("new-at-one.png"), order: 1 },
          ],
        }),
      );

      expect(savedWith().input.images).toEqual([
        { id: "kept-at-zero", kind: "existing" },
        { kind: "new", publicId: publicIdOf("new-at-one.png") },
        { id: "kept-at-two", kind: "existing" },
        { kind: "new", publicId: publicIdOf("new-at-three.png") },
      ]);
    });

    it("puts a kept image before a new one that claims the same position", async () => {
      await saveTeaForParticipation(
        ana,
        "participation-id",
        submission({
          keptImages: [{ id: "kept", order: 1 }],
          newImages: [{ file: imageFile("new.png"), order: 1 }],
        }),
      );

      expect(savedWith().input.images).toEqual([
        { id: "kept", kind: "existing" },
        { kind: "new", publicId: publicIdOf("new.png") },
      ]);
    });

    it("uploads before it writes", async () => {
      await saveTeaForParticipation(
        ana,
        "participation-id",
        submission({ newImages: [{ file: imageFile("a.png"), order: 0 }] }),
      );

      const uploaded = vi.mocked(uploadImage).mock.invocationCallOrder[0];
      const written = vi.mocked(saveParticipationTea).mock.invocationCallOrder[0];
      expect(uploaded).toBeLessThan(written);
    });
  });

  describe("the ingredient catalogue", () => {
    const withImage = (ingredientIds: Array<string>) =>
      submission({ content: { ...content, ingredientIds }, newImages: [{ file: imageFile("a.png"), order: 0 }] });

    it("asks the catalogue about every ingredient of the submission", async () => {
      await saveTeaForParticipation(ana, "participation-id", withImage(["mint-id", "ginger-id"]));

      const asked = vi.mocked(getExistingIngredientIds).mock.calls.flatMap(([ids]) => ids);
      expect([...new Set(asked)].toSorted()).toEqual(["ginger-id", "mint-id"]);
    });

    it("checks the catalogue before uploading anything", async () => {
      await saveTeaForParticipation(ana, "participation-id", withImage(["mint-id"]));

      const checked = vi.mocked(getExistingIngredientIds).mock.invocationCallOrder[0];
      const uploaded = vi.mocked(uploadImage).mock.invocationCallOrder[0];
      expect(checked).toBeLessThan(uploaded);
    });

    it.each([
      { existing: ["mint-id"], what: "one of the ingredients is not in the catalogue" },
      { existing: [], what: "none of the ingredients is in the catalogue" },
    ])("refuses as a conflict when $what, uploading, writing and deleting nothing", async ({ existing }) => {
      vi.mocked(getExistingIngredientIds).mockResolvedValue(existing);

      const error = await rejectionOf(
        saveTeaForParticipation(ana, "participation-id", withImage(["mint-id", "ginger-id"])),
      );

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as Error).message).toBe(NOT_IN_CATALOGUE);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
      expect(deleteAsset).not.toHaveBeenCalled();
    });

    it.each([
      { actor: manager, role: "a calendar manager" },
      { actor: admin, role: "an admin" },
      { actor: guest, role: "a guest" },
    ])("refuses an ingredient outside the catalogue to $role too", async ({ actor }) => {
      vi.mocked(getParticipationById).mockResolvedValue(participationOf(null));
      vi.mocked(getExistingIngredientIds).mockResolvedValue(["mint-id"]);

      const error = await rejectionOf(
        saveTeaForParticipation(actor, "participation-id", withImage(["mint-id", "ginger-id"])),
      );

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as Error).message).toBe(NOT_IN_CATALOGUE);
      expect(uploadImage).not.toHaveBeenCalled();
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it("saves when the catalogue answers every ingredient, in whatever order", async () => {
      vi.mocked(getExistingIngredientIds).mockResolvedValue(["ginger-id", "mint-id"]);

      await saveTeaForParticipation(ana, "participation-id", withImage(["mint-id", "ginger-id"]));

      expect(uploadImage).toHaveBeenCalledTimes(1);
      expect(savedWith().input.content).toMatchObject({
        allergens: [Allergen.MILK, Allergen.SOY],
        ingredientIds: ["mint-id", "ginger-id"],
        teaType: TeaType.GREEN,
      });
    });
  });

  describe("cleaning up the images", () => {
    const threeNew = () =>
      submission({
        newImages: [
          { file: imageFile("one.png"), order: 0 },
          { file: imageFile("two.png"), order: 1 },
          { file: imageFile("three.png"), order: 2 },
        ],
      });

    it.each([
      { failure: () => Promise.resolve(undefined), what: "returns no public id" },
      { failure: () => Promise.reject(new Error("Cloudinary is down")), what: "throws" },
    ])("deletes the files already uploaded and writes nothing when an upload $what", async ({ failure }) => {
      uploadsByName({ "three.png": failure });

      const error = await rejectionOf(saveTeaForParticipation(ana, "participation-id", threeNew()));

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ConflictError);
      expect(error).not.toBeInstanceOf(ForbiddenError);
      expect(saveParticipationTea).not.toHaveBeenCalled();
      const deleted = vi.mocked(deleteAsset).mock.calls.map(([publicId]) => publicId);
      expect(deleted.toSorted()).toEqual([publicIdOf("one.png"), publicIdOf("two.png")].toSorted());
    });

    it("still fails with an error of its own when deleting the uploaded files fails too", async () => {
      uploadsByName({ "three.png": () => Promise.resolve(undefined) });
      vi.mocked(deleteAsset).mockRejectedValue(new Error("Cloudinary is down"));

      const error = await rejectionOf(saveTeaForParticipation(ana, "participation-id", threeNew()));

      expect(error).toBeInstanceOf(Error);
      expect(saveParticipationTea).not.toHaveBeenCalled();
    });

    it.each([
      {
        error: new ConflictError(DAY_PLAYED),
        kind: "a conflict",
      },
      { error: new Error("connection lost"), kind: "an unexpected error" },
    ])("deletes the files it uploaded and rethrows the same error when the DAL throws $kind", async ({ error }) => {
      vi.mocked(saveParticipationTea).mockRejectedValue(error);

      const thrown = await rejectionOf(saveTeaForParticipation(ana, "participation-id", threeNew()));

      expect(thrown).toBe(error);
      const deleted = vi.mocked(deleteAsset).mock.calls.map(([publicId]) => publicId);
      expect(deleted.toSorted()).toEqual(
        [publicIdOf("one.png"), publicIdOf("two.png"), publicIdOf("three.png")].toSorted(),
      );
    });

    it("rethrows the error of the DAL even when deleting the uploaded files fails", async () => {
      const error = new ConflictError(NO_LONGER_ENROLLED);
      vi.mocked(saveParticipationTea).mockRejectedValue(error);
      vi.mocked(deleteAsset).mockRejectedValue(new Error("Cloudinary is down"));

      expect(await rejectionOf(saveTeaForParticipation(ana, "participation-id", threeNew()))).toBe(error);
    });

    it("deletes the images the DAL removed once the save succeeded, and none of the new ones", async () => {
      vi.mocked(saveParticipationTea).mockResolvedValue({
        created: false,
        removedPublicIds: ["advientea-local/2026/teaDay/old-one", "advientea-local/2026/teaDay/old-two"],
        teaId: "tea-id",
      });

      await saveTeaForParticipation(ana, "participation-id", threeNew());

      const deleted = vi.mocked(deleteAsset).mock.calls.map(([publicId]) => publicId);
      expect(deleted.toSorted()).toEqual(
        ["advientea-local/2026/teaDay/old-one", "advientea-local/2026/teaDay/old-two"].toSorted(),
      );
    });

    it("deletes nothing when the DAL removed no image", async () => {
      await saveTeaForParticipation(ana, "participation-id", threeNew());

      expect(deleteAsset).not.toHaveBeenCalled();
    });

    it("does not fail the save when deleting a removed image fails", async () => {
      vi.mocked(saveParticipationTea).mockResolvedValue({
        created: false,
        removedPublicIds: ["advientea-local/2026/teaDay/old-one", "advientea-local/2026/teaDay/old-two"],
        teaId: "tea-id",
      });
      vi.mocked(deleteAsset).mockRejectedValueOnce(new Error("Cloudinary is down"));

      expect(await saveTeaForParticipation(ana, "participation-id", submission())).toEqual({ created: false });
      expect(deleteAsset).toHaveBeenCalledTimes(2);
    });
  });
});

describe("saveStoryPartsForParticipation", () => {
  const PART_2_OUT = "La parte 2 del relato ya se ha publicado y ya no se puede cambiar.";

  beforeAll(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getParticipationById).mockResolvedValue(participationOf("ana-id", 2026, { hasTea: true }));
    vi.mocked(saveParticipationStoryParts).mockResolvedValue(undefined);
  });

  function expectNothingElseTouched() {
    expect(saveParticipationTea).not.toHaveBeenCalled();
    expect(uploadImage).not.toHaveBeenCalled();
    expect(deleteAsset).not.toHaveBeenCalled();
  }

  it("loads the participation it is asked about", async () => {
    await saveStoryPartsForParticipation(ana, "participation-id", { storyPart2: "un té" });

    expect(getParticipationById).toHaveBeenCalledWith("participation-id");
  });

  it("refuses a participation that does not exist as a conflict, saving nothing", async () => {
    vi.mocked(getParticipationById).mockResolvedValue(null);

    const error = await rejectionOf(saveStoryPartsForParticipation(ana, "participation-id", { storyPart2: "un té" }));

    expect(error).toBeInstanceOf(ConflictError);
    expect((error as Error).message).toBe(NO_LONGER_ENROLLED);
    expect(saveParticipationStoryParts).not.toHaveBeenCalled();
    expectNothingElseTouched();
  });

  it("saves the parts of a user's own participation, once and as given", async () => {
    const parts = { storyPart2: "un té", storyPart3: "que nadie adivinó" };

    await saveStoryPartsForParticipation(ana, "participation-id", parts);

    expect(saveParticipationStoryParts).toHaveBeenCalledTimes(1);
    const [participationId, saved] = vi.mocked(saveParticipationStoryParts).mock.calls[0];
    expect(participationId).toBe("participation-id");
    expect(saved).toEqual(parts);
    expectNothingElseTouched();
  });

  it("hands on only the keys given, leaving the others out", async () => {
    await saveStoryPartsForParticipation(ana, "participation-id", { storyPart3: "" });

    const [, saved] = vi.mocked(saveParticipationStoryParts).mock.calls[0];
    expect(saved).toEqual({ storyPart3: "" });
    expect(saved).not.toHaveProperty("storyPart2");
  });

  it("hands on a part cleared to null as null", async () => {
    await saveStoryPartsForParticipation(ana, "participation-id", { storyPart2: null });

    const [, saved] = vi.mocked(saveParticipationStoryParts).mock.calls[0];
    expect(saved).toEqual({ storyPart2: null });
  });

  it("lets a guest save the parts of their own participation", async () => {
    vi.mocked(getParticipationById).mockResolvedValue(participationOf(null, 2026, { hasTea: true }));

    await saveStoryPartsForParticipation(guest, "participation-id", { storyPart2: "un té" });

    expect(saveParticipationStoryParts).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveParticipationStoryParts).mock.calls[0].slice(0, 2)).toEqual([
      "participation-id",
      { storyPart2: "un té" },
    ]);
  });

  it.each([
    { actor: ana, owner: "sony-id", what: "a user, the participation of someone else" },
    { actor: ana, owner: null, what: "a user, the participation of a guest" },
    { actor: manager, owner: "ana-id", what: "a calendar manager, the participation of someone else" },
    { actor: admin, owner: "ana-id", what: "an admin, the participation of someone else" },
    { actor: manager, owner: null, what: "a calendar manager, the participation of a guest" },
    {
      actor: { kind: "guest", participationId: "other-participation-id" } as const,
      owner: null,
      what: "a guest, another participation",
    },
  ])("refuses $what, saving nothing", async ({ actor, owner }) => {
    vi.mocked(getParticipationById).mockResolvedValue(participationOf(owner, 2026, { hasTea: true }));

    const error = await rejectionOf(saveStoryPartsForParticipation(actor, "participation-id", { storyPart2: "un té" }));

    expect(error).toBeInstanceOf(ForbiddenError);
    expect((error as Error).message).toBe(MAY_NOT_EDIT);
    expect(saveParticipationStoryParts).not.toHaveBeenCalled();
    expectNothingElseTouched();
  });

  it.each([
    { actor: manager, role: "a calendar manager" },
    { actor: admin, role: "an admin" },
  ])("lets $role save the parts of their own participation", async ({ actor }) => {
    vi.mocked(getParticipationById).mockResolvedValue(participationOf(actor.id, 2026, { hasTea: true }));

    await saveStoryPartsForParticipation(actor, "participation-id", { storyPart3: "que nadie adivinó" });

    expect(saveParticipationStoryParts).toHaveBeenCalledTimes(1);
  });

  it.each([
    { error: new ConflictError(PART_2_OUT), kind: "a conflict" },
    { error: new ConflictError("Primero tienes que subir tu té."), kind: "a missing tea" },
    { error: new Error("connection lost"), kind: "an unexpected error" },
  ])("lets $kind of the DAL through as it is", async ({ error }) => {
    vi.mocked(saveParticipationStoryParts).mockRejectedValue(error);

    const thrown = await rejectionOf(saveStoryPartsForParticipation(ana, "participation-id", { storyPart2: "un té" }));

    expect(thrown).toBe(error);
    expectNothingElseTouched();
  });
});
