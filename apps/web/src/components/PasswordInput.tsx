import { useId, useState } from "react";

/**
 * A password field with a reveal toggle.
 *
 * Letting someone read what they typed is a real accessibility and error-rate
 * win, especially on the long passphrases this app asks for. The toggle is a
 * real <button> rather than an icon with a click handler, so it is reachable by
 * keyboard and announced by screen readers.
 */
export function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  minLength,
  hint,
  autoFocus,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number | undefined;
  hint?: string | undefined;
  autoFocus?: boolean | undefined;
}) {
  const [visible, setVisible] = useState(false);
  const hintId = useId();

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-affix">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={minLength}
          autoFocus={autoFocus}
          aria-describedby={hint === undefined ? undefined : hintId}
        />
        <button
          type="button"
          className="affix-btn"
          onClick={() => setVisible((v) => !v)}
          // The label states the action, not the state -- "Show password" tells
          // you what pressing it does. aria-pressed carries the state.
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          // Never a tab stop before the field itself has been filled in; it sits
          // after the input in DOM order, which is the natural place for it.
          tabIndex={0}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {hint !== undefined && (
        <span className="hint" id={hintId}>
          {hint}
        </span>
      )}
    </div>
  );
}

/* Thin-stroke icons, to sit with the instrument-like type and rules. */
function Eye() {
  return (
    <svg viewBox="0 0 20 20" width="17" height="17" fill="none" aria-hidden="true">
      <path
        d="M1.8 10S4.6 4.8 10 4.8 18.2 10 18.2 10 15.4 15.2 10 15.2 1.8 10 1.8 10Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function EyeOff() {
  return (
    <svg viewBox="0 0 20 20" width="17" height="17" fill="none" aria-hidden="true">
      <path
        d="M1.8 10S4.6 4.8 10 4.8c1.2 0 2.3.26 3.2.66M18.2 10s-2.8 5.2-8.2 5.2c-1.2 0-2.3-.26-3.2-.66"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path d="m3.4 3.4 13.2 13.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
