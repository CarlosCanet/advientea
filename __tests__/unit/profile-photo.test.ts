import { describe, expect, it } from "vitest";

import { DEFAULT_IMAGE_PROFILE, needsProfilePhoto } from "@/lib/types";

describe("needsProfilePhoto", () => {
  it("nudges a user without an image", () => {
    expect(needsProfilePhoto(null)).toBe(true);
    expect(needsProfilePhoto(undefined)).toBe(true);
  });

  it("nudges a user with an empty image", () => {
    expect(needsProfilePhoto("")).toBe(true);
  });

  it.each([" ", "   ", "\t", "\n", " \t\n "])("nudges a user whose image is only whitespace (%j)", (image) => {
    expect(needsProfilePhoto(image)).toBe(true);
  });

  it("nudges a user who still has the shared default avatar", () => {
    expect(DEFAULT_IMAGE_PROFILE).toBe("advientea/avatars/kmz6ttle9ihjuosyqyns");
    expect(needsProfilePhoto(DEFAULT_IMAGE_PROFILE)).toBe(true);
  });

  it.each([
    "advientea-local/avatars/abc",
    "advientea/avatars/xyz",
    "advientea-staging/avatars/kmz6ttle9ihjuosyqyns",
    `${DEFAULT_IMAGE_PROFILE}-copy`,
    "advientea/avatars/kmz6ttle9ihjuosyqyn",
    "a",
  ])("does not nudge a user with their own image (%s)", (image) => {
    expect(needsProfilePhoto(image)).toBe(false);
  });
});
