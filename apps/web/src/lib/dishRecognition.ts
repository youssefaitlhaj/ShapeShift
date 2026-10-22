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
 * Node, unused in a browser -- which would land in every install and image. This
 * build is self-contained and fetches its own WebAssembly runtime from the same
 * pinned path. Like the model, it needs the network once and is cached after.
 */
const TRANSFORMERS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

interface TransformersModule {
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
export const MODEL_DOWNLOAD_MB = 60;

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
    const { pipeline } = (await import(/* @vite-ignore */ TRANSFORMERS_URL)) as TransformersModule;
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
