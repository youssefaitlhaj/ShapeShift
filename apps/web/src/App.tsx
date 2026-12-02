import { type ReactNode, Suspense, lazy, useEffect } from "react";
import { useTheme } from "./theme.js";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AccountMenu } from "./components/AccountMenu.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { AppNav, QuickLog, TabBar, useQuickLog } from "./components/AppNav.js";
import { SyncStatus } from "./components/SyncStatus.js";
import { useData } from "./data.js";
import { Dashboard } from "./screens/Dashboard.js";
import { History } from "./screens/History.js";
import { LogEntry } from "./screens/LogEntry.js";
import { Nutrition } from "./screens/Nutrition.js";
import { Onboarding } from "./screens/Onboarding.js";
import { ProfileScreen } from "./screens/ProfileScreen.js";
import { Settings } from "./screens/Settings.js";
import { Sources } from "./screens/Sources.js";
import { Phases } from "./screens/Phases.js";
import { ActiveWorkout } from "./screens/ActiveWorkout.js";
import { PlanEditor } from "./screens/PlanEditor.js";
import { ProgramLibrary } from "./screens/ProgramLibrary.js";
import { Training } from "./screens/Training.js";
import { EditWorkout, WorkoutDetail } from "./screens/WorkoutDetail.js";
import { WorkoutHistory } from "./screens/WorkoutHistory.js";
import { BODY_LINKS, NUTRITION_LINKS, SectionNav, TRAINING_LINKS } from "./components/SectionNav.js";
import { Diets } from "./screens/Diets.js";
import { FoodLog } from "./screens/FoodLog.js";
import { MealEditor } from "./screens/MealEditor.js";
import { Drinks } from "./screens/Drinks.js";
import { Supplements } from "./screens/Supplements.js";
import { MyMeals } from "./screens/MyMeals.js";
import { SavedMealEditor } from "./screens/SavedMealEditor.js";
import { SpotifyCallback } from "./screens/SpotifyCallback.js";
import { useWorkoutDraft } from "./lib/useWorkoutDraft.js";

import { isReady } from "./storage/types.js";

/*
 * Progress is the only screen that draws charts, and the charting library is
 * the single heaviest thing the app ships -- roughly two thirds of the bundle.
 * Loaded eagerly it sat in front of the *first* paint, so opening the sign-in
 * screen meant first downloading and parsing a charting engine to render a
 * password field. Split out, it is fetched when someone actually asks for a
 * chart, and prefetched on hover before they do.
 */
const loadProgress = () => import("./screens/Progress.js");
const Progress = lazy(async () => ({ default: (await loadProgress()).Progress }));

/* Per-lift charts use the same library, so they wait for it the same way. */
const loadExerciseProgress = () => import("./screens/ExerciseProgress.js");
const ExerciseProgress = lazy(async () => ({
  default: (await loadExerciseProgress()).ExerciseProgress,
}));

function PageHead({ title, lead }: { title: string; lead?: string }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      {lead !== undefined && <p>{lead}</p>}
    </header>
  );
}

/** Every training screen: its heading, then the section's own tabs. */
function TrainingPage({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  const { draft } = useWorkoutDraft();
  return (
    <>
      <PageHead title={title} {...(lead !== undefined ? { lead } : {})} />
      <SectionNav label="Training" links={TRAINING_LINKS} live={draft !== null ? "/training/workout" : undefined} />
      {children}
    </>
  );
}

/** Every nutrition screen: its heading, then the section's tabs. */
function NutritionPage({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <>
      <PageHead title={title} {...(lead !== undefined ? { lead } : {})} />
      <SectionNav label="Nutrition" links={NUTRITION_LINKS} />
      {children}
    </>
  );
}

/** Body screens: progress, history and phases, with the section's tabs. */
function BodyPage({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <>
      <PageHead title={title} {...(lead !== undefined ? { lead } : {})} />
      <SectionNav label="Body" links={BODY_LINKS} />
      {children}
    </>
  );
}

function Wordmark() {
  return (
    <>
      <img className="logo" src="/logo.png" alt="" />
      <span className="wordmark">
        Shape<span>shift</span>
      </span>
    </>
  );
}

export function App() {
  const { loading, profile, activePhase } = useData();
  // The boundary is keyed by path: navigating away from a screen that threw
  // remounts it clean, so one bad screen never traps you on the error state.
  const { pathname } = useLocation();
  const quick = useQuickLog();
  const { setChoice } = useTheme();

  // A theme picked on another device arrives with the profile.
  const syncedTheme = profile?.theme;
  useEffect(() => {
    if (syncedTheme !== undefined) setChoice(syncedTheme);
  }, [syncedTheme, setChoice]);

  /*
   * Fetch the chart chunk once the browser is otherwise idle. Splitting it out
   * of the first paint is the point; making someone wait for it when they then
   * click Progress would just move the delay somewhere else. By the time it is
   * asked for it is normally already cached.
   */
  useEffect(() => {
    const idle = window.requestIdleCallback?.bind(window) ?? ((fn: () => void) => window.setTimeout(fn, 1500));
    idle(() => void loadProgress());
  }, []);

  if (loading) {
    return (
      <div className="shell">
        <p className="empty">Loading…</p>
      </div>
    );
  }

  /*
   * Registration creates the profile, so a signed-in account without one means
   * the record is genuinely missing rather than merely unfinished. Say so
   * instead of dropping into a setup form that would have nothing to save onto.
   */
  if (profile === null) {
    return (
      <div className="shell">
        <p className="empty">
          Your profile couldn't be loaded. Try signing out and back in.
        </p>
      </div>
    );
  }

  /*
   * Height and a phase are what the equations still need. isReady proving the
   * height exists is what lets every screen below take a ReadyProfile rather
   * than re-checking for itself.
   */
  if (!isReady(profile) || activePhase === null) {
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
            <AccountMenu />
          </header>
        </div>
        <div className="tape" />
        <div className="shell">
          <PageHead
            title="Your height"
            lead="One more thing before the equations can work."
          />
          <Onboarding profile={profile} />
        </div>
      </>
    );
  }

  return (
    <div className="frame">
      {/* Wide screens: the sidebar. Phones: a slim top bar and the tab bar. */}
      <aside className="side">
        <Link className="masthead-left" to="/" aria-label="ShapeShift — today">
          <Wordmark />
        </Link>
        <AppNav variant="side" onLog={quick.show} />
        <div className="side-foot">
          <SyncStatus />
          <AccountMenu />
        </div>
      </aside>
      <TabBar onLog={quick.show} />
      {quick.open && <QuickLog onClose={quick.hide} />}

      <div className="frame-main">
      <header className="topbar">
        <Link className="masthead-left" to="/" aria-label="ShapeShift — today">
          <Wordmark />
        </Link>
        <div className="masthead-right">
          <SyncStatus />
          <AccountMenu />
        </div>
      </header>

      <main className="shell">
        <ErrorBoundary key={pathname}>
        <Routes>
          <Route path="/" element={<Dashboard profile={profile} phase={activePhase} />} />
          <Route
            path="/progress"
            element={
              <BodyPage title="Progress" lead="Single readings are estimates. What you are looking for is the slope.">
                <Suspense fallback={<p className="empty">Drawing your charts…</p>}>
                  <Progress profile={profile} phase={activePhase} />
                </Suspense>
              </BodyPage>
            }
          />
          <Route
            path="/nutrition"
            element={
              <NutritionPage
                title="Nutrition targets"
                lead="Calculated from your latest entry. Every figure names the equation behind it."
              >
                <Nutrition profile={profile} phase={activePhase} />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/log"
            element={
              <NutritionPage title="Food log" lead="What you ate, meal by meal, against your targets.">
                <FoodLog profile={profile} phase={activePhase} />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/meals/new"
            element={
              <NutritionPage title="New meal" lead="Photograph the plate, then add what's on it gram by gram.">
                <MealEditor />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/meals/:id"
            element={
              <NutritionPage title="Meal" lead="Change a portion, add what you missed, or remove it.">
                <MealEditor />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/drinks"
            element={
              <NutritionPage title="Drinks" lead="Water, coffee, shakes and the rest — how much, and what's in it.">
                <Drinks profile={profile} />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/supplements"
            element={
              <NutritionPage title="Supplements" lead="What you take, when to take it, and which days you did.">
                <Supplements />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/my-meals"
            element={
              <NutritionPage title="My meals" lead="Meals you have often, put together once and logged in a tap.">
                <MyMeals />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/my-meals/new"
            element={
              <NutritionPage title="New meal" lead="A name and what's in it. You can change portions each time you log it.">
                <SavedMealEditor />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/my-meals/:id"
            element={
              <NutritionPage title="My meal" lead="Change what's in it, rename it, or delete it.">
                <SavedMealEditor />
              </NutritionPage>
            }
          />
          <Route
            path="/nutrition/diets"
            element={
              <NutritionPage
                title="Diets"
                lead="Sample days for cutting, maintaining and bulking — sized to your target. All halal; vegetarian and vegan marked."
              >
                <Diets profile={profile} phase={activePhase} />
              </NutritionPage>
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
            path="/history"
            element={
              <BodyPage title="History" lead="Everything you have logged. Correct a reading or remove one.">
                <History profile={profile} phase={activePhase} />
              </BodyPage>
            }
          />
          {/* Same form as /log, with the entry loaded into it. */}
          <Route
            path="/log/:id"
            element={
              <>
                <PageHead
                  title="Edit entry"
                  lead="Changing a measurement recalculates every figure derived from it."
                />
                <LogEntry profile={profile} />
              </>
            }
          />
          <Route
            path="/phases"
            element={
              <BodyPage title="Phases" lead="Cuts, bulks, rebuilds — each with its own goal, all on one timeline.">
                <Phases />
              </BodyPage>
            }
          />
          <Route
            path="/training"
            element={
              <TrainingPage
                title="Training"
                lead="Plans, workouts and every set you've lifted — weight, reps and effort."
              >
                <Training profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/workout"
            element={
              <TrainingPage title="Workout" lead="Tick each set as you finish it. The rest timer starts itself.">
                <ActiveWorkout profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/plans/new"
            element={
              <TrainingPage title="New plan" lead="A reusable workout: the exercises, their sets and reps, and how long to rest.">
                <PlanEditor profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/programs"
            element={
              <TrainingPage
                title="Plans"
                lead="Proven programs to start from. Add the workouts you want and they become your own plans — change anything."
              >
                <ProgramLibrary />
              </TrainingPage>
            }
          />
          <Route
            path="/training/plans/:id"
            element={
              <TrainingPage title="Edit plan" lead="Changes apply the next time you start it. Workouts already logged keep what you did.">
                <PlanEditor profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/history"
            element={
              <TrainingPage title="Workout history" lead="Every session you've finished, newest first.">
                <WorkoutHistory profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/workouts/:id"
            element={
              <TrainingPage title="Workout">
                <WorkoutDetail profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/workouts/:id/edit"
            element={
              <TrainingPage title="Edit workout" lead="Correct a set, the date or how long it took.">
                <EditWorkout profile={profile} />
              </TrainingPage>
            }
          />
          <Route
            path="/training/exercises"
            element={
              <TrainingPage title="Exercises" lead="Records and trends for each lift. Pick one to see how it has moved.">
                <Suspense fallback={<p className="empty">Drawing your charts…</p>}>
                  <ExerciseProgress profile={profile} />
                </Suspense>
              </TrainingPage>
            }
          />
          <Route
            path="/profile"
            element={
              <>
                <PageHead
                  title="Profile"
                  lead="You, your body, and the phase you are training in."
                />
                <ProfileScreen />
              </>
            }
          />
          <Route
            path="/settings"
            element={
              <>
                <PageHead title="Settings" lead="Units, appearance, music and your password." />
                <Settings />
              </>
            }
          />
          <Route
            path="/sources"
            element={
              <>
                <PageHead
                  title="Sources & disclaimer"
                  lead="Where every number in ShapeShift comes from — and why none of them should be taken as exact."
                />
                <Sources />
              </>
            }
          />
          <Route path="/spotify" element={<SpotifyCallback />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </ErrorBoundary>

        <p className="disclaimer">
          Every figure here is an estimate from published equations and food data, and may not be correct for you —
          circumference body fat alone carries roughly ±3–4% error. Not medical advice or diagnosis.{" "}
          <Link to="/sources">Sources &amp; full disclaimer</Link>
        </p>
      </main>
      </div>
    </div>
  );
}
