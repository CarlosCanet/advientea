"use client";
import Form from "next/form";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { BsCupHotFill } from "react-icons/bs";
import { FaClock, FaStore } from "react-icons/fa";
import { FaMusic, FaRepeat, FaTemperatureFull } from "react-icons/fa6";
import { MdComputer, MdMore } from "react-icons/md";
import { SiUndertale } from "react-icons/si";

import type { Prisma } from "@/generated/prisma/client";

import { showActionToast } from "@/lib/action-toast";
import { toTeaFormDefaults } from "@/lib/tea-form-defaults";
import { isOverNewImagesBudget } from "@/lib/tea-image-limits";
import { ImageStoryForm, initialTeaInfoActionResponse, TeaInfoActionResponse } from "@/lib/types";

import TeaListImageForm from "./ui/TeaListImageForm";

type TeaWithStoryImages = Prisma.TeaGetPayload<{ include: { story: { include: { images: true } } } }>;

interface TeaInfoContentProps {
  /** A line above the day, such as the guest's greeting. */
  greeting?: string;
  heading: string;
  subheading?: string;
  /** The tea as saved, to prefill the form; none when the participant has not uploaded it yet. */
  tea?: null | TeaWithStoryImages;
}

interface EditableTeaInfoFormProps extends TeaInfoContentProps {
  action: (prevState: null | TeaInfoActionResponse, formData: FormData) => Promise<TeaInfoActionResponse>;
  readOnly?: false;
  /** Only for editTeaInfoAction, which saves the tea named by it. */
  teaId?: string;
}

/** The saved tea shown with every field locked and no way to submit, for a participant whose day is played. */
interface ReadOnlyTeaInfoFormProps extends TeaInfoContentProps {
  readOnly: true;
}

type TeaInfoFormProps = EditableTeaInfoFormProps | ReadOnlyTeaInfoFormProps;

function initImages(tea: null | TeaWithStoryImages | undefined): Array<ImageStoryForm> {
  if (!tea?.story) {
    return [];
  }
  return tea.story.images.map((img, i) => ({ id: img.id, isNew: false, order: i, publicId: img.publicId }));
}

interface TeaInfoFormFieldsProps extends TeaInfoContentProps {
  /** How the fields are saved; none when the tea is read-only, so nothing is bound to an action. */
  save?: {
    action: (formData: FormData) => void;
    isPending: boolean;
    state: TeaInfoActionResponse;
    teaId?: string;
  };
}

/** A participation's tea, editable or, once it can no longer change, read-only and bound to no action. */
function TeaInfoForm(props: TeaInfoFormProps) {
  if (props.readOnly) {
    return (
      <TeaInfoFormFields
        greeting={props.greeting}
        heading={props.heading}
        subheading={props.subheading}
        tea={props.tea}
      />
    );
  }
  return <EditableTeaInfoForm {...props} />;
}

/**
 * The tea form of a participation, for /my-tea and the managers' editor. The action state lives here, above
 * the fields, because the fields are mounted again whenever the saved tea changes (so that the image list
 * starts over from the rows the save left behind), and the response that brings the new tea also brings the
 * result to toast.
 */
function EditableTeaInfoForm({
  action: saveAction,
  greeting,
  heading,
  subheading,
  tea,
  teaId,
}: EditableTeaInfoFormProps) {
  const [state, action, isPending] = useActionState(saveAction, initialTeaInfoActionResponse);
  useEffect(() => {
    if (state.message) {
      showActionToast(state);
    }
  }, [state]);
  return (
    <TeaInfoFormFields
      greeting={greeting}
      heading={heading}
      key={tea?.updatedAt.toISOString() ?? "new"}
      save={{ action, isPending, state, teaId }}
      subheading={subheading}
      tea={tea}
    />
  );
}

interface TeaCardBodyProps {
  action?: (formData: FormData) => void;
  children: React.ReactNode;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

/** The card's body: a form bound to the save, or a plain block when there is no save to bind it to. */
function TeaCardBody({ action, children, onSubmit }: TeaCardBodyProps) {
  if (!action) {
    return <div className="card-body">{children}</div>;
  }
  return (
    <Form action={action} className="card-body" onSubmit={onSubmit}>
      {children}
    </Form>
  );
}

function TeaInfoFormFields({ greeting, heading, save, subheading, tea }: TeaInfoFormFieldsProps) {
  const readOnly = !save;
  // Read-only, an empty field must not invite filling it in, but the hint still names it for screen readers.
  const toFieldHint = (text: string) => (readOnly ? { "aria-label": text } : { placeholder: text });
  const [images, setImages] = useState<Array<ImageStoryForm>>(() => initImages(tea));
  const [imageSizeError, setImageSizeError] = useState<string>("");
  const router = useRouter();

  useEffect(() => {
    return () => {
      images.forEach((img) => {
        if (img.isNew) {
          URL.revokeObjectURL(img.previewURL);
        }
      });
    };
  }, [images]);
  const errors = save?.state.errors?.properties ?? undefined;
  const imagesError = imageSizeError || save?.state.errors?.properties?.images?.errors.join(" ");
  const defaults = toTeaFormDefaults(save?.state.inputs, tea);

  // The size check runs on the submit event, not in the action: React resets a form once its function action
  // starts, so an action that refused the images would wipe everything typed. Cancelling the event keeps the action
  // from starting at all.
  const onSubmitEvent = (event: React.FormEvent<HTMLFormElement>) => {
    if (isOverNewImagesBudget(images)) {
      event.preventDefault();
      setImageSizeError("El tamaño total de las imágenes es superior al permitido");
      return;
    }
    setImageSizeError("");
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
    if (save?.teaId) {
      formData.append("tea_id", save.teaId);
    }
    save?.action(formData);
  };

  return (
    <div className="card w-full mx-10 bg-base-100 shadow-xl mt-10 mb-10 before:content-[''] before:absolute before:inset-0 before:bg-[url('/BackgroundSemiCircleLeaves.svg')] before:bg-no-repeat before:opacity-10 before:pointer-events-none">
      <TeaCardBody action={save ? onSubmit : undefined} onSubmit={onSubmitEvent}>
        <h2 className="card-title">{heading}</h2>
        {greeting && <p>{greeting}</p>}
        {subheading && <p className="text-sm">{subheading}</p>}
        <div className="items-center mt-2">
          <div className="divider divider-neutral">Info del té</div>

          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <BsCupHotFill />
            <input
              className="grow"
              defaultValue={defaults.teaName}
              name="teaName"
              readOnly={readOnly}
              {...toFieldHint("Nombre del té")}
              required
              type="text"
            />
          </label>
          {errors?.teaName && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.teaName.errors.join(", ")}</p>
          )}
          <div className="flex gap-2">
            <label className="input input-bordered flex items-center gap-2 w-full">
              <FaTemperatureFull />
              <input
                className="grow"
                defaultValue={defaults.temperature}
                max={150}
                min={30}
                name="temperature"
                readOnly={readOnly}
                {...toFieldHint("Temperatura")}
                required
                type="number"
              />
            </label>
            {errors?.temperature && (
              <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.temperature.errors.join(", ")}</p>
            )}
            <label className="input input-bordered flex items-center gap-2 w-full">
              <FaClock />
              <input
                className="grow"
                defaultValue={defaults.infusionTime}
                max={30}
                min={1}
                name="infusionTime"
                readOnly={readOnly}
                {...toFieldHint("Tiempo de infusión")}
                required
                type="number"
              />
            </label>
            {errors?.infusionTime && (
              <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.infusionTime.errors.join(", ")}</p>
            )}
          </div>
          <div className="flex gap-2 my-2 py-2">
            <label className="label flex justify-center items-center mx-2 w-full">
              ¿Tiene teína?
              <input
                className="checkbox"
                defaultChecked={defaults.hasTheine}
                disabled={readOnly}
                name="hasTheine"
                type="checkbox"
              />
            </label>
            {errors?.hasTheine && (
              <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.hasTheine.errors.join(", ")}</p>
            )}
            <label className="label flex justify-center items-center mx-2 w-full">
              ¿Con leche?
              <input
                className="checkbox"
                defaultChecked={defaults.addMilk}
                disabled={readOnly}
                name="addMilk"
                type="checkbox"
              />
            </label>
            {errors?.addMilk && (
              <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.addMilk.errors.join(", ")}</p>
            )}
          </div>
          <div className="flex gap-2 my-2">
            <label className="label flex justify-center items-center mx-2 w-full">
              ¿Reinfusiona?
              <input
                className="checkbox"
                defaultChecked={defaults.canReinfuse}
                disabled={readOnly}
                name="canReinfuse"
                type="checkbox"
              />
            </label>
            <label className="input input-bordered flex items-center gap-2 w-full">
              <FaRepeat />
              <input
                className="grow"
                defaultValue={defaults.reinfuseNumber}
                min={0}
                name="reinfuseNumber"
                readOnly={readOnly}
                {...toFieldHint("¿Cuántas veces?")}
                type="number"
              />
            </label>
          </div>
          {errors?.canReinfuse && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.canReinfuse.errors.join(", ")}</p>
          )}
          {errors?.reinfuseNumber && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.reinfuseNumber.errors.join(", ")}</p>
          )}

          <div className="divider">Opcional</div>

          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <MdMore />
            <input
              className="grow"
              defaultValue={defaults.moreIndications}
              name="moreIndications"
              readOnly={readOnly}
              {...toFieldHint("Más indicaciones")}
              type="text"
            />
          </label>
          {errors?.moreIndications && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.moreIndications.errors.join(", ")}</p>
          )}
          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <FaStore />
            <input
              className="grow"
              defaultValue={defaults.storeName}
              name="storeName"
              readOnly={readOnly}
              {...toFieldHint("Nombre de la tienda")}
              type="text"
            />
          </label>
          {errors?.storeName && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.storeName.errors.join(", ")}</p>
          )}
          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <MdComputer />
            <input
              className="grow"
              defaultValue={defaults.urlStore}
              name="urlStore"
              readOnly={readOnly}
              {...toFieldHint("Web de la tienda")}
              type="text"
            />
          </label>
          {errors?.urlStore && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{errors.urlStore.errors.join(", ")}</p>
          )}
        </div>

        <div className="divider divider-neutral">Ambientación</div>

        {!readOnly && (
          <label className="label justify-center text-center">
            No tienes que rellenar toda la ambientación, <br />
            sólo lo que te interese o hayas podido
          </label>
        )}
        <fieldset className="fieldset">
          <legend className="fieldset-legend">
            <SiUndertale /> Historia
          </legend>
          <label className="label">Parte 1 (07:00 h)</label>
          <textarea
            className="textarea w-full"
            defaultValue={defaults.storyPart1}
            name="storyPart1"
            readOnly={readOnly}
            {...toFieldHint("Historia: parte 1")}
          />
          <label className="label">Parte 2 (13:00 h)</label>
          <textarea
            className="textarea w-full"
            defaultValue={defaults.storyPart2}
            name="storyPart2"
            readOnly={readOnly}
            {...toFieldHint("Historia: parte 2")}
          />
          <label className="label">Parte 3 (18:00 h)</label>
          <textarea
            className="textarea w-full"
            defaultValue={defaults.storyPart3}
            name="storyPart3"
            readOnly={readOnly}
            {...toFieldHint("Historia: parte 3")}
          />
        </fieldset>
        <fieldset className="fieldset">
          <legend className="fieldset-legend">
            <FaMusic /> Vídeo o música (07:00 h)
          </legend>
          <div className="flex gap-2 items-center">
            <label className="input input-bordered flex items-center gap-2 w-full">
              <input
                className="grow"
                defaultValue={defaults.youtubeURL}
                name="youtubeURL"
                readOnly={readOnly}
                {...toFieldHint("Enlace de youtube a video o música")}
                type="text"
              />
            </label>
            <label className="label flex justify-center items-center">
              ¿Sólo música?
              <input
                className="checkbox"
                defaultChecked={defaults.onlyMusic}
                disabled={readOnly}
                name="onlyMusic"
                type="checkbox"
              />
            </label>
          </div>
          {errors?.youtubeURL && (
            <p className="text-xs text-error font-bold mt-2 mb-2">{errors.youtubeURL.errors.join(", ")}</p>
          )}
          {errors?.onlyMusic && (
            <p className="text-xs text-error font-bold mt-2 mb-2">{errors.onlyMusic.errors.join(", ")}</p>
          )}
        </fieldset>
        <TeaListImageForm images={images} readOnly={readOnly} setImages={setImages} />
        {imagesError && (
          <p className="text-xs text-error font-bold self-center -mt-2 mb-2" role="alert">
            {imagesError}
          </p>
        )}

        {save && (
          <div className="card-actions justify-center mt-4 gap-2">
            <button className="btn btn-error" onClick={() => router.back()} type="button">
              Cancelar
            </button>
            <button className="btn btn-primary" disabled={save.isPending} type="submit">
              {save.isPending ? <span className="loading loading-spinner"></span> : tea ? "EdiTélo" : "Añadirlo"}
            </button>
          </div>
        )}
      </TeaCardBody>
    </div>
  );
}
export default TeaInfoForm;
