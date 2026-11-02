import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { localStore } from "./storage/localStore.js";
import type {
  Drink,
  DrinkLog,
  Supplement,
  SupplementLog,
  Entry,
  FavoriteFood,
  Meal,
  Phase,
  Profile,
  SavedMeal,
  Store,
  TrainingPlan,
  Workout,
} from "./storage/types.js";
import { activePhase as findActivePhase, phaseForEntry, sortPhases } from "./lib/phases.js";

interface DataContextValue {
  loading: boolean;
  profile: Profile | null;
  phases: Phase[];
  /** The phase you are in now -- the one still open. */
  activePhase: Phase | null;
  entries: Entry[];
  /** Most recent entry, or null when nothing is logged yet. */
  latest: Entry | null;
  /** The entry before `latest`, for "since last time" deltas. */
  previous: Entry | null;
  /** Which phase an entry falls in, resolved from its date. */
  phaseOf(entry: Entry): Phase | null;
  saveProfile(profile: Profile): Promise<void>;
  savePhase(phase: Phase): Promise<void>;
  /** Closes the open phase and opens this one. */
  startPhase(phase: Phase): Promise<void>;
  deletePhase(id: string): Promise<void>;
  saveEntry(entry: Entry): Promise<void>;
  deleteEntry(id: string): Promise<void>;
  /** Training plans, alphabetical. */
  plans: TrainingPlan[];
  /** Logged workouts, oldest first. */
  workouts: Workout[];
  savePlan(plan: TrainingPlan): Promise<void>;
  /**
   * Several plans at once. The writes start in the same tick, so the app
   * remounts once for the lot instead of once per plan mid-way through.
   */
  savePlans(plans: TrainingPlan[]): Promise<void>;
  deletePlan(id: string): Promise<void>;
  saveWorkout(workout: Workout): Promise<void>;
  deleteWorkout(id: string): Promise<void>;
  /** Everything eaten, oldest day first. */
  meals: Meal[];
  saveMeal(meal: Meal): Promise<void>;
  /** Several meals at once -- a whole sample day copied into the log. */
  saveMeals(meals: Meal[]): Promise<void>;
  deleteMeal(id: string): Promise<void>;
  /** Saved meals, alphabetical. */
  savedMeals: SavedMeal[];
  saveSavedMeal(meal: SavedMeal): Promise<void>;
  deleteSavedMeal(id: string): Promise<void>;
  favoriteFoods: FavoriteFood[];
  saveFavoriteFood(food: FavoriteFood): Promise<void>;
  deleteFavoriteFood(id: string): Promise<void>;
  /** Saved drinks, alphabetical. */
  drinks: Drink[];
  saveDrink(drink: Drink): Promise<void>;
  deleteDrink(id: string): Promise<void>;
  /** Everything drunk, oldest day first. */
  drinkLogs: DrinkLog[];
  saveDrinkLog(log: DrinkLog): Promise<void>;
  deleteDrinkLog(id: string): Promise<void>;
  /** Saved supplements, alphabetical. */
  supplements: Supplement[];
  saveSupplement(supplement: Supplement): Promise<void>;
  deleteSupplement(id: string): Promise<void>;
  /** Every dose taken, oldest day first. */
  supplementLogs: SupplementLog[];
  saveSupplementLog(log: SupplementLog): Promise<void>;
  deleteSupplementLog(id: string): Promise<void>;
}

function sortPlans(plans: TrainingPlan[]): TrainingPlan[] {
  return [...plans].sort((a, b) => a.name.localeCompare(b.name));
}

function byName<T extends { name: string }>(records: T[]): T[] {
  return [...records].sort((a, b) => a.name.localeCompare(b.name));
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({
  children,
  store = localStore,
}: {
  children: ReactNode;
  /** Injectable so tests, and later the API-backed store, can swap it. */
  store?: Store;
}) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [favoriteFoods, setFavoriteFoods] = useState<FavoriteFood[]>([]);
  const [drinks, setDrinks] = useState<Drink[]>([]);
  const [drinkLogs, setDrinkLogs] = useState<DrinkLog[]>([]);
  const [supplements, setSupplements] = useState<Supplement[]>([]);
  const [supplementLogs, setSupplementLogs] = useState<SupplementLog[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [p, ph, e, pl, w, m, sm, ff, dr, dl, su, sl] = await Promise.all([
        store.getProfile(),
        store.listPhases(),
        store.listEntries(),
        store.listPlans(),
        store.listWorkouts(),
        store.listMeals(),
        store.listSavedMeals(),
        store.listFavoriteFoods(),
        store.listDrinks(),
        store.listDrinkLogs(),
        store.listSupplements(),
        store.listSupplementLogs(),
      ]);
      if (cancelled) return;
      setProfile(p);
      setPhases(sortPhases(ph));
      setEntries(e);
      setPlans(sortPlans(pl));
      setWorkouts(w);
      setMeals(m);
      setSavedMeals(byName(sm));
      setFavoriteFoods(byName(ff));
      setDrinks(byName(dr));
      setDrinkLogs(dl);
      setSupplements(byName(su));
      setSupplementLogs(sl);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [store]);

  const refreshPhases = useCallback(async () => {
    setPhases(sortPhases(await store.listPhases()));
  }, [store]);

  const saveProfile = useCallback(
    async (next: Profile) => {
      await store.saveProfile(next);
      setProfile(next);
    },
    [store],
  );

  const savePhase = useCallback(
    async (phase: Phase) => {
      await store.savePhase(phase);
      await refreshPhases();
    },
    [store, refreshPhases],
  );

  const startPhase = useCallback(
    async (phase: Phase) => {
      // Close the phase you are leaving before opening the new one, so there is
      // never a moment with two open phases on disk.
      const current = findActivePhase(phases);
      if (current !== null && current.id !== phase.id) {
        await store.savePhase({ ...current, endedAt: phase.startedAt });
      }
      await store.savePhase(phase);
      await refreshPhases();
    },
    [store, phases, refreshPhases],
  );

  const deletePhase = useCallback(
    async (id: string) => {
      await store.deletePhase(id);
      await refreshPhases();
    },
    [store, refreshPhases],
  );

  const saveEntry = useCallback(
    async (entry: Entry) => {
      await store.saveEntry(entry);
      setEntries(await store.listEntries());
    },
    [store],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      await store.deleteEntry(id);
      setEntries(await store.listEntries());
    },
    [store],
  );

  const savePlan = useCallback(
    async (plan: TrainingPlan) => {
      await store.savePlan(plan);
      setPlans(sortPlans(await store.listPlans()));
    },
    [store],
  );

  const savePlans = useCallback(
    async (next: TrainingPlan[]) => {
      await Promise.all(next.map((plan) => store.savePlan(plan)));
      setPlans(sortPlans(await store.listPlans()));
    },
    [store],
  );

  const deletePlan = useCallback(
    async (id: string) => {
      await store.deletePlan(id);
      setPlans(sortPlans(await store.listPlans()));
    },
    [store],
  );

  const saveWorkout = useCallback(
    async (workout: Workout) => {
      await store.saveWorkout(workout);
      setWorkouts(await store.listWorkouts());
    },
    [store],
  );

  const deleteWorkout = useCallback(
    async (id: string) => {
      await store.deleteWorkout(id);
      setWorkouts(await store.listWorkouts());
    },
    [store],
  );

  const saveMeal = useCallback(
    async (meal: Meal) => {
      await store.saveMeal(meal);
      setMeals(await store.listMeals());
    },
    [store],
  );

  const saveMeals = useCallback(
    async (next: Meal[]) => {
      await Promise.all(next.map((meal) => store.saveMeal(meal)));
      setMeals(await store.listMeals());
    },
    [store],
  );

  const deleteMeal = useCallback(
    async (id: string) => {
      await store.deleteMeal(id);
      setMeals(await store.listMeals());
    },
    [store],
  );

  const saveSavedMeal = useCallback(
    async (meal: SavedMeal) => {
      await store.saveSavedMeal(meal);
      setSavedMeals(byName(await store.listSavedMeals()));
    },
    [store],
  );

  const deleteSavedMeal = useCallback(
    async (id: string) => {
      await store.deleteSavedMeal(id);
      setSavedMeals(byName(await store.listSavedMeals()));
    },
    [store],
  );

  const saveFavoriteFood = useCallback(
    async (food: FavoriteFood) => {
      await store.saveFavoriteFood(food);
      setFavoriteFoods(byName(await store.listFavoriteFoods()));
    },
    [store],
  );

  const deleteFavoriteFood = useCallback(
    async (id: string) => {
      await store.deleteFavoriteFood(id);
      setFavoriteFoods(byName(await store.listFavoriteFoods()));
    },
    [store],
  );

  const saveDrink = useCallback(
    async (drink: Drink) => {
      await store.saveDrink(drink);
      setDrinks(byName(await store.listDrinks()));
    },
    [store],
  );

  const deleteDrink = useCallback(
    async (id: string) => {
      await store.deleteDrink(id);
      setDrinks(byName(await store.listDrinks()));
    },
    [store],
  );

  const saveDrinkLog = useCallback(
    async (log: DrinkLog) => {
      await store.saveDrinkLog(log);
      setDrinkLogs(await store.listDrinkLogs());
    },
    [store],
  );

  const deleteDrinkLog = useCallback(
    async (id: string) => {
      await store.deleteDrinkLog(id);
      setDrinkLogs(await store.listDrinkLogs());
    },
    [store],
  );

  const saveSupplement = useCallback(
    async (supplement: Supplement) => {
      await store.saveSupplement(supplement);
      setSupplements(byName(await store.listSupplements()));
    },
    [store],
  );

  const deleteSupplement = useCallback(
    async (id: string) => {
      await store.deleteSupplement(id);
      setSupplements(byName(await store.listSupplements()));
    },
    [store],
  );

  const saveSupplementLog = useCallback(
    async (log: SupplementLog) => {
      await store.saveSupplementLog(log);
      setSupplementLogs(await store.listSupplementLogs());
    },
    [store],
  );

  const deleteSupplementLog = useCallback(
    async (id: string) => {
      await store.deleteSupplementLog(id);
      setSupplementLogs(await store.listSupplementLogs());
    },
    [store],
  );

  const value = useMemo<DataContextValue>(
    () => ({
      loading,
      profile,
      phases,
      activePhase: findActivePhase(phases),
      entries,
      // Entries arrive oldest-first from the store.
      latest: entries.length > 0 ? entries[entries.length - 1]! : null,
      previous: entries.length > 1 ? entries[entries.length - 2]! : null,
      phaseOf: (entry: Entry) => phaseForEntry(phases, entry),
      saveProfile,
      savePhase,
      startPhase,
      deletePhase,
      saveEntry,
      deleteEntry,
      plans,
      workouts,
      savePlan,
      savePlans,
      deletePlan,
      saveWorkout,
      deleteWorkout,
      meals,
      saveMeal,
      saveMeals,
      deleteMeal,
      savedMeals,
      saveSavedMeal,
      deleteSavedMeal,
      favoriteFoods,
      saveFavoriteFood,
      deleteFavoriteFood,
      drinks,
      saveDrink,
      deleteDrink,
      drinkLogs,
      saveDrinkLog,
      deleteDrinkLog,
      supplements,
      saveSupplement,
      deleteSupplement,
      supplementLogs,
      saveSupplementLog,
      deleteSupplementLog,
    }),
    [
      loading,
      profile,
      phases,
      entries,
      saveProfile,
      savePhase,
      startPhase,
      deletePhase,
      saveEntry,
      deleteEntry,
      plans,
      workouts,
      savePlan,
      savePlans,
      deletePlan,
      saveWorkout,
      deleteWorkout,
      meals,
      saveMeal,
      saveMeals,
      deleteMeal,
      savedMeals,
      saveSavedMeal,
      deleteSavedMeal,
      favoriteFoods,
      saveFavoriteFood,
      deleteFavoriteFood,
      drinks,
      saveDrink,
      deleteDrink,
      drinkLogs,
      saveDrinkLog,
      deleteDrinkLog,
      supplements,
      saveSupplement,
      deleteSupplement,
      supplementLogs,
      saveSupplementLog,
      deleteSupplementLog,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (ctx === null) throw new Error("useData must be used inside a DataProvider");
  return ctx;
}
