import { describe, expect, it } from "vitest";

import { IngredientCategory } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { INGREDIENT_CATEGORY_LABELS } from "@/lib/utils";

// The catalogue comes from the data migrations applied by the global setup; the per-test reset
// never touches TeaIngredient, so every test reads the catalogue exactly as the migrations left it.

// The owner's decisions leave open whether the merged orange blossom keeps «Flor de Azahar» or takes
// the catalogue's sentence case; either spelling is accepted, but only one of them may exist.
const ORANGE_BLOSSOM_SPELLINGS = ["Flor de Azahar", "Flor de azahar"];

const EXPECTED_BY_CATEGORY: Record<IngredientCategory, string[]> = {
  BASE: [
    "Té negro",
    "Té verde",
    "Té blanco",
    "Té rojo (Pu Erh)",
    "Té oolong (azul)",
    "Matcha",
    "Rooibos",
    "Honeybush",
    "Yerba mate",
  ],
  FLOWER: [
    "Rosa",
    "Hibisco",
    "Lavanda",
    "Jazmín",
    "Flor de Azahar",
    "Manzanilla",
    "Aciano",
    "Caléndula",
    "Malva",
    "Girasol",
    "Cártamo",
    "Violeta",
    "Osmanthus",
    "Peonía",
    "Crisantemo",
    "Tila",
    "Pasiflora",
  ],
  FRUIT: [
    "Naranja",
    "Cáscara de naranja",
    "Limón",
    "Cáscara de limón",
    "Lima",
    "Bergamota",
    "Pomelo",
    "Mandarina",
    "Yuzu",
    "Manzana",
    "Pera",
    "Fresa",
    "Frambuesa",
    "Mora",
    "Arándano",
    "Grosella",
    "Cereza",
    "Saúco",
    "Escaramujo",
    "Aronia",
    "Goji",
    "Melocotón",
    "Albaricoque",
    "Ciruela",
    "Mango",
    "Piña",
    "Papaya",
    "Coco",
    "Plátano",
    "Maracuyá",
    "Guayaba",
    "Kiwi",
    "Melón",
    "Sandía",
    "Granada",
    "Higo",
    "Dátil",
    "Pasas",
  ],
  HERB: [
    "Menta",
    "Hierbabuena",
    "Poleo",
    "Hierba limón",
    "Hierbaluisa",
    "Mirto de limón",
    "Melisa",
    "Tulsi",
    "Albahaca",
    "Ortiga",
    "Valeriana",
    "Salvia",
    "Tomillo",
    "Romero",
    "Hisopo",
    "Eucalipto",
    "Ginseng",
    "Ginkgo biloba",
    "Moringa",
    "Estevia",
    "Olivo",
    "Bambú",
    "Hojas de mora",
    "Achicoria",
    "Guaraná",
    "Ashwagandha",
    "Diente de león",
    "Cola de caballo",
    "Equinácea",
    "Lapacho",
    "Perejil",
    "Boldo",
    "Milenrama",
    "Orégano",
    "Lúpulo",
  ],
  NUT_SEED_GRAIN: [
    "Almendra",
    "Avellana",
    "Nuez",
    "Pistacho",
    "Macadamia",
    "Piñones",
    "Algarroba",
    "Trigo sarraceno",
    "Arroz tostado (Genmaicha)",
    "Palomitas de maíz",
    "Amaranto",
    "Avena",
    "Cebada",
    "Café",
  ],
  SPICE: [
    "Canela",
    "Jengibre",
    "Cardamomo",
    "Clavo",
    "Pimienta negra",
    "Pimienta blanca",
    "Pimienta rosa",
    "Anís",
    "Anís estrellado",
    "Nuez moscada",
    "Hinojo",
    "Regaliz",
    "Vainilla",
    "Cúrcuma",
    "Chile",
    "Cilantro",
    "Comino",
    "Haba tonka",
    "Enebro",
    "Fenogreco",
  ],
  SWEET: [
    "Cacao",
    "Cáscara de cacao",
    "Chocolate",
    "Chocolate blanco",
    "Caramelo",
    "Toffee",
    "Crocante",
    "Turrón",
    "Nubes",
    "Miel",
    "Yogur",
    "Sal",
    "Polen",
    "Grageas de azúcar",
    "Nata",
    "Sirope de arce",
    "Dulce de leche",
    "Galleta",
  ],
  VEGETABLE: ["Zanahoria", "Remolacha", "Calabaza", "Ruibarbo", "Algas"],
};

// 124 entries before, minus the three merged away, plus 35 additions.
const EXPECTED_TOTAL = 156;

// Ids from 20261028120000_seed_tea_ingredients: a rename keeps the row, so it keeps the id.
const RENAMES = [
  { id: "cmvsphbe3000011xyqgcd571s", newName: "Té negro", oldName: "Té Negro" },
  { id: "cmvsphbe4000111xyzv5huo15", newName: "Té verde", oldName: "Té Verde" },
  { id: "cmvsphbe4000211xye95ku678", newName: "Té blanco", oldName: "Té Blanco" },
  { id: "cmvsphbe4000311xy9yr46bh3", newName: "Té rojo (Pu Erh)", oldName: "Té Rojo (Pu Erh)" },
  { id: "cmvsphbe4000411xyje20cld0", newName: "Té oolong (azul)", oldName: "Té Oolong (Azul)" },
  { id: "cmvsphbe4000511xy46yzretz", newName: "Matcha", oldName: "Té Matcha" },
  { id: "cmvsphbe4000811xyzs91ptnq", newName: "Yerba mate", oldName: "Yerba Mate" },
  { id: "cmvsphbe4000i11xycc4sp1vi", newName: "Anís", oldName: "Anís verde" },
  { id: "cmvsphbe4000p11xyuvqc7eu6", newName: "Hierba limón", oldName: "Hierba limón (Lemongrass)" },
  { id: "cmvsphbe4001311xy8bt1nn3l", newName: "Ginkgo biloba", oldName: "Ginkgo Biloba" },
  { id: "cmvsphbe5001z11xy31t83w0x", newName: "Goji", oldName: "Bayas de Goji" },
  { id: "cmvsphbe5002a11xylxi3thl3", newName: "Rosa", oldName: "Pétalos de rosa" },
  { id: "cmvsphbe5002g11xystb8t0jx", newName: "Aciano", oldName: "Aciano (Flor de aciano)" },
  { id: "cmvsphbe5002l11xyjgt9ed99", newName: "Cártamo", oldName: "Azafrán silvestre" },
  { id: "cmvsphbe5002w11xyksyp43q1", newName: "Nubes", oldName: "Nubes de azúcar (Marshmallows)" },
  { id: "cmvsphbe5003211xy3gt1ws0b", newName: "Macadamia", oldName: "Nuez de Macadamia" },
  { id: "cmvsphbe5003f11xyhx4j2iue", newName: "Hojas de mora", oldName: "Hojas de zarzamora" },
];

const ADDITIONS = [
  "Comino",
  "Haba tonka",
  "Enebro",
  "Poleo",
  "Albahaca",
  "Ashwagandha",
  "Diente de león",
  "Cola de caballo",
  "Equinácea",
  "Lapacho",
  "Achicoria",
  "Pasiflora",
  "Aronia",
  "Guayaba",
  "Ruibarbo",
  "Algarroba",
  "Trigo sarraceno",
  "Palomitas de maíz",
  "Amaranto",
  "Avena",
  "Cebada",
  "Café",
  "Crocante",
  "Sal",
  "Perejil",
  "Boldo",
  "Guaraná",
  "Hisopo",
  "Mirto de limón",
  "Fenogreco",
  "Polen",
  "Grageas de azúcar",
  "Milenrama",
  "Orégano",
  "Lúpulo",
];

const NON_MERGES = [
  ["Naranja", "Cáscara de naranja"],
  ["Limón", "Cáscara de limón"],
  ["Pimienta negra", "Pimienta blanca"],
  ["Cacao", "Cáscara de cacao"],
  ["Caramelo", "Toffee"],
];

const ORIGINAL_IDS = {
  arrozTostado: "cmvsphbe5003d11xyzdpt2vgz",
  azahar: "cmvsphbe5002e11xyyrz4n7ls",
  florDeAzahar: "cmvsphbe4001g11xy66d1xb62",
  maracuya: "cmvsphbe5002311xy36pfcp4h",
  pimientaNegra: "cmvsphbe4000e11xybg1xhgx2",
  sauco: "cmvsphbe5002011xy14741iya",
};

const CATEGORY_LABELS_IN_ORDER = [
  ["BASE", "Bases"],
  ["SPICE", "Especias"],
  ["HERB", "Hierbas, hojas y raíces"],
  ["FLOWER", "Flores"],
  ["FRUIT", "Frutas y cítricos"],
  ["VEGETABLE", "Verduras y algas"],
  ["NUT_SEED_GRAIN", "Frutos secos, semillas y cereales"],
  ["SWEET", "Dulces y otros"],
];

async function loadCatalogue() {
  return prisma.teaIngredient.findMany({ orderBy: { name: "asc" }, select: { category: true, id: true, name: true } });
}

/** Collapses the two accepted spellings of the merged orange blossom into the one the expectations use. */
function toComparableName(name: string): string {
  if (ORANGE_BLOSSOM_SPELLINGS.includes(name)) {
    return "Flor de Azahar";
  }
  return name;
}

function sorted(names: string[]): string[] {
  return [...names].sort((a, b) => a.localeCompare(b, "es"));
}

describe("Ingredient catalogue 2026", () => {
  describe("size and shape", () => {
    it(`has exactly ${EXPECTED_TOTAL} entries`, async () => {
      expect(await prisma.teaIngredient.count()).toBe(EXPECTED_TOTAL);
    });

    it("has exactly the expected names", async () => {
      const catalogue = await loadCatalogue();
      const expected = Object.values(EXPECTED_BY_CATEGORY).flat();

      expect(expected).toHaveLength(EXPECTED_TOTAL);
      expect(sorted(catalogue.map((row) => toComparableName(row.name)))).toEqual(sorted(expected));
    });

    it("has no repeated name", async () => {
      const names = (await loadCatalogue()).map((row) => row.name);

      expect(new Set(names).size).toBe(names.length);
    });

    it("gives every entry a cuid-like id", async () => {
      const catalogue = await loadCatalogue();
      const badIds = catalogue.filter((row) => !/^c[a-z0-9]{24}$/.test(row.id)).map((row) => row.name);

      expect(badIds).toEqual([]);
    });
  });

  describe("merges", () => {
    it("keeps «Saúco», with its original id, and drops «Sauco»", async () => {
      const kept = await prisma.teaIngredient.findUnique({ where: { name: "Saúco" } });

      expect(kept?.id).toBe(ORIGINAL_IDS.sauco);
      expect(await prisma.teaIngredient.findUnique({ where: { name: "Sauco" } })).toBeNull();
    });

    it("keeps «Maracuyá», with its original id, and drops «Fruta de la pasión»", async () => {
      const kept = await prisma.teaIngredient.findUnique({ where: { name: "Maracuyá" } });

      expect(kept?.id).toBe(ORIGINAL_IDS.maracuya);
      expect(await prisma.teaIngredient.findUnique({ where: { name: "Fruta de la pasión" } })).toBeNull();
    });

    it("keeps a single «Flor de Azahar», on one of the two original rows, and drops «Azahar»", async () => {
      const kept = await prisma.teaIngredient.findMany({ where: { name: { in: ORANGE_BLOSSOM_SPELLINGS } } });

      expect(kept).toHaveLength(1);
      expect([ORIGINAL_IDS.florDeAzahar, ORIGINAL_IDS.azahar]).toContain(kept[0].id);
      expect(await prisma.teaIngredient.findUnique({ where: { name: "Azahar" } })).toBeNull();
    });
  });

  describe("entries the proposal wanted to merge or drop", () => {
    it.each(NON_MERGES)("keeps «%s» and «%s» as separate entries", async (first, second) => {
      const rows = await prisma.teaIngredient.findMany({ where: { name: { in: [first, second] } } });

      expect(sorted(rows.map((row) => row.name))).toEqual(sorted([first, second]));
      expect(rows[0].id).not.toBe(rows[1].id);
    });

    it.each(["Nata", "Sirope de arce", "Dulce de leche", "Galleta"])("keeps «%s»", async (name) => {
      expect(await prisma.teaIngredient.findUnique({ where: { name } })).not.toBeNull();
    });

    it("keeps «Pimienta negra» under its name and id, with no plain «Pimienta»", async () => {
      const blackPepper = await prisma.teaIngredient.findUnique({ where: { name: "Pimienta negra" } });

      expect(blackPepper?.id).toBe(ORIGINAL_IDS.pimientaNegra);
      expect(await prisma.teaIngredient.findUnique({ where: { name: "Pimienta" } })).toBeNull();
    });

    it("keeps «Arroz tostado (Genmaicha)» under its name and id, with no plain «Arroz»", async () => {
      const toastedRice = await prisma.teaIngredient.findUnique({ where: { name: "Arroz tostado (Genmaicha)" } });

      expect(toastedRice?.id).toBe(ORIGINAL_IDS.arrozTostado);
      expect(await prisma.teaIngredient.findUnique({ where: { name: "Arroz" } })).toBeNull();
    });

    it("has no «Sin añadidos» entry", async () => {
      const rows = await prisma.teaIngredient.findMany({
        where: { name: { equals: "Sin añadidos", mode: "insensitive" } },
      });

      expect(rows).toEqual([]);
    });

    it("keeps Menta, Hierbabuena and Poleo as three entries", async () => {
      const rows = await prisma.teaIngredient.findMany({ where: { name: { in: ["Menta", "Hierbabuena", "Poleo"] } } });

      expect(rows).toHaveLength(3);
    });
  });

  describe("renames", () => {
    it.each(RENAMES)("renames «$oldName» to «$newName», keeping the id", async ({ id, newName, oldName }) => {
      const renamed = await prisma.teaIngredient.findUnique({ where: { name: newName } });

      expect(renamed?.id).toBe(id);
      expect(await prisma.teaIngredient.findUnique({ where: { name: oldName } })).toBeNull();
    });
  });

  describe("additions", () => {
    it.each(ADDITIONS)("adds «%s» as a new row", async (name) => {
      const added = await prisma.teaIngredient.findUnique({ where: { name } });
      const originalIds = [...RENAMES.map((rename) => rename.id), ...Object.values(ORIGINAL_IDS)];

      expect(added).not.toBeNull();
      expect(originalIds).not.toContain(added!.id);
    });
  });

  describe("categories", () => {
    it("declares the IngredientCategory enum with the eight groups, in order", async () => {
      const labels = await prisma.$queryRaw<{ label: string }[]>`
        SELECT pg_enum.enumlabel AS label
        FROM pg_enum
        JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
        JOIN pg_namespace ON pg_namespace.oid = pg_type.typnamespace
        WHERE pg_namespace.nspname = current_schema() AND pg_type.typname = 'IngredientCategory'
        ORDER BY pg_enum.enumsortorder
      `;

      expect(labels.map((row) => row.label)).toEqual(CATEGORY_LABELS_IN_ORDER.map(([category]) => category));
    });

    it("makes the category column required", async () => {
      const columns = await prisma.$queryRaw<{ is_nullable: string; udt_name: string }[]>`
        SELECT is_nullable, udt_name
        FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'TeaIngredient' AND column_name = 'category'
      `;

      expect(columns).toEqual([{ is_nullable: "NO", udt_name: "IngredientCategory" }]);
    });

    it.each(Object.values(IngredientCategory))("puts exactly the expected entries in %s", async (category) => {
      const rows = await prisma.teaIngredient.findMany({ select: { name: true }, where: { category } });

      expect(sorted(rows.map((row) => toComparableName(row.name)))).toEqual(sorted(EXPECTED_BY_CATEGORY[category]));
    });
  });

  describe("INGREDIENT_CATEGORY_LABELS", () => {
    it("gives the eight Spanish group names, in the catalogue's order, when read in enum order", () => {
      const inEnumOrder = Object.values(IngredientCategory).map((category) => [
        category,
        INGREDIENT_CATEGORY_LABELS[category],
      ]);

      expect(inEnumOrder).toEqual(CATEGORY_LABELS_IN_ORDER);
    });

    it("has a label for every category and nothing else", () => {
      expect(Object.keys(INGREDIENT_CATEGORY_LABELS).sort()).toEqual(Object.values(IngredientCategory).sort());
    });
  });
});
