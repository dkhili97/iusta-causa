import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-500.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { UI } from '../app/strings.ts';
import { App } from './App.tsx';
import { Boundary } from './Boundary.tsx';

if (window.phone) {
  const { desk, reply, daily } = (await import('../mobile/desk.ts')).phoneDesk(window.phone);
  window.desk = desk;
  window.phoneReply = reply;
  // Après l'ouverture, pour ne pas la retarder.
  window.setTimeout(daily, 2500);
}

createRoot(document.getElementById('root') as HTMLElement).render(<Boundary
      onError={(e) => {
        const x = e instanceof Error ? e : new Error(String(e));
        window.desk.feedback.crash({ name: x.name, message: x.message, stack: x.stack ?? '', area: 'app' }).catch(() => undefined);
      }}
      fallback={() => (
        <main className="page"><div className="empty" role="alert">
          <h1><span lang="ar" dir="rtl">{UI.crashTitle.ar}</span> | <span lang="fr" dir="ltr">{UI.crashTitle.fr}</span></h1>
          <p lang="ar" dir="rtl">{UI.crashText.ar}</p><p lang="fr" dir="ltr">{UI.crashText.fr}</p>
          <button type="button" className="primary" onClick={() => window.location.reload()}>{UI.retry.ar} | {UI.retry.fr}</button>
        </div></main>
      )}
    >
      <App />
    </Boundary>);
