# Nolli handover

Source of truth: `nolli.pen` (copy included). Shared parts are components, so edit once and every screen updates.

## Read this first: exact specs
Do not infer the design from the PNGs. Use these, in this order:
1. `tokens.json`: resolved colours, font, radius, spacing and motion values.
2. `COMPONENTS.md`: every component and variant with exact size, padding, gap, radius, colours, text size and weight, and icons. Also lists how each screen is assembled from instances.
3. `components.json` / `screens.json`: the same data, machine-readable.
4. `components.html`: HTML/CSS export of the component sheet.

Rules: if a PNG and the spec disagree, the spec wins. Do not invent components, variants or states that are not listed. Reuse the named components instead of redrawing them.
These files are generated from `nolli.pen`; regenerate them after design changes so they don't drift.

## What's in this folder
- `screens/`: every app screen.
  - `style-macos.png`, `style-windows.png`, `style-linux.png`
  - `export-macos.png`, `signs-macos.png`
  - `library-pictograms-macos.png`: Library / pictograms
  - `area-fetch-data-macos.png`: older Area screen. That screen is no longer in `nolli.pen`; the `Inspector/Area` component still is.
- `components/nolli-components.png`: the component sheet (`Nolli · Components` in the doc).
- `motion/nolli-motion.png`: the motion sheet (`Nolli · Motion` in the doc).
- `animations.css`: the motion spec as CSS (tokens, transitions, reduced motion).
- `inspector/inspector-style.png`, `road-type-list/road-type-row-variants.png`: Inspector and road type rows.

## Component structure (`Nolli · Components`)
Screens are assembled from instances. Nothing below is duplicated per screen.

- **Window chrome:** `Titlebar/macOS`, `Titlebar/Windows`, `Titlebar/Linux`, `Toolbar`, `Status Bar`.
  `Toolbar` holds three `Mode Tab` instances (Area, Style, Signs); each screen sets which one is active.
- **Panels:** `Left Panel/Layers`, `Map/Canvas`, `Inspector/Style`, `Inspector/Area`.
  Panels are thin assemblies of the parts below. They exist so the same arrangement is defined once and shared by the macOS, Windows, Linux and Export screens.
- **Inspector/Style parts:** `Inspector Header` (holds the road type list), `Inspector Tabs`, `Alert Banner`, `Override Bar`, `Inspector Section/Text`, `Inspector Section/Along the road`, `Collapsed Section` (Overlap, Halo, Shadow).
- **Inspector/Area parts:** `Area Panel Header`, `Area/Place`, `Area/Area`, `Area/Layers to download`, `Area/Fetch Section`.
- **Setting rows:** `Setting/Picker`, `Setting/Slider`, `Setting/Color`. Overridden rows show the accent dot and label.
- **Controls:** `Action Button` (outline / active / primary), `Checkbox` (off / on / mixed), `Section Header`, `Input Field`, `Layer Group Header`, `Layer Row`, `Road Type Row` (default / selected / disabled).
- **Not componentised yet:** the segmented Position row, the Signs and Library inspectors, and their left panels (each used once).

## Road type list (top of Inspector/Style)
- Lists only road types present in the area, with feature counts.
- Top-to-bottom order is the stacking order; drag the grip to reorder.
- Eye toggles a type; disabled rows are dimmed. The dot marks overrides.

## Area screen: Layers to download
- Groups: Base map (open), Transport, Services, Food & drink, Culture & leisure (closed).
- Group checkbox is tri-state; the header shows "x of y".
- Layers found in the area show counts; the rest are greyed under "Not in this area".
- Categories, counts and the absent list are placeholder data.

## Motion
The .pen format has no animation, so motion is specified in `Nolli · Motion` and implemented as a starting point in `animations.css`.
Tokens: fast 120 ms, base 180 ms, slow 240 ms, ease-out `cubic-bezier(0.2, 0, 0, 1)`.
Reduced motion keeps opacity and colour changes only.

## Sizes
Windows are 1440 wide. Style, Export, Windows and Linux are 1000 tall, Area 960, Signs and Library 900.
