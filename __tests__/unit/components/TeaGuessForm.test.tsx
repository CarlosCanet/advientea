import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import TeaGuessForm from "@/components/TeaGuessForm";
import { IngredientCategory, TeaType } from "@/generated/prisma/enums";
import { showActionToast } from "@/lib/action-toast";
import { SelectOption, TeaGuessActionResponse } from "@/lib/types";

vi.mock("@/app/actions/teaGuessActions", () => ({ submitTeaGuess: vi.fn() }));
vi.mock("@/lib/action-toast", () => ({ showActionToast: vi.fn() }));
// next/form expects the App Router context; a plain form keeps React's own action handling.
vi.mock("next/form", () => ({
  default: (props: ComponentProps<"form">) => <form {...props} />,
}));

/** The props as specified, kept here so the test does not lean on the component's own types. */
interface TeaGuessFormProps {
  canUserGuessPerson: boolean;
  canUserGuessTea: boolean;
  dayId: string;
  /** Whether the day's tea lists ingredients; without them the ingredients field is not shown. */
  hasIngredients: boolean;
  ingredientCatalogue: Array<{ category: IngredientCategory; id: string; name: string }>;
  /** The participations that may be the author, the viewer's own excluded. */
  participants: Array<{ id: string; name: string }>;
  previousGuess?: null | {
    ingredientIds?: string[];
    participationId?: string;
    personName?: string;
    teaName?: string;
    teaType?: TeaType;
  };
  teaTypeOptions: SelectOption[];
}

const DAY_ID = "day-7";
const PARTICIPANTS: Array<{ id: string; name: string }> = [
  { id: "participation-1", name: "Ana" },
  { id: "participation-2", name: "Bruno" },
];
const TEA_TYPES: SelectOption[] = [
  { id: "GREEN", name: "Verde" },
  { id: "BLACK", name: "Negro" },
];
const SUCCESS: TeaGuessActionResponse = { message: "Respuesta guardada", success: true };
const FAILURE: TeaGuessActionResponse = {
  errors: { errors: [], properties: { teaName: { errors: ["Escribe un nombre"] } } },
  message: "Hay errores en el formulario",
  success: false,
};

const ROOT_ERROR = "Debes intentar adivinar al menos una opción";
/** The refusal of an empty guess as the schema's error tree gives it: the message sits under `properties.root`. */
const ROOT_FAILURE: TeaGuessActionResponse = {
  errors: { errors: [], properties: { root: { errors: [ROOT_ERROR] } } },
  message: "Hay errores en el formulario",
  success: false,
};

function renderForm(overrides: Partial<TeaGuessFormProps> = {}) {
  const props: TeaGuessFormProps = {
    canUserGuessPerson: true,
    canUserGuessTea: true,
    dayId: DAY_ID,
    hasIngredients: false,
    ingredientCatalogue: [],
    participants: PARTICIPANTS,
    teaTypeOptions: TEA_TYPES,
    ...overrides,
  };
  render(<TeaGuessForm {...props} />);
}

const personSelect = () => screen.getByRole("combobox", { name: "Persona proponenTé" });
const teaNameInput = () => screen.getByRole("textbox", { name: "Nombre del té" });
const teaTypeSelect = () => screen.getByRole("combobox", { name: "Tipo de té" });
const submitButton = () => screen.getByRole("button", { name: "AdivinaTé" });

async function choose(user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement, optionName: string) {
  await user.click(trigger);
  await user.click(await screen.findByRole("option", { name: optionName }));
  await waitFor(() => {
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
}

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await choose(user, personSelect(), "Bruno");
  await user.type(teaNameInput(), "Sencha Kyoto");
  await choose(user, teaTypeSelect(), "Verde");
  await user.click(submitButton());
}

/** The FormData the action received, after the bound dayId and the previous state. */
function submittedFormData(call = 0) {
  const [dayId, , formData] = vi.mocked(submitTeaGuess).mock.calls[call];
  return { dayId, formData: formData as FormData };
}

/** The text of every element the control's `aria-describedby` points to. */
function describedByText(control: HTMLElement) {
  const ids = (control.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
  return ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
}

/** The elements with that role whose text includes the message. */
function withRoleAndText(role: "alert" | "status", message: string) {
  return screen.queryAllByRole(role).filter((element) => element.textContent?.includes(message));
}

const alertsWith = (message: string) => withRoleAndText("alert", message);
const statusesWith = (message: string) => withRoleAndText("status", message);

async function findWithRoleAndText(role: "alert" | "status", message: string) {
  let found: HTMLElement | undefined;
  await waitFor(() => {
    found = withRoleAndText(role, message)[0];
    expect(found).toBeDefined();
  });
  return found!;
}

const findAlertWith = (message: string) => findWithRoleAndText("alert", message);
const findStatusWith = (message: string) => findWithRoleAndText("status", message);

/** Whether the element, one of its ancestors or one of its descendants carries the class. */
function hasClassAround(element: HTMLElement, className: string) {
  return element.closest(`.${className}`) !== null || element.querySelector(`.${className}`) !== null;
}

beforeEach(() => {
  vi.mocked(submitTeaGuess).mockReset().mockResolvedValue(SUCCESS);
  vi.mocked(showActionToast).mockReset();
});

describe("TeaGuessForm", () => {
  it("shows the person select, the tea name, the tea type and the submit button when both guesses are allowed", () => {
    renderForm();

    expect(personSelect()).toBeInTheDocument();
    expect(teaNameInput()).toBeInTheDocument();
    expect(teaTypeSelect()).toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();
  });

  it("hides the person select when the user cannot guess the person", () => {
    renderForm({ canUserGuessPerson: false });

    expect(screen.queryByRole("combobox", { name: "Persona proponenTé" })).not.toBeInTheDocument();
    expect(teaNameInput()).toBeInTheDocument();
    expect(teaTypeSelect()).toBeInTheDocument();
  });

  it("hides the tea name and the tea type when the user cannot guess the tea", () => {
    renderForm({ canUserGuessTea: false });

    expect(screen.queryByRole("textbox", { name: "Nombre del té" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Tipo de Té" })).not.toBeInTheDocument();
    expect(personSelect()).toBeInTheDocument();
  });

  it("submits the chosen author's participation id, the typed tea name and the chosen type's id for the day", async () => {
    const user = userEvent.setup();
    renderForm();

    await fillAndSubmit(user);

    await waitFor(() => {
      expect(submitTeaGuess).toHaveBeenCalledTimes(1);
    });
    const { dayId, formData } = submittedFormData();
    expect(dayId).toBe(DAY_ID);
    expect(formData).toBeInstanceOf(FormData);
    expect(formData.get("participationId")).toBe("participation-2");
    expect(formData.has("personName")).toBe(false);
    expect(formData.get("teaName")).toBe("Sencha Kyoto");
    expect(formData.get("teaType")).toBe("GREEN");
  });

  it("shows the field error next to the tea name and marks it invalid when the action rejects the form", async () => {
    const user = userEvent.setup();
    vi.mocked(submitTeaGuess).mockResolvedValue(FAILURE);
    renderForm();

    await fillAndSubmit(user);

    expect(await screen.findByText("Escribe un nombre")).toBeVisible();
    expect(teaNameInput()).toHaveAttribute("aria-invalid", "true");
    expect(describedByText(teaNameInput())).toContain("Escribe un nombre");
  });

  it("shows every field error, marks each control invalid and describes it with its message", async () => {
    const user = userEvent.setup();
    const fieldsFailure: TeaGuessActionResponse = {
      errors: {
        errors: [],
        properties: {
          participationId: { errors: ["Elige una persona"] },
          teaName: { errors: ["Escribe un nombre"] },
          teaType: { errors: ["Elige un tipo"] },
        },
      },
      message: "Hay errores en el formulario",
      success: false,
    };
    vi.mocked(submitTeaGuess).mockResolvedValue(fieldsFailure);
    renderForm();

    await fillAndSubmit(user);

    for (const [control, message] of [
      [personSelect(), "Elige una persona"],
      [teaNameInput(), "Escribe un nombre"],
      [teaTypeSelect(), "Elige un tipo"],
    ] as const) {
      expect(await screen.findByText(message)).toBeVisible();
      expect(control).toHaveAttribute("aria-invalid", "true");
      expect(describedByText(control)).toContain(message);
    }
  });

  it("keeps the chosen values after an error and submits them again", async () => {
    const user = userEvent.setup();
    vi.mocked(submitTeaGuess).mockResolvedValue(FAILURE);
    renderForm();

    await fillAndSubmit(user);
    await findAlertWith(FAILURE.message);

    expect(personSelect()).toHaveTextContent("Bruno");
    expect(teaNameInput()).toHaveValue("Sencha Kyoto");
    expect(teaTypeSelect()).toHaveTextContent("Verde");

    await user.click(submitButton());
    await waitFor(() => {
      expect(submitTeaGuess).toHaveBeenCalledTimes(2);
    });
    const { dayId, formData } = submittedFormData(1);
    expect(dayId).toBe(DAY_ID);
    expect(formData.get("participationId")).toBe("participation-2");
    expect(formData.has("personName")).toBe(false);
    expect(formData.get("teaName")).toBe("Sencha Kyoto");
    expect(formData.get("teaType")).toBe("GREEN");
  });

  describe("the response message", () => {
    it("never shows a toast: not on first render, not on a success, not on a refusal", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess)
        .mockResolvedValueOnce({ ...FAILURE })
        .mockResolvedValueOnce({ ...SUCCESS });
      renderForm();

      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(showActionToast).not.toHaveBeenCalled();

      await fillAndSubmit(user);
      await findAlertWith(FAILURE.message);
      await user.click(submitButton());
      await findStatusWith(SUCCESS.message);

      expect(showActionToast).not.toHaveBeenCalled();
    });

    it("shows nothing before the first response", () => {
      renderForm();

      expect(alertsWith(FAILURE.message)).toHaveLength(0);
      expect(statusesWith(SUCCESS.message)).toHaveLength(0);
    });

    it("shows the saved message inline as a status, not as an error", async () => {
      const user = userEvent.setup();
      renderForm();

      await fillAndSubmit(user);

      const status = await findStatusWith("Respuesta guardada");
      expect(status).toBeVisible();
      expect(hasClassAround(status, "text-destructive")).toBe(false);
      expect(alertsWith("Respuesta guardada")).toHaveLength(0);
    });

    it("shows the refusal message inline as an alert styled as an error", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess).mockResolvedValue(FAILURE);
      renderForm();

      await fillAndSubmit(user);

      const alert = await findAlertWith("Hay errores en el formulario");
      expect(alert).toBeVisible();
      expect(hasClassAround(alert, "text-destructive")).toBe(true);
      expect(statusesWith("Hay errores en el formulario")).toHaveLength(0);
    });

    it("shows a refusal without form errors, such as an unchanged guess, inline as an alert", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess).mockResolvedValue({ message: "No has cambiado nada.", success: false });
      renderForm();

      await fillAndSubmit(user);

      const alert = await findAlertWith("No has cambiado nada.");
      expect(hasClassAround(alert, "text-destructive")).toBe(true);
    });

    it("shows the form-level errors inline with the refusal message", async () => {
      const user = userEvent.setup();
      const generalFailure: TeaGuessActionResponse = {
        errors: { errors: ["Algún ingrediente no está en el catálogo."] },
        message: "Hay errores en el formulario",
        success: false,
      };
      vi.mocked(submitTeaGuess).mockResolvedValue(generalFailure);
      renderForm();

      await fillAndSubmit(user);

      expect(await findAlertWith("Hay errores en el formulario")).toBeVisible();
      const alert = await findAlertWith("Algún ingrediente no está en el catálogo.");
      expect(alert).toBeVisible();
      expect(hasClassAround(alert, "text-destructive")).toBe(true);
    });

    it("shows the root-level error the schema puts under properties.root inline with the refusal message", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess).mockResolvedValue(ROOT_FAILURE);
      renderForm();

      await fillAndSubmit(user);

      expect(await findAlertWith("Hay errores en el formulario")).toBeVisible();
      const alert = await findAlertWith("Debes intentar adivinar al menos una opción");
      expect(alert).toBeVisible();
      expect(hasClassAround(alert, "text-destructive")).toBe(true);
    });

    it("clears the saved message as soon as a field changes, and shows it again with the next response", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess).mockImplementation(async () => ({ ...SUCCESS }));
      renderForm();

      await fillAndSubmit(user);
      await findStatusWith(SUCCESS.message);

      await user.type(teaNameInput(), "!");
      await waitFor(() => {
        expect(statusesWith(SUCCESS.message)).toHaveLength(0);
      });

      await user.click(submitButton());
      expect(await findStatusWith(SUCCESS.message)).toBeVisible();
    });

    it("clears the refusal message and the form-level errors when a select changes, and shows them again with the next response", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess).mockImplementation(async () => ({ ...ROOT_FAILURE }));
      renderForm();

      await fillAndSubmit(user);
      await findAlertWith(ROOT_FAILURE.message);
      await findAlertWith(ROOT_ERROR);

      await choose(user, personSelect(), "Ana");
      await waitFor(() => {
        expect(alertsWith(ROOT_FAILURE.message)).toHaveLength(0);
      });
      expect(alertsWith(ROOT_ERROR)).toHaveLength(0);

      await user.click(submitButton());
      expect(await findAlertWith(ROOT_FAILURE.message)).toBeVisible();
      expect(await findAlertWith(ROOT_ERROR)).toBeVisible();
    });

    it("replaces a refusal message with the saved message on the next response", async () => {
      const user = userEvent.setup();
      vi.mocked(submitTeaGuess)
        .mockResolvedValueOnce({ ...FAILURE })
        .mockResolvedValueOnce({ ...SUCCESS });
      renderForm();

      await fillAndSubmit(user);
      await findAlertWith(FAILURE.message);
      await user.click(submitButton());

      await findStatusWith(SUCCESS.message);
      expect(alertsWith(FAILURE.message)).toHaveLength(0);
    });
  });

  it("does not submit the form when arrow keys are pressed on the focused, closed person select", async () => {
    const user = userEvent.setup();
    renderForm();

    personSelect().focus();
    expect(personSelect()).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowUp}{ArrowLeft}{ArrowRight}");

    // Give any stray submission the chance to reach the action before asserting.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(submitTeaGuess).not.toHaveBeenCalled();
  });

  describe("the author of a previous guess", () => {
    it("shows the previous author when they are still among the participants", () => {
      renderForm({ previousGuess: { participationId: "participation-2", teaName: "Sencha" } });

      expect(personSelect()).toHaveTextContent("Bruno");
    });

    it("shows no author, never the first option, when the previous one is no longer a participant", () => {
      renderForm({ previousGuess: { participationId: "participation-gone", teaName: "Sencha" } });

      expect(personSelect()).not.toHaveTextContent("Ana");
      expect(personSelect()).not.toHaveTextContent("Bruno");
    });

    it("submits an empty author when the previous one is gone and the select is left untouched", async () => {
      const user = userEvent.setup();
      renderForm({ previousGuess: { participationId: "participation-gone", teaName: "Sencha" } });

      await user.clear(teaNameInput());
      await user.type(teaNameInput(), "Sencha Kyoto");
      await user.click(submitButton());

      await waitFor(() => {
        expect(submitTeaGuess).toHaveBeenCalledTimes(1);
      });
      expect(submittedFormData().formData.get("participationId") ?? "").toBe("");
    });
  });

  describe("the ingredients field", () => {
    const CATALOGUE = [
      { category: IngredientCategory.SPICE, id: "ing-cinnamon", name: "Canela" },
      { category: IngredientCategory.HERB, id: "ing-mint", name: "Hierbabuena" },
    ];

    it("is shown when the day's tea lists ingredients", () => {
      renderForm({ hasIngredients: true, ingredientCatalogue: CATALOGUE });

      expect(screen.getAllByText(/ingredientes/i).length).toBeGreaterThan(0);
    });

    it("is not shown when the day's tea lists none, even with a catalogue", () => {
      renderForm({ hasIngredients: false, ingredientCatalogue: CATALOGUE });

      expect(screen.queryByText(/ingredientes/i)).not.toBeInTheDocument();
      expect(screen.queryByText("Canela")).not.toBeInTheDocument();
    });
  });
});
