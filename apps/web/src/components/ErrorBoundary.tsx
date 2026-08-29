import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Stops one bad number from blanking the entire app.
 *
 * React unmounts the whole tree when a render throws, so a single unusable
 * measurement used to leave a black page with no way back — not even to the
 * profile screen where the bad value could be corrected. This catches the
 * throw, keeps the app mounted, and names the field at fault.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Screen failed to render", error, info.componentStack);
  }

  /**
   * Keyed by location in App, so navigating away clears the error. Without a
   * reset the boundary would keep showing the failure on every other screen.
   */
  override render(): ReactNode {
    const { error } = this.state;
    if (error === null) return this.props.children;

    return (
      <section className="panel" role="alert">
        <h2>This screen could not be drawn</h2>
        <p className="empty" style={{ textAlign: "left" }}>
          A measurement produced a value the calculations cannot use, so the numbers on this
          screen were not computed.
        </p>
        <p className="hint">{error.message}</p>
        <p className="hint">
          This is usually a birth date, height or weight that was entered wrongly. Open{" "}
          <a href="/profile">Profile</a> to check them, or{" "}
          <a href="/history">History</a> to edit the entry.
        </p>
      </section>
    );
  }
}
