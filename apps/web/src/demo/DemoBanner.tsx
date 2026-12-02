import { leaveDemo } from "./mode.js";
import { resetDemoData } from "./seed.js";

/**
 * Across the top of every demo screen, and not dismissible: nobody should
 * mistake sample data for their own, or wonder how to get a real account.
 */
export function DemoBanner() {
  return (
    <div className="demo-banner" role="note">
      <span>You're exploring a demo with sample data.</span>
      <span className="demo-banner-actions">
        <button
          className="btn"
          data-variant="quiet"
          type="button"
          onClick={() => {
            resetDemoData();
            window.location.reload();
          }}
        >
          Reset demo
        </button>
        <button
          className="btn"
          type="button"
          onClick={() => {
            leaveDemo();
            window.location.assign("/?register");
          }}
        >
          Create an account
        </button>
      </span>
    </div>
  );
}
