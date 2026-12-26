/** Icônes et polices de l'application Android, tirées des mêmes sources que la version Windows. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as lucide from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { toTrueType } from './font.ts';

const ICONS = {
  home: 'LayoutDashboard', files: 'FolderOpen', guide: 'BookOpen', search: 'Search', plus: 'Plus', brand: 'Scale', language: 'Languages', sun: 'Sun', moon: 'Moon', show: 'Eye', hide: 'EyeOff', table: 'Table2',
  board: 'Kanban', filter: 'ListFilter', sort: 'ArrowDownUp', properties: 'SlidersHorizontal', settings: 'Settings2', remove: 'Trash2', close: 'X', up: 'ChevronUp', down: 'ChevronDown', more: 'EllipsisVertical', check: 'Check',
  menu: 'Menu', share: 'Share2', path: 'Route', audit: 'ClipboardCheck', overview: 'Compass', questions: 'CircleQuestionMark', procedure: 'ShieldCheck', estimate: 'Calculator', rules: 'ScrollText', legal: 'CalendarClock',
  task: 'ListChecks', history: 'History', prev: 'ArrowLeft', next: 'ArrowRight', bug: 'Bug', copy: 'Copy', feedback: 'Lightbulb', undo: 'Undo2', back: 'ChevronLeft', forward: 'ChevronRight', chances: 'Gauge',
  documents: 'FileText', court: 'Gavel', calendar: 'CalendarDays', library: 'LibraryBig', download: 'FileDown', breach: 'CircleX', open: 'CircleAlert', na: 'CircleMinus', ok: 'CircleCheck', theme: 'SunMoon', time: 'Clock',
} as const;
/** Flèches retournées par Android quand l'écran se lit de droite à gauche. */
const MIRROR = new Set(['prev', 'next', 'back', 'forward', 'undo']);

/** Dessins d'une icône, en tracés. */
function shapes(name: string): string[] {
  const Shape = (lucide as unknown as Record<string, lucide.LucideIcon>)[name];
  if (!Shape) throw new Error(`icône inconnue: ${name}`);
  return [...renderToStaticMarkup(createElement(Shape)).matchAll(/<(path|circle|rect|line|polyline|polygon|ellipse) ([^>]*?)\/?>/g)].map(([, kind, text]) => {
    const a = Object.fromEntries([...(text as string).matchAll(/([a-z0-9]+)="([^"]*)"/g)].map((m) => [m[1], m[2] as string])) as Record<string, string>;
    const num = (k: string): number => Number(a[k] ?? 0);
    if (kind === 'path') return a['d'] as string;
    if (kind === 'line') return `M${num('x1')} ${num('y1')}L${num('x2')} ${num('y2')}`;
    if (kind === 'polyline' || kind === 'polygon') return `M${(a['points'] as string).trim().replace(/[ ,]+/g, ' ')}${kind === 'polygon' ? 'z' : ''}`;
    if (kind === 'rect') {
      const x = num('x'), y = num('y'), w = num('width'), h = num('height'), r = num('rx') || num('ry');
      return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
    }
    const rx = num('r') || num('rx'), ry = num('r') || num('ry');
    return `M${num('cx') - rx} ${num('cy')}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0`;
  });
}

const NS = 'xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"';
/** Icône d'une couleur qui se redessine quand on touche son bouton. */
function animated(name: string, paths: string[]): string {
  const vector = `<vector android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24"${MIRROR.has(name) ? ' android:autoMirrored="true"' : ''}>${
    paths.map((d, i) => `<path android:name="p${i}" android:pathData="${d}" android:strokeColor="#ff000000" android:strokeWidth="1.8" android:strokeLineCap="round" android:strokeLineJoin="round" />`).join('')}</vector>`;
  const move = paths.map((_, i) => `<target android:name="p${i}"><aapt:attr name="android:animation"><objectAnimator android:propertyName="trimPathEnd" android:valueFrom="0" android:valueTo="1" android:valueType="floatType" android:startOffset="${Math.min(i * 40, 160)}" android:duration="360" android:interpolator="@android:interpolator/fast_out_slow_in" /></aapt:attr></target>`).join('');
  return `<?xml version="1.0" encoding="utf-8"?>\n<animated-vector ${NS}><aapt:attr name="android:drawable">${vector}</aapt:attr>${move}</animated-vector>\n`;
}

const FONT = join(import.meta.dirname, '..', 'node_modules', '@fontsource', 'ibm-plex-sans-arabic');
export function writeResources(res: string, assets: string): void {
  mkdirSync(join(res, 'drawable'), { recursive: true });
  for (const [name, shape] of Object.entries(ICONS)) writeFileSync(join(res, 'drawable', `ic_${name}.xml`), animated(name, shapes(shape)));
  mkdirSync(join(assets, 'fonts'), { recursive: true });
  for (const weight of [400, 600]) for (const part of ['latin', 'arabic', 'latin-ext', 'extra']) {
    writeFileSync(join(assets, 'fonts', `${part}-${weight}.ttf`), toTrueType(readFileSync(join(FONT, 'files', `ibm-plex-sans-arabic-${part}-${weight}-normal.woff2`))));
  }
  copyFileSync(join(FONT, 'LICENSE'), join(assets, 'fonts', 'OFL.txt'));
}
if (import.meta.main) writeResources(process.argv[2] as string, process.argv[3] as string);
