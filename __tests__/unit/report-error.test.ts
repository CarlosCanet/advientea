// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { reportError } from "@/lib/report-error";

const { captureException } = vi.hoisted(() => ({ captureException: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({ captureException }));

const WHERE = "[someAction] unexpected error";

let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  vi.clearAllMocks();
  captureException.mockReset();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("reportError", () => {
  describe("with an error", () => {
    it("logs exactly the prefix and the error, once", () => {
      const failure = new Error("Can't reach database server");

      reportError(WHERE, failure);

      expect(consoleError.mock.calls).toStrictEqual([[WHERE, failure]]);
    });

    it("sends that same error to Sentry, tagged with the prefix and nothing else", () => {
      const failure = new Error("Resend unavailable");

      reportError(WHERE, failure);

      expect(captureException).toHaveBeenCalledOnce();
      const [captured, context] = captureException.mock.calls[0];
      expect(captured).toBe(failure);
      expect(context).toStrictEqual({ tags: { where: WHERE } });
    });

    it("sends a thrown value that is not an Error as it is", () => {
      reportError(WHERE, "timeout");

      expect(consoleError.mock.calls).toStrictEqual([[WHERE, "timeout"]]);
      expect(captureException.mock.calls).toStrictEqual([["timeout", { tags: { where: WHERE } }]]);
    });

    it("returns undefined", () => {
      expect(reportError(WHERE, new Error("boom"))).toBeUndefined();
    });
  });

  describe("without an error", () => {
    const REFUSAL = "[deleteAsset] refused an asset outside this environment";

    it("logs only the prefix, with no second argument", () => {
      reportError(REFUSAL);

      expect(consoleError.mock.calls).toStrictEqual([[REFUSAL]]);
    });

    it("sends Sentry a new Error whose message is the prefix, tagged with it", () => {
      reportError(REFUSAL);

      expect(captureException).toHaveBeenCalledOnce();
      const [captured, context] = captureException.mock.calls[0];
      expect(captured).toBeInstanceOf(Error);
      expect((captured as Error).message).toBe(REFUSAL);
      expect(context).toStrictEqual({ tags: { where: REFUSAL } });
    });
  });

  describe("when Sentry itself fails", () => {
    beforeEach(() => {
      captureException.mockImplementation(() => {
        throw new Error("Sentry transport broke");
      });
    });

    it("never throws, with an error", () => {
      expect(() => reportError(WHERE, new Error("boom"))).not.toThrow();
    });

    it("never throws, without an error", () => {
      expect(() => reportError(WHERE)).not.toThrow();
    });

    it("still logs the failure", () => {
      const failure = new Error("boom");

      reportError(WHERE, failure);

      expect(consoleError).toHaveBeenCalledWith(WHERE, failure);
    });
  });
});
