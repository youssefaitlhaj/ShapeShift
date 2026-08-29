import { type ChangeEvent, useRef, useState } from "react";

/** Square side of the stored image, in pixels. */
const SIZE = 256;
const MAX_INPUT_BYTES = 8 * 1024 * 1024;

/**
 * Downscales a chosen file to a square data URL, in the browser.
 *
 * Phone photos are several megabytes and thousands of pixels wide, and none of
 * that survives being drawn at 34px in a masthead. Resizing before upload keeps
 * the column small, the payload fast, and re-encoding as WebP strips the EXIF
 * block along the way -- which for a camera photo includes GPS coordinates.
 */
async function toAvatarDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);

  // Cover-crop from the centre, so a portrait photo is not squashed.
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (ctx === null) throw new Error("Couldn't process that image.");
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();

  return canvas.toDataURL("image/webp", 0.85);
}

export function AvatarPicker({
  src,
  onPick,
  onClear,
  saving,
}: {
  /**
   * What to show right now — the picked image, not the saved one.
   *
   * This used to render the shared <Avatar>, which reads the *stored* profile
   * from context, so the preview never changed until the page reloaded. Taking
   * the value as a prop is what makes a new picture appear the moment it is
   * chosen.
   */
  src: string | undefined;
  onPick: (dataUrl: string) => void;
  onClear: () => void;
  saving?: boolean | undefined;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset immediately so picking the same file twice still fires a change.
    event.target.value = "";
    if (file === undefined) return;

    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError("That image is very large — pick one under 8 MB.");
      return;
    }

    setBusy(true);
    try {
      onPick(await toAvatarDataUrl(file));
    } catch {
      setError("Couldn't read that image.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field">
      <span className="legend">Profile picture</span>
      <div className="row" style={{ gap: 14 }}>
        {src === undefined ? (
          <span className="avatar avatar-initials" style={{ width: 64, height: 64 }} aria-hidden="true">
            —
          </span>
        ) : (
          <img className="avatar" style={{ width: 64, height: 64 }} src={src} alt="Your profile picture" />
        )}
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy === true || saving === true}
          >
            {busy
              ? "Resizing…"
              : saving === true
                ? "Saving picture…"
                : src !== undefined
                  ? "Change"
                  : "Upload"}
          </button>
          {src !== undefined && (
            <button
              className="btn"
              data-variant="quiet"
              type="button"
              onClick={onClear}
              disabled={saving === true}
            >
              Remove
            </button>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void onFile(e)}
        hidden
      />
      <span className="hint">
        Cropped square and scaled to {SIZE}px, and saved as soon as you choose it. Stored with your
        account, visible only to you.
      </span>
      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
