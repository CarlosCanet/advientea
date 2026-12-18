import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ComponentProps, ComponentType } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as storyPartsFormModule from "@/components/tea-form/StoryPartsForm";
import { showActionToast } from "@/lib/action-toast";
import { ActionResponse } from "@/lib/types";

vi.mock("@/lib/action-toast", () => ({ showActionToast: vi.fn() }));
// next/form expects the App Router context; a plain form keeps React's own action handling.
vi.mock("next/form", () => ({
  default: (props: ComponentProps<"form">) => <form {...props} />,
}));

/** The props as specified, kept here so the test does not lean on the component's own types. */
interface StoryPartsFormProps {
  action: (prevState: ActionResponse | null, formData: FormData) => Promise<ActionResponse>;
  openParts: Array<2 | 3>;
  values: { storyPart2: string; storyPart3: string };
}

// Whether the component is the default export or a named one is not part of the specification.
const exported = storyPartsFormModule as unknown as Record<string, ComponentType<StoryPartsFormProps> | undefined>;
const StoryPartsForm = (exported.default ?? exported.StoryPartsForm)!;

const SAVE = "Guardar relato";
const SAVED: ActionResponse = { message: "Relato guardado.", success: true };
const REFUSED: ActionResponse = {
  message: "La parte 2 del relato ya se ha publicado y ya no se puede cambiar.",
  success: false,
};
const VALUES = { storyPart2: "Tienes pistas en el nombre", storyPart3: "Cuanto más avanzas, más te pierdes" };

const action = vi.fn<StoryPartsFormProps["action"]>();

function renderForm(props: Partial<StoryPartsFormProps> = {}) {
  render(<StoryPartsForm action={action} openParts={[2, 3]} values={VALUES} {...props} />);
}

const part = (n: 2 | 3) => screen.getByLabelText(new RegExp(`Parte ${n}`)) as HTMLTextAreaElement;
const saveButton = () => screen.getByRole("button", { name: SAVE });

/** The FormData of the n-th submission: the last argument the action received. */
function submitted(call = 0) {
  const args = action.mock.calls[call];
  const formData = args.at(-1);
  expect(formData).toBeInstanceOf(FormData);
  return formData as FormData;
}

/** A promise the test settles by hand, to look at the form while the action is still running. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

beforeEach(() => {
  action.mockReset().mockResolvedValue(SAVED);
  vi.mocked(showActionToast).mockReset();
});

describe("StoryPartsForm", () => {
  describe("what it shows", () => {
    it("shows a labelled field for each open part, filled with the saved text", () => {
      renderForm();

      expect(part(2).value).toBe(VALUES.storyPart2);
      expect(part(3).value).toBe(VALUES.storyPart3);
    });

    it("does not show a part that is already published", () => {
      renderForm({ openParts: [3] });

      expect(screen.queryByLabelText(/Parte 2/)).not.toBeInTheDocument();
      expect(part(3).value).toBe(VALUES.storyPart3);
    });

    it("says when each open part is published", () => {
      renderForm();

      expect(screen.getByText(/13:00/)).toBeInTheDocument();
      expect(screen.getByText(/18:00/)).toBeInTheDocument();
    });

    it("leaves out the hour of a part it does not show", () => {
      renderForm({ openParts: [3] });

      expect(screen.queryByText(/13:00/)).not.toBeInTheDocument();
      expect(screen.getByText(/18:00/)).toBeInTheDocument();
    });

    it("shows empty fields for parts never written", () => {
      renderForm({ values: { storyPart2: "", storyPart3: "" } });

      expect(part(2).value).toBe("");
      expect(part(3).value).toBe("");
    });
  });

  describe("the button", () => {
    it("is disabled while nothing differs from the saved text", () => {
      renderForm();

      expect(saveButton()).toBeDisabled();
    });

    it("is enabled once a part changes", async () => {
      const user = userEvent.setup();
      renderForm();

      await user.type(part(3), " y te encuentras");

      expect(saveButton()).toBeEnabled();
    });

    it("is disabled again when the change is undone", async () => {
      const user = userEvent.setup();
      renderForm({ values: { storyPart2: "", storyPart3: "" } });

      await user.type(part(2), "a");
      expect(saveButton()).toBeEnabled();
      await user.clear(part(2));

      expect(saveButton()).toBeDisabled();
    });

    it("is disabled while the action runs", async () => {
      const user = userEvent.setup();
      const pending = deferred<ActionResponse>();
      action.mockReturnValue(pending.promise);
      renderForm();
      await user.type(part(3), " y te encuentras");

      await user.click(saveButton());

      await waitFor(() => {
        expect(saveButton()).toBeDisabled();
      });
      pending.resolve(SAVED);
      await waitFor(() => {
        expect(showActionToast).toHaveBeenCalledWith(SAVED);
      });
    });
  });

  describe("what it sends", () => {
    it("sends only the part that changed", async () => {
      const user = userEvent.setup();
      renderForm();

      await user.type(part(3), " y te encuentras");
      await user.click(saveButton());

      await waitFor(() => {
        expect(action).toHaveBeenCalledTimes(1);
      });
      const formData = submitted();
      expect(formData.has("storyPart2")).toBe(false);
      expect(formData.get("storyPart3")).toBe(`${VALUES.storyPart3} y te encuentras`);
    });

    it("sends both parts when both changed", async () => {
      const user = userEvent.setup();
      renderForm();

      await user.clear(part(2));
      await user.type(part(2), "Otra pista");
      await user.clear(part(3));
      await user.type(part(3), "Otro final");
      await user.click(saveButton());

      await waitFor(() => {
        expect(action).toHaveBeenCalledTimes(1);
      });
      const formData = submitted();
      expect(formData.get("storyPart2")).toBe("Otra pista");
      expect(formData.get("storyPart3")).toBe("Otro final");
    });

    it("sends a part that was cleared as an empty string, and not the other", async () => {
      const user = userEvent.setup();
      renderForm();

      await user.clear(part(2));
      await user.click(saveButton());

      await waitFor(() => {
        expect(action).toHaveBeenCalledTimes(1);
      });
      const formData = submitted();
      expect(formData.get("storyPart2")).toBe("");
      expect(formData.has("storyPart3")).toBe(false);
    });

    it("never sends a part that is not open", async () => {
      const user = userEvent.setup();
      renderForm({ openParts: [3] });

      await user.type(part(3), " y te encuentras");
      await user.click(saveButton());

      await waitFor(() => {
        expect(action).toHaveBeenCalledTimes(1);
      });
      expect(submitted().has("storyPart2")).toBe(false);
    });
  });

  describe("the answer", () => {
    it("shows the answer of the action in a toast", async () => {
      const user = userEvent.setup();
      renderForm();

      await user.type(part(3), " y te encuentras");
      await user.click(saveButton());

      await waitFor(() => {
        expect(showActionToast).toHaveBeenCalledWith(SAVED);
      });
      expect(showActionToast).toHaveBeenCalledTimes(1);
    });

    it("keeps what was typed after a refusal and shows the refusal", async () => {
      const user = userEvent.setup();
      action.mockResolvedValue(REFUSED);
      renderForm();

      await user.type(part(3), " y te encuentras");
      await user.click(saveButton());

      await waitFor(() => {
        expect(showActionToast).toHaveBeenCalledWith(REFUSED);
      });
      expect(part(3).value).toBe(`${VALUES.storyPart3} y te encuentras`);
    });

    it("compares with the new saved text once the page renders it again", async () => {
      const user = userEvent.setup();
      const { rerender } = render(<StoryPartsForm action={action} openParts={[2, 3]} values={VALUES} />);
      const saved = { ...VALUES, storyPart3: `${VALUES.storyPart3} y te encuentras` };

      await user.type(part(3), " y te encuentras");
      // The save went through elsewhere and the page renders again with the new text as saved.
      rerender(<StoryPartsForm action={action} openParts={[2, 3]} values={saved} />);

      expect(saveButton()).toBeDisabled();
    });
  });
});
