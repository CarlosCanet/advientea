// @vitest-environment node
import { describe, expect, it } from "vitest";

import { updateProfileFormSchema } from "@/lib/schemas/auth";
import { MAX_IMAGE_BYTES } from "@/lib/tea-image-limits";

const TOO_LARGE = "Tamaño de imagen demasiado grande (max 2 MB).";

/** A PNG of exactly `size` bytes. */
function avatar(size: number) {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new File([bytes], "avatar.png", { type: "image/png" });
}

/** What the schema says of the profile form with only a new avatar: the password fields arrive empty when unchanged. */
function messagesFor(image: File) {
  const result = updateProfileFormSchema.safeParse({
    currentPassword: "",
    image,
    newPassword: "",
    newPasswordConfirmation: "",
    username: "Ana",
  });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("updateProfileFormSchema, the avatar", () => {
  it("accepts a small avatar", () => {
    expect(messagesFor(avatar(1024))).toEqual([]);
  });

  it("accepts an avatar of exactly MAX_IMAGE_BYTES", () => {
    expect(messagesFor(avatar(MAX_IMAGE_BYTES))).toEqual([]);
  });

  it("refuses an avatar one byte over MAX_IMAGE_BYTES with the size message", () => {
    expect(messagesFor(avatar(MAX_IMAGE_BYTES + 1))).toContain(TOO_LARGE);
  });

  it("states in the size message the limit that MAX_IMAGE_BYTES sets", () => {
    expect(TOO_LARGE).toContain(`max ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
  });
});
