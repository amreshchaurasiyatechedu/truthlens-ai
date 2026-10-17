import { afterEach, describe, expect, it, vi } from "vitest";
import { detectFacesInImage, isFaceDetectionSupported } from "./face-detection";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("experimental browser face detection", () => {
  it("reports local-model fallback support when FaceDetector is absent but WebAssembly exists", () => {
    vi.stubGlobal("window", { WebAssembly });
    expect(isFaceDetectionSupported()).toBe(true);
  });

  it("reports unavailable only when neither browser API nor WebAssembly is available", async () => {
    vi.stubGlobal("window", {});
    const image = { naturalWidth: 100, naturalHeight: 50 } as HTMLImageElement;

    expect(isFaceDetectionSupported()).toBe(false);
    await expect(detectFacesInImage(image)).resolves.toEqual({ supported: false });
  });

  it("normalizes valid experimental browser face boxes and discards invalid results", async () => {
    class MockFaceDetector {
      async detect() {
        return [
          { boundingBox: { x: 10, y: 5, width: 20, height: 10 } },
          { boundingBox: { x: -10, y: 0, width: 5, height: 5 } },
          { boundingBox: { x: Number.NaN, y: 0, width: 5, height: 5 } },
        ];
      }
    }
    vi.stubGlobal("window", { FaceDetector: MockFaceDetector });
    const image = { naturalWidth: 100, naturalHeight: 50 } as HTMLImageElement;

    await expect(detectFacesInImage(image)).resolves.toEqual({
      supported: true,
      engine: "chrome-experimental",
      faces: [{ left: 10, top: 10, width: 20, height: 20 }],
    });
  });

  it("surfaces experimental API failures if the local fallback cannot initialize", async () => {
    class FailingFaceDetector {
      async detect() {
        throw new Error("Face detection is not enabled.");
      }
    }
    vi.stubGlobal("window", { FaceDetector: FailingFaceDetector, WebAssembly });
    const image = { naturalWidth: 100, naturalHeight: 50 } as HTMLImageElement;

    await expect(detectFacesInImage(image)).rejects.toThrow();
  });
});
