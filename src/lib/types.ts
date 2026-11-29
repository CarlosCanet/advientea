import { IngredientCategory, TeaType } from "@/generated/prisma/client";

export const DEFAULT_IMAGE_PROFILE = "advientea/avatars/kmz6ttle9ihjuosyqyns";

/** Whether a profile still shows no photo of its own: no image at all, or the shared default avatar. */
export function needsProfilePhoto(image: null | string | undefined): boolean {
  const trimmed = image?.trim();
  return !trimmed || trimmed === DEFAULT_IMAGE_PROFILE;
}

export interface SignUpFormData {
  email: string;
  password: string;
  passwordConfirmation?: string;
  username: string;
}

/** What the sign-up form refills after a failure: never the password. */
export type SignUpFormInputs = Pick<SignUpFormData, "email" | "username">;

export interface ActionResponse {
  message: string;
  success: boolean;
}

export interface SignUpActionResponse {
  errors?: {
    errors: Array<string>;
    properties?: {
      [K in keyof SignUpFormData]?: {
        errors: Array<string>;
      };
    };
  };
  inputs?: SignUpFormInputs;
  message: string;
  success: boolean;
}

export const initialSignUpActionResponse: SignUpActionResponse = {
  message: "",
  success: false,
};

export type SignInFormData = Pick<SignUpFormData, "email" | "password">;
export interface SignInActionResponse {
  errors?: {
    [K in keyof SignInFormData]?: Array<string>;
  };
  inputs?: Pick<SignInFormData, "email">;
  message: string;
  success: boolean;
}

export const initialSignInActionResponse: SignInActionResponse = {
  message: "",
  success: false,
};

/** The tea form's own fields: /my-tea and the managers' editor send only these. */
export interface TeaFormData {
  addMilk: boolean;
  /** As sent: each value is checked against `Allergen` on validation. */
  allergens: Array<string>;
  canReinfuse: boolean;
  description?: string;
  hasTheine: boolean;
  infusionTime: number;
  ingredientIds: Array<string>;
  moreIndications?: string;
  /** Ticked «Sin alérgenos»: stored as the tea's `noAllergens`, with `allergens` left empty. */
  noAllergens: boolean;
  reinfuseNumber?: number;
  storeName?: string;
  teaName: string;
  /** As sent: still a plain string, not yet a `TeaType`. */
  teaType: string;
  temperature: number;
  urlStore?: string;

  onlyMusic: boolean;
  storyPart1: string;
  storyPart2: string;
  storyPart3: string;
  youtubeURL?: string;

  images?: Array<File>;
  imagesOrder?: Array<string>;
  keptImages?: Array<string>;
  keptImagesOrder?: Array<string>;
}

/** What a refused tea save sends back to the form: the images stay in the client's state, never travel back. */
export type TeaFormInputs = Omit<TeaFormData, "images" | "imagesOrder" | "keptImages" | "keptImagesOrder">;

export interface TeaInfoActionResponse {
  errors?: {
    errors: Array<string>;
    properties?: {
      [K in keyof TeaFormData]?: {
        errors: Array<string>;
        /** One entry per element of an array field, such as each image; empty for an element without errors. */
        items?: Array<undefined | { errors: Array<string> }>;
      };
    };
  };
  inputs?: TeaFormInputs;
  message: string;
  success: boolean;
}

export const initialTeaInfoActionResponse: TeaInfoActionResponse = {
  message: "",
  success: false,
};

type ImageStoryFormOld = {
  file?: never;
  id: string;
  isNew: false;
  order: number;
  previewURL?: never;
  publicId: string;
};

type ImageStoryFormNew = {
  file: File;
  id: string;
  isNew: true;
  order: number;
  previewURL: string;
  publicId?: never;
};

export type ImageStoryForm = ImageStoryFormNew | ImageStoryFormOld;

// SVG is excluded on purpose: it can embed scripts (stored XSS when served inline).
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];
export interface UpdateProfileFormData {
  username: string;
  // email: string;
  currentPassword?: string;
  image?: File;
  newPassword?: string;
  newPasswordConfirmation?: string;
}

export interface UpdateProfileActionResponse {
  errors?: {
    errors: Array<string>;
    properties?: {
      [K in keyof UpdateProfileFormData]?: {
        errors: Array<string>;
      };
    };
  };
  inputs?: Pick<UpdateProfileFormData, "username">;
  message: string;
  /** The password was changed although the rest of the profile was not saved. */
  passwordChanged?: boolean;
  success: boolean;
}

export const initialUpdateProfileActionResponse: UpdateProfileActionResponse = {
  message: "",
  success: false,
};

export interface TeaGuessFormData {
  ingredientIds?: Array<string>;
  participationId?: string;
  teaName?: string;
  teaType?: TeaType;
}

/** What the viewer's latest guess for a day said, shown in the form so the next attempt starts from it. */
export type PreviousGuessValues = Pick<
  TeaGuessFormData,
  "ingredientIds" | "participationId" | "teaName" | "teaType"
> & {
  /** The author a 2025 guess named: those rows have no participation. */
  personName?: string;
};

/** The guess form's values as typed: the tea type is still a plain string, not yet a `TeaType`. */
export type TeaGuessInputs = Omit<TeaGuessFormData, "teaType"> & { teaType?: string };

export interface TeaGuessActionResponse {
  errors?: {
    errors: Array<string>;
    properties?: {
      // `root` holds the schema's refusal of the whole guess.
      [K in "root" | keyof TeaGuessFormData]?: {
        errors: Array<string>;
      };
    };
  };
  inputs?: TeaGuessInputs;
  message: string;
  success: boolean;
}

export const initialTeaGuessActionResponse: TeaGuessActionResponse = {
  message: "",
  success: false,
};

/** One entry of the ingredient catalogue, as the server hands it to a form. */
export interface IngredientOption {
  category: IngredientCategory;
  id: string;
  name: string;
}

export type SelectOption = {
  id: string;
  name: string;
};

export interface RankingEntry {
  avatar: string;
  isManager: boolean;
  points: number;
  /** `null` for a manager: managers always come last, without a place. */
  rank: null | number;
  userId: string;
  username: string;
}

export interface EditionFormData {
  name: string;
  year: number;
}

export interface EditionActionResponse {
  errors?: {
    errors: Array<string>;
    properties?: {
      [K in keyof EditionFormData]?: {
        errors: Array<string>;
      };
    };
  };
  inputs?: EditionFormData;
  message: string;
  success: boolean;
}

export const initialEditionActionResponse: EditionActionResponse = {
  message: "",
  success: false,
};

export interface RequestPasswordResetFormData {
  email: string;
}

export interface RequestPasswordResetActionResponse {
  errors?: { email?: Array<string> };
  inputs?: RequestPasswordResetFormData;
  message: string;
  success: boolean;
}

export const initialRequestPasswordResetActionResponse: RequestPasswordResetActionResponse = {
  message: "",
  success: false,
};

export interface ResetPasswordFormData {
  newPassword: string;
  newPasswordConfirmation: string;
  token: string;
}

/** No `inputs`: neither the passwords nor the token are ever sent back to the client. */
export interface ResetPasswordActionResponse {
  errors?: {
    newPassword?: Array<string>;
    newPasswordConfirmation?: Array<string>;
    token?: Array<string>;
  };
  message: string;
  success: boolean;
}

export const initialResetPasswordActionResponse: ResetPasswordActionResponse = {
  message: "",
  success: false,
};

export interface ResendVerificationActionResponse {
  /** Seconds until the button may be used again. */
  cooldownSeconds: number;
  /** No valid pending verification: the page is dead. */
  expired?: boolean;
  message: string;
  resendsLeft: number;
  success: boolean;
}
