import type { FaceDetector } from "@mediapipe/tasks-vision";

export type NormalizedFaceBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type FaceDetectionEngine = "chrome-experimental" | "mediapipe-local";

type DetectedFace = {
  boundingBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

type FaceDetectorInstance = {
  detect(image: HTMLImageElement): Promise<DetectedFace[]>;
};

type FaceDetectorConstructor = new (options?: {
  fastMode?: boolean;
  maxDetectedFaces?: number;
}) => FaceDetectorInstance;

let localDetectorPromise: Promise<FaceDetector> | undefined;

function getFaceDetector(): FaceDetectorConstructor | undefined {
if (typeof window === "undefined") return undefined;
return (window as Window & { FaceDetector?: FaceDetectorConstructor }).FaceDetector;
}

export function isFaceDetectionSupported(): boolean {
return getFaceDetector() !== undefined
  || (typeof window !== "undefined" && typeof window.WebAssembly !== "undefined");
}

async function getLocalFaceDetector(): Promise<FaceDetector> {
if (!localDetectorPromise) {
  localDetectorPromise = (async () => {
    const { FaceDetector: MediaPipeFaceDetector } = await import("@mediapipe/tasks-vision");
    const basePath = new URL(`${import.meta.env.BASE_URL}mediapipe/wasm`, window.location.origin).href;
    const fileset = {
      wasmLoaderPath: `${basePath}/vision_wasm_nosimd_internal.js`,
      wasmBinaryPath: `${basePath}/vision_wasm_nosimd_internal.wasm`,
    };
    const modelAssetPath = new URL(`${import.meta.env.BASE_URL}mediapipe/blaze_face_short_range.tflite`, window.location.origin).href;
    return MediaPipeFaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath, delegate: "CPU" },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.5,
      minSuppressionThreshold: 0.3,
    });
  })();
}

try {
  return await localDetectorPromise;
} catch (error) {
  localDetectorPromise = undefined;
  throw error;
}
}

function normalizeFaceBoxes(
boxes: Array<{ x: number; y: number; width: number; height: number }>,
imageWidth: number,
imageHeight: number,
): NormalizedFaceBox[] {
if (imageWidth <= 0 || imageHeight <= 0) {
  throw new Error("The selected image has no readable dimensions.");
}

return boxes.flatMap(({ x, y, width, height }) => {
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return [];

  const left = Math.max(0, Math.min(1, x / imageWidth));
  const top = Math.max(0, Math.min(1, y / imageHeight));
  const right = Math.max(0, Math.min(1, (x + width) / imageWidth));
  const bottom = Math.max(0, Math.min(1, (y + height) / imageHeight));
  if (right <= left || bottom <= top) return [];

  return [{
    left: left * 100,
    top: top * 100,
    width: (right - left) * 100,
    height: (bottom - top) * 100,
  }];
});
}

function createDetectionCanvas(image: HTMLImageElement): HTMLCanvasElement {
const maxDimension = 1280;
const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
const canvas = document.createElement("canvas");
canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
const context = canvas.getContext("2d", { willReadFrequently: false });
if (!context) throw new Error("This browser could not prepare the selected image for local face detection.");
context.drawImage(image, 0, 0, canvas.width, canvas.height);
return canvas;
}

export async function detectFacesInImage(
image: HTMLImageElement,
): Promise<
| { supported: false }
| { supported: true; engine: FaceDetectionEngine; faces: NormalizedFaceBox[] }
> {
if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
  throw new Error("The selected image has no readable dimensions.");
}

const NativeFaceDetector = getFaceDetector();
if (NativeFaceDetector) {
  try {
    const detectedFaces = await new NativeFaceDetector({ fastMode: true, maxDetectedFaces: 20 }).detect(image);
    const faces = normalizeFaceBoxes(
      detectedFaces.map(({ boundingBox }) => boundingBox),
      image.naturalWidth,
      image.naturalHeight,
    );
    return { supported: true, engine: "chrome-experimental", faces };
  } catch {
    if (typeof window === "undefined" || typeof window.WebAssembly === "undefined") {
      throw new Error("The experimental browser face detector could not run, and local model fallback is unavailable.");
    }
  }
}

if (typeof window === "undefined" || typeof window.WebAssembly === "undefined") {
  return { supported: false };
}

const canvas = createDetectionCanvas(image);
const detector = await getLocalFaceDetector();
const result = detector.detect(canvas);
const faces = normalizeFaceBoxes(
  result.detections.flatMap(({ boundingBox }) => boundingBox
    ? [{ x: boundingBox.originX, y: boundingBox.originY, width: boundingBox.width, height: boundingBox.height }]
    : []),
  canvas.width,
  canvas.height,
);
return { supported: true, engine: "mediapipe-local", faces };
}
