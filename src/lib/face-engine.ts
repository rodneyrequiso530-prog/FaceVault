/**
 * Face engine — thin browser-only wrapper around @vladmandic/face-api.
 *
 * Models are loaded from jsDelivr at runtime (the binary weights cannot live
 * in the project tree). All APIs here touch browser globals (video, canvas,
 * getUserMedia) and must only be called from client code.
 */

import type * as FaceApi from "@vladmandic/face-api";

const MODEL_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model";

let api: typeof FaceApi | null = null;
let loadPromise: Promise<typeof FaceApi> | null = null;

/** Lazily import the (large) face-api module and load the model weights. */
export async function loadFaceApi(): Promise<typeof FaceApi> {
  if (api) return api;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const mod = await import("@vladmandic/face-api");
    await mod.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
    await mod.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
    await mod.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
    api = mod;
    return mod;
  })();

  return loadPromise;
}

export interface DetectedFace {
  /** Bounding box in source-image pixels. */
  box: { x: number; y: number; width: number; height: number };
  /** 128-d face descriptor for recognition. */
  descriptor: number[];
}

const DETECTOR_OPTIONS = () => {
  // Built lazily after api is loaded.
  const mod = api!;
  return new mod.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.5,
  });
};

/** Detect all faces in a video frame and compute a descriptor for each. */
export async function detectFaces(video: HTMLVideoElement): Promise<DetectedFace[]> {
  const mod = await loadFaceApi();
  const results = await mod
    .detectAllFaces(video, DETECTOR_OPTIONS())
    .withFaceLandmarks()
    .withFaceDescriptors();

  return results.map((r) => ({
    box: {
      x: r.detection.box.x,
      y: r.detection.box.y,
      width: r.detection.box.width,
      height: r.detection.box.height,
    },
    descriptor: Array.from(r.descriptor as Float32Array),
  }));
}

/** Detect a single face (best match) and return its descriptor, or null. */
export async function detectSingleFace(video: HTMLVideoElement): Promise<DetectedFace | null> {
  const faces = await detectFaces(video);
  if (faces.length === 0) return null;
  // Largest face = most prominent subject.
  return faces.reduce((best, f) =>
    f.box.width * f.box.height > best.box.width * best.box.height ? f : best,
  );
}

export function isModelLoaded(): boolean {
  return api !== null;
}

/**
 * Grab the current video frame as a JPEG data URL (the real, un-mirrored
 * image — the on-screen preview is CSS-mirrored for a selfie feel, but the
 * stored photo should look natural).
 */
export function captureFrame(video: HTMLVideoElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth || 640;
  canvas.height = video.videoHeight || 480;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}
