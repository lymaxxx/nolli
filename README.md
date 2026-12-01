# Nolli

A design tool for **wayfinding maps**: the maps on physical signs and boards. Pick an area, fetch OpenStreetMap data as layers, style it like vector artwork, set road names on a path along the road, place signs and export SVG, PDF or an Illustrator script.

Today it exists as a native macOS app. It is being rebuilt as a web app (Figma-style) with desktop wrappers for Mac, Windows and Linux, as an accessible alternative to ArcGIS Maps and MAPublisher for graphic and wayfinding designers. See [docs/WEB_REBUILD.md](docs/WEB_REBUILD.md) for the rebuild and [docs/ROADMAP.md](docs/ROADMAP.md) for what comes after.

## Repository layout

```
macos/        The current native app (SwiftUI, ~10,000 lines of Swift). Works today.
  Nolli/       Source
  scripts/build.sh  Builds Nolli.app
web/          The web rebuild. Scaffolding and text shaping only so far (see web/README.md)
docs/
  DESIGN.md         How the macOS app is built: architecture, label system, export
  WEB_REBUILD.md    Plan for the web + desktop rebuild
  ROADMAP.md        Features beyond parity, and Illustrator integration
  PROJECT_FORMAT.md The .nolli file format (the web app must open these)
  design/           The current interface: description, screenshots, tokens, HTML copy
  design/redesign/  The redesigned interface (pen.dev handoff) that the web app follows
CLAUDE.md     Context for continuing work with Claude Code
```

## Build the macOS app

Needs macOS 26 and either Xcode or the Command Line Tools (`xcode-select --install`).

```bash
cd macos
scripts/build.sh
open build/Nolli.app
```

The app is signed ad hoc, which is enough to run it on the machine that built it. It is not notarised and not ready for distribution.

## Status

What works (checked by running it): opening and saving projects, pan/zoom/rotate with tiles and vectors kept in step, OSM fetch, per-layer styling with per-field inheritance for road types, curved road labels with bend, spacing and overlap rules, edit mode, signs, and SVG, PDF and Illustrator-script export.

What has **not** been checked in the macOS app:
- Running the exported Illustrator script in Illustrator (it compiles as JavaScript only).
- Trackpad pinch, two-finger pan and twist (tested with the mouse only).
- Keyboard shortcuts (H, E, B, Space, Esc, Delete) and the number fields' arrow keys.
- Building through `xcodebuild`: the Xcode project file was edited by hand and has only been built with `swiftc`.
- Rendering speed on a Retina display (measured on a 1× display only).

The macOS app has no automated tests.

What has **not** been checked in the web core's exporters (`web/packages/core/src/export`):
- The PDF has been rasterised with `pdftoppm` and matches the SVG, but has not been opened in Acrobat or Preview.
- The Illustrator script (`jsx.ts`) has parsed as ES3-style JavaScript and run against a fake Illustrator object model in tests, but has never run in Illustrator. Live type on a path is not written; names are outlines.

The web app has 20 extra point layer kinds (toilets, ATMs, bus stops and so on) that the Mac app lacks. They are web-only for now: a project that uses one will not open in the current Mac app until its `LayerKind` enum is updated (see `docs/PROJECT_FORMAT.md`). Their Overpass queries and icons have not been checked against live data or on a real map.

The web rebuild has completed milestones M0–M6 and M8, with PDF and Illustrator export from M9. The browser and Electron editor open `.nolli` and legacy `.mapcraft` projects and save `.nolli`. The interface follows `docs/design/handover/`; the deliberate departures are listed in `docs/design/redesign/README.md`.

The phases:
- **Area:** place search, the current view or a drawn rectangle, a grouped download list with per-area counts, and per-layer Overpass fetch.
- **Style:** the layer list, the Map inspector, a road type list with order, visibility and multi-select, and the label inspectors.
- **Library:** colour schemes that can be saved, applied, edited and updated from the map; text styles and fonts.
- **Signs:**
  - place a sign by clicking the map, then move it by dragging and rotate it by its needle
  - one- or two-sided
  - the map on the face is heads-up for its facing, and all signs share one sign zoom
  - drag in the live preview to shift the map off-centre
  - each sign has a name, code, type and custom fields
- **Export:**
  - the map as SVG, PDF or Illustrator script
  - signs as any mix of PDF (one file or one per face), SVG, PNG and Illustrator, with file names from a token template, written to a folder (Chromium) or a ZIP

What has been checked: all of this in headless Chromium against prepared answers, not the live OpenStreetMap servers. Not checked:
- Export to a folder (no folder picker in headless Chromium).
- Exports opened in Illustrator, InDesign or Acrobat.
- Dark theme fidelity, a screen reader, and touch input.

Sign `code`, `type` and `fields`, and the project's `signFields` and `signFileNameTemplate`, are web-only: the Mac app ignores them and drops them when it saves. Interactive edit mode (M7) is still ahead. The latest full-flow UI audit is in `docs/audits/2026-12-full-flow.md`.

## Data and licences

- Map data © OpenStreetMap contributors, under the [ODbL](https://www.openstreetmap.org/copyright). The app shows the credit on the map; keep it in anything you publish.
- The app fetches tiles from `tile.openstreetmap.org` and queries the public Overpass API. Both have [usage policies](https://operations.osmfoundation.org/policies/tiles/) that rule out heavy or commercial-scale use. A public web app needs its own tile provider.
- **No licence has been chosen for this code yet.** Add a `LICENSE` file before making the repository public.
