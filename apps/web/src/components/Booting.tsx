import type { ReactNode } from "react";

/**
 * What the app shows before it knows anything.
 *
 * The bare word "Loading" on an empty page reads as a site that has failed, not
 * one that is working. Showing the masthead means the brand is on screen within
 * the first paint even when the network is still out, so the wait looks like
 * the app starting rather than a black screen.
 *
 * `children` replaces the loading line -- the demo uses it to say why it
 * couldn't start.
 */
export function Booting({ children }: { children?: ReactNode }) {
  return (
    <>
      <div className="shell">
        <header className="masthead">
          <div className="masthead-left">
            <img className="logo" src="/logo.png" alt="" />
            <h1 className="wordmark">
              Shape<span>shift</span>
            </h1>
          </div>
        </header>
      </div>
      <div className="tape" />
      <main className="shell">{children ?? <p className="empty">Loading…</p>}</main>
    </>
  );
}
