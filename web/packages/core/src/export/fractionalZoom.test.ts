import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { computeLabelLayout } from "../layout/labels";
import { loadProject, serializeProject } from "../project/project";
import { compileScene } from "../render/scene";
import { worldPoint } from "../projection/projection";
import { notoSans, notoSansArabic } from "../testing/fonts";
import { TextMeasurer } from "../text/metrics";
import { FontRegistry } from "../text/registry";
import { exportProjection, exportSVG } from "./svg";

const fixtures = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../layout/fixtures",
);
const font = notoSans();
const registry = new FontRegistry({
  regular: [font, notoSansArabic()],
  bold: [font, notoSansArabic()],
});
registry.add("Noto Sans", "Regular", font);
const measurer = new TextMeasurer(registry);

function projectAt(baseZoom: number) {
  const loaded = loadProject(
    readFileSync(path.join(fixtures, "macos-noto-project.json"), "utf8"),
  );
  return {
    ...loaded,
    baseZoom,
    boundingBox: {
      minLat: 54.6625,
      minLon: -2.7525,
      maxLat: 54.6685,
      maxLon: -2.7475,
    },
  };
}

describe("a fractional base zoom", () => {
  it("compiles the scene at the fractional zoom, not a rounded one", () => {
    const p = projectAt(15.3);
    const scene = compileScene(p.layers, p.baseZoom);
    expect(scene.baseZoom).toBe(15.3);
    expect(scene.featureCount).toBeGreaterThan(0);
    const a = worldPoint(54.66, -2.75, 15.3);
    const b = worldPoint(54.66, -2.75, 15);
    expect(a.x / b.x).toBeCloseTo(2 ** 0.3, 10);
  });

  it("places labels at the fractional zoom, scaled from the integer zoom", () => {
    const at = computeLabelLayout(projectAt(15.3).layers, 15.3, 1, measurer);
    const base = computeLabelLayout(projectAt(15).layers, 15, 1, measurer);
    expect(at.lineLabels.length + at.pointLabels.length).toBeGreaterThan(0);
    const lineLength = at.lineLabels[0]?.line.length;
    const baseLength = base.lineLabels[0]?.line.length;
    expect(lineLength).toBeDefined();
    expect(baseLength).toBeDefined();
    expect(lineLength! / baseLength!).toBeCloseTo(2 ** 0.3, 6);
  });

  it("exports SVG with finite numbers and scales by the zoom difference", () => {
    const p = projectAt(15.3);
    const options = {
      widthMM: 100,
      heightMM: 100,
      dpi: 96,
      text: "outlines" as const,
    };
    const layout = computeLabelLayout(p.layers, p.baseZoom, 1, measurer);
    const svg = exportSVG(p, layout, measurer, options);
    expect(svg).toContain("<svg");
    expect(svg).not.toMatch(/NaN|Infinity/);
    const { projection, scale } = exportProjection(p, options);
    expect(scale).toBeCloseTo(2 ** (projection.zoom - 15.3), 10);
  });

  it("survives save and reopen as 15.3", () => {
    const reopened = loadProject(serializeProject(projectAt(15.3)));
    expect(reopened.baseZoom).toBe(15.3);
  });
});
