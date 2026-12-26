/** Génère docs/أمثلة-الحساب.md à partir du moteur : dossiers fictifs à relire par l'utilisateur. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateCase, formatMoney, type CaseFile, type Totals } from '../src/engine/index.ts';
import { loadRuleBook } from '../src/engine/node.ts';

const TODAY = '2026-12-26';
const book = loadRuleBook();

const clean: CaseFile['procedure'] = {
  explanationsGiven: true, explanationsWritten: true, councilHeld: true, councilDate: '2026-11-20',
  summonsSentDate: '2026-11-05', summonsReceivedDate: '2026-11-08', summonsRegistered: true, fileRequested: false,
  defenceAllowed: true, rapporteurNeutral: true, minutesSigned: true, decisionDate: '2026-12-01', decisionWritten: true, reasonsStated: true, noticeGiven: false,
};
const make = (id: string, p: Partial<CaseFile>): CaseFile => ({
  id, agreement: 'cadre',
  establishment: { activity: 'processing', employees: 120, hasCouncil: true },
  worker: { hireDate: '2018-12-01', category: 'worker', protectedRep: false },
  contract: { type: 'CDI' },
  wage: { lastMonth: [{ label: 'أجر', amount: '1000.000' }], average12: '1000.000' },
  event: { motive: 'fault', factDate: '2026-11-02', terminationDate: '2026-12-01', causeProven: true, graveFault: true },
  procedure: clean,
  ...p,
});
const event = (p: Partial<CaseFile['event']>): CaseFile['event'] => ({ motive: 'fault', factDate: '2026-11-02', terminationDate: '2026-12-01', causeProven: true, graveFault: true, ...p });

const cases: [string, CaseFile][] = [
  ['مسلخ: خطأ فادح ثابت وإجراءات سليمة', make('1', {})],
  ['مسلخ: خطأ فادح ثابت دون مجلس تأديب', make('2', { procedure: { ...clean, councilHeld: false } })],
  ['مسلخ: سبب غير ثابت ودون إعلام مسبق', make('3', { event: event({ causeProven: false, graveFault: false }) })],
  ['مسلخ: استدعاء قبل يومين فقط من المجلس', make('4', { procedure: { ...clean, summonsReceivedDate: '2026-11-18' } })],
  ['تربية الدواجن: سبب غير ثابت، أقدمية 20 سنة', make('5', { agreement: 'agricole', establishment: { activity: 'raising', employees: 60, hasCouncil: true }, worker: { hireDate: '2006-12-01', category: 'worker', protectedRep: false }, event: event({ causeProven: false, graveFault: false }) })],
  ['نقطة بيع بالتفصيل: عون إداري، سبب غير ثابت', make('6', { agreement: 'commerce', establishment: { activity: 'retail', employees: 25, hasCouncil: true }, worker: { hireDate: '2018-12-01', category: 'admin', protectedRep: false }, event: event({ causeProven: false, graveFault: false }) })],
  ['تجارة الجملة: عامل، ترك المركز دون تنبيه بالرجوع', make('7', { agreement: 'commerce', establishment: { activity: 'wholesale', employees: 25, hasCouncil: true }, event: event({ motive: 'abandonment', graveFault: undefined }), procedure: { ...clean, resumeCallMade: false } })],
  ['مسلخ: عقد محدد المدة قُطع قبل أجله دون موجب', make('8', { contract: { type: 'CDD', endDate: '2027-04-16' }, worker: { hireDate: '2025-12-01', category: 'worker', protectedRep: false }, event: event({ causeProven: false, graveFault: false }) })],
  ['مسلخ: طرد اقتصادي دون رأي اللجنة، أقدمية 40 سنة', make('9', { worker: { hireDate: '1986-12-01', category: 'worker', protectedRep: false }, event: event({ motive: 'economic', causeProven: true, graveFault: false }), procedure: { reasonsStated: true, economicOpinion: false, noticeGiven: false } })],
  ['مسلخ: قبل الطرد، إيقاف تحفظي بتاريخ اليوم', make('10', { event: { motive: 'fault', factDate: '2026-12-24', causeProven: true, graveFault: true }, procedure: { suspensionDate: TODAY } })],
];

const MATCH = { yes: 'مطابق للوقائع', possible: 'ممكن', no: 'مستبعد' };
const STATUS = { ok: 'سليم', breach: 'إخلال', unknown: 'مجهول', open: 'مفتوح', na: 'لا ينطبق' };
const range = (x: Totals): string => `${formatMoney(x.min)} | ${formatMoney(x.likely)} | ${formatMoney(x.max)}`;
const out: string[] = [
  '# أمثلة محسوبة للمراجعة', '',
  `ملفات وهمية ولّدها المحرك آليا بتاريخ ${TODAY}. الأجر المرجعي في كل الأمثلة 1000.000 د.`, '',
  'المبالغ بالدينار وهي **إرشادية**: أغلب القواعد لم تُطابَق بعد مع الرائد الرسمي ولم يقبلها المستعمل. العمود «الأرجح» هو وسط المجال ما لم تُدخل معايير الفصل 23 مكرر، وليس احتمالا إحصائيا.', '',
];

for (const [title, f] of cases) {
  const e = evaluateCase(f, TODAY, book);
  out.push(`## ${f.id}. ${title}`, '', `الاتفاقية: ${book.packs.get(f.agreement)?.name.ar}. الأقدمية: ${e.estimate.seniorityMonths} شهرا.`, '');
  for (const a of e.estimate.alerts) out.push(`- تنبيه: ${a.ar}`);
  const issues = e.checks.filter((c) => c.status !== 'ok' && c.status !== 'na');
  if (issues.length > 0) {
    out.push('', '| الإجراء | الحالة | البيان | السند |', '| --- | --- | --- | --- |');
    for (const c of issues) out.push(`| ${c.title.ar} | ${STATUS[c.status]} | ${c.detail.ar} | ${c.rule?.article.ar} |`);
  }
  if (e.plan) {
    out.push('', '| الخطوة | أول تاريخ | آخر تاريخ | الوثيقة | السند |', '| --- | --- | --- | --- | --- |');
    for (const s of e.plan.steps) out.push(`| ${s.title.ar} | ${s.earliest ?? '-'} | ${s.latest ?? '-'} | ${s.document.ar} | ${s.rule?.article.ar ?? '-'} |`);
    out.push('', `حاجز الأمان: **${e.readiness?.ready ? 'جاهز' : 'مغلق'}**.`);
  }
  out.push('', '| السيناريو | القراءة | المطابقة | الأدنى | الأرجح | الأقصى |', '| --- | --- | --- | --- | --- | --- |');
  for (const s of e.estimate.scenarios) for (const r of s.readings) out.push(`| ${s.title.ar} | ${r.title.ar} | ${MATCH[s.match]} | ${range(r.indicative)} |`);
  out.push('');
  for (const s of e.estimate.scenarios.filter((x) => x.match === 'yes')) {
    for (const r of s.readings) {
      out.push(`**تفصيل: ${s.title.ar}، ${r.title.ar}**`, '');
      for (const i of r.items) {
        out.push(`- **${i.label.ar}**: من ${formatMoney(i.min)} إلى ${formatMoney(i.max)} د. السند: ${[...new Set(i.rules.map((x) => x.article.ar))].join('، ')}`);
        for (const x of i.steps) out.push(`  - ${x.ar}`);
      }
      for (const x of r.excluded) out.push(`- ${x.label.ar}: لا يُحتسب. ${x.reason.ar}`);
      out.push('');
    }
  }
}
const target = join(import.meta.dirname, '..', 'docs', 'أمثلة-الحساب.md');
writeFileSync(target, `${out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`);
console.log(`${cases.length} أمثلة`);
