/**
 * The exercise library behind the name field.
 *
 * Suggestions, not a closed list: any name can be typed, and whatever you have
 * logged before is offered back alongside these. The point is that "Bench
 * press" is spelled the same way every time, because per-exercise progress is
 * matched on the name.
 */

/*
 * Saved on each exercise as plain text, so a group is only ever added here,
 * never renamed or removed: an old plan filed under it would lose its group.
 * "Core" stays for whole-trunk work (planks, carries); crunches and raises are "Abs".
 */
export const MUSCLES = [
  "Chest",
  "Back",
  "Lower back",
  "Traps",
  "Shoulders",
  "Neck",
  "Biceps",
  "Triceps",
  "Forearms",
  "Abs",
  "Obliques",
  "Core",
  "Quads",
  "Hamstrings",
  "Glutes",
  "Adductors",
  "Abductors",
  "Calves",
  "Full body",
  "Cardio",
] as const;

export const EXERCISE_LIBRARY: ReadonlyArray<{ name: string; muscle: string }> = [
  // Chest
  { name: "Bench press", muscle: "Chest" },
  { name: "Incline bench press", muscle: "Chest" },
  { name: "Dumbbell bench press", muscle: "Chest" },
  { name: "Incline dumbbell press", muscle: "Chest" },
  { name: "Chest fly", muscle: "Chest" },
  { name: "Cable crossover", muscle: "Chest" },
  { name: "Push-up", muscle: "Chest" },
  { name: "Dip", muscle: "Chest" },
  { name: "Dumbbell pullover", muscle: "Chest" },
  // Back
  { name: "Deadlift", muscle: "Back" },
  { name: "Pull-up", muscle: "Back" },
  { name: "Chin-up", muscle: "Back" },
  { name: "Lat pulldown", muscle: "Back" },
  { name: "Barbell row", muscle: "Back" },
  { name: "Dumbbell row", muscle: "Back" },
  { name: "Seated cable row", muscle: "Back" },
  { name: "T-bar row", muscle: "Back" },
  { name: "Face pull", muscle: "Back" },
  { name: "Inverted row", muscle: "Back" },
  { name: "Dumbbell deadlift", muscle: "Back" },
  { name: "Back extension", muscle: "Lower back" },
  { name: "Good morning", muscle: "Lower back" },
  { name: "Superman", muscle: "Lower back" },
  { name: "Barbell shrug", muscle: "Traps" },
  { name: "Dumbbell shrug", muscle: "Traps" },
  // Shoulders
  { name: "Overhead press", muscle: "Shoulders" },
  { name: "Dumbbell shoulder press", muscle: "Shoulders" },
  { name: "Lateral raise", muscle: "Shoulders" },
  { name: "Rear delt fly", muscle: "Shoulders" },
  { name: "Upright row", muscle: "Shoulders" },
  { name: "Arnold press", muscle: "Shoulders" },
  { name: "Front raise", muscle: "Shoulders" },
  { name: "Behind-the-neck press", muscle: "Shoulders" },
  { name: "Neck curl", muscle: "Neck" },
  { name: "Neck extension", muscle: "Neck" },
  // Arms
  { name: "Barbell curl", muscle: "Biceps" },
  { name: "Dumbbell curl", muscle: "Biceps" },
  { name: "Hammer curl", muscle: "Biceps" },
  { name: "Preacher curl", muscle: "Biceps" },
  { name: "Concentration curl", muscle: "Biceps" },
  { name: "Triceps pushdown", muscle: "Triceps" },
  { name: "Skull crusher", muscle: "Triceps" },
  { name: "Overhead triceps extension", muscle: "Triceps" },
  { name: "Close-grip bench press", muscle: "Triceps" },
  { name: "Wrist curl", muscle: "Forearms" },
  { name: "Reverse curl", muscle: "Forearms" },
  // Legs
  { name: "Back squat", muscle: "Quads" },
  { name: "Front squat", muscle: "Quads" },
  { name: "Dumbbell front squat", muscle: "Quads" },
  { name: "Hack squat", muscle: "Quads" },
  { name: "Bodyweight squat", muscle: "Quads" },
  { name: "Leg press", muscle: "Quads" },
  { name: "Bulgarian split squat", muscle: "Quads" },
  { name: "Lunge", muscle: "Quads" },
  { name: "Leg extension", muscle: "Quads" },
  { name: "Romanian deadlift", muscle: "Hamstrings" },
  { name: "Leg curl", muscle: "Hamstrings" },
  { name: "Dumbbell Romanian deadlift", muscle: "Hamstrings" },
  { name: "Reverse hyperextension", muscle: "Hamstrings" },
  { name: "Hip thrust", muscle: "Glutes" },
  { name: "Glute bridge", muscle: "Glutes" },
  { name: "Hip adduction machine", muscle: "Adductors" },
  { name: "Copenhagen plank", muscle: "Adductors" },
  { name: "Hip abduction machine", muscle: "Abductors" },
  { name: "Cable hip abduction", muscle: "Abductors" },
  { name: "Banded lateral walk", muscle: "Abductors" },
  { name: "Standing calf raise", muscle: "Calves" },
  { name: "Seated calf raise", muscle: "Calves" },
  // Abs and core
  { name: "Crunch", muscle: "Abs" },
  { name: "Cable crunch", muscle: "Abs" },
  { name: "Reverse crunch", muscle: "Abs" },
  { name: "Sit-up", muscle: "Abs" },
  { name: "Decline sit-up", muscle: "Abs" },
  { name: "Hanging leg raise", muscle: "Abs" },
  { name: "Hanging knee raise", muscle: "Abs" },
  { name: "Lying leg raise", muscle: "Abs" },
  { name: "Ab wheel rollout", muscle: "Abs" },
  { name: "Russian twist", muscle: "Obliques" },
  { name: "Side plank", muscle: "Obliques" },
  { name: "Bicycle crunch", muscle: "Obliques" },
  { name: "Cable woodchopper", muscle: "Obliques" },
  { name: "Dumbbell side bend", muscle: "Obliques" },
  { name: "Plank", muscle: "Core" },
  { name: "Dead bug", muscle: "Core" },
  { name: "Hollow body hold", muscle: "Core" },
  { name: "L-sit", muscle: "Core" },
  { name: "Pallof press", muscle: "Core" },
  { name: "Mountain climber", muscle: "Core" },
  // Other
  { name: "Kettlebell swing", muscle: "Full body" },
  { name: "Clean and press", muscle: "Full body" },
  { name: "Power clean", muscle: "Full body" },
  { name: "Farmer's carry", muscle: "Full body" },
  { name: "Rowing machine", muscle: "Cardio" },
  { name: "Treadmill", muscle: "Cardio" },
];

/** The library's muscle group for a name, if it is a library exercise. */
export function muscleFor(name: string): string | undefined {
  const key = name.trim().toLowerCase();
  return EXERCISE_LIBRARY.find((e) => e.name.toLowerCase() === key)?.muscle;
}
