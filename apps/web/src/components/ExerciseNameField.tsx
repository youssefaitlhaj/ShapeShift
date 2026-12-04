import { useCallback, useEffect, useId, useRef, useState } from "react";
import { demoFor, useExerciseDemos } from "../lib/exerciseDemos.js";
import { EXERCISE_LIBRARY } from "../lib/exercises.js";
import { HowToDialog, PlayIcon } from "./HowToButton.js";
import { usePopover } from "./usePopover.js";

/** Enough to scroll through; a longer list is a search that needs more letters. */
const MAX_SUGGESTIONS = 40;

/**
 * A free-text exercise name with suggestions.
 *
 * Suggestions are what you have logged before, then the library. Offering your
 * own names first is what keeps "Bench press" from quietly becoming "Bench"
 * next week and splitting its history in two.
 *
 * A combobox rather than a <datalist>: the native list is drawn by the
 * operating system, so it could never match the rest of the app -- the same
 * reason <Select> exists. The popup reuses Select's own list and option styles.
 */
export function ExerciseNameField({
  value,
  onChange,
  known,
  id,
  placeholder = "Bench press",
  ariaLabel,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  known: string[];
  id?: string | undefined;
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  autoFocus?: boolean | undefined;
}) {
  const [open, setOpen] = useState(false);
  // -1 means nothing highlighted, so Enter still submits the surrounding form.
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const demos = useExerciseDemos();
  // Held here, not in the list: opening it closes the list, which would unmount it.
  const [howTo, setHowTo] = useState<string | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    setActive(-1);
  }, []);
  usePopover(rootRef, open, close);

  const mine = new Set(known.map((n) => n.toLowerCase()));
  const all = [
    ...known.map((name) => ({ name, note: "Logged" })),
    ...EXERCISE_LIBRARY.filter((e) => !mine.has(e.name.toLowerCase())).map((e) => ({
      name: e.name,
      note: e.muscle,
    })),
  ];

  const query = value.trim().toLowerCase();
  const options = (
    query === ""
      ? all
      : [
          // Names that start with what you typed first, then any that contain it.
          ...all.filter((o) => o.name.toLowerCase().startsWith(query)),
          ...all.filter((o) => !o.name.toLowerCase().startsWith(query) && o.name.toLowerCase().includes(query)),
        ]
  )
    // Nothing to suggest once the name is already exactly one of them.
    .filter((o) => o.name.toLowerCase() !== query)
    .slice(0, MAX_SUGGESTIONS);

  const showing = open && options.length > 0;

  useEffect(() => {
    if (!showing || active < 0) return;
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [showing, active]);

  function choose(name: string) {
    onChange(name);
    close();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) setOpen(true);
      setActive((i) => Math.min(options.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (event.key === "Enter" && showing && active >= 0) {
      // Taking a suggestion is its own action; it must not also submit.
      event.preventDefault();
      choose(options[active]!.name);
    } else if (event.key === "Tab") {
      close();
    }
  }

  return (
    <div className="select combo" ref={rootRef}>
      <input
        id={id}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={showing ? listId : undefined}
        aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        maxLength={80}
        autoFocus={autoFocus}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
      />

      {showing && (
        <ul className="select-list" id={listId} ref={listRef} role="listbox" aria-label="Exercise suggestions">
          {options.map((option, index) => (
            <li
              key={option.name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              data-active={index === active}
              className="select-option"
              // On click, as in Select, so a finger can scroll the list without
              // picking what it lands on; mousedown is held back to keep focus in the field.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(option.name)}
              onPointerEnter={() => setActive(index)}
            >
              <span className="select-value">{option.name}</span>
              <span className="combo-note">{option.note}</span>
              {demos !== undefined && demoFor(demos, option.name) !== undefined && (
                <button
                  type="button"
                  className="combo-howto"
                  aria-label={`How to do ${option.name}`}
                  aria-haspopup="dialog"
                  onClick={(e) => {
                    e.stopPropagation();
                    close();
                    setHowTo(option.name);
                  }}
                >
                  <PlayIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {howTo !== null && <HowToDialog name={howTo} onClose={() => setHowTo(null)} />}
    </div>
  );
}
