-- Badge catalogue of the 2026 edition as a one-off data migration, like the ingredients. Names and
-- descriptions are data; the rules live in src/lib/badge-rules.ts and an integration test keeps the
-- two in step. Another edition's catalogue is another data migration.
INSERT INTO "Badge" ("year", "key", "name", "description", "order") VALUES
  (2026, 'participant', 'ParticipanTé', 'Té inscribisTé en la edición', 1),
  (2026, 'guess-days', 'AdivinanTé', 'InTéntasTé adivinar', 2),
  (2026, 'tea-type', 'InfusanTé', 'AcertasTé el tipo de té', 3),
  (2026, 'tea-name', 'NombranTé', 'AcertasTé el nombre del té', 4),
  (2026, 'ingredients', 'IngredianTé', 'AcertasTé ingredienTés', 5),
  (2026, 'whole-tea', 'InTéligenTé', 'AcertasTé todo el Té: nombre, tipo e ingredienTés', 6),
  (2026, 'early-guess', 'MadruganTé', 'AcertasTé algo del Té antes de las 13:00 h', 7),
  (2026, 'author', 'DeTéctive', 'AcertasTé quién era le ProponenTé', 8),
  (2026, 'daily-leader', 'Tétera', 'EncabezasTé el ranking del día', 9),
  (2026, 'unguessed-tea', 'PaqueTé', 'Nadie acertó nada de tu Té', 10)
ON CONFLICT ("year", "key") DO NOTHING;
