-- Ingredient catalogue for 2026: a category per entry, sentence-case names, three duplicates merged
-- and 35 new entries. Existing rows are matched by name, never by id,
-- because staging and production may lack an entry; a merge whose kept entry is missing renames the
-- removed one instead, so no reference is lost.
CREATE TYPE "IngredientCategory" AS ENUM ('BASE', 'SPICE', 'HERB', 'FLOWER', 'FRUIT', 'VEGETABLE', 'NUT_SEED_GRAIN', 'SWEET');

ALTER TABLE "TeaIngredient" ADD COLUMN "category" "IngredientCategory";

-- Renames keep the id.
UPDATE "TeaIngredient" SET "name" = 'Té negro' WHERE "name" = 'Té Negro';
UPDATE "TeaIngredient" SET "name" = 'Té verde' WHERE "name" = 'Té Verde';
UPDATE "TeaIngredient" SET "name" = 'Té blanco' WHERE "name" = 'Té Blanco';
UPDATE "TeaIngredient" SET "name" = 'Té rojo (Pu Erh)' WHERE "name" = 'Té Rojo (Pu Erh)';
UPDATE "TeaIngredient" SET "name" = 'Té oolong (azul)' WHERE "name" = 'Té Oolong (Azul)';
UPDATE "TeaIngredient" SET "name" = 'Yerba mate' WHERE "name" = 'Yerba Mate';
UPDATE "TeaIngredient" SET "name" = 'Ginkgo biloba' WHERE "name" = 'Ginkgo Biloba';
UPDATE "TeaIngredient" SET "name" = 'Matcha' WHERE "name" = 'Té Matcha';
UPDATE "TeaIngredient" SET "name" = 'Anís' WHERE "name" = 'Anís verde';
UPDATE "TeaIngredient" SET "name" = 'Hierba limón' WHERE "name" = 'Hierba limón (Lemongrass)';
UPDATE "TeaIngredient" SET "name" = 'Rosa' WHERE "name" = 'Pétalos de rosa';
UPDATE "TeaIngredient" SET "name" = 'Aciano' WHERE "name" = 'Aciano (Flor de aciano)';
UPDATE "TeaIngredient" SET "name" = 'Cártamo' WHERE "name" = 'Azafrán silvestre';
UPDATE "TeaIngredient" SET "name" = 'Goji' WHERE "name" = 'Bayas de Goji';
UPDATE "TeaIngredient" SET "name" = 'Nubes' WHERE "name" = 'Nubes de azúcar (Marshmallows)';
UPDATE "TeaIngredient" SET "name" = 'Macadamia' WHERE "name" = 'Nuez de Macadamia';
UPDATE "TeaIngredient" SET "name" = 'Arroz' WHERE "name" = 'Arroz tostado (Genmaicha)';
UPDATE "TeaIngredient" SET "name" = 'Hojas de mora' WHERE "name" = 'Hojas de zarzamora';

-- Merge 'Sauco' into 'Saúco'.
INSERT INTO "_TeaIngredients" ("A", "B")
SELECT link."A", kept."id"
FROM "_TeaIngredients" link
JOIN "TeaIngredient" removed ON removed."id" = link."B" AND removed."name" = 'Sauco'
JOIN "TeaIngredient" kept ON kept."name" = 'Saúco'
ON CONFLICT DO NOTHING;
DELETE FROM "_TeaIngredients" WHERE "B" IN (SELECT "id" FROM "TeaIngredient" WHERE "name" = 'Sauco') AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Saúco');
INSERT INTO "_GuessedIngredients" ("A", "B")
SELECT link."A", kept."id"
FROM "_GuessedIngredients" link
JOIN "TeaIngredient" removed ON removed."id" = link."B" AND removed."name" = 'Sauco'
JOIN "TeaIngredient" kept ON kept."name" = 'Saúco'
ON CONFLICT DO NOTHING;
DELETE FROM "_GuessedIngredients" WHERE "B" IN (SELECT "id" FROM "TeaIngredient" WHERE "name" = 'Sauco') AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Saúco');
DELETE FROM "TeaIngredient" WHERE "name" = 'Sauco' AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Saúco');
UPDATE "TeaIngredient" SET "name" = 'Saúco' WHERE "name" = 'Sauco';

-- Merge 'Azahar' into 'Flor de Azahar', then named 'Flor de azahar'.
INSERT INTO "_TeaIngredients" ("A", "B")
SELECT link."A", kept."id"
FROM "_TeaIngredients" link
JOIN "TeaIngredient" removed ON removed."id" = link."B" AND removed."name" = 'Azahar'
JOIN "TeaIngredient" kept ON kept."name" = 'Flor de Azahar'
ON CONFLICT DO NOTHING;
DELETE FROM "_TeaIngredients" WHERE "B" IN (SELECT "id" FROM "TeaIngredient" WHERE "name" = 'Azahar') AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Flor de Azahar');
INSERT INTO "_GuessedIngredients" ("A", "B")
SELECT link."A", kept."id"
FROM "_GuessedIngredients" link
JOIN "TeaIngredient" removed ON removed."id" = link."B" AND removed."name" = 'Azahar'
JOIN "TeaIngredient" kept ON kept."name" = 'Flor de Azahar'
ON CONFLICT DO NOTHING;
DELETE FROM "_GuessedIngredients" WHERE "B" IN (SELECT "id" FROM "TeaIngredient" WHERE "name" = 'Azahar') AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Flor de Azahar');
DELETE FROM "TeaIngredient" WHERE "name" = 'Azahar' AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Flor de Azahar');
UPDATE "TeaIngredient" SET "name" = 'Flor de azahar' WHERE "name" = 'Flor de Azahar';
UPDATE "TeaIngredient" SET "name" = 'Flor de azahar' WHERE "name" = 'Azahar';

-- Merge 'Fruta de la pasión' into 'Maracuyá'.
INSERT INTO "_TeaIngredients" ("A", "B")
SELECT link."A", kept."id"
FROM "_TeaIngredients" link
JOIN "TeaIngredient" removed ON removed."id" = link."B" AND removed."name" = 'Fruta de la pasión'
JOIN "TeaIngredient" kept ON kept."name" = 'Maracuyá'
ON CONFLICT DO NOTHING;
DELETE FROM "_TeaIngredients" WHERE "B" IN (SELECT "id" FROM "TeaIngredient" WHERE "name" = 'Fruta de la pasión') AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Maracuyá');
INSERT INTO "_GuessedIngredients" ("A", "B")
SELECT link."A", kept."id"
FROM "_GuessedIngredients" link
JOIN "TeaIngredient" removed ON removed."id" = link."B" AND removed."name" = 'Fruta de la pasión'
JOIN "TeaIngredient" kept ON kept."name" = 'Maracuyá'
ON CONFLICT DO NOTHING;
DELETE FROM "_GuessedIngredients" WHERE "B" IN (SELECT "id" FROM "TeaIngredient" WHERE "name" = 'Fruta de la pasión') AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Maracuyá');
DELETE FROM "TeaIngredient" WHERE "name" = 'Fruta de la pasión' AND EXISTS (SELECT 1 FROM "TeaIngredient" WHERE "name" = 'Maracuyá');
UPDATE "TeaIngredient" SET "name" = 'Maracuyá' WHERE "name" = 'Fruta de la pasión';

-- Additions. The ids are fixed cuids, like those of 20261028120000_seed_tea_ingredients.
INSERT INTO "TeaIngredient" ("id", "name") VALUES
  ('cmx259hc00000e86zlccldjoo', 'Comino'),
  ('cmx259hc00001e86zrrkqmby0', 'Haba tonka'),
  ('cmx259hc00002e86zp3emacnk', 'Enebro'),
  ('cmx259hc00003e86z1dr1dj24', 'Poleo'),
  ('cmx259hc00004e86zu9arjkrd', 'Albahaca'),
  ('cmx259hc00005e86zlfxiqtzr', 'Ashwagandha'),
  ('cmx259hc00006e86zc9ebbi73', 'Diente de león'),
  ('cmx259hc00007e86zfr37u065', 'Cola de caballo'),
  ('cmx259hc00008e86z6ab6ac83', 'Equinácea'),
  ('cmx259hc00009e86zd73q21vi', 'Lapacho'),
  ('cmx259hc0000ae86z0xc30orq', 'Achicoria'),
  ('cmx259hc0000be86zpmv8525z', 'Pasiflora'),
  ('cmx259hc0000ce86zs7uofwin', 'Aronia'),
  ('cmx259hc0000de86zso077r5k', 'Guayaba'),
  ('cmx259hc0000ee86zs7s8prir', 'Ruibarbo'),
  ('cmx259hc0000fe86zc87ynbqs', 'Algarroba'),
  ('cmx259hc0000ge86z1190qgj3', 'Trigo sarraceno'),
  ('cmx259hc0000he86zm7nlymtl', 'Palomitas de maíz'),
  ('cmx259hc0000ie86z1s1i9dkt', 'Amaranto'),
  ('cmx259hc0000je86z090shrn3', 'Avena'),
  ('cmx259hc0000ke86zw7sfqjpq', 'Cebada'),
  ('cmx259hc0000le86ztqwnd1vi', 'Café'),
  ('cmx259hc0000me86z9j8aavum', 'Crocante'),
  ('cmx259hc0000ne86zc1y9dn6m', 'Sal'),
  ('cmx259hc0000oe86zc7rk2gvt', 'Perejil'),
  ('cmx259hc0000pe86z59yfujip', 'Boldo'),
  ('cmx259hc0000qe86zm6xijd0a', 'Guaraná'),
  ('cmx259hc0000re86z8o4ebyts', 'Hisopo'),
  ('cmx259hc0000se86zhw7djmj3', 'Mirto de limón'),
  ('cmx259hc0000te86zu7f8pczp', 'Fenogreco'),
  ('cmx259hc0000ue86zff99klxz', 'Polen'),
  ('cmx259hc0000ve86zkpeydzah', 'Grageas de azúcar'),
  ('cmx259hc0000we86zixgat7ol', 'Milenrama'),
  ('cmx259hc0000xe86zgfj04b7m', 'Orégano'),
  ('cmx259hc0000ye86zgvfcdgze', 'Lúpulo')
ON CONFLICT ("name") DO NOTHING;

UPDATE "TeaIngredient" SET "category" = 'BASE' WHERE "name" IN (
  'Té negro',
  'Té verde',
  'Té blanco',
  'Té rojo (Pu Erh)',
  'Té oolong (azul)',
  'Matcha',
  'Rooibos',
  'Honeybush',
  'Yerba mate'
);

UPDATE "TeaIngredient" SET "category" = 'SPICE' WHERE "name" IN (
  'Canela',
  'Jengibre',
  'Cardamomo',
  'Clavo',
  'Pimienta negra',
  'Pimienta blanca',
  'Pimienta rosa',
  'Anís',
  'Anís estrellado',
  'Nuez moscada',
  'Hinojo',
  'Regaliz',
  'Vainilla',
  'Cúrcuma',
  'Chile',
  'Cilantro',
  'Comino',
  'Haba tonka',
  'Enebro',
  'Fenogreco'
);

UPDATE "TeaIngredient" SET "category" = 'HERB' WHERE "name" IN (
  'Menta',
  'Hierbabuena',
  'Poleo',
  'Hierba limón',
  'Hierbaluisa',
  'Mirto de limón',
  'Melisa',
  'Tulsi',
  'Albahaca',
  'Ortiga',
  'Valeriana',
  'Salvia',
  'Tomillo',
  'Romero',
  'Hisopo',
  'Eucalipto',
  'Ginseng',
  'Ginkgo biloba',
  'Moringa',
  'Estevia',
  'Olivo',
  'Bambú',
  'Hojas de mora',
  'Achicoria',
  'Guaraná',
  'Ashwagandha',
  'Diente de león',
  'Cola de caballo',
  'Equinácea',
  'Lapacho',
  'Perejil',
  'Boldo',
  'Milenrama',
  'Orégano',
  'Lúpulo'
);

UPDATE "TeaIngredient" SET "category" = 'FLOWER' WHERE "name" IN (
  'Rosa',
  'Hibisco',
  'Lavanda',
  'Jazmín',
  'Flor de azahar',
  'Manzanilla',
  'Aciano',
  'Caléndula',
  'Malva',
  'Girasol',
  'Cártamo',
  'Violeta',
  'Osmanthus',
  'Peonía',
  'Crisantemo',
  'Tila',
  'Pasiflora'
);

UPDATE "TeaIngredient" SET "category" = 'FRUIT' WHERE "name" IN (
  'Naranja',
  'Cáscara de naranja',
  'Limón',
  'Cáscara de limón',
  'Lima',
  'Bergamota',
  'Pomelo',
  'Mandarina',
  'Yuzu',
  'Manzana',
  'Pera',
  'Fresa',
  'Frambuesa',
  'Mora',
  'Arándano',
  'Grosella',
  'Cereza',
  'Saúco',
  'Escaramujo',
  'Aronia',
  'Goji',
  'Melocotón',
  'Albaricoque',
  'Ciruela',
  'Mango',
  'Piña',
  'Papaya',
  'Coco',
  'Plátano',
  'Maracuyá',
  'Guayaba',
  'Kiwi',
  'Melón',
  'Sandía',
  'Granada',
  'Higo',
  'Dátil',
  'Pasas'
);

UPDATE "TeaIngredient" SET "category" = 'VEGETABLE' WHERE "name" IN (
  'Zanahoria',
  'Remolacha',
  'Calabaza',
  'Ruibarbo',
  'Algas'
);

UPDATE "TeaIngredient" SET "category" = 'NUT_SEED_GRAIN' WHERE "name" IN (
  'Almendra',
  'Avellana',
  'Nuez',
  'Pistacho',
  'Macadamia',
  'Piñones',
  'Algarroba',
  'Trigo sarraceno',
  'Arroz',
  'Palomitas de maíz',
  'Amaranto',
  'Avena',
  'Cebada',
  'Café'
);

UPDATE "TeaIngredient" SET "category" = 'SWEET' WHERE "name" IN (
  'Cacao',
  'Cáscara de cacao',
  'Chocolate',
  'Chocolate blanco',
  'Caramelo',
  'Toffee',
  'Crocante',
  'Turrón',
  'Nubes',
  'Miel',
  'Yogur',
  'Sal',
  'Polen',
  'Grageas de azúcar',
  'Nata',
  'Sirope de arce',
  'Dulce de leche',
  'Galleta'
);

DO $$
DECLARE
  uncategorised TEXT;
BEGIN
  SELECT string_agg("name", ', ' ORDER BY "name") INTO uncategorised FROM "TeaIngredient" WHERE "category" IS NULL;
  IF uncategorised IS NOT NULL THEN
    RAISE EXCEPTION 'Ingredients without a category: %', uncategorised;
  END IF;
END
$$;

ALTER TABLE "TeaIngredient" ALTER COLUMN "category" SET NOT NULL;
