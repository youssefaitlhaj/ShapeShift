import { Select } from "./Select.js";

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, m) => String(m).padStart(2, "0"));
const toOptions = (values: string[]) => values.map((v) => ({ value: v, label: v }));
const HOUR_OPTIONS = toOptions(HOURS);
const MINUTE_OPTIONS = toOptions(MINUTES);

/**
 * A 24-hour "HH:MM" time from two of the app's own selects.
 *
 * Not <input type="time">: its picker is drawn by the phone and ignores the
 * theme, the same reason DateField and Select exist.
 */
export function TimeField({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) {
  const [hour = "08", minute = "00"] = value.split(":");
  return (
    <div className="time-field">
      <Select id={id} ariaLabel="Hour" value={hour} options={HOUR_OPTIONS} onChange={(h) => onChange(`${h}:${minute}`)} />
      <span aria-hidden="true">:</span>
      <Select ariaLabel="Minute" value={minute} options={MINUTE_OPTIONS} onChange={(m) => onChange(`${hour}:${m}`)} />
    </div>
  );
}
