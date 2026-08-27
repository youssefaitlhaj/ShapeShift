import { type ChangeEvent, useRef, useState } from "react";
import { Avatar } from "./AccountMenu.js";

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
  onPick,
  onClear,
  hasAvatar,
}: {
  onPick: (dataUrl: string) => void;
  onClear: () => void;
  hasAvatar: boolean;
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
        <Avatar size={64} />
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn"
            data-variant="quiet"
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
          >
            {busy ? "Working…" : hasAvatar ? "Change" : "Upload"}
          </button>
          {hasAvatar && (
            <button className="btn" data-variant="quiet" type="button" onClick={onClear}>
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
        Cropped square and scaled to {SIZE}px. Stored with your account, visible only to you.
      </span>
      {error !== null && (
        <p className="notice" data-tone="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
