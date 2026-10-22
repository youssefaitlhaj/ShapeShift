import { type FormEvent, useEffect, useRef, useState } from "react";
import { createDetector } from "../lib/barcode.js";

/** How often a frame is checked. Fast enough to feel instant, slow enough to stay cool. */
const SCAN_MS = 250;

/**
 * The rear camera, watching for a barcode.
 *
 * Reports the first code it reads and stops. The number can always be typed
 * instead: a camera can be refused, missing, or simply unable to focus on a
 * crumpled packet, and none of that should stop a product being logged.
 */
export function BarcodeScanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "unavailable">("starting");
  const [message, setMessage] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const reported = useRef(false);
  // Held in a ref so a parent re-rendering with a new callback doesn't restart the camera.
  const report = useRef(onCode);
  report.current = onCode;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;

    void (async () => {
      try {
        if (navigator.mediaDevices?.getUserMedia === undefined) throw new Error("This browser has no camera access.");
        const [detector, media] = await Promise.all([
          createDetector(),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }),
        ]);
        stream = media;
        if (stopped) return;
        const video = videoRef.current;
        if (video === null) return;
        video.srcObject = media;
        await video.play();
        setStatus("scanning");

        const tick = async () => {
          if (stopped || reported.current) return;
          try {
            if (video.readyState >= 2) {
              const [hit] = await detector.detect(video);
              if (hit !== undefined && /^\d{8,14}$/.test(hit.rawValue)) {
                reported.current = true;
                navigator.vibrate?.(40);
                report.current(hit.rawValue);
                return;
              }
            }
          } catch {
            // One unreadable frame is normal; keep looking.
          }
          timer = window.setTimeout(() => void tick(), SCAN_MS);
        };
        void tick();
      } catch (error) {
        setStatus("unavailable");
        setMessage(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Camera access was refused. Allow it in the browser's site settings, or type the number below."
            : "The camera isn't available here. Type the number under the barcode instead.",
        );
      }
    })();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const code = typed.replace(/\s/g, "");
    if (/^\d{8,14}$/.test(code)) onCode(code);
  }

  return (
    <div className="stack" style={{ gap: 12 }}>
      {status !== "unavailable" && (
        <div className="scanner">
          <video ref={videoRef} muted playsInline aria-label="Camera preview" />
          <span className="scanner-frame" aria-hidden="true" />
          {status === "starting" && <p className="scanner-note">Starting the camera…</p>}
        </div>
      )}
      {message !== null && <p className="notice">{message}</p>}
      <form className="row" onSubmit={submit}>
        <input
          inputMode="numeric"
          autoComplete="off"
          placeholder="Or type the barcode — 4000417025005"
          aria-label="Barcode number"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          style={{ flex: "1 1 200px", width: "auto" }}
        />
        <button className="btn" data-variant="quiet" type="submit" disabled={!/^\d{8,14}$/.test(typed.replace(/\s/g, ""))}>
          Look up
        </button>
      </form>
    </div>
  );
}
