/**
 * Guessing the dish in a photo, on this device.
 *
 * A Swin Transformer fine-tuned on Food-101 (Bossard et al., ECCV 2014: 101
 * dishes, 101,000 photos), reporting 91% top-1 accuracy on that dataset's
 * validation split. Apache-2.0, run in the browser through Transformers.js and
 * ONNX Runtime. No photo leaves the phone and nothing is paid for per use.
 *
 * It names a dish; it does not weigh one. Portions come from you, and the
 * numbers come from the food table, which is why a suggestion only ever
 * pre-fills a search. Food-101 is mostly Western dishes -- a tagine or harira
 * won't be among its guesses, and the meal is then built from its ingredients.
 *
 * @see https://huggingface.co/onnx-community/swin-finetuned-food101-ONNX
 * @see https://data.vision.ee.ethz.ch/cvl/datasets_extra/food-101/
 */

const MODEL = "onnx-community/swin-finetuned-food101-ONNX";

/*
 * Transformers.js loads from the CDN when first asked for, not from npm. The
 * npm package depends on onnxruntime-node and sharp -- native binaries for
 * Node, unused in a browser -- which would land in every install and image.
 *
 * Code from a CDN runs with this app's origin, so a pinned version is not
 * enough: the bytes are pinned too. Each file is fetched, checked against the
 * SHA-384 of the copy published to npm (transformers@3.8.1, tarball integrity
 * verified against the registry), and only then run -- the module and the ONNX
 * Runtime glue from blob URLs, the WebAssembly binary from the checked buffer.
 * A tampered or swapped file fails to load instead of running. To upgrade,
 * recompute all three hashes from the npm tarball, not from the CDN.
 */
const CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist";
const PINNED = {
  module: {
    url: `${CDN}/transformers.min.js`,
    sha384: "sOua6i337lNLWtuIG44PBf5JXIvhoicFClCcI4XHDe/eHW3dwhQ3Y6t6wQjfRrkT",
  },
  runtime: {
    url: `${CDN}/ort-wasm-simd-threaded.jsep.mjs`,
    sha384: "7GJqH5vc83Yt7VHwrMXTM8bNCrt/e/8eCtok8zlB2u5dwqmhzSakzCkQWrfYGRN4",
  },
  wasm: {
    url: `${CDN}/ort-wasm-simd-threaded.jsep.wasm`,
    sha384: "u/bDsx39c+wt0LbHmOCydxt4fyiig3118hQgOTfOvrfkgScM4hRo2IwTtlxyoI02",
  },
} as const;

/** Fetches a file and returns its bytes only if they hash to the pinned value. */
export async function fetchVerified(file: { url: string; sha384: string }): Promise<ArrayBuffer> {
  const response = await fetch(file.url, { credentials: "omit" });
  if (!response.ok) throw new Error(`Couldn't download ${file.url} (${response.status}).`);
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-384", bytes));
  const actual = btoa(String.fromCharCode(...digest));
  if (actual !== file.sha384) throw new Error(`${file.url} doesn't match its pinned hash; refusing to run it.`);
  return bytes;
}

function moduleUrl(bytes: ArrayBuffer): string {
  return URL.createObjectURL(new Blob([bytes], { type: "text/javascript" }));
}

interface TransformersModule {
  env: { backends: { onnx: { wasm: { wasmPaths?: unknown; proxy?: boolean } } } };
  pipeline(
    task: "image-classification",
    model: string,
    options: { dtype: string; progress_callback: (event: ProgressEvent) => void },
  ): Promise<unknown>;
}

interface ProgressEvent {
  status: string;
  file?: string;
  loaded?: number;
  total?: number;
}
/** 4-bit weights: 60 MB instead of 350, and as confident as 8-bit in testing. */
const DTYPE = "q4";
/** The 60 MB of weights plus the 22 MB WebAssembly runtime and the library. */
export const MODEL_DOWNLOAD_MB = 85;

export interface DishGuess {
  /** "Chicken curry". */
  label: string;
  /** What to search the food table for. */
  query: string;
  /** 0-1. */
  score: number;
}

type Classifier = (image: string, options: { top_k: number }) => Promise<{ label: string; score: number }[]>;

let loading: Promise<Classifier> | null = null;

const DOWNLOADED_KEY = "shapeshift.dishModel.v1";

/** Whether the model has been fetched on this device before, so asking again is free. */
export function modelIsDownloaded(): boolean {
  try {
    return window.localStorage.getItem(DOWNLOADED_KEY) === "1";
  } catch {
    return false;
  }
}

function load(onProgress?: (fraction: number) => void): Promise<Classifier> {
  loading ??= (async () => {
    const [module, runtime, wasm] = await Promise.all([
      fetchVerified(PINNED.module),
      fetchVerified(PINNED.runtime),
      fetchVerified(PINNED.wasm),
    ]);
    const { env, pipeline } = (await import(/* @vite-ignore */ moduleUrl(module))) as TransformersModule;
    // Set before the first pipeline, so Transformers.js doesn't fill in its own
    // unchecked CDN path for the runtime. Both are given as paths, and not the
    // binary as a buffer: otherwise the glue resolves the binary's location
    // relative to its own URL, which a blob URL can't serve as a base for.
    env.backends.onnx.wasm.wasmPaths = {
      mjs: moduleUrl(runtime),
      wasm: URL.createObjectURL(new Blob([wasm], { type: "application/wasm" })),
    };
    env.backends.onnx.wasm.proxy = false;
    const files = new Map<string, { loaded: number; total: number }>();
    const classifier = await pipeline("image-classification", MODEL, {
      dtype: DTYPE,
      progress_callback: (event) => {
        if (event.status !== "progress" || event.file === undefined) return;
        files.set(event.file, { loaded: event.loaded ?? 0, total: event.total ?? 0 });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        if (total > 0) onProgress?.(loaded / total);
      },
    });
    try {
      window.localStorage.setItem(DOWNLOADED_KEY, "1");
    } catch {
      // Only affects whether the download warning is shown again.
    }
    return classifier as unknown as Classifier;
  })().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Food-101 labels are snake_case: "chicken_curry" reads as "Chicken curry". */
export function readableLabel(label: string): string {
  const words = label.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The three likeliest dishes, most likely first. */
export async function guessDish(photo: string, onProgress?: (fraction: number) => void): Promise<DishGuess[]> {
  const classify = await load(onProgress);
  const results = await classify(photo, { top_k: 3 });
  return results.map(({ label, score }) => ({
    label: readableLabel(label),
    query: label.replace(/_/g, " "),
    score,
  }));
}
