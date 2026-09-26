import { useEffect, useState } from "react";

function parse(text: string): number | undefined {
  const cleaned = text.trim().replace(",", ".");
  if (cleaned === "") return undefined;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * A numeric input that keeps what you are typing.
 *
 * Bound straight to a number, "62." parses to 62 and the dot vanishes before
 * the next key lands -- as does a decimal comma on a phone set to a European
 * locale. The text is owned here and only the parsed value is reported, so the
 * field shows exactly what was typed. When the value changes from outside (a
 * set pre-filled from last time), the text follows it.
 */
export function NumberField({
  value,
  onChange,
  id,
  placeholder,
  ariaLabel,
  className,
  integer = false,
  min = 0,
  max,
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  id?: string | undefined;
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  className?: string | undefined;
  integer?: boolean | undefined;
  min?: number | undefined;
  /**
   * Keystrokes that would exceed this are refused. The server validates the
   * same bounds, and a value it rejects would stall every sync after it, so the
   * limit has to hold at the input rather than surface later as an error.
   */
  max?: number | undefined;
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value));

  useEffect(() => {
    // Only overwrite when the outside value genuinely differs from what the
    // text already says -- otherwise typing "62." would be reset to "62".
    if (parse(text) !== value) setText(value === undefined ? "" : String(value));
    // `text` is read here, not watched: reacting to it would undo every keystroke.
  }, [value]);

  return (
    <input
      id={id}
      className={className}
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      autoComplete="off"
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => {
        const next = e.target.value;
        if (!/^\d*(?:[.,]\d*)?$/.test(next.trim())) return;
        if (integer && /[.,]/.test(next)) return;
        const parsed = parse(next);
        if (max !== undefined && parsed !== undefined && parsed > max) return;
        setText(next);
        onChange(parsed !== undefined && parsed >= min ? parsed : undefined);
      }}
      onFocus={(e) => e.target.select()}
    />
  );
}
