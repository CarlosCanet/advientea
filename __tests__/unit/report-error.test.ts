// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { reportError } from "@/lib/report-error";

const { after, captureException, flush } = vi.hoisted(() => ({
  after: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(),
}));

// The rest of the SDK stays real, so whatever reportError uses to keep the function alive for the flush behaves as it
// does outside a request.
vi.mock("@sentry/nextjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sentry/nextjs")>()),
  captureException,
  flush,
}));

// Inside a request, Next keeps the function alive for what is handed to after(); the flush is what matters here.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after,
}));

const WHERE = "[someAction] unexpected error";

type CaptureContext = {
  contexts?: Record<string, Record<string, unknown>>;
  extra?: Record<string, unknown>;
  tags?: unknown;
};

let consoleError: MockInstance<typeof console.error>;

/** The details Sentry received, whether they went in as `extra` or as a named context. */
function toCapturedDetails(context: CaptureContext): Record<string, unknown> {
  return { ...context.extra, ...Object.assign({}, ...Object.values(context.contexts ?? {})) };
}

function capturedContext(): CaptureContext {
  expect(captureException).toHaveBeenCalledOnce();
  return captureException.mock.calls[0][1] as CaptureContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  captureException.mockReset();
  flush.mockReset().mockResolvedValue(true);
  after.mockReset();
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

    it("sends that same error to Sentry, tagged with the prefix and no details", () => {
      const failure = new Error("Resend unavailable");

      reportError(WHERE, failure);

      const context = capturedContext();
      expect(captureException.mock.calls[0][0]).toBe(failure);
      expect(context.tags).toStrictEqual({ where: WHERE });
      expect(toCapturedDetails(context)).toStrictEqual({});
    });

    it("sends a thrown value that is not an Error as it is", () => {
      reportError(WHERE, "timeout");

      expect(consoleError.mock.calls).toStrictEqual([[WHERE, "timeout"]]);
      expect(captureException.mock.calls).toEqual([["timeout", { tags: { where: WHERE } }]]);
    });

    it("treats null as an error: logs it and sends it as it is", () => {
      reportError(WHERE, null);

      expect(consoleError.mock.calls).toStrictEqual([[WHERE, null]]);
      expect(captureException.mock.calls).toEqual([[null, { tags: { where: WHERE } }]]);
    });

    it("returns undefined", () => {
      expect(reportError(WHERE, new Error("boom"))).toBeUndefined();
    });
  });

  describe("without an error", () => {
    const WHERE_NO_ERROR = "[check-email] could not read the resend limit";

    it("logs only the prefix, with no second argument", () => {
      reportError(WHERE_NO_ERROR);

      expect(consoleError.mock.calls).toStrictEqual([[WHERE_NO_ERROR]]);
    });

    it("sends Sentry a new Error whose message is the prefix, tagged with it", () => {
      reportError(WHERE_NO_ERROR);

      const context = capturedContext();
      const [captured] = captureException.mock.calls[0];
      expect(captured).toBeInstanceOf(Error);
      expect((captured as Error).message).toBe(WHERE_NO_ERROR);
      expect(context.tags).toStrictEqual({ where: WHERE_NO_ERROR });
    });
  });

  describe("with details", () => {
    const WHERE_ASSET = "[unenrolParticipantAction] asset not deleted";
    const DETAILS = { publicId: "advientea-local/2026/teaDay/axvcr1ufv0gpdmwbebmc" };

    it("logs them as a third argument, after the prefix and the error", () => {
      const failure = new Error("cloudinary is down");

      reportError(WHERE_ASSET, failure, DETAILS);

      expect(consoleError.mock.calls).toStrictEqual([[WHERE_ASSET, failure, DETAILS]]);
    });

    it("sends them to Sentry as extra data, never in the tag, which stays the constant prefix", () => {
      const failure = new Error("cloudinary is down");

      reportError(WHERE_ASSET, failure, DETAILS);

      const context = capturedContext();
      expect(captureException.mock.calls[0][0]).toBe(failure);
      expect(context.tags).toStrictEqual({ where: WHERE_ASSET });
      expect(JSON.stringify(context.tags)).not.toContain(DETAILS.publicId);
      expect(toCapturedDetails(context)).toStrictEqual(DETAILS);
    });
  });

  describe("delivery", () => {
    it("flushes Sentry for two seconds after capturing, so the event leaves before the function is frozen", async () => {
      reportError(WHERE, new Error("boom"));

      await vi.waitFor(() => {
        expect(flush).toHaveBeenCalled();
      });
      expect(flush).toHaveBeenCalledWith(2000);
      expect(captureException.mock.invocationCallOrder[0]).toBeLessThan(flush.mock.invocationCallOrder[0]);
    });

    it("flushes without an error too", async () => {
      reportError(WHERE);

      await vi.waitFor(() => {
        expect(flush).toHaveBeenCalled();
      });
    });

    it("never throws when the flush rejects", async () => {
      flush.mockRejectedValue(new Error("Sentry transport timed out"));

      expect(() => reportError(WHERE, new Error("boom"))).not.toThrow();
      await vi.waitFor(() => {
        expect(flush).toHaveBeenCalled();
      });
      // Gives an unhandled rejection from the flush the chance to surface and fail the run.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    it("still flushes and never throws outside a request, where the scheduling throws", async () => {
      after.mockImplementation(() => {
        throw new Error("`after` was called outside a request scope");
      });

      expect(() => reportError(WHERE, new Error("boom"))).not.toThrow();
      await vi.waitFor(() => {
        expect(flush).toHaveBeenCalled();
      });
      expect(captureException).toHaveBeenCalledOnce();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    it("never throws outside a request when the flush also rejects", async () => {
      after.mockImplementation(() => {
        throw new Error("`after` was called outside a request scope");
      });
      flush.mockRejectedValue(new Error("Sentry transport timed out"));

      expect(() => reportError(WHERE, new Error("boom"))).not.toThrow();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    it("never throws when the flush throws synchronously", async () => {
      flush.mockImplementation(() => {
        throw new Error("Sentry client gone");
      });

      expect(() => reportError(WHERE, new Error("boom"))).not.toThrow();
      await new Promise((resolve) => setTimeout(resolve, 0));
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

    it("never throws, with details", () => {
      expect(() => reportError(WHERE, new Error("boom"), { publicId: "samples/one" })).not.toThrow();
    });

    it("still logs the failure", () => {
      const failure = new Error("boom");

      reportError(WHERE, failure);

      expect(consoleError).toHaveBeenCalledWith(WHERE, failure);
    });
  });
});
