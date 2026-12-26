import {
  ArrowDownUp, ArrowLeft, ArrowRight, ArrowUp, Bug, ChevronLeft, ChevronRight, BookOpen, Calculator, CalendarClock, CalendarDays, Check, Copy, History, ChevronDown, ChevronUp, CircleHelp, Compass, Eye, EyeOff, FileDown, FileText, FolderOpen, Gauge, Gavel, Kanban, Keyboard, Languages, Lightbulb, Undo2, LibraryBig,
  LayoutDashboard, ListChecks, ListFilter, Moon, MoreHorizontal, Plus, Scale, ScrollText, Search, Settings2, ShieldCheck, SlidersHorizontal, Sun, Table2, Menu as MenuLines, Smartphone, Share2, Route, ClipboardCheck, Trash2, X,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

const ICONS = {
  home: LayoutDashboard, files: FolderOpen, guide: BookOpen, search: Search, plus: Plus, brand: Scale, language: Languages, sun: Sun, moon: Moon,
  show: Eye, hide: EyeOff, table: Table2, board: Kanban, filter: ListFilter, sort: ArrowDownUp, properties: SlidersHorizontal, settings: Settings2,
  remove: Trash2, close: X, up: ChevronUp, down: ChevronDown, more: MoreHorizontal, check: Check,
  menu: MenuLines, phone: Smartphone, share: Share2, path: Route, audit: ClipboardCheck, overview: Compass, questions: CircleHelp, procedure: ShieldCheck, estimate: Calculator, rules: ScrollText, legal: CalendarClock, task: ListChecks,
  history: History, prev: ArrowLeft, next: ArrowRight, top: ArrowUp, bug: Bug, copy: Copy, keyboard: Keyboard, feedback: Lightbulb, undo: Undo2,
  back: ChevronLeft, forward: ChevronRight, chances: Gauge, documents: FileText, court: Gavel, calendar: CalendarDays, library: LibraryBig, download: FileDown,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;

/** Icône d'une seule couleur ; elle se redessine au survol de son bouton. */
export function Icon({ name, size = 18 }: { name: IconName; size?: number }): ReactNode {
  const Shape = ICONS[name];
  return <Shape size={size} strokeWidth={1.8} aria-hidden="true" className={`icon i-${name}`} />;
}
