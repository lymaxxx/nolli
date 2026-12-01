import type { MapLabelLayout } from '../layout/labels';
import type { ProjectSnapshot } from '../model/project';
import { buildExportScene, type SceneColor, type SceneSubpath, type ScenePath } from './exportScene';
import { fmt } from './pathData';
import type { SvgExportOptions } from './svg';

/*
 * Illustrator script export, after `JSXExporter` in
 * macos/Nolli/Services/SVGExporter.swift. Running the script (File > Scripts >
 * Other Script) builds the map as native Illustrator objects on a physically
 * sized artboard, with the Mac script's layer layout: a "Background" layer,
 * one layer per map layer, then "Icons" and "Labels" parents with a sub-layer
 * per map layer. The generated code is ES3 (ExtendScript): `var`, function
 * declarations and string literals only.
 */

export type IllustratorExportOptions = Pick<SvgExportOptions, 'widthMM' | 'heightMM' | 'text' | 'view'> &
  Partial<Pick<SvgExportOptions, 'dpi' | 'embedBBoxMeta'>>;

export interface IllustratorIconFile {
  /** Path relative to the script, as the script places it: `Nolli-icons/icon-1.svg`. */
  name: string;
  /** Base64 SVG data, to be decoded and written beside the script. */
  base64: string;
}

export interface IllustratorExportResult {
  script: string;
  /** Icon files to write next to the script, in a `Nolli-icons` folder. */
  iconFiles: IllustratorIconFile[];
  /**
   * The caller asked for live text, but labels are outlines in this script
   * (the Mac script writes live type on a path): say "Illustrator export uses outlined names".
   */
  liveTextFallback: boolean;
}

const MM_PER_INCH = 25.4;

function jsEscape(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === '\\') out += '\\\\';
    else if (ch === '"') out += '\\"';
    else if (ch === '\n') out += '\\n';
    else if (code < 0x20 || code > 0x7e) {
      // ExtendScript strings are UTF-16: write astral characters as a surrogate pair.
      if (code > 0xffff) {
        const c = code - 0x10000;
        out += `\\u${(0xd800 + (c >> 10)).toString(16).toUpperCase().padStart(4, '0')}\\u${(0xdc00 + (c & 0x3ff)).toString(16).toUpperCase().padStart(4, '0')}`;
      } else {
        out += `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`;
      }
    } else out += ch;
  }
  return out;
}

const str = (text: string) => `"${jsEscape(text)}"`;
const n = (v: number) => fmt(v);
const CAP = { butt: 0, round: 1, square: 2 } as const;
const JOIN = { miter: 0, round: 1, bevel: 2 } as const;

function colorJs(c: SceneColor, opacity: number): string {
  return `${n(c.r * 255)},${n(c.g * 255)},${n(c.b * 255)},${n(opacity * 100)}`;
}

/**
 * One contour as `[closed, anchors]`. An anchor is `[x, y]` for a corner or
 * `[x, y, leftX, leftY, rightX, rightY]` where a curve meets it, as
 * Illustrator's `pathPoints` want them.
 */
function subpathJs(sub: SceneSubpath): string {
  const anchors: number[][] = [];
  let closed = false;
  for (const s of sub) {
    if (s.op === 'M' || s.op === 'L') {
      anchors.push([s.x, s.y]);
    } else if (s.op === 'C') {
      const prev = anchors[anchors.length - 1];
      if (!prev) continue;
      if (prev.length === 2) prev.push(prev[0]!, prev[1]!, s.x1, s.y1);
      else {
        prev[4] = s.x1;
        prev[5] = s.y1;
      }
      anchors.push([s.x, s.y, s.x2, s.y2, s.x, s.y]);
    } else {
      closed = true;
    }
  }
  // A closing segment that returns to the start is the start: fold it in.
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (closed && first && last && anchors.length > 2 && Math.abs(first[0]! - last[0]!) < 1e-6 && Math.abs(first[1]! - last[1]!) < 1e-6) {
    if (last.length === 6) {
      if (first.length === 2) first.push(last[2]!, last[3]!, first[0]!, first[1]!);
      else {
        first[2] = last[2]!;
        first[3] = last[3]!;
      }
    }
    anchors.pop();
  }
  const text = anchors
    .map((a) => {
      // A corner that follows a curve needs explicit handles: pad missing ones with the anchor.
      const full = a.length === 2 ? a : [a[0]!, a[1]!, a[2] ?? a[0]!, a[3] ?? a[1]!, a[4] ?? a[0]!, a[5] ?? a[1]!];
      return `[${full.map(n).join(',')}]`;
    })
    .join(',');
  return `[${closed ? 1 : 0},[${text}]]`;
}

function pathJs(path: ScenePath): string {
  const fill = path.fill ? `[${colorJs(path.fill.color, path.fill.opacity)}]` : 'null';
  const stroke = path.stroke
    ? `[${colorJs(path.stroke.color, path.stroke.opacity)},${n(path.stroke.width)},${CAP[path.stroke.cap]},${JOIN[path.stroke.join]}]`
    : 'null';
  const name = path.title !== undefined ? `,${str(path.title)}` : '';
  return `D(LYR,[${path.subpaths.map(subpathJs).join(',')}],${fill},${stroke},${path.evenOdd ? 1 : 0}${name});\n`;
}

const HELPERS = `// Nolli -> Adobe Illustrator export
// Run via File > Scripts > Other Script... (or drop it onto Illustrator).
#target illustrator
var CAPS = [StrokeCap.BUTTENDCAP, StrokeCap.ROUNDENDCAP, StrokeCap.PROJECTINGENDCAP];
var JOINS = [StrokeJoin.MITERENDJOIN, StrokeJoin.ROUNDENDJOIN, StrokeJoin.BEVELENDJOIN];
function C(r,g,b){var c=new RGBColor();c.red=r;c.green=g;c.blue=b;return c;}
function B(t,sp){var p=t.pathItems.add();var a=sp[1],i,simple=true;for(i=0;i<a.length;i++){if(a[i].length!==2){simple=false;}}if(simple){var e=[];for(i=0;i<a.length;i++){e.push([L0+a[i][0],T0-a[i][1]]);}p.setEntirePath(e);}else{for(i=0;i<a.length;i++){var q=p.pathPoints.add();var v=a[i];q.anchor=[L0+v[0],T0-v[1]];if(v.length===6){q.leftDirection=[L0+v[2],T0-v[3]];q.rightDirection=[L0+v[4],T0-v[5]];}}}p.closed=sp[0]===1;return p;}
function D(l,sp,F,S,eo,nm){
if(F&&S&&F[3]!==S[3]){D(l,sp,F,null,eo,nm);D(l,sp,null,S,eo,nm);return;}
var t=l,k,p;if(sp.length>1){t=l.compoundPathItems.add();}
for(k=0;k<sp.length;k++){p=B(t,sp[k]);
p.filled=F?true:false;if(F){p.fillColor=C(F[0],F[1],F[2]);}
p.stroked=S?true:false;if(S){p.strokeColor=C(S[0],S[1],S[2]);p.strokeWidth=S[4];p.strokeCap=CAPS[S[5]];p.strokeJoin=JOINS[S[6]];}
p.evenodd=eo===1;p.opacity=F?F[3]:S[3];if(nm!==undefined){p.name=nm;}}
if(nm!==undefined&&t!==l){try{t.name=nm;}catch(e){}}}
var SF = File($.fileName).parent ? File($.fileName).parent.fsName : "";
function I(l,rel,cx,cy,w,h,rot,op){try{var p=l.placedItems.add();p.file=new File(SF+"/"+rel);p.width=w;p.height=h;p.position=[L0+cx-w/2,T0-cy+h/2];if(rot!==0){p.rotate(-rot);}p.opacity=op;return p;}catch(e){return null;}}
`;

/**
 * Writes an Illustrator ExtendScript for the project. `layout` must be the
 * layout of the same project. The artboard is `widthMM` x `heightMM` in points.
 */
export function exportIllustratorScript(
  project: ProjectSnapshot,
  layout: MapLabelLayout,
  options: IllustratorExportOptions,
): IllustratorExportResult {
  // At 72 dpi one artwork pixel is one PostScript point, the artboard's unit.
  const scene = buildExportScene(project, layout, { widthMM: options.widthMM, heightMM: options.heightMM, dpi: 72, view: options.view });
  const widthPt = (options.widthMM / MM_PER_INCH) * 72;
  const heightPt = (options.heightMM / MM_PER_INCH) * 72;
  const iconFiles: IllustratorIconFile[] = [];
  const iconNames = new Map<string, string>();

  let s = HELPERS;
  const box = project.boundingBox;
  if (options.embedBBoxMeta && box) s += `// bbox: ${box.minLat},${box.minLon},${box.maxLat},${box.maxLon}\n`;
  s += `app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS;
var doc = app.documents.add(DocumentColorSpace.RGB, ${n(widthPt)}, ${n(heightPt)});
var ab = doc.artboards[0].artboardRect;   // [left, top, right, bottom]
var L0 = ab[0], T0 = ab[1];
var LYR, PAR;
`;

  // layers.add() inserts at the top of the stack, so creating from the bottom
  // layer up reproduces the app's z-order: geometry, then Icons, then Labels.
  const parents = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.parent) {
      if (!parents.has(layer.parent)) {
        parents.add(layer.parent);
        s += `PAR = doc.layers.add(); PAR.name = ${str(layer.parent)};\n`;
      }
      s += `LYR = PAR.layers.add(); LYR.name = ${str(layer.name)};\n`;
    } else {
      s += `LYR = doc.layers.add(); LYR.name = ${str(layer.name)};\n`;
    }
    for (const drawable of layer.drawables) {
      if (drawable.kind === 'path') {
        s += pathJs(drawable);
        continue;
      }
      let file = iconNames.get(drawable.svgData);
      if (!file) {
        file = `Nolli-icons/icon-${iconFiles.length + 1}.svg`;
        iconNames.set(drawable.svgData, file);
        iconFiles.push({ name: file, base64: drawable.svgData });
      }
      s += `I(LYR,${str(file)},${n(drawable.x)},${n(drawable.y)},${n(drawable.width)},${n(drawable.height)},${n(drawable.rotation)},${n(drawable.opacity * 100)});\n`;
    }
  }
  s += 'app.userInteractionLevel = UserInteractionLevel.DISPLAYALERTS;\n';
  s += 'alert("Nolli import complete.\\nRoad and place names are outlined shapes.");\n';

  return { script: s, iconFiles, liveTextFallback: options.text === 'live' };
}
