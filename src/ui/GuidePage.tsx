import type { ReactNode } from 'react';
import type { UiKey } from '../app/strings.ts';
import { Icon, type IconName } from './icons.tsx';
import { useText } from './parts.tsx';
import type { Page } from './places.ts';

const MODULES: { icon: IconName; title: UiKey; what: UiKey; use: UiKey; page?: Page }[] = [
  { icon: 'home', title: 'home', what: 'hintHome', use: 'useHome', page: 'home' },
  { icon: 'files', title: 'files', what: 'hintFiles', use: 'useFiles', page: 'files' },
  { icon: 'overview', title: 'tabOverview', what: 'hintOverview', use: 'useOverview' },
  { icon: 'path', title: 'tabPath', what: 'hintPath', use: 'usePath' },
  { icon: 'questions', title: 'tabQuestions', what: 'hintQuestions', use: 'useQuestions' },
  { icon: 'procedure', title: 'tabProcedure', what: 'hintProcedure', use: 'useProcedure' },
  { icon: 'estimate', title: 'tabEstimate', what: 'hintEstimate', use: 'useEstimate' },
  { icon: 'rules', title: 'tabRules', what: 'hintRules', use: 'useRules' },
  { icon: 'chances', title: 'tabChances', what: 'hintChances', use: 'useChances' },
  { icon: 'documents', title: 'tabDocuments', what: 'hintDocuments', use: 'useDocuments' },
  { icon: 'court', title: 'tabCourt', what: 'hintCourt', use: 'useCourt' },
  { icon: 'calendar', title: 'calendar', what: 'hintCalendar', use: 'useCalendar', page: 'calendar' },
  { icon: 'library', title: 'library', what: 'hintLibrary', use: 'useLibrary', page: 'library' },
  { icon: 'feedback', title: 'feedback', what: 'hintFeedback', use: 'useFeedback', page: 'feedback' },
  { icon: 'settings', title: 'copies', what: 'hintSettings', use: 'useSettings', page: 'settings' },
  { icon: 'search', title: 'find', what: 'guideFind', use: 'guideFindUse' },
];

export function GuidePage({ onPage, onSamples }: { onPage: (p: Page) => void; onSamples: () => void }): ReactNode {
  const { t } = useText();
  return (
    <main className="page guide">
      <div className="page-head"><div><h1>{t('guide')}</h1><p className="muted">{t('guideIntro')}</p></div><button type="button" onClick={onSamples}>{t('samples')}</button></div>
      <ul className="modules">
        {MODULES.map((m) => (
          <li key={m.title}>
            <span className="module-icon"><Icon name={m.icon} size={24} /></span>
            <h2>{t(m.title)}</h2>
            <p>{t(m.what)}</p>
            <p className="muted">{t(m.use)}</p>
            {m.page && <button type="button" aria-label={`${t('openModule')} ${t(m.title)}`} onClick={() => onPage(m.page as Page)}>{t('openModule')}</button>}
          </li>
        ))}
      </ul>
    </main>
  );
}
