import { describe, expect, it } from "vitest";

import { MAX_GUESSED_INGREDIENTS, MAX_TEA_NAME_LENGTH } from "@/lib/guess-limits";

describe("guess limits", () => {
  it("lets a guess name the tea with up to 100 characters", () => {
    expect(MAX_TEA_NAME_LENGTH).toBe(100);
  });

  it("lets a guess choose up to 20 ingredients", () => {
    expect(MAX_GUESSED_INGREDIENTS).toBe(20);
  });
});
