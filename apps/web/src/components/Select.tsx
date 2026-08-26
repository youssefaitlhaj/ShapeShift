import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePopover } from "./usePopover.js";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

/**
 * A select whose open list is ours to style.
 *
 * A native <select> renders its popup through the operating system, which no
 * stylesheet can reach -- so on this page the closed control matched the app and
 * the open list did not. This is the standard listbox pattern instead: a button
 * that owns a listbox, wired up with the roles and keys people expect from a
 * select, so nothing is lost by leaving the native element behind.
 */
export function Select<T extends string>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
}: {
  id?: string | undefined;
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  ariaLabel?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(() => options.findIndex((o) => o.value === value));
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const close = useCallback(() => setOpen(false), []);
  usePopover(rootRef, open, close);

  const selected = options.find((o) => o.value === value);

  // Opening should land on the current choice, not the top of the list.
  useEffect(() => {
    if (open) setActive(Math.max(0, options.findIndex((o) => o.value === value)));
  }, [open, options, value]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({
      block: "nearest",
    });
  }, [open, active]);

  function commit(index: number) {
    const option = options[index];
    if (option !== undefined) onChange(option.value);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) {
      // Down/Up/Enter/Space all open a native select; match that.
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActive((i) => Math.min(options.length - 1, i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case "Home":
        event.preventDefault();
        setActive(0);
        break;
      case "End":
        event.preventDefault();
        setActive(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        commit(active);
        break;
      case "Tab":
        // Tabbing away commits nothing and closes, like a native select.
        setOpen(false);
        break;
      default:
        break;
    }
  }

  return (
    <div className="select" ref={rootRef}>
      <button
        type="button"
        id={id}
        className="select-button"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
      >
        <span className="select-value">{selected?.label ?? ""}</span>
        <Chevron open={open} />
      </button>

      {open && (
        <ul
          className="select-list"
          id={listId}
          ref={listRef}
          role="listbox"
          aria-label={ariaLabel}
          tabIndex={-1}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              data-active={index === active}
              className="select-option"
              // pointerdown, not click: the document-level pointerdown listener
              // that closes the popover fires first, and a click handler would
              // never run.
              onPointerDown={(e) => {
                e.preventDefault();
                commit(index);
              }}
              onPointerEnter={() => setActive(index)}
            >
              <span>{option.label}</span>
              {option.value === value && <Tick />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      aria-hidden="true"
      style={{ transform: open ? "rotate(180deg)" : undefined, flex: "none" }}
    >
      <path
        d="m4 6 4 4 4-4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Tick() {
  return (
    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">
      <path
        d="m3.5 8.5 3 3 6-7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
