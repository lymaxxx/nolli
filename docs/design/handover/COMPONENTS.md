# Nolli component spec

Generated from `nolli.pen`. Values are resolved (no variable names). If this file and a PNG disagree, this file wins. Do not invent components or states that are not listed here.

## Tokens

| Token | Value |
|---|---|
| `mc-accent` | `#2563EB` |
| `mc-accent-soft` | `#EAF1FF` |
| `mc-warn-bg` | `#FFF6E5` |
| `mc-warn-fg` | `#9A5B00` |
| `mc-ok` | `#16A34A` |
| `mc-hairline` | `#ECECEE` |
| `mc-field` | `#F4F4F5` |
| `mc-text` | `#18181B` |
| `mc-text-2` | `#71717A` |
| `mc-text-3` | `#A1A1AA` |
| `mc-chrome` | `#EDEDF0` |
| `J:--white` (shadcn lib) | `#FFFFFF` |
| `J:--border` (shadcn lib) | `#E5E5E5` |

Font: Inter. Sizes 10 caption, 11 small, 12 body, 13 control, 15 title. Weights 400 / 500 / 600. Icons: lucide.

Radius: checkbox 3, fields/buttons/rows 6, primary button 8, alert 8. Inspector 300 wide, left panel 256, titlebar 40, toolbar 52, status bar 24.

## Components

### Titlebar/macOS

- frame `Titlebar/macOS` width=fill_container, height=40, alignItems=end, fill=#EDEDF0
  - frame `App cluster` height=40, gap=10, padding=0/10/0/14, alignItems=center
    - frame `Window controls` gap=8, padding=0/6/0/0
      - ellipse `Light` 12x12, fill=#FF5F57
      - ellipse `Light` 12x12, fill=#FEBC2E
      - ellipse `Light` 12x12, fill=#28C840
    - frame `App menu` height=28, gap=7, padding=0/8/0/4, alignItems=center, cornerRadius=6
      - frame `Nolli mark` width=20, height=20, justifyContent=center, alignItems=center, cornerRadius=6, fill=#2563EB
        - text `` "N", 12px/700, fill=#FFFFFF
      - text `` "Nolli", 13px/700, fill=#18181B
      - icon `` lucide:chevron-down, 12x12, fill=#A1A1AA
  - frame `Project tabs` gap=2, padding=0/0/0/2, alignItems=end
    - frame `Tab: Penrith` height=34, gap=8, padding=0/10/0/12, alignItems=center, cornerRadius=8/8/0/0, fill=#FFFFFF
      - icon `` lucide:map, 14x14, fill=#2563EB
      - text `` "Penrith", 12px/600, fill=#18181B
      - ellipse `Saved dot` 6x6, fill=#16A34A
      - frame `Close` width=18, height=18, justifyContent=center, alignItems=center, cornerRadius=4
        - icon `` lucide:x, 12x12, fill=#A1A1AA
    - frame `Tab: Harbour district` height=34, gap=8, padding=0/10/0/12, alignItems=center, cornerRadius=8/8/0/0, fill=#00000000
      - icon `` lucide:map, 14x14, fill=#A1A1AA
      - text `` "Harbour district", 12px/500, fill=#71717A
      - frame `Close` width=18, height=18, justifyContent=center, alignItems=center, cornerRadius=4
        - icon `` lucide:x, 12x12, fill=#A1A1AA
    - frame `New project` width=30, height=34, justifyContent=center, alignItems=center
      - icon `` lucide:plus, 14x14, fill=#71717A
  - frame `Drag region` width=fill_container, height=1
  - frame `Account cluster` height=40, gap=6, padding=0/12/0/10, alignItems=center
    - frame `Help` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:circle-question-mark, 16x16, fill=#71717A
    - frame `Settings` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:settings, 16x16, fill=#71717A
    - frame `Account` width=26, height=26, justifyContent=center, alignItems=center, cornerRadius=13, fill=#EAF1FF
      - icon `` lucide:user, 14x14, fill=#2563EB

### Titlebar/Windows

- frame `Titlebar/Windows` width=fill_container, height=40, alignItems=end, fill=#EDEDF0
  - frame `App cluster` height=40, gap=10, padding=0/10, alignItems=center
    - frame `App menu` height=28, gap=7, padding=0/8/0/4, alignItems=center, cornerRadius=6
      - frame `Nolli mark` width=20, height=20, justifyContent=center, alignItems=center, cornerRadius=6, fill=#2563EB
        - text `` "N", 12px/700, fill=#FFFFFF
      - text `` "Nolli", 13px/700, fill=#18181B
      - icon `` lucide:chevron-down, 12x12, fill=#A1A1AA
  - frame `Project tabs` gap=2, padding=0/0/0/2, alignItems=end
    - frame `Tab: Penrith` height=34, gap=8, padding=0/10/0/12, alignItems=center, cornerRadius=8/8/0/0, fill=#FFFFFF
      - icon `` lucide:map, 14x14, fill=#2563EB
      - text `` "Penrith", 12px/600, fill=#18181B
      - ellipse `Saved dot` 6x6, fill=#16A34A
      - frame `Close` width=18, height=18, justifyContent=center, alignItems=center, cornerRadius=4
        - icon `` lucide:x, 12x12, fill=#A1A1AA
    - frame `Tab: Harbour district` height=34, gap=8, padding=0/10/0/12, alignItems=center, cornerRadius=8/8/0/0, fill=#00000000
      - icon `` lucide:map, 14x14, fill=#A1A1AA
      - text `` "Harbour district", 12px/500, fill=#71717A
      - frame `Close` width=18, height=18, justifyContent=center, alignItems=center, cornerRadius=4
        - icon `` lucide:x, 12x12, fill=#A1A1AA
    - frame `New project` width=30, height=34, justifyContent=center, alignItems=center
      - icon `` lucide:plus, 14x14, fill=#71717A
  - frame `Drag region` width=fill_container, height=1
  - frame `Account cluster` height=40, padding=0/0/0/10, alignItems=center
    - frame `Help` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:circle-question-mark, 16x16, fill=#71717A
    - frame `Settings` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:settings, 16x16, fill=#71717A
    - frame `Account` width=26, height=26, justifyContent=center, alignItems=center, cornerRadius=13, fill=#EAF1FF
      - icon `` lucide:user, 14x14, fill=#2563EB
    - frame `Spacer` width=6, height=1
    - frame `Win minus` width=46, height=40, justifyContent=center, alignItems=center
      - icon `` lucide:minus, 14x14, fill=#18181B
    - frame `Win square` width=46, height=40, justifyContent=center, alignItems=center
      - icon `` lucide:square, 12x12, fill=#18181B
    - frame `Win x` width=46, height=40, justifyContent=center, alignItems=center
      - icon `` lucide:x, 14x14, fill=#18181B

### Titlebar/Linux

- frame `Titlebar/Linux` width=fill_container, height=40, alignItems=end, fill=#EDEDF0
  - frame `App cluster` height=40, gap=10, padding=0/10, alignItems=center
    - frame `App menu` height=28, gap=7, padding=0/8/0/4, alignItems=center, cornerRadius=6
      - frame `Nolli mark` width=20, height=20, justifyContent=center, alignItems=center, cornerRadius=6, fill=#2563EB
        - text `` "N", 12px/700, fill=#FFFFFF
      - text `` "Nolli", 13px/700, fill=#18181B
      - icon `` lucide:chevron-down, 12x12, fill=#A1A1AA
  - frame `Project tabs` gap=2, padding=0/0/0/2, alignItems=end
    - frame `Tab: Penrith` height=34, gap=8, padding=0/10/0/12, alignItems=center, cornerRadius=8/8/0/0, fill=#FFFFFF
      - icon `` lucide:map, 14x14, fill=#2563EB
      - text `` "Penrith", 12px/600, fill=#18181B
      - ellipse `Saved dot` 6x6, fill=#16A34A
      - frame `Close` width=18, height=18, justifyContent=center, alignItems=center, cornerRadius=4
        - icon `` lucide:x, 12x12, fill=#A1A1AA
    - frame `Tab: Harbour district` height=34, gap=8, padding=0/10/0/12, alignItems=center, cornerRadius=8/8/0/0, fill=#00000000
      - icon `` lucide:map, 14x14, fill=#A1A1AA
      - text `` "Harbour district", 12px/500, fill=#71717A
      - frame `Close` width=18, height=18, justifyContent=center, alignItems=center, cornerRadius=4
        - icon `` lucide:x, 12x12, fill=#A1A1AA
    - frame `New project` width=30, height=34, justifyContent=center, alignItems=center
      - icon `` lucide:plus, 14x14, fill=#71717A
  - frame `Drag region` width=fill_container, height=1
  - frame `Account cluster` height=40, gap=6, padding=0/12/0/10, alignItems=center
    - frame `Help` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:circle-question-mark, 16x16, fill=#71717A
    - frame `Settings` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:settings, 16x16, fill=#71717A
    - frame `Account` width=26, height=26, justifyContent=center, alignItems=center, cornerRadius=13, fill=#EAF1FF
      - icon `` lucide:user, 14x14, fill=#2563EB
    - frame `Spacer` width=6, height=1
    - frame `Linux minus` width=24, height=24, justifyContent=center, alignItems=center, cornerRadius=12, fill=#E0E0E5
      - icon `` lucide:minus, 12x12, fill=#18181B
    - frame `Linux maximize-2` width=24, height=24, justifyContent=center, alignItems=center, cornerRadius=12, fill=#E0E0E5
      - icon `` lucide:maximize-2, 12x12, fill=#18181B
    - frame `Linux x` width=24, height=24, justifyContent=center, alignItems=center, cornerRadius=12, fill=#E0E0E5
      - icon `` lucide:x, 12x12, fill=#18181B

### Status Bar

- frame `Status Bar` width=fill_container, height=24, padding=0/14, justifyContent=space_between, alignItems=center, stroke=#ECECEE, strokeWidth=top:1
  - text `` "Zoom 17.0 · 1,243 roads", 11px/normal, fill=#71717A
  - text `` "Opened Penrith.nolli", 11px/normal, fill=#71717A

### Mode Tab

Variants: state = inactive | active

**state:inactive**
- frame `Mode Tab inactive` height=52, gap=6, padding=0/14, alignItems=center, stroke=#00000000, strokeWidth=bottom:2
  - icon `Icon` lucide:sliders-horizontal, 14x14, fill=#A1A1AA
  - text `Label` "Style", 13px/500, fill=#71717A

**state:active**
- frame `Mode Tab active` height=52, gap=6, padding=0/14, alignItems=center, stroke=#2563EB, strokeWidth=bottom:2
  - icon `Icon` lucide:sliders-horizontal, 14x14, fill=#2563EB
  - text `Label` "Style", 13px/600, fill=#18181B

### Toolbar

- frame `Toolbar` width=fill_container, height=52, alignItems=center, stroke=#ECECEE, strokeWidth=bottom:1
  - frame `Zone: Document` width=256, height=fill_container, gap=4, padding=0/14, alignItems=center, stroke=#ECECEE, strokeWidth=right:1
    - frame `Toggle panels` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:panel-left, 16x16, fill=#71717A
    - frame `Undo` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:undo-2, 16x16, fill=#71717A
    - frame `Redo` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=6
      - icon `` lucide:redo-2, 16x16, fill=#71717A
  - frame `Zone: Map` width=fill_container, height=fill_container, padding=0/14, alignItems=center
    - frame `Map data` width=300, gap=10, alignItems=center
      - frame `Search` width=fill_container, height=30, gap=8, padding=0/10, alignItems=center, cornerRadius=8, fill=#F4F4F5
        - icon `` lucide:search, 14x14, fill=#A1A1AA
        - text `` "Search location", 12px/normal, fill=#A1A1AA
      - frame `Fetch data` height=30, gap=6, padding=0/10, alignItems=center, cornerRadius=8, stroke=#E5E5E5, strokeWidth=1
        - icon `` lucide:refresh-cw, 14x14, fill=#18181B
        - text `` "Fetch data", 12px/500, fill=#18181B
    - frame `Spacer` width=fill_container, height=1
    - frame `Mode tabs` height=fill_container, gap=4, alignItems=center
      - `Tab · Area` instance of **Mode Tab** variant state:inactive overrides Icon=icon:scan; Label=content:Area (height:fill_container)
      - `Tab · Style` instance of **Mode Tab** variant state:inactive overrides Icon=icon:sliders-horizontal; Label=content:Style (height:fill_container)
      - `Tab · Signs` instance of **Mode Tab** variant state:inactive overrides Icon=icon:signpost; Label=content:Signs (height:fill_container)
    - frame `Spacer` width=fill_container, height=1
    - frame `Map tools` width=300, gap=2, justifyContent=end, alignItems=center
      - frame `Select` width=30, height=30, justifyContent=center, alignItems=center, cornerRadius=8, fill=#EAF1FF
        - icon `` lucide:mouse-pointer-2, 16x16, fill=#2563EB
      - frame `Edit` width=30, height=30, justifyContent=center, alignItems=center, cornerRadius=8, fill=#00000000
        - icon `` lucide:pencil-line, 16x16, fill=#71717A
      - frame `Area` width=30, height=30, justifyContent=center, alignItems=center, cornerRadius=8, fill=#00000000
        - icon `` lucide:square-dashed, 16x16, fill=#71717A
  - frame `Zone: Output` width=300, height=fill_container, gap=4, padding=0/14, alignItems=center, stroke=#ECECEE, strokeWidth=left:1
    - frame `File menu` height=30, gap=4, padding=0/8, alignItems=center, cornerRadius=8
      - icon `` lucide:file-text, 16x16, fill=#71717A
      - icon `` lucide:chevron-down, 12x12, fill=#A1A1AA
    - frame `Spacer` width=fill_container, height=1
    - `Export` instance of **J:VSnC2** overrides J:WNalu=icon:share; J:8tnXG=content:Export fontSize:13

### Checkbox

Variants: state = off | on | mixed

**state:off**
- frame `Checkbox off` width=14, height=14, justifyContent=center, alignItems=center, cornerRadius=3, fill=#00000000, stroke=#A1A1AA, strokeWidth=1
  - icon `Mark` lucide:check, 10x10, fill=#FFFFFF

**state:on**
- frame `Checkbox on` width=14, height=14, justifyContent=center, alignItems=center, cornerRadius=3, fill=#2563EB, stroke=#2563EB, strokeWidth=1
  - icon `Mark` lucide:check, 10x10, fill=#FFFFFF

**state:mixed**
- frame `Checkbox mixed` width=14, height=14, justifyContent=center, alignItems=center, cornerRadius=3, fill=#2563EB, stroke=#2563EB, strokeWidth=1
  - icon `Mark` lucide:minus, 10x10, fill=#FFFFFF

### Action Button

Variants: kind = outline | active | primary

**kind:outline**
- frame `Action Button outline` width=140, height=30, gap=6, padding=0/10, justifyContent=center, alignItems=center, cornerRadius=6, fill=#00000000, stroke=#ECECEE, strokeWidth=1
  - icon `Icon` lucide:maximize, 13x13, fill=#18181B
  - text `Label` "Action", 12px/500, fill=#18181B

**kind:active**
- frame `Action Button active` width=140, height=30, gap=6, padding=0/10, justifyContent=center, alignItems=center, cornerRadius=6, fill=#00000000, stroke=#2563EB, strokeWidth=2
  - icon `Icon` lucide:maximize, 13x13, fill=#18181B
  - text `Label` "Action", 12px/500, fill=#18181B

**kind:primary**
- frame `Action Button primary` width=140, height=34, gap=6, padding=0/10, justifyContent=center, alignItems=center, cornerRadius=8, fill=#2563EB, stroke=#00000000, strokeWidth=1
  - icon `Icon` lucide:maximize, 14x14, fill=#FFFFFF
  - text `Label` "Action", 13px/600, fill=#FFFFFF

### Section Header

- frame `Section Header` width=272, gap=6, alignItems=center
  - icon `Chevron` lucide:chevron-down, 12x12, fill=#71717A
  - text `Title` "Section", 13px/600, fill=#18181B
  - frame `Spacer` width=fill_container, height=1
  - text `Right text` "6 of 19 selected", 11px/normal, fill=#A1A1AA

### Input Field

- frame `Input Field` width=200, height=30, padding=0/10, alignItems=center, cornerRadius=6, fill=#F4F4F5
  - text `Placeholder` "Search for a place", 12px/normal, fill=#A1A1AA

### Layer Group Header

- frame `Layer Group Header` width=272, height=30, gap=8, alignItems=center
  - icon `Chevron` lucide:chevron-right, 12x12, fill=#71717A
  - `Checkbox` instance of **Checkbox** variant state:off
  - text `Group name` "Group", 12px/600, fill=#18181B
  - frame `Spacer` width=fill_container, height=1
  - text `Summary` "0 of 3", 11px/normal, fill=#A1A1AA

### Layer Row

- frame `Layer Row` width=272, height=28, gap=8, padding=0/0/0/20, alignItems=center
  - `Checkbox` instance of **Checkbox** variant state:on
  - icon `Icon` lucide:route, 14x14, fill=#71717A
  - text `Name` "Layer", 12px/normal, fill=#18181B
  - frame `Spacer` width=fill_container, height=1
  - text `Count` "0", 11px/normal, fill=#A1A1AA

### Road Type Row

Variants: state = default | selected | disabled

**state:default**
- frame `Road Type Row default` width=272, height=24, gap=8, padding=0/8, alignItems=center, cornerRadius=6, fill=#00000000
  - icon `Drag handle` lucide:grip-vertical, 12x12, fill=#A1A1AA
  - text `Name` "Road type", 12px/500, fill=#18181B
  - ellipse `Override dot` 6x6, fill=#2563EB
  - frame `Spacer` width=fill_container, height=1
  - text `Count` "0", 11px/normal, fill=#A1A1AA
  - icon `Visibility` lucide:eye, 14x14, fill=#71717A

**state:selected**
- frame `Road Type Row selected` width=272, height=24, gap=8, padding=0/8, alignItems=center, cornerRadius=6, fill=#EAF1FF
  - icon `Drag handle` lucide:grip-vertical, 12x12, fill=#A1A1AA
  - text `Name` "Road type", 12px/600, fill=#18181B
  - ellipse `Override dot` 6x6, fill=#2563EB
  - frame `Spacer` width=fill_container, height=1
  - text `Count` "0", 11px/normal, fill=#A1A1AA
  - icon `Visibility` lucide:eye, 14x14, fill=#71717A

**state:disabled**
- frame `Road Type Row disabled` width=272, height=24, gap=8, padding=0/8, alignItems=center, cornerRadius=6, fill=#00000000
  - icon `Drag handle` lucide:grip-vertical, 12x12, fill=#A1A1AA
  - text `Name` "Road type", 12px/500, fill=#A1A1AA
  - ellipse `Override dot` 6x6, fill=#2563EB
  - frame `Spacer` width=fill_container, height=1
  - text `Count` "0", 11px/normal, fill=#A1A1AA
  - icon `Visibility` lucide:eye-off, 14x14, fill=#A1A1AA

### Left Panel/Layers

- frame `Left Panel/Layers` width=256, height=fill_container, layout=vertical, gap=12, padding=12, stroke=#ECECEE, strokeWidth=right:1
  - frame `Left tabs` gap=2, padding=2, alignItems=center, cornerRadius=8, fill=#F4F4F5
    - frame `Layers` gap=6, padding=5/10, justifyContent=center, alignItems=center, cornerRadius=6, fill=#FFFFFF
      - icon `` lucide:layers, 14x14, fill=#2563EB
      - text `` "Layers", 12px/600, fill=#18181B
    - frame `Library` gap=6, padding=5/10, justifyContent=center, alignItems=center, cornerRadius=6, fill=#00000000
      - icon `` lucide:shapes, 14x14, fill=#71717A
      - text `` "Library", 12px/500, fill=#71717A
  - frame `Layers header` width=fill_container, padding=4/8/0/8, justifyContent=space_between, alignItems=center
    - text `` "MAP LAYERS", 11px/600, fill=#A1A1AA
  - frame `Layer list` width=fill_container, height=fill_container, layout=vertical, gap=2
    - frame `Transport` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#00000000
      - icon `` lucide:train-front, 16x16, fill=#71717A
      - text `` "Transport", 13px/500, width=fill_container, fill=#18181B
      - text `` "2", 12px/normal, fill=#A1A1AA
    - frame `Pedestrian Zones` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#00000000
      - icon `` lucide:footprints, 16x16, fill=#71717A
      - text `` "Pedestrian Zones", 13px/500, width=fill_container, fill=#18181B
      - text `` "35", 12px/normal, fill=#A1A1AA
    - frame `Parks & Green Space` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#00000000
      - icon `` lucide:trees, 16x16, fill=#71717A
      - text `` "Parks & Green Space", 13px/500, width=fill_container, fill=#18181B
      - text `` "85", 12px/normal, fill=#A1A1AA
    - frame `Water` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#00000000
      - icon `` lucide:droplet, 16x16, fill=#71717A
      - text `` "Water", 13px/500, width=fill_container, fill=#18181B
      - text `` "17", 12px/normal, fill=#A1A1AA
    - frame `Buildings` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#00000000
      - icon `` lucide:building-2, 16x16, fill=#71717A
      - text `` "Buildings", 13px/500, width=fill_container, fill=#18181B
      - text `` "1,892", 12px/normal, fill=#A1A1AA
    - frame `Roads` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#EAF1FF
      - icon `` lucide:route, 16x16, fill=#2563EB
      - text `` "Roads", 13px/600, width=fill_container, fill=#2563EB
      - text `` "1,243", 12px/normal, fill=#2563EB
    - frame `Background` width=fill_container, height=34, gap=10, padding=0/8, alignItems=center, cornerRadius=8, fill=#00000000
      - icon `` lucide:square, 16x16, fill=#71717A
      - text `` "Background", 13px/500, width=fill_container, fill=#18181B
      - text `` "1", 12px/normal, fill=#A1A1AA
  - frame `Order hint` width=fill_container, gap=6, padding=0/8, alignItems=center
    - icon `` lucide:grip-vertical, 12x12, fill=#A1A1AA
    - text `` "Drag to reorder · top draws on top", 11px/normal, fill=#A1A1AA
  - frame `Add layer` width=fill_container, height=34, gap=6, justifyContent=center, alignItems=center, cornerRadius=8, stroke=#E5E5E5, strokeWidth=1
    - icon `` lucide:plus, 14x14, fill=#18181B
    - text `` "Add layer", 12px/500, fill=#18181B

### Map/Canvas

- frame `Map/Canvas` width=fill_container, height=fill_container, layout=none, fill=type:image enabled:True url:map.jpg mode:cover
  - frame `Zoom control` height=34, gap=2, padding=0/6, alignItems=center, cornerRadius=8, fill=#FFFFFF
    - frame `navigation` width=26, height=26, justifyContent=center, alignItems=center
      - icon `` lucide:navigation, 14x14, fill=#18181B
    - frame `maximize` width=26, height=26, justifyContent=center, alignItems=center
      - icon `` lucide:maximize, 14x14, fill=#18181B
    - frame `minus` width=26, height=26, justifyContent=center, alignItems=center
      - icon `` lucide:minus, 14x14, fill=#18181B
    - text `` "17", 12px/600, width=22, fill=#18181B
    - frame `plus` width=26, height=26, justifyContent=center, alignItems=center
      - icon `` lucide:plus, 14x14, fill=#18181B
  - frame `Attribution` height=18, padding=0/6, alignItems=center, cornerRadius=4, fill=#FFFFFFCC
    - text `` "© OpenStreetMap contributors", 10px/normal, fill=#71717A

### Inspector/Style

- frame `Inspector/Style` width=300, height=fill_container, layout=vertical, stroke=#ECECEE, strokeWidth=left:1
  - `Inspector header` instance of **Inspector Header** (width:fill_container)
  - `Inspector tabs` instance of **Inspector Tabs** (width:fill_container)
  - frame `Inspector body` width=fill_container, height=fill_container, layout=vertical
    - `Status banner` instance of **Alert Banner** (width:fill_container)
    - `Override bar` instance of **Override Bar** (width:fill_container)
    - `Text` instance of **Inspector Section/Text** (width:fill_container)
    - `Along the road` instance of **Inspector Section/Along the road** (width:fill_container)
    - `Overlap` instance of **Collapsed Section** overrides Title=content:Overlap; Switch=enabled:False (width:fill_container)
    - `Halo` instance of **Collapsed Section** overrides Title=content:Halo; Switch=enabled:True (width:fill_container)
    - `Shadow` instance of **Collapsed Section** overrides Title=content:Shadow; Switch=enabled:True (width:fill_container)

### Inspector/Area

- frame `Inspector/Area` width=300, height=fill_container, layout=vertical, stroke=#ECECEE, strokeWidth=left:1
  - `Area header` instance of **Area Panel Header** (width:fill_container)
  - `Place` instance of **Area/Place** (width:fill_container)
  - `Area` instance of **Area/Area** (width:fill_container)
  - `Layers to download` instance of **Area/Layers to download** (width:fill_container)
  - `Fetch section` instance of **Area/Fetch Section** (width:fill_container)

### Setting/Picker

- frame `Setting/Picker` width=fill_container, height=26, gap=8, alignItems=center
  - frame `Label` width=70, gap=4, alignItems=center
    - ellipse `Override dot` 6x6, fill=#2563EB
    - text `Label text` "Font", 12px/normal, fill=#71717A
  - frame `Picker` width=fill_container, height=26, padding=0/8, justifyContent=space_between, alignItems=center, cornerRadius=6, fill=#F4F4F5
    - text `Value` "Onsite Standard TRIAL", 12px/normal, fill=#18181B
    - icon `` lucide:chevrons-up-down, 12x12, fill=#A1A1AA

### Setting/Slider

- frame `Setting/Slider` width=fill_container, height=26, gap=8, alignItems=center
  - frame `Label` width=70, gap=4, alignItems=center
    - ellipse `Override dot` 6x6, fill=#2563EB
    - text `Label text` "Size", 12px/normal, fill=#71717A
  - frame `Slider` width=fill_container, height=16, layout=none
    - rectangle `Track` width=118, height=4, cornerRadius=2, fill=#E5E5E5
    - rectangle `Fill` width=41, height=4, cornerRadius=2, fill=#2563EB
    - ellipse `Thumb` 12x12, fill=#FFFFFF
  - frame `Field` width=52, height=26, padding=0/8, justifyContent=end, alignItems=center, cornerRadius=6, fill=#F4F4F5
    - text `Field value` "5.4", 12px/normal, fill=#18181B

### Setting/Color

- frame `Setting/Color` width=fill_container, height=26, gap=8, alignItems=center
  - frame `Label` width=70, gap=4, alignItems=center
    - ellipse `Override dot` 6x6, fill=#2563EB
    - text `Label text` "Color", 12px/normal, fill=#71717A
  - frame `Color` width=fill_container, height=26, gap=8, padding=0/8, alignItems=center, cornerRadius=6, fill=#F4F4F5
    - rectangle `Swatch` width=14, height=14, cornerRadius=4, fill=#333333
    - text `Hex` "333333", 12px/normal, fill=#18181B
  - frame `Field` width=52, height=26, padding=0/8, justifyContent=end, alignItems=center, cornerRadius=6, fill=#F4F4F5
    - text `Field value` "100%", 12px/normal, fill=#18181B

### Collapsed Section

- frame `Collapsed Section` width=fill_container, layout=vertical, gap=10, padding=8/14, stroke=#ECECEE, strokeWidth=bottom:1
  - frame `Halo header` width=fill_container, gap=6, alignItems=center
    - icon `` lucide:chevron-right, 14x14, fill=#A1A1AA
    - text `Title` "Halo", 12px/600, width=fill_container, fill=#18181B
    - frame `Switch` width=32, height=18, padding=2, justifyContent=end, alignItems=center, cornerRadius=9, fill=#2563EB
      - ellipse `thumb` 14x14, fill=#FFFFFF

### Inspector Header

- frame `Inspector Header` width=fill_container, layout=vertical, gap=12, padding=14/14/12/14
  - frame `Title row` width=fill_container, gap=10, alignItems=center
    - frame `Layer icon` width=28, height=28, justifyContent=center, alignItems=center, cornerRadius=8, fill=#EAF1FF
      - icon `` lucide:route, 16x16, fill=#2563EB
    - frame `Title` width=fill_container, layout=vertical, gap=1
      - text `` "Roads", 14px/600, fill=#18181B
      - text `` "1,243 features · 5 types", 11px/normal, fill=#71717A
  - text `` "EDITING", 10px/600, fill=#A1A1AA
  - frame `Road type chips` width=fill_container, layout=vertical, gap=2
    - `Type row · Primary` instance of **Road Type Row** variant state:selected overrides Name=content:Primary; Override dot=enabled:True; Count=content:214 (width:fill_container)
    - `Type row · Secondary` instance of **Road Type Row** variant state:default overrides Name=content:Secondary; Override dot=enabled:False; Count=content:187 (width:fill_container)
    - `Type row · Local` instance of **Road Type Row** variant state:disabled overrides Name=content:Local; Override dot=enabled:True; Count=content:612 (width:fill_container)
    - `Type row · Paths` instance of **Road Type Row** variant state:default overrides Name=content:Paths; Override dot=enabled:False; Count=content:176 (width:fill_container)
    - `Type row · Cycling` instance of **Road Type Row** variant state:default overrides Name=content:Cycling; Override dot=enabled:False; Count=content:54 (width:fill_container)

### Inspector Tabs

- frame `Inspector Tabs` width=fill_container, gap=20, padding=0/14, stroke=#ECECEE, strokeWidth=bottom:1
  - frame `Line` padding=8/0, stroke=#00000000, strokeWidth=bottom:2
    - text `` "Line", 13px/500, fill=#71717A
  - frame `Labels` padding=8/0, stroke=#2563EB, strokeWidth=bottom:2
    - text `` "Labels", 13px/600, fill=#18181B

### Alert Banner

- frame `Alert Banner` width=fill_container, layout=vertical, padding=12/14/0/14
  - frame `Warning` width=fill_container, gap=8, padding=10/12, cornerRadius=8, fill=#FFF6E5
    - icon `` lucide:triangle-alert, 14x14, fill=#9A5B00
    - frame `Text` width=fill_container, layout=vertical, gap=4
      - text `` "130 of 196 names fit on the map", 12px/600, fill=#9A5B00
      - text `` "Reduce the margin, or move this layer up.", 11px/normal, width=fill_container, fill=#9A5B00

### Override Bar

- frame `Override Bar` width=fill_container, gap=8, padding=10/14/0/14, alignItems=center
  - ellipse `Override dot` 6x6, fill=#2563EB
  - text `` "2 values differ from All roads", 11px/normal, width=fill_container, fill=#71717A
  - text `` "Reset all", 11px/600, fill=#2563EB

### Inspector Section/Text

- frame `Inspector Section/Text` width=fill_container, layout=vertical, gap=10, padding=12/14, stroke=#ECECEE, strokeWidth=bottom:1
  - frame `Text header` width=fill_container, gap=6, alignItems=center
    - icon `` lucide:chevron-down, 14x14, fill=#A1A1AA
    - text `` "Text", 12px/600, width=fill_container, fill=#18181B
  - `Font` instance of **Setting/Picker** overrides Override dot=enabled:False; Label text=fill:#71717A content:Font; Value=content:Onsite Standard TRIAL (width:fill_container)
  - `Style` instance of **Setting/Picker** overrides Override dot=enabled:False; Label text=fill:#71717A content:Style; Value=content:Bold (width:fill_container)
  - `Size` instance of **Setting/Slider** overrides Override dot=enabled:True; Label text=fill:#2563EB content:Size; Fill=width:41; Thumb=x:35; Field value=content:5.4 (width:fill_container)
  - `Color` instance of **Setting/Color** overrides Override dot=enabled:False; Label text=fill:#71717A content:Color; Swatch=fill:#333333; Hex=content:333333; Field value=content:100% (width:fill_container)
  - `Case` instance of **Setting/Picker** overrides Override dot=enabled:False; Label text=fill:#71717A content:Case; Value=content:ALL UPPERCASE (width:fill_container)
  - `Tracking` instance of **Setting/Slider** overrides Override dot=enabled:True; Label text=fill:#2563EB content:Tracking; Fill=width:24; Thumb=x:18; Field value=content:21 (width:fill_container)

### Inspector Section/Along the road

- frame `Inspector Section/Along the road` width=fill_container, layout=vertical, gap=8, padding=12/14, stroke=#ECECEE, strokeWidth=bottom:1
  - frame `Along the road header` width=fill_container, gap=6, alignItems=center
    - icon `` lucide:chevron-down, 14x14, fill=#A1A1AA
    - text `` "Along the road", 12px/600, width=fill_container, fill=#18181B
  - `Mode` instance of **Setting/Picker** overrides Override dot=enabled:False; Label text=fill:#71717A content:Mode; Value=content:Curved (width:fill_container)
  - frame `Position` width=fill_container, height=26, gap=8, alignItems=center
    - frame `Label` width=70, gap=4, alignItems=center
      - text `` "Position", 12px/normal, fill=#71717A
    - frame `Position` width=fill_container, gap=2, padding=2, cornerRadius=6, fill=#F4F4F5
      - frame `Above` width=fill_container, height=22, justifyContent=center, alignItems=center, cornerRadius=5, fill=#00000000
        - text `` "Above", 12px/500, fill=#71717A
      - frame `On` width=fill_container, height=22, justifyContent=center, alignItems=center, cornerRadius=5, fill=#FFFFFF
        - text `` "On", 12px/600, fill=#18181B
      - frame `Below` width=fill_container, height=22, justifyContent=center, alignItems=center, cornerRadius=5, fill=#00000000
        - text `` "Below", 12px/500, fill=#71717A
  - `Max bend` instance of **Setting/Slider** overrides Override dot=enabled:False; Label text=fill:#71717A content:Max bend; Fill=width:12; Thumb=x:6; Field value=content:10° (width:fill_container)
  - `Repeat` instance of **Setting/Slider** overrides Override dot=enabled:False; Label text=fill:#71717A content:Repeat; Fill=width:53; Thumb=x:47; Field value=content:110 (width:fill_container)

### Area Panel Header

- frame `Area Panel Header` width=fill_container, gap=10, padding=14/14/12/14, alignItems=center, stroke=#ECECEE, strokeWidth=bottom:1
  - frame `Icon` width=32, height=32, justifyContent=center, alignItems=center, cornerRadius=8, fill=#EAF1FF
    - icon `Area icon` lucide:scan, 16x16, fill=#2563EB
  - frame `Titles` width=fill_container, layout=vertical, gap=2
    - text `Title` "Area", 15px/600, fill=#18181B
    - text `Subtitle` "Choose where the map is, then download it", 11px/normal, width=fill_container, fill=#71717A

### Area/Place

- frame `Area/Place` width=fill_container, layout=vertical, gap=10, padding=12/14, stroke=#ECECEE, strokeWidth=bottom:1
  - `Place header` instance of **Section Header** overrides Title=content:Place; Right text=enabled:False content: (width:fill_container)
  - frame `Search row` width=fill_container, gap=8, alignItems=center
    - `Search field` instance of **Input Field** (width:fill_container)
    - `Search button` instance of **Action Button** variant kind:outline overrides Icon=icon:search; Label=content:Search (width:90)

### Area/Area

- frame `Area/Area` width=fill_container, layout=vertical, gap=10, padding=12/14, stroke=#ECECEE, strokeWidth=bottom:1
  - `Area header` instance of **Section Header** overrides Title=content:Area; Right text=enabled:False content: (width:fill_container)
  - frame `Area buttons` width=fill_container, gap=8
    - `Use current view` instance of **Action Button** variant kind:outline overrides Icon=icon:maximize; Label=content:Use current view (width:fill_container)
    - `Draw area` instance of **Action Button** variant kind:active overrides Icon=icon:square-dashed; Label=content:Draw area (width:fill_container)
  - text `Coordinates` "51.5081, -0.1023 → 51.5205, -0.0746", 11px/normal, fill=#71717A

### Area/Layers to download

- frame `Area/Layers to download` width=fill_container, layout=vertical, gap=2, padding=12/14, stroke=#ECECEE, strokeWidth=bottom:1
  - `Layers to download header` instance of **Section Header** overrides Title=content:Layers to download; Right text=enabled:True content:6 of 19 selected (width:fill_container)
  - frame `Group · Base map` width=fill_container, layout=vertical
    - `Group header` instance of **Layer Group Header** overrides Chevron=icon:chevron-down; Checkbox=variant:state:on; Group name=content:Base map; Summary=content:6 of 6 (width:fill_container)
    - `Layer · Roads` instance of **Layer Row** overrides Icon=icon:route; Name=content:Roads; Count=content:1,243 (width:fill_container)
    - `Layer · Buildings` instance of **Layer Row** overrides Icon=icon:building-2; Name=content:Buildings; Count=content:3,412 (width:fill_container)
    - `Layer · Water` instance of **Layer Row** overrides Icon=icon:droplet; Name=content:Water; Count=content:9 (width:fill_container)
    - `Layer · Parks & Green Space` instance of **Layer Row** overrides Icon=icon:trees; Name=content:Parks & Green Space; Count=content:26 (width:fill_container)
    - `Layer · Pedestrian Zones` instance of **Layer Row** overrides Icon=icon:footprints; Name=content:Pedestrian Zones; Count=content:18 (width:fill_container)
    - `Layer · Background` instance of **Layer Row** overrides Icon=icon:square; Name=content:Background; Count=content: (width:fill_container)
  - frame `Group · Transport` width=fill_container, layout=vertical
    - `Group header` instance of **Layer Group Header** overrides Chevron=icon:chevron-right; Checkbox=variant:state:off; Group name=content:Transport; Summary=content:0 of 3 (width:fill_container)
  - frame `Group · Services` width=fill_container, layout=vertical
    - `Group header` instance of **Layer Group Header** overrides Chevron=icon:chevron-right; Checkbox=variant:state:off; Group name=content:Services; Summary=content:0 of 4 (width:fill_container)
  - frame `Group · Food & drink` width=fill_container, layout=vertical
    - `Group header` instance of **Layer Group Header** overrides Chevron=icon:chevron-right; Checkbox=variant:state:off; Group name=content:Food & drink; Summary=content:0 of 3 (width:fill_container)
  - frame `Group · Culture & leisure` width=fill_container, layout=vertical
    - `Group header` instance of **Layer Group Header** overrides Chevron=icon:chevron-right; Checkbox=variant:state:off; Group name=content:Culture & leisure; Summary=content:0 of 3 (width:fill_container)
  - frame `Not in this area` width=fill_container, layout=vertical, gap=4, padding=10/0/0/0
    - frame `Absent header` width=fill_container, gap=6, alignItems=center
      - text `` "Not in this area", 11px/600, fill=#A1A1AA
      - text `` "6", 11px/normal, fill=#A1A1AA
    - text `Absent types` "Hospitals · Fuel stations · Playgrounds · Viewpoints · Ferry piers · Ski lifts", 11px/normal, width=fill_container, fill=#A1A1AA, opacity=0.7

### Area/Fetch Section

- frame `Area/Fetch Section` width=fill_container, layout=vertical, padding=14
  - `Fetch data` instance of **Action Button** variant kind:primary overrides Icon=icon:refresh-cw; Label=content:Fetch data (width:fill_container)

## Screen assembly

Screens contain only instances of the components above (plus the frames shown).

### App · macOS · Style (1440x1000)
- Titlebar/macOS
- Toolbar Tab · Style=variant:state:active
- frame Body
  - Left Panel/Layers
  - Map/Canvas
  - Inspector/Style
- Status Bar

### App · macOS · Export (1440x1000)
- Titlebar/macOS
- Toolbar Tab · Style=variant:state:active
- frame Body
  - Left Panel/Layers
  - Map/Canvas
  - Inspector/Style
- Status Bar
- frame Scrim
- frame Export sheet
  - frame Header
  - frame Body
  - frame Footer

### App · macOS · Signs (1440x900)
- Titlebar/macOS
- Toolbar Tab · Signs=variant:state:active
- frame Body
  - frame Left panel
  - frame Map
  - frame Inspector
- Status Bar

### App · Windows · Style (1440x1000)
- Titlebar/Windows
- Toolbar Tab · Style=variant:state:active
- frame Body
  - Left Panel/Layers
  - Map/Canvas
  - Inspector/Style
- Status Bar

### App · Linux · Style (1440x1000)
- Titlebar/Linux
- Toolbar Tab · Style=variant:state:active
- frame Body
  - Left Panel/Layers
  - Map/Canvas
  - Inspector/Style
- Status Bar

### App · macOS · Library (1440x900)
- Titlebar/macOS
- Toolbar Tab · Style=variant:state:active
- frame Body
  - frame Left panel
  - Map/Canvas
  - frame Inspector
- Status Bar
