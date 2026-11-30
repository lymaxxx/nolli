import { describe, expect, it } from "vitest";
import { categoryOf, LAYER_CATEGORIES } from "./categories";
import { LayerKindSchema } from "./layers";

describe("layer categories", () => {
  it("lists every layer kind in exactly one category", () => {
    const listed = LAYER_CATEGORIES.flatMap((c) => c.kinds);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...LayerKindSchema.options].sort());
  });

  it("has no empty category and unique ids", () => {
    for (const c of LAYER_CATEGORIES) expect(c.kinds.length).toBeGreaterThan(0);
    expect(new Set(LAYER_CATEGORIES.map((c) => c.id)).size).toBe(
      LAYER_CATEGORIES.length,
    );
  });

  it("finds the category of a kind", () => {
    expect(categoryOf("atms").displayName).toBe("Services");
    expect(categoryOf("roads").id).toBe("base_map");
  });
});
