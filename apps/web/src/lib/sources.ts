/**
 * Every published source behind a number the app shows, in one list.
 *
 * Primary sources wherever one exists: the paper that published an equation,
 * not a calculator site that reproduces it. Where the app makes its own choice
 * -- a 20% deficit, fat at 25% of calories -- it says so in `ownChoices`
 * rather than borrowing authority for it.
 */

export interface Source {
  /** Short citation: authors, year, title. */
  cite: string;
  /** Where it appears in the app. */
  usedFor: string;
  url: string;
}

export interface SourceGroup {
  title: string;
  sources: Source[];
}

export const SOURCE_GROUPS: readonly SourceGroup[] = [
  {
    title: "Body composition",
    sources: [
      {
        cite: "World Health Organization. Body mass index (BMI).",
        usedFor: "BMI and its categories",
        url: "https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index",
      },
      {
        cite: "Hodgdon JA, Beckett MB (1984). Prediction of percent body fat for U.S. Navy men from body circumferences and height. Naval Health Research Center.",
        usedFor: "Body fat for men (US Navy method)",
        url: "https://doi.org/10.21236/ada143890",
      },
      {
        cite: "Hodgdon JA, Beckett MB (1984). Prediction of percent body fat for U.S. Navy women from body circumferences and height. Naval Health Research Center.",
        usedFor: "Body fat for women (US Navy method)",
        url: "https://doi.org/10.21236/ada146456",
      },
      {
        cite: "Kouri EM, Pope HG, Katz DL, Oliva P (1995). Fat-free mass index in users and nonusers of anabolic-androgenic steroids. Clin J Sport Med 5(4).",
        usedFor: "FFMI and its height normalisation",
        url: "https://doi.org/10.1097/00042752-199510000-00003",
      },
      {
        cite: "Ashwell M, Gunn P, Gibson S (2012). Waist-to-height ratio is a better screening tool than waist circumference and BMI. Obesity Reviews 13(3).",
        usedFor: "Waist-to-height ratio",
        url: "https://doi.org/10.1111/j.1467-789X.2011.00952.x",
      },
      {
        cite: "NICE (2025). Overweight and obesity management, NG246 — recommendation 1.1.10.",
        usedFor: "Waist-to-height categories: 0.5 increased, 0.6 high",
        url: "https://www.nice.org.uk/guidance/ng246",
      },
    ],
  },
  {
    title: "Energy and targets",
    sources: [
      {
        cite: "Mifflin MD, St Jeor ST, et al. (1990). A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr 51(2).",
        usedFor: "BMR when body fat is unknown",
        url: "https://doi.org/10.1093/ajcn/51.2.241",
      },
      {
        cite: "McArdle WD, Katch FI, Katch VL. Exercise Physiology: Nutrition, Energy, and Human Performance. Wolters Kluwer.",
        usedFor: "BMR from lean mass (Katch-McArdle), once body fat is known",
        url: "https://www.omnicalculator.com/health/bmr",
      },
      {
        cite: "Activity-level multipliers (1.2 to 1.9), as commonly used with Mifflin-St Jeor.",
        usedFor: "Maintenance calories (TDEE); there is no single primary source for these factors",
        url: "https://fitnessvolt.com/tdee-calculator/activity-level-guide/",
      },
      {
        cite: "Jäger R, et al. (2017). International Society of Sports Nutrition position stand: protein and exercise. JISSN 14:20.",
        usedFor: "Protein ranges: 1.4–2.0 g/kg, and 2.3–3.1 g/kg of lean mass on a cut; protein per meal in the sample diets",
        url: "https://doi.org/10.1186/s12970-017-0177-8",
      },
      {
        cite: "Loucks AB, Thuma JR (2003). Luteinizing hormone pulsatility is disrupted at a threshold of energy availability in regularly menstruating women. J Clin Endocrinol Metab 88(1).",
        usedFor: "The 30 kcal/kg lean mass energy-availability threshold",
        url: "https://doi.org/10.1210/jc.2002-020369",
      },
      {
        cite: "Mountjoy M, et al. (2023). International Olympic Committee consensus statement on Relative Energy Deficiency in Sport (REDs). Br J Sports Med 57.",
        usedFor: "How low energy availability is described and its warning signs",
        url: "https://doi.org/10.1136/bjsports-2023-106994",
      },
    ],
  },
  {
    title: "Food and nutrients",
    sources: [
      {
        cite: "Max Rubner-Institut (2025). Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. CC BY 4.0.",
        usedFor: "Generic foods, their calories, macros, fibre and iron; every food in the sample diets",
        url: "https://blsdb.de",
      },
      {
        cite: "Open Food Facts contributors. Open Food Facts database. ODbL.",
        usedFor: "Packaged products by barcode or name — community-entered label data",
        url: "https://world.openfoodfacts.org/data",
      },
      {
        cite: "Regulation (EU) No 1169/2011 on the provision of food information to consumers, Annex XIV.",
        usedFor: "Energy conversion factors behind label and food-table calories; kJ to kcal",
        url: "https://eur-lex.europa.eu/eli/reg/2011/1169/oj",
      },
      {
        cite: "DGE/ÖGE (2024). Referenzwerte für die Nährstoffzufuhr — Eisen.",
        usedFor: "Iron reference: 11 mg men; 16, 14 or 11 mg women by menstrual status; 27 pregnant; 16 breastfeeding",
        url: "https://www.dge.de/wissenschaft/referenzwerte/eisen/",
      },
      {
        cite: "DGE. Referenzwerte für die Nährstoffzufuhr — Ballaststoffe.",
        usedFor: "Fibre: at least 30 g a day for adults",
        url: "https://www.dge.de/wissenschaft/referenzwerte/ballaststoffe/",
      },
      {
        cite: "EFSA Panel on Dietetic Products, Nutrition, and Allergies (2010). Scientific Opinion on Dietary reference values for water. EFSA Journal 8(3):1459.",
        usedFor: "Water: 2.0 L a day for women and 2.5 L for men from food and drinks; 2.3 L pregnant, 2.7 L breastfeeding",
        url: "https://doi.org/10.2903/j.efsa.2010.1459",
      },
      {
        cite: "EFSA Panel on Dietetic Products, Nutrition and Allergies (2015). Scientific Opinion on the safety of caffeine. EFSA Journal 13(5):4102.",
        usedFor: "Caffeine: 400 mg a day for adults, 200 mg in pregnancy and breastfeeding; caffeine in the preset drinks",
        url: "https://doi.org/10.2903/j.efsa.2015.4102",
      },
    ],
  },
  {
    title: "Diets",
    sources: [
      {
        cite: "Aragon AA, et al. (2017). International Society of Sports Nutrition position stand: diets and body composition. JISSN 14:16.",
        usedFor: "Definitions of high-protein, low-carb, keto, low-fat and time-restricted eating",
        url: "https://doi.org/10.1186/s12970-017-0174-y",
      },
      {
        cite: "DGE (2024). Gut essen und trinken — die DGE-Empfehlungen.",
        usedFor: "How the sample days are composed: vegetables at main meals, wholegrains, pulses, plant oils",
        url: "https://www.dge.de/gesunde-ernaehrung/gut-essen-und-trinken/dge-empfehlungen/",
      },
      {
        cite: "Estruch R, et al. (2018). Primary prevention of cardiovascular disease with a Mediterranean diet supplemented with extra-virgin olive oil or nuts (PREDIMED). N Engl J Med 378.",
        usedFor: "The Mediterranean days",
        url: "https://doi.org/10.1056/NEJMoa1800389",
      },
      {
        cite: "Moro T, et al. (2016). Effects of eight weeks of time-restricted feeding (16/8) … in resistance-trained males. J Transl Med 14.",
        usedFor: "The 16:8 days",
        url: "https://doi.org/10.1186/s12967-016-1044-0",
      },
    ],
  },
  {
    title: "Training",
    sources: [
      {
        cite: "Epley B (1985). Poundage Chart. Boyd Epley Workout, Lincoln, NE.",
        usedFor: "Estimated one-rep max",
        url: "https://en.wikipedia.org/wiki/One-repetition_maximum#Epley_formula",
      },
      {
        cite: "Brzycki M (1993). Strength testing — predicting a one-rep max from reps-to-fatigue. JOPERD 64(1).",
        usedFor: "Estimated one-rep max, alongside Epley",
        url: "https://doi.org/10.1080/07303084.1993.10606684",
      },
    ],
  },
  {
    title: "Meal photos",
    sources: [
      {
        cite: "Bossard L, Guillaumin M, Van Gool L (2014). Food-101 — mining discriminative components with random forests. ECCV.",
        usedFor: "The 101 dishes the photo guess can name",
        url: "https://doi.org/10.1007/978-3-319-10599-4_29",
      },
      {
        cite: "Swin Transformer fine-tuned on Food-101, ONNX build. Apache-2.0.",
        usedFor: "The model that runs on your phone to guess the dish",
        url: "https://huggingface.co/onnx-community/swin-finetuned-food101-ONNX",
      },
    ],
  },
  {
    title: "Supplements",
    sources: [
      {
        cite: "Ribeiro F, Longobardi I, Perim P, et al. (2021). Timing of creatine supplementation around exercise: a real concern? Nutrients 13(8):2844.",
        usedFor: "Creatine: no firm evidence for a best time; some favours after exercise over before",
        url: "https://doi.org/10.3390/nu13082844",
      },
      {
        cite: "MedlinePlus, U.S. National Library of Medicine. Vitamin D.",
        usedFor: "Vitamin D: absorbed better with a meal or snack containing some fat",
        url: "https://medlineplus.gov/vitamind.html",
      },
      {
        cite: "NIH Office of Dietary Supplements. The Scoop, February 2024.",
        usedFor: "Omega-3: fish oil is better absorbed with a meal",
        url: "https://ods.od.nih.gov/pubs/Scoop_February_2024.pdf",
      },
      {
        cite: "NIH Office of Dietary Supplements. Frequently Asked Questions.",
        usedFor: "Calcium: calcium carbonate is absorbed best with food",
        url: "https://ods.od.nih.gov/HealthInformation/ODS_Frequently_Asked_Questions.aspx",
      },
      {
        cite: "MedlinePlus Medical Encyclopedia, U.S. National Library of Medicine. Taking iron supplements.",
        usedFor: "Iron: best absorbed on an empty stomach, with a little food if it upsets yours",
        url: "https://medlineplus.gov/ency/article/007478.htm",
      },
      {
        cite: "MedlinePlus Drug Information, U.S. National Library of Medicine. Magnesium gluconate.",
        usedFor: "Magnesium: taken with meals to prevent side effects",
        url: "https://medlineplus.gov/druginfo/meds/a601072.html",
      },
    ],
  },
];

/** Choices the app makes itself, with no single source to point to. */
export const OWN_CHOICES: readonly string[] = [
  "A cut is set 20% below maintenance and a bulk 10% above. These are common, moderate defaults, in line with the ISSN's advice that slower loss preserves more muscle — not a published formula.",
  "Fat is set at 25% of calories after protein, and carbohydrate fills the rest.",
  "Exercise energy for energy availability is estimated as what your activity level adds over a sedentary day, not measured.",
  "The sample diet days are composed for ShapeShift from food-table values; they are not copied from a published meal plan.",
  "Training programs in the Plans library each link to their own source.",
  "Drinks are counted against four fifths of EFSA's water intake, assuming about a fifth comes from food.",
  "Supplement suggestions set the clock time themselves: 07:30 before a meal, 13:00 with one, 09:00 when the meal doesn't matter. The sources speak to food, not to the hour — change it to suit your day.",
  "A multivitamin is suggested with a meal because most contain vitamin D, which absorbs better with some fat. No source found gives a rule for multivitamins as a whole.",
  "Preset drinks use typical values for a plain version — a protein shake is one 30 g scoop of whey in 300 ml of water. Save your own from the label for exact figures.",
];
