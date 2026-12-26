/** Écrans de l'application : pages du menu et onglets d'un dossier. */
import type { UiKey } from '../app/strings.ts';
import type { Place as AnyPlace } from '../app/nav.ts';
import type { IconName } from './icons.tsx';

export type Page = 'home' | 'files' | 'calendar' | 'library' | 'feedback' | 'settings' | 'guide';
export const PAGES: { id: Page; key: UiKey; icon: IconName }[] = [
  { id: 'home', key: 'home', icon: 'home' }, { id: 'files', key: 'files', icon: 'files' },
  { id: 'calendar', key: 'calendar', icon: 'calendar' }, { id: 'library', key: 'library', icon: 'library' },
  { id: 'feedback', key: 'feedback', icon: 'feedback' }, { id: 'settings', key: 'copies', icon: 'settings' }, { id: 'guide', key: 'guide', icon: 'guide' },
];

export type Tab = 'overview' | 'path' | 'questions' | 'procedure' | 'estimate' | 'rules' | 'chances' | 'documents' | 'court';
export const TABS: { id: Tab; key: UiKey; hint: UiKey; icon: IconName }[] = [
  { id: 'overview', key: 'tabOverview', hint: 'hintOverview', icon: 'overview' },
  { id: 'path', key: 'tabPath', hint: 'hintPath', icon: 'path' },
  { id: 'questions', key: 'tabQuestions', hint: 'hintQuestions', icon: 'questions' },
  { id: 'procedure', key: 'tabProcedure', hint: 'hintProcedure', icon: 'procedure' },
  { id: 'rules', key: 'tabRules', hint: 'hintRules', icon: 'rules' },
  { id: 'estimate', key: 'tabEstimate', hint: 'hintEstimate', icon: 'estimate' },
  { id: 'chances', key: 'tabChances', hint: 'hintChances', icon: 'chances' },
  { id: 'documents', key: 'tabDocuments', hint: 'hintDocuments', icon: 'documents' },
  { id: 'court', key: 'tabCourt', hint: 'hintCourt', icon: 'court' },
];

export type Place = AnyPlace<Page, Tab>;
export const areaOf = (p: Place): string => (p.caseId ? `case/${p.tab ?? 'overview'}` : p.page);
/** Intitulé d'un écran noté dans le registre ; `null` pour un défaut du poste. */
export const areaKey = (area: string): UiKey | null => (TABS.find((x) => area === `case/${x.id}`) ?? PAGES.find((x) => x.id === area))?.key ?? null;
