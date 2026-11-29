// The image limits live in image-budget; this path is the one develop's tests import them from.
export {
  getNewImagesBytes,
  isImageTooLarge,
  isOverNewImagesBudget,
  MAX_IMAGE_BYTES,
  MAX_NEW_IMAGES_BYTES,
} from "@/lib/image-budget";
