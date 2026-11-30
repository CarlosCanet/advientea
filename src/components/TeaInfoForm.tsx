"use client";
import Form from "next/form";
import { useActionState, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { DayTab } from "@/components/day/day-sections";
import type { Prisma } from "@/generated/prisma/client";

import BrandText from "@/components/BrandText";
import DayLayout, { DayTitle, toDayTabs } from "@/components/day/DayLayout";
import { DAY_TAB_LABELS, DayTabsProvider, useDayTabs } from "@/components/day/DayTabs";
import InformaTeFields from "@/components/tea-form/InformaTeFields";
import { TeaPreviewContext } from "@/components/tea-form/PreviewBanner";
import StoryFields from "@/components/tea-form/StoryFields";
import {
  isTeaTextFieldName,
  TeaFieldHelpers,
  TeaFieldName,
  TeaTextFields,
} from "@/components/tea-form/tea-form-fields";
import TeaFormActions, { PREVIEW_BUTTON_SELECTOR, SAVE_BUTTON_SELECTOR } from "@/components/tea-form/TeaFormActions";
import TeaLabelFields from "@/components/tea-form/TeaLabelFields";
import TeaProgressCard from "@/components/tea-form/TeaProgressCard";
import { TeaListImageFormHandle, toImagesBudgetError } from "@/components/tea/TeaListImageForm";
import { showActionToast } from "@/lib/action-toast";
import { toDayDateLabel } from "@/lib/day-view";
import { MAX_NEW_IMAGES_BYTES, toMegabytesLabel } from "@/lib/image-budget";
import { toTeaFormDefaults } from "@/lib/tea-form-defaults";
import { TeaDraft, TeaProgressKey, toTeaDraft, toTeaProgress } from "@/lib/tea-progress";
import { ImageStoryForm, IngredientOption, initialTeaInfoActionResponse, TeaInfoActionResponse } from "@/lib/types";

type TeaWithIngredientsAndStoryImages = Prisma.TeaGetPayload<{
  include: { ingredients: true; story: { include: { images: true } } };
}>;

interface TeaInfoFormProps {
  action: (prevState: null | TeaInfoActionResponse, formData: FormData) => Promise<TeaInfoActionResponse>;
  /** Where "Cancelar" goes when there is no page of this app to go back to. */
  cancelHref: string;
  /** The participation's day; null while it has none. */
  day: null | { dayNumber: number; year: number };
  /** A line above the heading, such as the guest's greeting. */
  greeting?: string;
  /** The whole ingredient catalogue, to pick the tea's from. */
  ingredientCatalogue: IngredientOption[];
  /** A short line above the day, only where the navbar does not say it already, such as "Té de Pepa". */
  heading?: string;
  /** Under the title while there is no day. */
  noDayText?: string;
  /** The large title while there is no day: "Tu té" unless someone else's tea is being edited. */
  noDayTitle?: string;
  /** The day as the others will see it, built on the server from the saved tea; null while nothing is saved. */
  preview: React.ReactNode;
  /** The label of the save button; "Guardar mi té" unless someone else's tea is being edited. */
  submitLabel?: string;
  /** The tea as saved, to prefill the form; none when the participant has not uploaded it yet. */
  tea?: null | TeaWithIngredientsAndStoryImages;
  /** Only for editTeaInfoAction, which saves the tea named by it. */
  teaId?: string;
}

/** Under the title of a participant's own tea while it has no day. */
export const NO_DAY_TEXT = "Aún no tienes día: el té se queda contigo cuando te lo den.";

const EDIT_TABS: DayTab[] = toDayTabs(true, "progress");

/** Where each line of "Cómo va tu día" takes the person. */
const PROGRESS_FIELDS: Record<TeaProgressKey, string> = {
  informate: "temperature",
  part1: "storyPart1",
  part2: "storyPart2",
  part3: "storyPart3",
  photos: "images",
  store: "storeName",
  teaName: "teaName",
  video: "youtubeURL",
};

function initImages(tea: null | TeaWithIngredientsAndStoryImages | undefined): Array<ImageStoryForm> {
  if (!tea?.story) {
    return [];
  }
  return tea.story.images.map((img, i) => ({ id: img.id, isNew: false, order: i, publicId: img.publicId }));
}

/** Where the label's line of "Cómo va tu día" takes the person: the first of name, type and ingredients still empty. */
function toMissingLabelField(draft: TeaDraft): string {
  if (draft.teaName.trim() === "") {
    return "teaName";
  }
  if (draft.teaType === "") {
    return "teaType";
  }
  return draft.ingredientIds.length === 0 ? "ingredientIds" : "teaName";
}

/** Whether the focus has fallen to the page, as it does when the focused element leaves the DOM. */
function isFocusLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/** A control that takes the focus for its field: a radio group's checked option rather than the group itself. */
function toFocusTarget(element: HTMLElement): HTMLElement {
  if (element.getAttribute("role") === "radiogroup") {
    return element.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ?? element;
  }
  // A fieldset of checkboxes, such as the allergens, cannot take the focus itself.
  if (element instanceof HTMLFieldSetElement) {
    return element.querySelector<HTMLElement>('[role="checkbox"], input:not([type="hidden"])') ?? element;
  }
  return element;
}

/** The copy in sight of a control the layout repeats in every phone tab. */
function toVisibleElement(selector: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(selector)].find((element) => element.getClientRects().length > 0) ?? null
  );
}

/** A refusal's toast, naming the phone tab to look in when its first error is in one not in sight. */
function toRefusalMessage(message: string, hiddenTab: DayTab | undefined): string {
  if (!hiddenTab) {
    return message;
  }
  return `Revisa la pestaña ${DAY_TAB_LABELS[hiddenTab]}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`;
}

/**
 * The tea form of a participation, for /my-tea, /invitado and the managers' editor, laid out as the day page it
 * writes. The action state lives here, above the fields, because the fields are mounted again whenever the saved
 * tea changes (so that the image list starts over from the rows the save left behind), and the response that brings
 * the new tea also brings the result to toast. The preview replaces the form while it shows: nothing can be unsaved
 * then, and the two sets of sections would repeat their ids.
 */
function TeaInfoForm({ action: saveAction, preview, ...props }: TeaInfoFormProps) {
  const [state, action, isPending] = useActionState(saveAction, initialTeaInfoActionResponse);
  const [isPreviewing, setIsPreviewing] = useState(false);
  /**
   * The response that was current when the preview opened. The preview opens only with nothing unsaved, so the fields
   * that come back from it start from the saved tea, not from that response's inputs and errors.
   */
  const [responseBeforePreview, setResponseBeforePreview] = useState<null | TeaInfoActionResponse>(null);
  const previewHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusAfterSwitch = useRef<(() => HTMLElement | null) | null>(null);
  /**
   * The save in flight, by the fields' key and the response when it started. The saved tea comes back with a new key,
   * so the fields mount again, during the save or right after it, and the new "Guardar" takes back the focus the old
   * one dropped. Cleared once the answer and that remount have both come, or when the save is refused.
   */
  const saveInFlight = useRef<null | { fieldsKey: string; response: TeaInfoActionResponse }>(null);
  const fieldsKey = props.tea?.updatedAt.toISOString() ?? "new";

  // A refusal is toasted by the fields, which know in which tab its first error is.
  useEffect(() => {
    if (state.message && state.success) {
      showActionToast(state);
    }
  }, [state]);

  useEffect(() => {
    const save = saveInFlight.current;
    if (!save) {
      return;
    }
    const isAnswered = state !== save.response;
    // A refused save keeps the fields, and the focus is left to the first invalid field.
    if (isAnswered && !state.success) {
      saveInFlight.current = null;
      return;
    }
    if (isFocusLost()) {
      toVisibleElement(SAVE_BUTTON_SELECTOR)?.focus({ preventScroll: true });
    }
    if (isAnswered && fieldsKey !== save.fieldsKey) {
      saveInFlight.current = null;
    }
  }, [fieldsKey, state]);

  useEffect(() => {
    const target = focusAfterSwitch.current;
    if (!target) {
      return;
    }
    focusAfterSwitch.current = null;
    window.scrollTo({ top: 0 });
    target()?.focus({ preventScroll: true });
  }, [isPreviewing]);

  const startSave = (formData: FormData) => {
    saveInFlight.current = { fieldsKey, response: state };
    action(formData);
  };

  const showPreview = () => {
    saveInFlight.current = null;
    focusAfterSwitch.current = () => previewHeadingRef.current;
    setResponseBeforePreview(state);
    setIsPreviewing(true);
  };
  const exitPreview = () => {
    focusAfterSwitch.current = () => toVisibleElement(PREVIEW_BUTTON_SELECTOR);
    setIsPreviewing(false);
  };

  // Above both modes, so that coming back from the preview finds the tab it left, where "Ver mi día" is.
  return (
    <DayTabsProvider defaultTab="informate" tabs={EDIT_TABS}>
      {isPreviewing && preview ? (
        <TeaPreviewContext.Provider value={{ exit: exitPreview, headingRef: previewHeadingRef }}>
          {preview}
        </TeaPreviewContext.Provider>
      ) : (
        <TeaInfoFormFields
          action={startSave}
          canPreview={Boolean(preview)}
          isPending={isPending}
          key={fieldsKey}
          onPreview={showPreview}
          state={state === responseBeforePreview ? initialTeaInfoActionResponse : state}
          {...props}
        />
      )}
    </DayTabsProvider>
  );
}

interface TeaInfoFormFieldsProps extends Omit<TeaInfoFormProps, "action" | "preview"> {
  action: (formData: FormData) => void;
  canPreview: boolean;
  isPending: boolean;
  onPreview: () => void;
  state: TeaInfoActionResponse;
}

function TeaInfoFormFields({
  action,
  cancelHref,
  canPreview,
  day,
  greeting,
  heading,
  ingredientCatalogue,
  isPending,
  noDayText,
  noDayTitle = "Tu Té",
  onPreview,
  state,
  submitLabel = "Guardar mi Té",
  tea,
  teaId,
}: TeaInfoFormFieldsProps) {
  const { inputs } = state;
  // After a failed save the inputs are what was sent: a field left empty there stays empty, whatever was saved.
  const defaults = toTeaFormDefaults(inputs, tea);
  const [images, setImages] = useState<Array<ImageStoryForm>>(() => initImages(tea));
  const [teaType, setTeaType] = useState<null | string>(inputs ? inputs.teaType || null : (tea?.teaType ?? null));
  const [ingredientIds, setIngredientIds] = useState<string[]>(() =>
    inputs ? inputs.ingredientIds : (tea?.ingredients.map((ingredient) => ingredient.id) ?? []),
  );
  const [allergens, setAllergens] = useState<string[]>(() => (inputs ? inputs.allergens : [...(tea?.allergens ?? [])]));
  // A tea whose allergens were never declared (null) leaves the box unticked, so its owner has to choose.
  const [noAllergens, setNoAllergens] = useState(() => (inputs ? inputs.noAllergens : tea?.noAllergens === true));
  const [hasTheine, setHasTheine] = useState(defaults.hasTheine);
  const [addMilk, setAddMilk] = useState(defaults.addMilk);
  const [canReinfuse, setCanReinfuse] = useState(defaults.canReinfuse);
  // Kept while re-infusion is off, so turning it back on brings the count back; only submitted while on.
  const [reinfuseNumber, setReinfuseNumber] = useState(String(defaults.reinfuseNumber));
  const [onlyMusic, setOnlyMusic] = useState(defaults.onlyMusic);
  /** The response whose image errors no longer apply, because the images have changed since it came. */
  const [imagesEditedAfter, setImagesEditedAfter] = useState<null | TeaInfoActionResponse>(null);
  const imageListRef = useRef<TeaListImageFormHandle>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { setActiveTab } = useDayTabs();
  const id = useId();

  const errors = state.errors?.properties ?? undefined;
  const imagesErrors = errors?.images;
  const serverImagesError =
    imagesEditedAfter === state
      ? ""
      : [...(imagesErrors?.errors ?? []), ...(imagesErrors?.items ?? []).flatMap((item) => item?.errors ?? [])]
          .filter((error, i, all) => all.indexOf(error) === i)
          .join(" ");
  const budgetError = toImagesBudgetError(images);
  const formError = state.errors?.errors.join(" ");

  const updateImages: typeof setImages = (update) => {
    setImagesEditedAfter(state);
    setImages(update);
  };

  const fieldId = (name: string) => `${id}-${name}`;
  const errorOf = (name: TeaFieldName) => errors?.[name]?.errors.join(", ") || undefined;
  const errorIdOf = (name: TeaFieldName) => `${fieldId(name)}-error`;
  const fields: TeaFieldHelpers = {
    errorIdOf,
    errorOf,
    fieldId,
    invalidProps: (name, describedBy) => {
      const error = errorOf(name);
      const ids = [describedBy, error ? errorIdOf(name) : undefined].filter(Boolean).join(" ");
      return { "aria-describedby": ids || undefined, "aria-invalid": error ? true : undefined };
    },
  };

  const values: TeaTextFields = {
    description: (inputs ? inputs.description : tea?.description) ?? "",
    infusionTime: String(defaults.infusionTime),
    moreIndications: defaults.moreIndications,
    storeName: defaults.storeName,
    storyPart1: defaults.storyPart1,
    storyPart2: defaults.storyPart2,
    storyPart3: defaults.storyPart3,
    teaName: defaults.teaName,
    temperature: String(defaults.temperature),
    urlStore: defaults.urlStore,
    youtubeURL: defaults.youtubeURL,
  };

  // The text fields stay uncontrolled, as React's reset after a save expects; their values are followed here. A new
  // response means the reset is about to show `values`, so they start over from there.
  const [textFields, setTextFields] = useState<TeaTextFields>(values);
  const [textFieldsResponse, setTextFieldsResponse] = useState(state);
  if (textFieldsResponse !== state) {
    setTextFieldsResponse(state);
    setTextFields(values);
  }

  const savedDraft = useMemo(() => toTeaDraft(tea ?? null), [tea]);
  const currentDraft: TeaDraft = {
    ...textFields,
    addMilk,
    allergens,
    canReinfuse,
    hasTheine,
    imageIds: images.map((image) => image.id),
    ingredientIds,
    noAllergens,
    onlyMusic,
    reinfuseNumber,
    teaType: teaType ?? "",
  };
  const progress = toTeaProgress(savedDraft, currentDraft);
  const statusOf = (key: TeaProgressKey) => progress.items.find((item) => item.key === key)?.status ?? "empty";
  const previewBlockedReason = !canPreview
    ? "Guarda tu té para poder verlo."
    : progress.isChanged
      ? "Guarda primero: la vista previa solo enseña lo guardado."
      : null;

  /** Shows the phone tab that holds the element, when another one is showing. */
  const revealTabOf = useCallback(
    (element: HTMLElement) => {
      const panel = element.closest<HTMLElement>("[data-day-tab]");
      const tab = panel?.dataset.dayTab as DayTab | undefined;
      if (panel && tab && panel.getClientRects().length === 0) {
        flushSync(() => setActiveTab(tab));
      }
    },
    [setActiveTab],
  );

  const bringIntoView = (element: HTMLElement) => {
    revealTabOf(element);
    const target = toFocusTarget(element);
    target.focus({ preventScroll: true });
    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: isReduced ? "auto" : "smooth", block: "center" });
  };

  const goToField = (key: TeaProgressKey) => {
    const name = key === "teaName" ? toMissingLabelField(currentDraft) : PROGRESS_FIELDS[key];
    const element = document.getElementById(fieldId(name));
    if (element) {
      bringIntoView(element);
    }
  };

  // The browser's own check of a required field cannot point at a field in a hidden tab: the first invalid field
  // shows its tab before the browser reports it. Invalid events do not bubble, so this listens in the capture phase.
  useEffect(() => {
    const form = formRef.current;
    if (!form) {
      return;
    }
    let isReported = false;
    const onInvalid = (event: Event) => {
      if (isReported || !(event.target instanceof HTMLElement)) {
        return;
      }
      isReported = true;
      setTimeout(() => {
        isReported = false;
      });
      revealTabOf(event.target);
    };
    form.addEventListener("invalid", onInvalid, true);
    return () => {
      form.removeEventListener("invalid", onInvalid, true);
    };
  }, [revealTabOf]);

  // After a failed save, a first error in a hidden tab is brought into view, and the toast names that tab; one already
  // in sight is left to the toast.
  useEffect(() => {
    if (!state.message || state.success) {
      return;
    }
    const firstInvalid = state.errors
      ? formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
      : undefined;
    const panel = firstInvalid?.closest<HTMLElement>("[data-day-tab]");
    const isHidden = panel !== null && panel !== undefined && panel.getClientRects().length === 0;
    showActionToast({
      message: toRefusalMessage(state.message, isHidden ? (panel.dataset.dayTab as DayTab) : undefined),
      success: false,
    });
    if (firstInvalid && isHidden) {
      // Out of the effect: React would hold back the tab change until after it, and the focus would find it hidden.
      requestAnimationFrame(() => bringIntoView(firstInvalid));
    }
    // Only for a new response: the fields' own changes must not pull the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const followTextField = (event: React.FormEvent<HTMLFormElement>) => {
    const target = event.target;
    if (
      (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) &&
      isTeaTextFieldName(target.name)
    ) {
      const { name, value } = target;
      setTextFields((previous) => ({ ...previous, [name]: value }));
    }
  };

  // Stopped before the action starts: React resets the form when an action runs, which would wipe what was typed.
  const blockSubmitWhileSavingOrImagesTooLarge = (event: React.FormEvent<HTMLFormElement>) => {
    // Enter in a field submits through requestSubmit, which the pending button's aria-disabled cannot stop.
    if (isPending) {
      event.preventDefault();
      return;
    }
    if (budgetError) {
      event.preventDefault();
      imageListRef.current?.focusLastNewImage();
    }
  };

  const onSubmit = (formData: FormData) => {
    images.forEach((img) => {
      if (img.isNew) {
        formData.append("images", img.file);
        formData.append("images_order", img.order.toString());
      } else {
        formData.append("kept_images", img.id);
        formData.append("kept_images_order", img.order.toString());
      }
    });
    if (teaId) {
      formData.append("tea_id", teaId);
    }
    action(formData);
  };

  const formActions = (
    <TeaFormActions
      budgetMessage={
        budgetError
          ? `No se puede guardar hasta que las fotos nuevas pesen ${toMegabytesLabel(MAX_NEW_IMAGES_BYTES)} MB o menos.`
          : null
      }
      cancelHref={cancelHref}
      formError={formError}
      isPending={isPending}
      onPreview={onPreview}
      previewBlockedReason={previewBlockedReason}
      submitLabel={submitLabel}
    />
  );

  return (
    <Form action={onSubmit} onChange={followTextField} onSubmit={blockSubmitWhileSavingOrImagesTooLarge} ref={formRef}>
      <DayLayout
        isBandStacked
        label={
          <TeaLabelFields
            descriptionLength={textFields.description.length}
            fields={fields}
            ingredientCatalogue={ingredientCatalogue}
            ingredientIds={ingredientIds}
            onIngredientIdsChange={setIngredientIds}
            onTeaTypeChange={setTeaType}
            teaType={teaType}
            values={values}
          />
        }
        sections={{
          actions: formActions,

          informate: (
            <InformaTeFields
              addMilk={addMilk}
              allergens={allergens}
              canReinfuse={canReinfuse}
              fields={fields}
              hasTheine={hasTheine}
              noAllergens={noAllergens}
              onAddMilkChange={setAddMilk}
              onAllergensChange={setAllergens}
              onCanReinfuseChange={setCanReinfuse}
              onHasTheineChange={setHasTheine}
              onNoAllergensChange={setNoAllergens}
              onReinfuseNumberChange={setReinfuseNumber}
              reinfuseNumber={reinfuseNumber}
              values={values}
            />
          ),
          isInformateSticky: false,
          isSideFirstAtLg: true,
          side: <TeaProgressCard actions={formActions} onGoTo={goToField} progress={progress} />,
          sideTab: "progress",
          story: (
            <StoryFields
              fields={fields}
              imageError={serverImagesError}
              imageListRef={imageListRef}
              images={images}
              onlyMusic={onlyMusic}
              onOnlyMusicChange={setOnlyMusic}
              partStatuses={{
                storyPart1: statusOf("part1"),
                storyPart2: statusOf("part2"),
                storyPart3: statusOf("part3"),
              }}
              setImages={updateImages}
              values={values}
            />
          ),
        }}
        titleStart={
          <div className="flex flex-col gap-2">
            {greeting && <p className="text-base font-semibold">{greeting}</p>}
            {heading && (
              <p className="text-sm font-semibold">
                <BrandText>{heading}</BrandText>
              </p>
            )}
            {day ? (
              <DayTitle
                className="flex-wrap gap-y-1"
                date={toDayDateLabel(day.year, day.dayNumber)}
                title={`Día ${day.dayNumber}`}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <DayTitle title={noDayTitle} />
                {noDayText && (
                  <p className="max-w-xs text-base leading-tight font-semibold">
                    <BrandText>{noDayText}</BrandText>
                  </p>
                )}
              </div>
            )}
          </div>
        }
      />
    </Form>
  );
}
export default TeaInfoForm;
