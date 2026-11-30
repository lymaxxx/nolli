import type { LayerKind } from "./layers";

/** A named group of layer kinds, for menus that would otherwise be one long list. */
export interface LayerCategory {
  id: string;
  displayName: string;
  kinds: readonly LayerKind[];
}

/** The groups in menu order. Every layer kind belongs to exactly one. */
export const LAYER_CATEGORIES: readonly LayerCategory[] = [
  {
    id: "base_map",
    displayName: "Base map",
    kinds: [
      "roads",
      "buildings",
      "water",
      "parks",
      "pedestrian_zones",
      "plazas",
      "background",
    ],
  },
  {
    id: "transport",
    displayName: "Transport",
    kinds: [
      "transport",
      "bus_stops",
      "bicycle_parking",
      "parking",
      "fuel",
      "ev_charging",
    ],
  },
  {
    id: "services",
    displayName: "Services",
    kinds: [
      "toilets",
      "atms",
      "banks",
      "post_offices",
      "police",
      "drinking_water",
      "information",
    ],
  },
  {
    id: "food_drink",
    displayName: "Food & drink",
    kinds: ["dining", "cafes", "bars"],
  },
  { id: "shopping", displayName: "Shopping", kinds: ["shopping"] },
  {
    id: "culture_leisure",
    displayName: "Culture & leisure",
    kinds: [
      "landmarks",
      "cinemas",
      "theatres",
      "museums",
      "libraries",
      "viewpoints",
      "playgrounds",
      "sports",
    ],
  },
  {
    id: "health_education",
    displayName: "Health & education",
    kinds: ["healthcare", "education"],
  },
  { id: "stay", displayName: "Stay", kinds: ["accommodation"] },
];

/** The category a layer kind is listed under. */
export function categoryOf(kind: LayerKind): LayerCategory {
  const category = LAYER_CATEGORIES.find((c) => c.kinds.includes(kind));
  if (!category) throw new Error(`Layer kind ${kind} is in no category.`);
  return category;
}
