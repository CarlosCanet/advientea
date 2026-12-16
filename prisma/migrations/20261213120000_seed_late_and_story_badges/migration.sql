-- ApuranTé and HistorianTé join the 2026 catalogue: ApuranTé right after MadruganTé, HistorianTé last. DeTéctive,
-- Tétera and PaqueTé move down one place first. "order" is unique per year and checked row by row, so they go through
-- negative values on the way instead of shifting in place.
UPDATE "Badge" SET "order" = -"order"
WHERE "year" = 2026 AND "key" IN ('author', 'daily-leader', 'unguessed-tea');

UPDATE "Badge" SET "order" = CASE "key"
    WHEN 'author' THEN 9
    WHEN 'daily-leader' THEN 10
    WHEN 'unguessed-tea' THEN 11
  END
WHERE "year" = 2026 AND "key" IN ('author', 'daily-leader', 'unguessed-tea');

INSERT INTO "Badge" ("year", "key", "name", "description", "order") VALUES
  (2026, 'late-guess', 'ApuranTé', 'AcertasTé algo del Té en los últimos 15 minutos', 8),
  (2026, 'story', 'HistorianTé', 'ConTasTé la historia de tu Té', 12)
ON CONFLICT ("year", "key") DO NOTHING;
