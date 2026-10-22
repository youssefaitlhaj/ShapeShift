/**
 * Reading a barcode from the camera.
 *
 * Chrome on Android has a native BarcodeDetector; Safari on iPhone does not.
 * Where it's missing, the `barcode-detector` ponyfill provides the same API on
 * top of ZXing compiled to WebAssembly, so there is one code path for both.
 * It's imported only when someone opens the scanner -- most sessions never do,
 * and the decoder is the largest thing on that path.
 */

/** The symbologies on European and American food packaging. */
const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"] as const;

export interface Detector {
  detect(source: CanvasImageSource | ImageBitmapSource): Promise<{ rawValue: string }[]>;
}

interface NativeDetectorClass {
  new (options: { formats: readonly string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
}

export async function createDetector(): Promise<Detector> {
  const native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (native !== undefined) {
    const supported = await native.getSupportedFormats().catch(() => [] as string[]);
    if (FORMATS.every((f) => supported.includes(f))) return new native({ formats: FORMATS });
  }
  const { BarcodeDetector } = await import("barcode-detector/ponyfill");
  return new BarcodeDetector({ formats: [...FORMATS] });
}
