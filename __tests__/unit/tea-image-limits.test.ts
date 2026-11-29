// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  getNewImagesBytes,
  isImageTooLarge,
  isOverNewImagesBudget,
  MAX_IMAGE_BYTES,
  MAX_NEW_IMAGES_BYTES,
} from "@/lib/tea-image-limits";
import { ImageStoryForm } from "@/lib/types";

const MIB = 1024 * 1024;

function newImage(size: number, order = 0): ImageStoryForm {
  return {
    file: new File([new Uint8Array(size)], `image-${order}.jpg`, { type: "image/jpeg" }),
    id: `new-${order}`,
    isNew: true,
    order,
    previewURL: `blob:preview-${order}`,
  };
}

function keptImage(order = 0): ImageStoryForm {
  return { id: `kept-${order}`, isNew: false, order, publicId: `advientea-local/2026/teaDay/kept-${order}` };
}

describe("image limits", () => {
  it("allows 2 MiB per image", () => {
    expect(MAX_IMAGE_BYTES).toBe(2 * MIB);
  });

  it("allows 2.5 MiB of new images per save", () => {
    expect(MAX_NEW_IMAGES_BYTES).toBe(2.5 * MIB);
  });
});

describe("getNewImagesBytes", () => {
  it("gives 0 for an empty list", () => {
    expect(getNewImagesBytes([])).toBe(0);
  });

  it("gives the size of a single new image", () => {
    expect(getNewImagesBytes([newImage(1234)])).toBe(1234);
  });

  it("adds up the sizes of every new image", () => {
    expect(getNewImagesBytes([newImage(100, 0), newImage(250, 1), newImage(4096, 2)])).toBe(4446);
  });

  it("counts images already saved as 0", () => {
    expect(getNewImagesBytes([keptImage(0), keptImage(1)])).toBe(0);
  });

  it("counts only the new images when kept and new images are mixed", () => {
    expect(getNewImagesBytes([keptImage(0), newImage(300, 1), keptImage(2), newImage(700, 3)])).toBe(1000);
  });

  it("does not change the list it receives", () => {
    const images = [keptImage(0), newImage(300, 1)];
    const snapshot = images.map((image) => ({ ...image }));

    getNewImagesBytes(images);

    expect(images).toHaveLength(2);
    expect(images).toEqual(snapshot);
  });
});

describe("isOverNewImagesBudget", () => {
  it("is false for an empty list", () => {
    expect(isOverNewImagesBudget([])).toBe(false);
  });

  it("is false below the budget", () => {
    expect(isOverNewImagesBudget([newImage(MIB, 0), newImage(MIB, 1)])).toBe(false);
  });

  it("is false at exactly 2.5 MiB of new images", () => {
    expect(isOverNewImagesBudget([newImage(2 * MIB, 0), newImage(0.5 * MIB, 1)])).toBe(false);
  });

  it("is true one byte over 2.5 MiB of new images", () => {
    expect(isOverNewImagesBudget([newImage(2 * MIB, 0), newImage(0.5 * MIB + 1, 1)])).toBe(true);
  });

  it("is true when a single new image exceeds the budget", () => {
    expect(isOverNewImagesBudget([newImage(3 * MIB)])).toBe(true);
  });

  it("ignores images already saved, however many there are", () => {
    const kept = Array.from({ length: 10 }, (_, order) => keptImage(order));

    expect(isOverNewImagesBudget(kept)).toBe(false);
    expect(isOverNewImagesBudget([...kept, newImage(2.5 * MIB, 10)])).toBe(false);
    expect(isOverNewImagesBudget([...kept, newImage(2.5 * MIB + 1, 10)])).toBe(true);
  });
});

describe("isImageTooLarge", () => {
  it("is false for an empty file", () => {
    expect(isImageTooLarge({ size: 0 })).toBe(false);
  });

  it("is false below 2 MiB", () => {
    expect(isImageTooLarge({ size: MIB })).toBe(false);
  });

  it("is false at exactly 2 MiB", () => {
    expect(isImageTooLarge({ size: 2 * MIB })).toBe(false);
  });

  it("is true one byte over 2 MiB", () => {
    expect(isImageTooLarge({ size: 2 * MIB + 1 })).toBe(true);
  });

  it("works with a real File", () => {
    expect(isImageTooLarge(new File([new Uint8Array(2 * MIB)], "a.jpg", { type: "image/jpeg" }))).toBe(false);
    expect(isImageTooLarge(new File([new Uint8Array(2 * MIB + 1)], "b.jpg", { type: "image/jpeg" }))).toBe(true);
  });
});
