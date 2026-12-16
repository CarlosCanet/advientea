import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { recalculateEditionBadgesAction } from "@/app/actions/editionActions";
import RecalculateBadgesButton from "@/components/editions/RecalculateBadgesButton";
import { showActionToast } from "@/lib/action-toast";
import { ActionResponse } from "@/lib/types";

vi.mock("@/app/actions/editionActions", () => ({ recalculateEditionBadgesAction: vi.fn() }));
vi.mock("@/lib/action-toast", () => ({ showActionToast: vi.fn() }));

const YEAR = 2026;
const IDLE_LABEL = "Recalcular logros";
const PENDING_LABEL = "Recalculando…";
const FALLBACK = "No se pudieron recalcular los logros. Inténtalo de nuevo.";
const RESPONSE: ActionResponse = {
  message: "Logros de 2026 recalculados. Nuevos: 3. Suben de nivel: 2.",
  success: true,
};

/** A promise the test settles by hand, to look at the button while the action is still running. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, reject, resolve };
}

function renderButton(year = YEAR) {
  render(<RecalculateBadgesButton year={year} />);
  return screen.getByRole("button", { name: IDLE_LABEL });
}

beforeEach(() => {
  vi.mocked(recalculateEditionBadgesAction).mockReset().mockResolvedValue(RESPONSE);
  vi.mocked(showActionToast).mockReset();
});

describe("RecalculateBadgesButton", () => {
  it("renders an enabled button that says «Recalcular logros»", () => {
    const button = renderButton();

    expect(button).toBeEnabled();
    expect(recalculateEditionBadgesAction).not.toHaveBeenCalled();
  });

  it("recalculates the edition straight away, with no confirmation, and shows the answer", async () => {
    const user = userEvent.setup();
    const button = renderButton();

    await user.click(button);

    await waitFor(() => {
      expect(showActionToast).toHaveBeenCalledWith(RESPONSE);
    });
    expect(recalculateEditionBadgesAction).toHaveBeenCalledTimes(1);
    expect(recalculateEditionBadgesAction).toHaveBeenCalledWith(YEAR);
    expect(showActionToast).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("recalculates the edition it is given", async () => {
    const user = userEvent.setup();
    const button = renderButton(2031);

    await user.click(button);

    await waitFor(() => {
      expect(showActionToast).toHaveBeenCalledTimes(1);
    });
    expect(recalculateEditionBadgesAction).toHaveBeenCalledWith(2031);
  });

  it("is disabled and says «Recalculando…» while the action runs, and comes back when it answers", async () => {
    const user = userEvent.setup();
    const pending = deferred<ActionResponse>();
    vi.mocked(recalculateEditionBadgesAction).mockReturnValue(pending.promise);
    renderButton();

    await user.click(screen.getByRole("button", { name: IDLE_LABEL }));

    const busy = await screen.findByRole("button", { name: PENDING_LABEL });
    expect(busy).toBeDisabled();
    expect(screen.queryByRole("button", { name: IDLE_LABEL })).not.toBeInTheDocument();
    expect(showActionToast).not.toHaveBeenCalled();

    pending.resolve(RESPONSE);

    expect(await screen.findByRole("button", { name: IDLE_LABEL })).toBeEnabled();
    expect(showActionToast).toHaveBeenCalledWith(RESPONSE);
  });

  it("does not run the action twice when clicked again while it runs", async () => {
    const user = userEvent.setup();
    const pending = deferred<ActionResponse>();
    vi.mocked(recalculateEditionBadgesAction).mockReturnValue(pending.promise);
    renderButton();

    await user.click(screen.getByRole("button", { name: IDLE_LABEL }));
    const busy = await screen.findByRole("button", { name: PENDING_LABEL });
    await user.click(busy);

    expect(recalculateEditionBadgesAction).toHaveBeenCalledTimes(1);

    pending.resolve(RESPONSE);
    await screen.findByRole("button", { name: IDLE_LABEL });
  });

  it("shows a refusal from the action as it comes", async () => {
    const user = userEvent.setup();
    const refusal: ActionResponse = {
      message: "La edición 2026 no está activa: los logros solo se conceden con la edición en marcha.",
      success: false,
    };
    vi.mocked(recalculateEditionBadgesAction).mockResolvedValue(refusal);
    const button = renderButton();

    await user.click(button);

    await waitFor(() => {
      expect(showActionToast).toHaveBeenCalledWith(refusal);
    });
    expect(showActionToast).toHaveBeenCalledTimes(1);
  });

  it("turns an action that never answers into a failure in its own words, and lets it be tried again", async () => {
    const user = userEvent.setup();
    const pending = deferred<ActionResponse>();
    vi.mocked(recalculateEditionBadgesAction).mockReturnValue(pending.promise);
    renderButton();

    await user.click(screen.getByRole("button", { name: IDLE_LABEL }));
    await screen.findByRole("button", { name: PENDING_LABEL });
    pending.reject(new TypeError("Failed to fetch"));

    await waitFor(() => {
      expect(showActionToast).toHaveBeenCalledWith({ message: FALLBACK, success: false });
    });
    expect(showActionToast).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: IDLE_LABEL })).toBeEnabled();
  });
});
