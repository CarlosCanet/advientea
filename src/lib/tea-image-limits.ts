import type { ImageStoryForm } from "@/lib/types";

/** The server's limit per image (tea and avatar schemas); a file of exactly this size is accepted. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** MAX_IMAGE_BYTES as the messages state it. */
export const MAX_IMAGE_MEGABYTES = MAX_IMAGE_BYTES / (1024 * 1024);
/** The client's limit for all the new images of one save. */
export const MAX_NEW_IMAGES_BYTES = 2.5 * 1024 * 1024;

export function getNewImagesBytes(images: Array<ImageStoryForm>): number {
  return images.reduce((total, image) => (image.isNew ? total + image.file.size : total), 0);
}

export function isOverNewImagesBudget(images: Array<ImageStoryForm>): boolean {
  return getNewImagesBytes(images) > MAX_NEW_IMAGES_BYTES;
}

export function isImageTooLarge(file: { size: number }): boolean {
  return file.size > MAX_IMAGE_BYTES;
}
