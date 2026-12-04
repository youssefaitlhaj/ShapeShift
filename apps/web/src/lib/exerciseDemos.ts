import { useEffect, useState } from "react";

/**
 * How-to demos for library exercises: a start and an end photo, and the steps.
 *
 * From Free Exercise DB (github.com/yuhonas/free-exercise-db), which is public
 * domain (Unlicense). `photos` is the dataset's id, which is also the folder
 * under public/exercises. Names typed by hand have no demo.
 */
export interface ExerciseDemo {
  photos: string;
  steps: string[];
}

export type Demos = Record<string, ExerciseDemo>;

let loaded: Demos | undefined;
let loading: Promise<Demos> | undefined;

// The steps are ~80 KB, so they load as their own chunk the first time a screen asks.
function loadDemos(): Promise<Demos> {
  loading ??= import("./exerciseDemos.json").then((m) => (loaded = m.default as Demos));
  return loading;
}

export function demoFor(demos: Demos, name: string): ExerciseDemo | undefined {
  const key = name.trim().toLowerCase();
  return Object.entries(demos).find(([n]) => n.toLowerCase() === key)?.[1];
}

export function demoPhoto(demo: ExerciseDemo, frame: 0 | 1): string {
  return `/exercises/${demo.photos}/${frame}.jpg`;
}

/** Every demo, by library name; undefined until loaded. */
export function useExerciseDemos(): Demos | undefined {
  const [demos, setDemos] = useState(loaded);
  useEffect(() => {
    if (demos === undefined) loadDemos().then(setDemos, () => undefined);
  }, [demos]);
  return demos;
}

/** The demo for an exercise name; undefined while loading or when there is none. */
export function useExerciseDemo(name: string): ExerciseDemo | undefined {
  const demos = useExerciseDemos();
  return demos === undefined ? undefined : demoFor(demos, name);
}
