import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Backup, BackupKind } from '../../electron/backup.ts';
import type { UpdateState } from '../../electron/updates.ts';
import type { UiKey } from '../app/strings.ts';
import { Icon } from './icons.tsx';
import { DateText, useText } from './parts.tsx';

const KIND: Record<BackupKind, UiKey> = { auto: 'kindAuto', manual: 'kindManual', update: 'kindUpdate', restore: 'kindRestore' };
type Info = Awaited<ReturnType<typeof window.desk.data.info>>;
const SHORT = 6;

function Updates({ info, onFlush, onFail }: { info: Info; onFlush: () => Promise<void>; onFail: () => void }): ReactNode {
  const { t, colon } = useText();
  const [now, setNow] = useState<UpdateState>({ state: 'off' });
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    void window.desk.updates.get().then(setNow, () => undefined);
    void window.desk.settings().then((s) => setAuto(s['autocheck'] !== 'no'), () => undefined);
    return window.desk.updates.onState(setNow);
  }, []);
  const linked = now.state !== 'off' && now.state !== 'copy';
  const install = (): void => void onFlush().then(() => window.desk.updates.install()).catch(onFail);
  return (
    <section className="panel">
      <h2>{t('updates')}</h2>
      <p>{t('versionNow')}{colon}<bdi dir="ltr" className="num">{info.version}</bdi></p>
      <div role="status">
        {now.state === 'off' && <p className="muted">{t('updateOff')}</p>}
        {now.state === 'copy' && <p className="warn">{t('updateCopy')}</p>}
        {now.state === 'checking' && <p className="muted">{t('updateChecking')}</p>}
        {now.state === 'latest' && <p className="ok">{t('updateLatest')}</p>}
        {now.state === 'error' && <p className="warn">{t('updateError')}</p>}
        {(now.state === 'available' || now.state === 'downloading' || now.state === 'ready') && (
          <div className="stack release">
            <h3>{t('updateAvailable')}{' '}<bdi dir="ltr" className="num">{now.version}</bdi></h3>
            {now.notes && <p className="notes-text" dir="auto">{now.notes}</p>}
            {now.state === 'ready' && <p>{t('updateReady')}</p>}
          </div>
        )}
      </div>
      {now.state === 'downloading' && <p>{t('updateDownloading')}{' '}<progress max={100} value={now.percent} aria-label={t('updateDownloading')} /> <bdi dir="ltr" className="num">{now.percent}%</bdi></p>}
      <div className="actions">
        {now.state === 'available' && <button type="button" className="primary" onClick={() => void window.desk.updates.download().catch(onFail)}><Icon name="download" />{t('updateDownload')}</button>}
        {now.state === 'ready' && <button type="button" className="primary" onClick={install}>{t('updateInstall')}</button>}
        {(now.state === 'idle' || now.state === 'latest' || now.state === 'error') && <button type="button" onClick={() => void window.desk.updates.check().catch(onFail)}>{t('updateCheck')}</button>}
      </div>
      {linked && <label className="check"><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); window.desk.setSetting('autocheck', e.target.checked ? 'yes' : 'no').catch(onFail); }} />{t('updateAuto')}</label>}
    </section>
  );
}

export function SettingsPage({ onFlush, onSay }: { onFlush: () => Promise<void>; onSay: (message: string) => void }): ReactNode {
  const { t, colon } = useText();
  const { phone } = window.desk;
  const [info, setInfo] = useState<Info | null>(null);
  const [list, setList] = useState<Backup[] | null>(null);
  const [all, setAll] = useState(false);
  const [asked, setAsked] = useState<{ name: string | null; label: ReactNode; cases: number } | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    void window.desk.data.info().then(setInfo, () => undefined);
    void window.desk.backup.list().then(setList, () => setList([]));
  }, []);
  useEffect(() => {
    if (asked) box.current?.showModal();
  }, [asked]);
  const fail = (): void => onSay(t('backupFailed'));
  const run = (work: () => Promise<void>): void => void onFlush().then(work).catch(fail);
  const make = (): void => run(async () => { setList(await window.desk.backup.make()); onSay(t('backupMade')); });
  const save = (forPhone: boolean): void => run(async () => {
    const name = await window.desk.backup.export(forPhone);
    setList(await window.desk.backup.list());
    if (name) onSay(`${t('backupSaved')}${colon}${name}`);
  });
  const pick = (): void => run(async () => {
    const x = await window.desk.backup.pick();
    if (x) setAsked({ name: null, label: x.name, cases: x.cases });
  });
  // Relit tout depuis la base : aucune donnée d'avant ne doit rester à l'écran.
  const restore = (): void => {
    const name = asked?.name ?? null;
    box.current?.close();
    run(async () => { await window.desk.backup.restore(name); window.location.reload(); });
  };
  const copyEarlier = (): void => run(async () => { await window.desk.data.earlier(); window.location.reload(); });
  const when = (b: Backup): ReactNode => <><DateText value={b.at.slice(0, 10)} /> <bdi dir="ltr" className="num">{b.at.slice(11, 16)}</bdi></>;
  if (!info) return <main className="page" />;
  return (
    <main className="page settings">
      <div className="page-head"><div><h1>{t('copies')}</h1><p className="muted">{t('hintSettings')}</p></div></div>
      {info.earlier > 0 && (
        <section className="panel">
          <h2>{t('earlierFound')}{colon}<span className="num">{info.earlier}</span></h2>
          <p>{t('earlierNote')}</p>
          <div className="actions"><button type="button" className="primary" onClick={copyEarlier}>{t('earlierCopy')}</button></div>
        </section>
      )}
      <div className="two">
        <section className="panel">
          <h2>{t('dataTitle')}</h2>
          <p>{t(phone ? 'dataPhone' : info.portable ? 'dataPortable' : 'dataTrial')}</p>
          {info.dir && <p className="small muted"><bdi dir="ltr" className="path">{info.dir}</bdi></p>}
          <p className="warn">{t(phone ? 'dataPhoneWarning' : 'dataOpenWarning')}</p>
          {!phone && <div className="actions"><button type="button" onClick={() => void window.desk.data.show()}><Icon name="files" />{t('dataShow')}</button></div>}
        </section>
        {phone ? (
          <section className="panel">
            <h2>{t('updates')}</h2>
            <p>{t('versionNow')}{colon}<bdi dir="ltr" className="num">{info.version}</bdi></p>
            <p>{t('updatePhone')}</p>
            <p><a href={phone.releases} target="_blank" rel="noreferrer">{t('updatePhoneLink')}</a></p>
          </section>
        ) : <Updates info={info} onFlush={onFlush} onFail={fail} />}
      </div>
      <section className="panel">
        <h2>{t('backups')}</h2>
        <p>{t('backupsNote')}</p>
        <div className="actions">
          <button type="button" className="primary" onClick={() => save(false)}><Icon name="download" />{t(phone ? 'backupOut' : 'backupExport')}</button>
          {!phone && <button type="button" onClick={() => save(true)}><Icon name="phone" />{t('backupPhone')}</button>}
          <button type="button" onClick={make}>{t('backupMake')}</button>
          <button type="button" onClick={pick}>{t('backupPick')}</button>
        </div>
        <p className="small muted">{t(phone ? 'transferPhone' : 'transferPc')}</p>
        {list?.length === 0 && <p className="muted">{t('backupNone')}</p>}
        {list && list.length > 0 && (
          <ul className="backups">
            {list.slice(0, all ? undefined : SHORT).map((b) => (
              <li key={b.name}>
                <span>{when(b)}</span><span className="muted">{t(KIND[b.kind])}</span>
                <span>{b.cases < 0 ? <span className="bad">{t('backupUnreadable')}</span> : <>{t('caseCount')}{colon}<span className="num">{b.cases}</span></>}</span>
                {b.cases >= 0 && <button type="button" aria-label={`${t('backupRestore')} ${b.at.slice(0, 16)}`} onClick={() => setAsked({ name: b.name, label: when(b), cases: b.cases })}><Icon name="history" />{t('backupRestore')}</button>}
              </li>
            ))}
          </ul>
        )}
        {list && list.length > SHORT && !all && <div><button type="button" className="link" onClick={() => setAll(true)}>{t('backupAll')} ({list.length})</button></div>}
      </section>
      <dialog ref={box} className="confirm" aria-labelledby="restore-title" onClose={() => setAsked(null)}>
        <h2 id="restore-title">{t('backupRestore')}{colon}{asked?.label}</h2>
        <p>{t('caseCount')}{colon}<span className="num">{asked?.cases}</span></p>
        <p>{t('backupConfirm')}</p>
        <div className="actions">
          <button type="button" autoFocus onClick={() => box.current?.close()}>{t('cancel')}</button>
          <button type="button" className="danger" onClick={restore}>{t('backupRestore')}</button>
        </div>
      </dialog>
    </main>
  );
}
