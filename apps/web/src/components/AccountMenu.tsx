import { useCallback, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth.js";
import { useData } from "../data.js";
import { usePopover } from "./usePopover.js";
import { isDemo } from "../demo/mode.js";
import { useSync } from "../sync.js";
import { ConfirmDialog } from "./ConfirmDialog.js";

/** Initials, as the fallback when no picture has been uploaded. */
function initials(first: string | null, last: string | null, email: string): string {
  const a = first?.trim()[0] ?? "";
  const b = last?.trim()[0] ?? "";
  const both = `${a}${b}`.toUpperCase();
  return both !== "" ? both : (email[0] ?? "?").toUpperCase();
}

/**
 * `size` is optional on purpose.
 *
 * Left out, the size comes from CSS, which is what lets the masthead avatar
 * track the menu button it sits beside -- both read the same --control token,
 * so they cannot drift apart. An inline width would always win over that rule
 * and pin the avatar to one size on every device.
 */
export function Avatar({ size }: { size?: number }) {
  const { user } = useAuth();
  const { profile } = useData();
  if (user === null) return null;

  const style = size === undefined ? undefined : { width: size, height: size };
  if (profile?.avatar !== undefined) {
    return <img className="avatar" style={style} src={profile.avatar} alt="" />;
  }
  return (
    <span className="avatar avatar-initials" style={style} aria-hidden="true">
      {initials(user.firstName, user.lastName, user.email)}
    </span>
  );
}

/**
 * The account button and its menu.
 *
 * A menu rather than three separate header links: profile, settings and signing
 * out are all "things about me", and grouping them keeps the masthead to one
 * control no matter how many account screens exist later.
 */
export function AccountMenu() {
  const { user, signOut } = useAuth();
  const { pending } = useSync();
  const [open, setOpen] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const close = useCallback(() => setOpen(false), []);
  usePopover(rootRef, open, close);

  if (user === null) return null;

  const demo = isDemo();

  // Send them home first: signing out from a screen that needs a session would
  // otherwise render one frame against no data.
  const logOut = () => {
    setConfirmOut(false);
    navigate("/");
    void signOut();
  };
  const displayName = demo
    ? "Demo account"
    : user.firstName !== null && user.firstName !== ""
      ? `${user.firstName} ${user.lastName ?? ""}`.trim()
      : (user.username ?? user.email);

  return (
    <div className="account" ref={rootRef}>
      <button
        type="button"
        className="account-btn"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Your account"
      >
        <Avatar />
      </button>

      {open && (
        <div className="account-menu" role="menu">
          <div className="account-who">
            <Avatar size={40} />
            <span>
              <span className="account-name">{displayName}</span>
              <span className="account-sub">{demo ? "Sample data" : user.email}</span>
            </span>
          </div>

          <Link className="account-item" role="menuitem" to="/profile" onClick={close}>
            Profile
          </Link>
          <Link className="account-item" role="menuitem" to="/settings" onClick={close}>
            Settings
          </Link>
          <Link className="account-item" role="menuitem" to="/sources" onClick={close}>
            Sources &amp; disclaimer
          </Link>
          <button
            type="button"
            className="account-item"
            role="menuitem"
            onClick={() => {
              close();
              // Logging out deletes this device's copy, so unsent changes would go with it.
              if (!demo && pending > 0) setConfirmOut(true);
              else logOut();
            }}
          >
            {/* In the demo, signOut leaves the demo. */}
            {demo ? "Leave demo" : "Log out"}
          </button>
        </div>
      )}

      {confirmOut && (
        <ConfirmDialog
          eyebrow="Log out"
          title="Changes haven't uploaded yet"
          confirmLabel="Log out anyway"
          tone="danger"
          onConfirm={logOut}
          onCancel={() => setConfirmOut(false)}
        >
          <p>
            {pending === 1 ? "1 change" : `${pending} changes`} on this device haven't reached your account yet. Logging out
            removes your data from this device, and those changes with it. Connect to the internet and pull down to sync
            first to keep them.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
