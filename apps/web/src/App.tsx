import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth.js";
import { useData } from "./data.js";
import { Dashboard } from "./screens/Dashboard.js";
import { LogEntry } from "./screens/LogEntry.js";
import { Nutrition } from "./screens/Nutrition.js";
import { Onboarding } from "./screens/Onboarding.js";
import { Phases } from "./screens/Phases.js";
import { Progress } from "./screens/Progress.js";
import { type ThemeChoice, useTheme } from "./theme.js";

function ThemeToggle() {
  const { choice, setChoice } = useTheme();
  const options: Array<[ThemeChoice, string]> = [
    ["light", "Light"],
    ["system", "Auto"],
    ["dark", "Dark"],
  ];
  return (
    <div className="toggle" role="group" aria-label="Colour theme">
      {options.map(([value, text]) => (
        <button
          key={value}
          type="button"
          aria-pressed={choice === value}
          onClick={() => setChoice(value)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

function PageHead({ title, lead }: { title: string; lead?: string }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {lead !== undefined && <p>{lead}</p>}
    </header>
  );
}

function AccountMenu() {
  const { user, signOut } = useAuth();
  if (user === null) return null;
  return (
    <div className="row" style={{ gap: 8 }}>
      <span className="phase-dates" title={user.email}>
        {user.email}
      </span>
      <button className="btn" data-variant="quiet" type="button" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}

export function App() {
  const { loading, profile, activePhase } = useData();

  if (loading) {
    return (
      <div className="shell">
        <p className="empty">Loading…</p>
      </div>
    );
  }

  // Without a profile the equations have no height, sex or age to work with, and
  // without a phase they have no goal or activity level. Onboarding creates both,
  // so it is the whole app until they exist -- which is what lets every screen
  // below take a non-null profile and phase.
  if (profile === null || activePhase === null) {
    return (
      <>
        <div className="shell">
          <header className="masthead">
            <h1 className="wordmark">
              Shape<span>shift</span>
            </h1>
            <AccountMenu />
          </header>
        </div>
        <div className="tape" />
        <div className="shell">
          <PageHead
            title="Set up your profile"
            lead="The body-fat and metabolic equations need these four things. They are stored against your account and visible only to you."
          />
          <Onboarding />
        </div>
      </>
    );
  }

  return (
    <>
      <div className="shell">
        <header className="masthead">
          <h1 className="wordmark">
            Shape<span>shift</span>
          </h1>
          <nav className="nav">
            <NavLink to="/" end>
              Dashboard
            </NavLink>
            <NavLink to="/progress">Progress</NavLink>
            <NavLink to="/nutrition">Nutrition</NavLink>
            <NavLink to="/phases">Phases</NavLink>
            <NavLink to="/log">Log</NavLink>
            <NavLink to="/profile">Profile</NavLink>
          </nav>
          <div className="row" style={{ gap: 10 }}>
            <ThemeToggle />
            <AccountMenu />
          </div>
        </header>
      </div>

      {/* The tape rule: gradations, like the instrument this app stands in for. */}
      <div className="tape" />

      <main className="shell">
        <Routes>
          <Route path="/" element={<Dashboard profile={profile} phase={activePhase} />} />
          <Route
            path="/progress"
            element={
              <>
                <PageHead
                  title="Progress"
                  lead="Single readings are estimates. What you are looking for is the slope."
                />
                <Progress profile={profile} phase={activePhase} />
              </>
            }
          />
          <Route
            path="/nutrition"
            element={
              <>
                <PageHead
                  title="Nutrition targets"
                  lead="Calculated from your latest entry. Every figure names the equation behind it."
                />
                <Nutrition profile={profile} phase={activePhase} />
              </>
            }
          />
          <Route
            path="/log"
            element={
              <>
                <PageHead title="Log an entry" lead="Weight is required. Everything else is optional." />
                <LogEntry profile={profile} />
              </>
            }
          />
          <Route
            path="/phases"
            element={
              <>
                <PageHead
                  title="Phases"
                  lead="Cuts, bulks, rebuilds — each with its own goal, all on one timeline."
                />
                <Phases />
              </>
            }
          />
          <Route
            path="/profile"
            element={
              <>
                <PageHead title="Profile" lead="Your body facts. Changing these recalculates every entry you have logged. Goals live on phases." />
                <Onboarding existing={profile} />
              </>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>

        <p className="disclaimer">
          These are population-level estimates, not medical advice or diagnosis. Circumference-based
          body fat carries roughly ±3–4% error against hydrostatic weighing.
        </p>
      </main>
    </>
  );
}
