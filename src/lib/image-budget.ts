/**
 * What one image may weigh, a story image or an avatar alike: the limit of the schemas in `src/lib/schemas/`. A file of
 * exactly this size is accepted.
 */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** What the images added in one save may weigh together; the ones already saved do not count. */
export const MAX_NEW_IMAGES_BYTES = 2.5 * 1024 * 1024;

const BYTES_PER_MEGABYTE = 1024 * 1024;

// Absorbs the floating-point error of sizes such as 1.1 MiB; a real excess is at least one byte, far above it.
const ROUNDING_TOLERANCE = 1e-9;

const megabytes = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });

type ImageWithFile = { file?: null | { size: number }; isNew: boolean };

export function getNewImagesBytes(images: ReadonlyArray<ImageWithFile>): number {
  return images.reduce((total, image) => (image.isNew ? total + (image.file?.size ?? 0) : total), 0);
}

/** Takes the size in bytes or the file itself. */
export function isImageTooLarge(image: number | { size: number }): boolean {
  return (typeof image === "number" ? image : image.size) > MAX_IMAGE_BYTES;
}

/** Takes the bytes of the new images or the image list, whose saved images do not count. */
export function isOverNewImagesBudget(images: number | ReadonlyArray<ImageWithFile>): boolean {
  return (typeof images === "number" ? images : getNewImagesBytes(images)) > MAX_NEW_IMAGES_BYTES;
}

/** Rounded up to a tenth, so a total just over a limit never reads as equal to it. */
export function toMegabytesLabel(bytes: number): string {
  const tenths = Math.ceil((bytes / BYTES_PER_MEGABYTE) * 10 - ROUNDING_TOLERANCE);
  return megabytes.format(Math.max(tenths, 0) / 10);
}
