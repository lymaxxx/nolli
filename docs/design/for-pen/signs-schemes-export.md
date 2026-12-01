# Brief for the pen.dev designer: Signs, color schemes, Export

Scope: three areas of the Nolli web editor that are not yet components in `nolli.pen`. Everything below was checked against the running app (built from this repository, driven in headless Chromium at 1440 × 900) and the source in `web/apps/editor/src`. Screenshots are 2880 × 1800 (1440 × 900 at 2x) and live in `screens/`.

Read first: `../handover/README.md`, `../handover/COMPONENTS.md` (the spec wins over PNGs), `../redesign/README.md` (deliberate departures: Map row in the layers panel, 1:1 preview toggle, darker small greys for contrast, no Account or Edit tool yet). Where this brief says "the spec" it means `COMPONENTS.md`.

## 1. Intro

**Nolli** is a design tool for wayfinding maps: the maps on physical signs and boards. A person picks an area, downloads OpenStreetMap data as layers, styles it like vector artwork, places signs, and exports SVG, PDF, PNG or an Illustrator script.

**Phase flow.** The toolbar has three mode tabs, Area → Style → Signs, in that order. Export is a button in the toolbar's right zone and opens a dialog over whichever phase is active. Library (color schemes, text styles, fonts) is the second tab of the left panel in Area and Style, next to Layers. After the first successful download the app moves to Style by itself; there is no other cue between phases (audit item P4).

**What this brief covers**

| Section | Where it lives |
|---|---|
| Signs phase | Left panel (sign list), map overlay (markers), right panel (Sign inspector) |
| Color schemes | Library tab of the left panel |
| Export dialog | Modal, two tabs: Whole area, Signs |

**What is built from what.** None of these three areas has its own component in `nolli.pen`. They are assembled from the spec's existing parts, with some local CSS where no part fits. When you redesign, treat this as the list of parts to extend or replace:

| Spec component | Used for |
|---|---|
| Layer Row (and its hover actions) | Sign rows in the Signs list (icon, two text lines, copy and trash actions) |
| Inspector Header | Sign inspector header (icon tile, title, subtitle). No "EDITING" list or road type rows |
| Section Header / Collapsed Section | Inspector sections: Details, Placement, Size, Artwork, Sign zoom, New sign size |
| Setting/Slider | Facing, Back facing, Label size, Icon size, Sign zoom |
| Setting/Picker (as a text field) | Name, Code, Type and custom fields use the Input Field look inside a Setting row |
| Setting/Color | Color rows inside an expanded scheme (swatch + hex) |
| Input Field | Sign search, scheme name, new field name, file name template |
| Action Button (outline, primary) | Place (+), Export signs…, Save current as new, Apply, dialog footer buttons |
| Checkbox (off, on, mixed) | Export checklist and formats. In the build these are native browser checkboxes, not the spec's 14 px Checkbox |
| Collapsed Section switch | Two-sided, Live type switch |
| Mode Tab | Area, Style, Signs tabs. The Export dialog's tab switch reuses the Left tabs pill look |
| Left Panel/Layers tabs | Layers / Library pill switch |
| Alert Banner (loosely) | Warning lines in the Export dialog use the warn colors `#9A5B00` on plain background, not the banner |
| Status Bar | Shows "Zoom 15.4 · 3 signs" and also the undo notices (see below) |

New patterns that have no spec at all: the map overlay (markers, needles, dashed frame, hint pill), the live face preview with Front/Back switch, the "Show large" overlay, the scheme "…" menu, token chips, the progress bar and file result list.

---

## 2. Signs phase

### Purpose

A **sign** is a framed, print-ready "you are here" map face at a point. It is not an arrow board.

- The map inside the face is rotated **heads-up to the sign's facing**: the facing heading points to the top of the face. Facing is degrees clockwise from north, the same convention as the map's own rotation.
- A sign may be **two-sided**. The back has its own facing (default: front + 180°). Both faces show the same extent, each turned to its own facing.
- **One shared sign zoom** applies to every sign. It scales the extent shown in all faces together. The base zoom (set in Style, Map row) sets the 1:1 line widths and type size; sign zoom multiplies on top of it.
- **Drag to offset.** In the preview, dragging moves the map inside the frame, so the face need not be centered on the marker. The offset is stored per sign and is shared by both faces.
- Sign size in mm and resolution (DPI) never change what is shown, only the output size and sharpness.

### Data each control edits

Field names are as saved in the `.nolli` file (`docs/PROJECT_FORMAT.md`). `code`, `type`, `fields`, `signFields`, `signFileNameTemplate` are web-only; the Mac app drops them on save.

| Control | Field | Notes |
|---|---|---|
| Name | `name` | Text. New signs get "Sign N" |
| Code | `code` | Short text, used in file names. Web-only |
| Type | `type` | Free text with suggestions from types already used. Web-only |
| custom fields | `fields` (per sign), `signFields` (project: the list of names) | Web-only. Values by field name |
| Facing | `rotation` | 0 to 359, whole degrees |
| Two-sided | `isDoubleSided` | Turning it on sets `backRotation` to front + 180 |
| Back facing | `backRotation` | 0 to 359 |
| Width, Height | `widthMM`, `heightMM` | 10 to 5000 mm |
| Resolution | `dpi` | 36 to 1200 |
| Label size | `labelScale` | Slider 0.25 to 4 ×, typed values 0.05 to 20 |
| Icon size | `iconScale` | Same ranges |
| Drag in preview, arrow keys, Recenter | `centerOffsetLat`, `centerOffsetLon` | Degrees from the marker to the center of the frame |
| Marker position | `lat`, `lon` | |
| Sign zoom | project `signArtworkScale` | Slider 0.1 to 5, typed values 0.05 to 20, step 0.05 |
| Base zoom (read-only here) | project `baseZoom` | Changed in Style |
| New sign size, Resolution (empty state) | project `settings.defaultWidthMM`, `defaultHeightMM`, `defaultDPI` | Used for signs placed from then on |

### Left panel

![Signs phase with no signs: empty list and empty inspector](screens/signs-01-empty-state.png)
*Empty state: list says "No signs yet.", inspector explains what a sign is, shows Sign zoom and New sign size.*

Elements, top to bottom:

1. Overline "SIGNS" and a square **+** button. The button toggles placing mode (pressed state, accent border when active).
2. Search field. Matches name, code or type, case-insensitive.
3. The list (scrolls). One row per sign, in creation order.
4. A one-line hint with an info icon, only when relevant (placing, or no signs yet).
5. **Export signs…** button, full width. Disabled while there are no signs.

**Row content:** signpost icon; first line is the code (bold, grey) followed by the name; second line is the summary "Facing 40° · 400×400 mm · two-sided". Hover, focus or selection shows two icon actions: **Duplicate** and **Delete**. The selected row has the accent-soft fill and accent text.

**Actions**

| Action | Result |
|---|---|
| Click a row | Selects the sign. Inspector and map marker follow |
| + then click on the map | Places a sign there, facing the way the map is currently turned. It is selected, and placing mode ends |
| Duplicate | Copy named "<name> copy", 24 px down and right on screen, with the same fields. The copy is selected |
| Delete | Removes the sign, shows "Deleted <name>" with Undo |
| Export signs… | Opens Export on the Signs tab with the selected sign's faces ticked (every sign if none is selected) |

**Keyboard (list):** Up/Down move the selection (roving tab stop); Enter or Space select; Delete or Backspace remove the sign and select its neighbour, keeping focus in the list. Esc cancels placing mode (anywhere).

![Long code and name in the list](screens/signs-07-long-name-and-code.png)
*A long code takes the whole title line; the name is cut off completely ("NC-P34-EXPRESS-L2-E…").*

### Map interactions

![Placing mode: hint pill and the + button pressed](screens/signs-02-placing-mode.png)
*Placing mode. The map cursor becomes a crosshair; screenshots do not capture the cursor, so it is not visible here.*

![One sign selected: marker with needle, dashed frame](screens/signs-03-sign-selected.png)
*Selected sign: row highlighted, marker with a needle, dashed blue frame showing the face's extent, hint pill, inspector with live preview.*

- **Place:** click the + button, then click the map. Crosshair cursor while placing. Hint pill at the top of the map: "Click the map to place a sign · Esc to cancel".
- **Markers:** every sign has a small round marker (white chip with a dot) and a short needle that points in its facing, drawn on the map and turning with it. The selected sign's dot is accent blue and it also shows a draggable **tip** at the end of the needle.
- **Move:** drag the marker. It keeps the grab point (no jump). One drag is one undo step.
- **Rotate:** drag the needle's tip. The facing follows the pointer and rounds to whole degrees; hold **Shift** to snap to 15°. Tip tooltip: "Drag to rotate · hold Shift to snap to 15°".
- **Two-sided:** a second, shorter needle with its own tip shows the back facing (tooltip "Drag to rotate the back").
- **Dashed frame:** only for the selected sign; the extent of its front face. It rotates with the sign's facing relative to the map. It is not drawn if sign zoom is 0.
- **Hint pill:** shown while placing, or while a sign is selected: "Drag the marker to move · drag the needle to rotate".
- **Selecting:** clicking a marker or tabbing to it selects the sign.
- **Off-screen signs** are not drawn.

**Keyboard (focused marker):** arrows nudge 1 px on screen, Shift+arrows 10 px; `[` and `]` turn the facing by -5° and +5°. Presses in a row undo together.

![Map rotated about 35 degrees with four signs](screens/signs-08-map-rotated-35deg.png)
*Map turned about 35° (Alt+drag rotates). Markers, needles and the frame turn with the map; the preview stays heads-up for the sign.*

### Right panel (Sign inspector)

Top to bottom for a selected sign:

1. **Header:** signpost tile, the sign's name (or "Untitled sign"), subtitle "Sign 1 of 3".
2. **Preview block** (272 × 208 px slot; the face is fitted inside with its aspect ratio):
   - Live canvas of the face. **Drag** to move the map inside the frame. Arrow keys nudge by 10 px (Shift 50 px). **Esc** during a drag cancels it. Double-click recenters.
   - **Front / Back** switch at top left, only for two-sided signs.
   - **Show large** (eye button, top right) opens the large overlay.
   - **Recenter** (bottom right): puts the map back at the marker. It looks disabled and does nothing when already centered.
   - Caption "Live preview · drag to reframe" on the left, size "400 × 400 mm" on the right.
   - Draw is debounced about 50 ms; errors show as an alert line inside the block.
3. **Details** (open): Name, Code, Type, then one row per custom field, then **Manage fields**.
4. **Placement:** Facing slider with degree field; Two-sided switch; Back facing slider (only when two-sided).
5. **Size:** Width, Height (mm), Resolution (DPI).
6. **Artwork:** Label size, Icon size (×).
7. **Sign zoom (all signs):** slider + field, "Applies to every sign.", and "Base zoom 14.0" with a link button **Change in Style** (goes to Style with the Map row selected).

![Back face in the preview](screens/signs-04-two-sided-back-preview.png)
*Two-sided sign with Back selected: the preview shows the back face, turned 180°.*

![Show large overlay](screens/signs-05-show-large-overlay.png)
*Show large: an overlay over the map (not the whole window) with a bar: Back to map, title, Front/Back. The inspector and list stay visible.*

![Details with two custom fields and Manage fields open](screens/signs-06-details-custom-fields-manage-open.png)
*Details with custom fields "Room" and "Level". Manage fields is open: rename inputs, delete buttons, New field name and Add.*

**Manage fields:** the toggle expands a block with the hint, one row per field (editable name and a trash button), and a "New field name" input with **Add**. Enter adds. Adding a name that exists disables Add with a tooltip. Renaming a field moves its values in every sign; a rename to an existing name or an empty one reverts. Deleting a field removes the name only: sign values are kept, so Undo and re-adding lose nothing. Delete shows "Removed field <name>" with Undo.

**Empty / nothing selected** (right panel): header "Signs" with subtitle "No signs yet" or "3 signs"; the explanation text; Sign zoom section; **New sign size** section (Size W / H, Resolution) with "Used for signs you place from now on." Sign zoom also appears at the bottom of the panel when a sign is selected.

**No project open:** a single "No project open." line.

### States to design

| State | Notes |
|---|---|
| No signs | Empty list text, empty inspector, hint "Press + then click the map to place a sign", Export signs… disabled |
| Placing | + pressed, crosshair, hint in list and pill on the map |
| Nothing selected, signs exist | Inspector text "Select a sign in the list or on the map to edit it." |
| One selected | As in the screenshot |
| Two-sided | Back needle and tip, Back facing row, Front/Back switch, "two-sided" in summary |
| Show large open | Overlay over the map; Esc or Back to map closes; focus returns to the eye button |
| Search with no match | `No signs match “text”.` |
| Preview error | Alert line in the preview block |
| Long name or code | See screenshot above |
| Many signs | The list scrolls; no grouping |
| Map rotated | See screenshot above |

### Copy

| Place | String |
|---|---|
| List overline | SIGNS |
| + button | Place a sign (tooltip while active: "Placing a sign. Press Esc to cancel") |
| Search | Search name, code or type |
| Empty list | No signs yet. |
| No match | No signs match “…”. |
| List hint, placing | Click the map to place it · Esc to cancel |
| List hint, no signs | Press + then click the map to place a sign |
| Row summary | Facing 0° · 400×400 mm · two-sided |
| Row actions | Duplicate <name>, Delete <name> |
| Footer button | Export signs… (tooltips: "Place a sign first", "Export every sign") |
| Map hint | Click the map to place a sign · Esc to cancel / Drag the marker to move · drag the needle to rotate |
| Marker tooltip | <name>, facing 0° |
| Tip tooltips | Drag to rotate · hold Shift to snap to 15° / Drag to rotate the back |
| Inspector, empty | Signs · No signs yet · A sign is a framed, print-ready face of this map at one spot. · To add one, choose + in the list, then click the map. The map inside the sign turns to face the way the sign faces. |
| Inspector, signs exist | Select a sign in the list or on the map to edit it. |
| Selected header | <name> · Sign 1 of 3 |
| Preview | Live preview · drag to reframe · 400 × 400 mm · Front · Back · Show large · Recenter |
| Recenter tooltip | Put the map back at the sign (double-click the preview) / The map is already centered on the sign |
| Large overlay | Back to map · <name> · Front · 400 × 400 mm |
| Sections | Details, Placement, Size, Artwork, Sign zoom (all signs), New sign size |
| Rows | Name, Code, Type, Facing, Two-sided, Back facing, Width, Height, Resolution, Label size, Icon size, Sign zoom, Size (W / H) |
| Sign zoom text | Applies to every sign. · Base zoom 14.0 · Change in Style |
| New sign size text | Used for signs you place from now on. |
| Manage fields | Manage fields · Custom fields appear on every sign, for room numbers, levels and similar. · New field name · Add |
| Field tooltips | A field with this name already exists / Type a name first / Delete field <name> |
| Notices (status bar, with Undo) | Deleted <name> / Removed field <name> |
| Status bar | Zoom 15.4 · 3 signs |
| No project | No project open. |

### Keyboard and accessibility that must survive

- List is one tab stop; arrows move selection; Delete removes and keeps focus.
- Markers are real buttons with labels "<name>, facing N°" and a pressed state. Focusing one selects the sign. Every marker action has a keyboard equivalent (arrows, `[`, `]`).
- Needle tips are mouse-only; the Facing slider and field in the inspector are the keyboard route.
- The preview canvas is focusable (role "application", label "Sign preview, drag or use arrow keys to move the map").
- The large overlay is non-modal but traps Tab, closes with Esc, and returns focus to its opener.
- Status lines ("Click the map to place…", "No signs yet.") are announced politely.
- Do not signal selection by color alone: the selected row and marker also change weight and shape.

### Open questions for the designer

1. **Marker look.** Today a white chip with a dot and a thin needle. Is that the final marker, and how should the front needle, back needle and tip read at zoomed-out scale where signs sit close together?
2. **Preview size.** The slot is 272 × 208 px; wide signs are small. Larger, resizable, or pinned above the sections?
3. **Where Sign zoom sits.** It is shared by all signs but sits at the bottom of the inspector, below per-sign settings (audit proposal P6: move it up or next to the preview).
4. **Narrow windows** (P2). Below about 900 px the panels crowd the map; the audit proposes hiding the left panel automatically.
5. **Phase to phase cue** (P4). Is there a "Next: Export" step or a numbered phase tab?
6. **Long names and codes.** The code can push the name out of the row entirely. Truncate the code, or put the code on the second line?
7. **Dashed frame.** It can be larger than the visible map; should it clip, or label its size?
8. **New sign size** only appears when nothing is selected, which is easy to miss. Should it move to a dialog or the empty state?
9. **Dark theme.** Dark tokens exist but have not been checked; the markers and the dashed frame need a dark treatment.
10. The empty-state hint says "Press + then click the map". There is no + key; it means the + button. Reword?

### Known limits

- **Icons (symbols) are not drawn on the map face** in the live preview or the large overlay; labels and shapes are.
- Sign `code`, `type` and `fields` are lost if the project is saved by the Mac app.
- Markers outside the visible map are not drawn.
- Not checked: touch input, a screen reader, dark theme.

---

## 3. Color schemes (Library)

Where: left panel, **Library** tab (visible in Area and Style), section "Color schemes", above Text styles and Fonts.

### The snapshot model

- A scheme is a **snapshot of every color slot** in the project at the moment you save it: the map background plus, for each layer, road color and casing, area fill and stroke, marker fill and stroke, label color and halo, and the same road and label colors for each road type. It stores colors only.
- **Apply** copies a scheme's colors onto the map (matching layers by kind and name). The map changes; the scheme does not. Apply is one undo step and shows a notice.
- A scheme changes only when you edit one of its swatches, or choose **Update from map**, which replaces its colors with the map's current ones.
- **Style edits never change a scheme.** Change a road color in Style and every scheme stays as it was.
- **Matches map** appears next to a scheme whose colors all equal the map's current colors (for slots the map has). It is a live comparison, so it appears and disappears as the map changes.
- Layer slots that no longer exist are ignored when comparing and applying.

### Row anatomy

![Library with three schemes, one marked Matches map](screens/schemes-02-list-matches-map.png)
*Three schemes. "Daylight" was just saved, so it matches the map. "Night" and "Print grey" had one color edited.*

Left to right: chevron (expand to edit colors); a strip of up to six distinct color chips from the scheme; the name, with the **Matches map** tag under it when it applies; **Apply** (outline button); **…** menu button.

- Rename in place: double-click the name, press F2, or choose Rename. Enter or blur commits, Esc cancels, an empty name is ignored.
- New schemes are named from the input beside **Save current as new**, or "Scheme N" if left empty (the placeholder shows the next name).
- Duplicate inserts "<name> copy" right below the original.

![The ... menu open](screens/schemes-03-menu-open.png)
*The … menu: Update from map, Duplicate, Rename, Delete (red).*

![A scheme expanded for editing](screens/schemes-04-expanded-for-editing.png)
*Expanded: a one-line note, then colors grouped by layer ("Map", "Transport", "Pedestrian Zones", …). Each row is a label and the standard swatch + hex field.*

![Inline rename](screens/schemes-05-rename-inline.png)
*Inline rename: the name becomes an input with its text selected. A long name is cut with an ellipsis in the row.*

![Applied notice](screens/schemes-06-applied-undo-notice.png)
*After Apply the status bar shows "Applied Night." with Undo. The map's roads now use the Night color, and "Night" shows Matches map.*

**Expanded editing.** Colors are grouped under the layer's name (and "Map" for the background). Rows are labelled Road, Casing, Fill, Stroke, Marker fill, Marker stroke, Label colour, Halo; road type colors read "<type> · road". Editing a swatch changes only the scheme, never the map, and edits to one swatch undo together.

**Menu keyboard:** opens with the … button or Down arrow; Up/Down/Home/End move; Esc closes and returns focus; Tab closes.

**Undo notices** (status bar, right, with an **Undo** button): "Applied <name>.", "Updated <name> from the map.", "Deleted <name>." Save, Duplicate, Rename and editing a swatch show no notice (but all are undoable with the toolbar Undo).

### States

| State | Notes |
|---|---|
| Empty | Hint text only; Save current as new is always available |
| List | As above |
| Matches map | Tag under the name |
| Menu open | Popover under the … button |
| Expanded | One scheme at a time; opening another closes the first |
| Renaming | Inline input |
| Applied / Updated / Deleted | Notice with Undo |

![Empty state](screens/schemes-01-empty-state.png)
*Empty state: "No color schemes yet. Save the current colors to make one."*

### Copy

| Place | String |
|---|---|
| Section title | Color schemes |
| Name input | placeholder "Scheme 4" (the next number); label "New scheme name" |
| Save button | Save current as new |
| Empty | No color schemes yet. Save the current colors to make one. |
| Row | Matches map · Apply |
| Row tooltips and labels | Edit colors of <name> · Apply scheme <name> · More actions for <name> · "<name>. Double-click or press F2 to rename." |
| Menu | Update from map · Duplicate · Rename · Delete |
| Expanded note | Editing this scheme doesn’t change the map. Apply it to see the result. |
| Slot labels | Road, Casing, Fill, Stroke, Marker fill, Marker stroke, Label colour, Halo |
| Group labels | Map (background), then each layer's name |
| Notices | Applied <name>. · Updated <name> from the map. · Deleted <name>. · Undo |

### Keyboard and accessibility that must survive

- Chevron, Apply, … and the name are all focusable. The name takes F2.
- The … button has `aria-haspopup="menu"`, the menu has role menu and items role menuitem.
- The expanded block is a labelled group, linked to its chevron by `aria-expanded` and `aria-controls`.
- The Matches map tag is text, not only a color.
- Chips are decorative; they are hidden from screen readers.

### Open questions for the designer

1. **Row width.** The left panel is 256 px wide. With the tag, Apply and … the name gets about 80 px, and "Matches map" runs right up to the Apply button (see screenshot). Two lines? Tag as a dot?
2. **Apply is destructive** (it overwrites the map's colors; only Undo recovers). Does it need a confirm, or is the notice enough?
3. **Which chips** represent a scheme? Today: the first six distinct colors sorted by key, which is arbitrary.
4. **Editing a long scheme** is a very long list in a narrow panel. Collapsible groups? A larger editor?
5. **Naming:** "Color schemes" and "Label colour" mix US and UK spellings in the same panel.
6. **Dark theme** for chips and the expanded note.
7. Should the map show it is "ahead of" a scheme (Matches map is off) with a visible "Update scheme" nudge?

### Known limits

- Schemes hold colors only: not line widths, fonts or sizes.
- Layers are matched by kind and name; renaming a layer makes its slots in older schemes unmatched.
- Saved scheme ids come from a time stamp, so two quick saves in the same millisecond would collide (not seen in use).

---

## 4. Export dialog

Opened with the toolbar's **Export** button, or **Export signs…** in the Signs panel. It is a modal dialog over a dimmed window. Esc closes it from anywhere. Clicking the dim area closes it, except during a signs export.

### Whole area | Signs switch

A two-segment switch under the title, like a tab list (arrow keys, Home, End). The title and the sentence under it change with the tab: "Export map" / "Export signs".

| Opened from | Opens on |
|---|---|
| Toolbar Export in the Signs phase, with signs | Signs |
| Toolbar Export in Area or Style, or in Signs with no signs | Whole area |
| Export signs… in the Signs panel | Signs, with the selected sign's faces ticked (all if none selected) |

The Signs tab is **disabled when the project has no signs**; the text "No signs yet. Add one in the Signs phase." shows under the switch and as a tooltip. Both bodies stay mounted, so switching tabs keeps each one's settings. The dialog does not remember the last tab between openings.

![Signs tab disabled in a project with no signs](screens/export-08-signs-tab-disabled-no-signs.png)
*Signs tab disabled, with the reason.*

### Whole area body

![Whole area, SVG selected](screens/export-01-whole-area-svg.png)
*Whole area with SVG selected (the default). Note: the status bar still shows the earlier "Applied Daylight." notice.*

- **Format cards** (radio group, three cards, arrows move): SVG "Web & Figma", PDF "Print-ready", Illustrator "Script (.jsx)".
- **Artboard (mm):** W, H, DPI fields. Defaults come from the project's new sign size (400 × 400, 300). Typed values are kept within 10 to 5000 mm and 36 to 1200 DPI. A line shows the pixel size ("4,724 × 4,724 px at 300 DPI"). Above 12,000 px on a side a warning appears: "That is a large file. Some editors will be slow to open it."
- **Fit to area** (link, top right of the row): sets the height from the width to match the area's shape. Disabled with no area.
- **Live type for curved road names** switch:
  - SVG: on writes names as `<textPath>` text along the road. Hint "Keeps names editable in Illustrator." plus, when on, "They use the viewer’s fonts, so install the project fonts first."
  - Illustrator: on writes names as live type on a path. Hint "Keeps names editable in Illustrator." or, when on, "Names stay editable in Illustrator. Install the project fonts first, or Illustrator substitutes them."
  - PDF: the switch is disabled and off; reason "PDF writes names as outlines."
  - Off for every format by default; names are outlines.
- **Footer:** Cancel; primary button named for the format: "Export SVG…", "Export PDF…", "Export script…". While running it reads "Exporting…". The file is downloaded as `<project name>.svg|pdf|jsx`. A result line follows ("Exported name.svg.") and any notes from the exporter; errors show as a warn line.

![Illustrator selected with live type on](screens/export-02-whole-area-illustrator-live-type.png)
*Illustrator with live type on: the hint now warns about fonts.*

![PDF selected, live type switch disabled with its reason](screens/export-03-whole-area-pdf-live-disabled.png)
*PDF selected: the switch is disabled and the reason is shown.*

### Signs body

![Signs tab, default state, one sign ticked](screens/export-04-signs-default.png)
*Signs tab, opened from the Signs phase with one sign selected: only its two faces are ticked, count line "2 faces from 1 sign", PDF is the one format ticked.*

- **Checklist.** "Select all" (tri-state, acts on the signs currently listed) and a **type filter** select ("All types", each type, "No type"; shown only when there are types). Each sign is a row: checkbox, code in bold, " · ", name, and at right "Type · 400 × 400 mm". Two-sided signs have an indented **Front** and **Back** checkbox pair; the sign's checkbox is tri-state over them. Long names are cut with an ellipsis.
- **Count line:** "7 faces from 4 signs" or "No faces selected".
- **Formats** (any combination): PDF (vector), SVG, PNG (pixels, at the sign’s resolution), Illustrator (.jsx).
  - **PDF files** (shown only when PDF is ticked): "One PDF with every face" (default; one multi-page file named "Sign faces.pdf") or "One PDF per face". A single face always gives one PDF named like the face.
  - **Names as live type (SVG and Illustrator)** checkbox. Off by default. PDF and PNG always have outlines or pixels.
  - If a face is too large for a browser PNG (about 200 million pixels or 32,767 px on a side), a warning appears and it will fail: "…too large for a PNG in the browser. … lower the sign’s dpi or use PDF or SVG."
- **File names:** a template input (default `{code}_{name}_{side}`) saved on the project, so it is also an undo step. Below it **token chips**: `{code}` `{name}` `{type}` `{side}` `{n}` and one per custom field. Clicking a chip inserts it at the caret. Then "Example: `A1_High Street_front.pdf`" built from the first ticked face and first ticked format. Empty tokens drop an adjacent `_` or `-`. `{side}` is empty for one-sided signs.
- **Duplicate-name warning:** when the template gives two faces the same name, they are numbered, and a warning says so with an example.
- **Delivery.** Where the browser can write to a folder (Chromium), the primary button is **Export to folder…** and **Download ZIP** is secondary, with the hint "Exporting again to the same folder replaces the files, so placed links update." Otherwise Download ZIP is the primary button. The ZIP is named `<project name> signs.zip`.
- **Progress:** "Exporting 1 of 7…" with a thin bar; the footer button becomes **Cancel export**; the whole body is disabled and the scrim does not close the dialog.
- **Result:** "Downloaded signs.zip with 7 files." (or "Wrote 7 files to the folder “name”."), any notes in warn text, then the list of file names. The Cancel button becomes **Done**.
- **Errors** show as a warn line and re-enable the dialog.
- **Disabled reason** next to the buttons when export cannot start: "Tick at least one face to export." / "Tick at least one format." / "This project has no signs yet. Add one in the Signs phase." / "No project is open."

![Formats ticked with live type on and template chips](screens/export-05-signs-formats-ticked-live-type.png)
*PDF, SVG and Illustrator ticked, live type on. Chips include the custom fields Room and Level.*

![Duplicate-name warning](screens/export-06-signs-duplicate-name-warning.png)
*Template `{type}` gives two faces the same name; they are numbered ("Directory" becomes "Directory (2)").*

![Progress while exporting](screens/export-07-signs-progress.png)
*Progress: all four formats ticked, "Exporting 1 of 7…", everything disabled, Cancel export.*

![Result after Download ZIP](screens/export-09-signs-result-after-zip.png)
*Result: the file list is longer than the dialog and is clipped at the bottom in this 900 px window (see open questions).*

### What the files look like

For the sample project (four faces of 400 × 400 mm at 100 DPI, outlines):

| File | Example name | Size (about) |
|---|---|---|
| SVG, outlines | `A1_High Street_front.svg` | 66 KB |
| PDF, one per face | `A1_High Street_front.pdf` | 111 KB |
| PNG at 100 DPI | `A1_High Street_front.png` | 330 KB |
| SVG or Illustrator, live type | `A1_High Street_front.svg` / `.jsx` | 12 KB each (names are text, not outlines) |
| Combined PDF | `Sign faces.pdf` | one file, one page per face |

Whole-area files: `<project name>.svg`, `.pdf`, `.jsx`.

How they are meant to be used:

- **Illustrator:** open the SVG or PDF directly, or run the `.jsx` with File → Scripts → Other Script…, which rebuilds the map as layers with the names in "Labels" layers as live type on a path. The `.jsx` has been parsed and run against a fake Illustrator object model in tests, but **has never been run in Illustrator** itself.
- **InDesign:** place the PDF, SVG or PNG. Exporting again to the same folder overwrites the files, so placed links update; the same file names across exports are the reason for the template.
- **Live type** uses the viewer's fonts, so the project's fonts must be installed first, or the app substitutes them.
- Nothing has been checked in Illustrator, InDesign or Acrobat.

### Copy

| Place | String |
|---|---|
| Titles | Export map · Export signs |
| Subtitles | Exports the whole map area, using the current rotation. · Each face is framed heads-up at its own facing, with the shared sign zoom. |
| Tabs | Whole area · Signs |
| Signs tab, no signs | No signs yet. Add one in the Signs phase. |
| Whole area | Format · SVG · Web & Figma · PDF · Print-ready · Illustrator · Script (.jsx) · Artboard (mm) · Fit to area · W · H · DPI |
| Live type | Live type for curved road names · Keeps names editable in Illustrator. · They use the viewer’s fonts, so install the project fonts first. · PDF writes names as outlines. · Names stay editable in Illustrator. Install the project fonts first, or Illustrator substitutes them. |
| Whole area footer | Cancel · Export SVG… · Export PDF… · Export script… · Exporting… · This project has no area to export yet. |
| Signs, checklist | Select all · All types · No type · Front · Back · No faces selected · 7 faces from 4 signs · No signs of this type. |
| Signs, formats | Formats · PDF (vector) · SVG · PNG (pixels, at the sign’s resolution) · Illustrator (.jsx) · Names as live type (SVG and Illustrator) · PDF files · One PDF with every face · One PDF per face |
| Signs, names | File names · File name template · Example: … · tick a face to see its file name |
| Duplicate warning | One face gets the same name as another face, so it is numbered, for example “Directory” becomes “Directory (2)”. Add {code} or {side} to keep names apart. (plural form for several faces) |
| Folder hint | Exporting again to the same folder replaces the files, so placed links update. |
| Buttons | Export to folder… · Download ZIP · Cancel · Cancel export · Done |
| Progress, result | Exporting 1 of 7… · Downloaded signs.zip with 7 files. · Wrote 7 files to the folder “name”. |

### Keyboard and accessibility that must survive

- Focus moves into the dialog on open (on the selected tab) and returns to the opener on close. Tab is trapped inside; Esc closes.
- The dialog is modal with a title and a described-by subtitle.
- Tabs are a proper tab list with arrow keys; the disabled Signs tab keeps its reason available as text.
- Format cards are a radio group (arrows, Space).
- Checkboxes are real checkboxes with the tri-state shown as the mixed state; each face checkbox has a label like "A1 · High Street, front".
- Progress and results are announced (status role); errors use alert.
- While exporting, controls are disabled and the scrim does not close the dialog. Esc still closes it and so stops the export without a prompt (a quirk to decide on: keep, or make Esc cancel the export first). Cancel export is the explicit way out.

### Open questions for the designer

1. **Two bodies in one dialog.** Whole area is short (dialog about 420 px wide) and Signs is tall (about 520 px wide). Keep the width change between tabs, or fix one width?
2. **Result list height.** It can push the dialog off the screen (see last screenshot). Cap it with a scroll area?
3. **Checkbox styling.** The spec's Checkbox is 14 px with 3 px radius; the build uses native checkboxes. Redraw them to the spec.
4. **Live type is a separate switch in the Whole area tab and a checkbox in the Signs tab.** Unify?
5. **Long names** in the checklist are cut and there is no tooltip. Wrap, or tooltip?
6. **Folder vs ZIP.** Chromium shows both buttons; other browsers only ZIP. Do the two states need separate layouts?
7. **File-name template.** Chips are quick but the raw `{token}` text is technical. Should the field show chips inline?
8. **Narrow window and dark theme** (P2 and the dark tokens).
9. A **preview of the final list of files** before exporting (the result list shows it only after).

### Known limits

- **Folder export works only in Chromium** (File System Access API). It was not checked here: the picker is not available in headless Chromium, so the "Export to folder…" button, its hint and the written-to-folder result were not seen. Other browsers get the ZIP only.
- **PDF writes names as outlines**, never live type. PNG is pixels.
- Live type needs the project's fonts installed on the machine that opens the file.
- PNG fails above about 200 million pixels or 32,767 px on a side; PDF and SVG have no such limit.
- Exports have not been opened in Illustrator, InDesign or Acrobat; the PDF has been rasterised with `pdftoppm` and matches the SVG.
- Signs export uses sign zoom and each sign's facing; icons are not drawn on the faces (see Signs).
- Not checked: dark theme, a screen reader, touch.
