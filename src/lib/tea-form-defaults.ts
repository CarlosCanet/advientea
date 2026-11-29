import type { Prisma } from "@/generated/prisma/client";
import type { TeaFormInputs } from "@/lib/types";

type TeaWithStory = Prisma.TeaGetPayload<{ include: { story: true } }>;

export interface TeaFormDefaults {
  addMilk: boolean;
  canReinfuse: boolean;
  hasTheine: boolean;
  infusionTime: "" | number;
  moreIndications: string;
  onlyMusic: boolean;
  reinfuseNumber: "" | number;
  storeName: string;
  storyPart1: string;
  storyPart2: string;
  storyPart3: string;
  teaName: string;
  temperature: "" | number;
  urlStore: string;
  youtubeURL: string;
}

/**
 * The initial value of every field of the tea form. After a save the server refused, the fields come only from what
 * was sent back, never from the saved tea: a field the user cleared arrives empty and must stay empty, or the next
 * save would bring the old value back.
 */
export function toTeaFormDefaults(
  inputs: TeaFormInputs | undefined,
  tea: null | TeaWithStory | undefined,
): TeaFormDefaults {
  if (inputs) {
    return {
      addMilk: inputs.addMilk,
      canReinfuse: inputs.canReinfuse,
      hasTheine: inputs.hasTheine,
      // An empty number field arrives as 0.
      infusionTime: inputs.infusionTime || "",
      moreIndications: inputs.moreIndications ?? "",
      onlyMusic: inputs.onlyMusic,
      reinfuseNumber: inputs.reinfuseNumber || "",
      storeName: inputs.storeName ?? "",
      storyPart1: inputs.storyPart1 ?? "",
      storyPart2: inputs.storyPart2 ?? "",
      storyPart3: inputs.storyPart3 ?? "",
      teaName: inputs.teaName ?? "",
      temperature: inputs.temperature || "",
      urlStore: inputs.urlStore ?? "",
      youtubeURL: inputs.youtubeURL ?? "",
    };
  }
  return {
    addMilk: tea?.addMilk ?? false,
    canReinfuse: tea?.canReinfuse ?? false,
    hasTheine: tea?.hasTheine ?? false,
    infusionTime: tea?.infusionTime ?? "",
    moreIndications: tea?.moreIndications ?? "",
    onlyMusic: tea?.story?.onlyMusic ?? false,
    reinfuseNumber: tea?.reinfuseNumber ?? "",
    storeName: tea?.storeName ?? "",
    storyPart1: tea?.story?.storyPart1 ?? "",
    storyPart2: tea?.story?.storyPart2 ?? "",
    storyPart3: tea?.story?.storyPart3 ?? "",
    teaName: tea?.name ?? "",
    temperature: tea?.temperature ?? "",
    urlStore: tea?.url ?? "",
    youtubeURL: tea?.story?.youtubeURL ?? "",
  };
}
