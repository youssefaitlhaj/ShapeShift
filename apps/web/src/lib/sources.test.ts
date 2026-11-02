import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SOURCE_GROUPS } from "./sources.js";

const all = SOURCE_GROUPS.flatMap((g) => g.sources);

describe("the sources page", () => {
  it("links every source over https, once", () => {
    for (const s of all) expect(s.url, s.cite).toMatch(/^https:\/\//);
    expect(new Set(all.map((s) => s.cite)).size).toBe(all.length);
  });

  it("says what each source is used for", () => {
    for (const s of all) expect(s.usedFor.trim(), s.cite).not.toBe("");
  });

  /*
   * A citation added in code but not on the page would leave users unable to
   * check that number. Every DOI and reference URL cited in the engine, the diet
   * library, the drinks and the supplements has to appear here too.
   */
  it("covers every reference cited in the calculation code and the diets", () => {
    const listed = all.map((s) => s.url).join("\n");
    const files = [
      ...readdirSync(new URL("../../../../packages/core/src/", import.meta.url))
        .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
        .map((f) => new URL(`../../../../packages/core/src/${f}`, import.meta.url)),
      new URL("./diets.ts", import.meta.url),
      new URL("./drinks.ts", import.meta.url),
      new URL("./supplements.ts", import.meta.url),
    ];
    const cited = new Set<string>();
    for (const file of files) {
      for (const m of readFileSync(file, "utf8").matchAll(/(?:doi\.org\/|doi\/full\/|articles\/)(10\.[^\s"')]+)/g)) {
        cited.add(m[1]!);
      }
    }
    expect(cited.size).toBeGreaterThan(0);
    for (const doi of cited) expect(listed, doi).toContain(doi);
  });
});
