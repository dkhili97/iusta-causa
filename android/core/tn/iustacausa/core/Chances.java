package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * Force du dossier de l'employeur : indicateur 0-100 en fourchette, tiré du seul dossier. Ni probabilité ni statistique.
 * Les pondérations sont une convention de l'application, affichée à l'utilisateur ; seuls les textes cités ont valeur de droit.
 */
public final class Chances {
  private Chances() {}
  public record Range(double low, double high) {}
  /** `range` : `null` si l'axe ne joue pas dans ce dossier. */
  public record Axis(String id, Text2 title, Range range, Text2 why) {}
  public record GoalResult(String id, Text2 title, Text2 meaning, Range range, double score) {}
  public record Result(String state, List<Data.Question> missing, List<Text2> errors, boolean simulated, List<Axis> axes, List<GoalResult> goals, String confidence, List<String> trends) {}
  public record Effect(String id, Text2 label, String kind, double gain, Range range, Facts.Risk risk) {}
  public record WhatIf(List<Effect> improve, List<Effect> protect) {}
  public record Argument(String id, String weight, Text2 claim, Text2 reply, List<String> rules, List<String> cases, List<String> articles) {}
  public record Settlement(BigInteger offer, BigInteger costs, BigInteger min, BigInteger max, String verdict) {}

  /** Contrôle → pièce qui le prouve. */
  public static final Map<String, String> PROOF_OF = Map.of("explanations", "questionnaire", "council.held", "minutes", "council.summons.delay", "summons", "council.file", "fileReceipt", "decision.reasons", "decision", "economic.opinion", "commission", "abandonment.call", "resumeCall");

  public static List<Data.Evidence> evidence(Data data, Draft d) {
    List<Data.Evidence> out = new ArrayList<>();
    Object motive = d.answers().get("motive");
    boolean none = d.is("councilHeld", false);
    for (Data.Evidence e : data.evidence) if (motive != null && e.motives().contains(motive) && !(none && (e.id().equals("summons") || e.id().equals("fileReceipt") || e.id().equals("minutes")))) out.add(e);
    return out;
  }

  private static double[] ratio(Data data, Draft d, String group) {
    double lo = 0, hi = 0;
    int n = 0;
    for (Data.Evidence e : evidence(data, d)) {
      if (e.group().equals("amount") || group != null && !e.group().equals(group)) continue;
      String s = d.evidence(e.id());
      n++;
      if (Texts.empty(s)) { lo += 0.35; hi += 0.75; } else if (s.equals("have")) { lo += 1; hi += 1; } else if (s.equals("weak")) { lo += 0.4; hi += 0.6; }
    }
    return n == 0 ? new double[] {0.35, 0.75} : new double[] {lo / n, hi / n};
  }

  private static double clamp(double x, double lo, double hi) { return Math.min(hi, Math.max(lo, x)); }

  /** Avant licenciement, on évalue le dossier tel qu'il serait jugé si la rupture intervenait aujourd'hui. */
  private static Draft simulate(Draft d, String today) {
    if (!d.is("stage", "before")) return d;
    Map<String, Object> a = new LinkedHashMap<>();
    a.put("exemption", "none");
    a.put("decisionWritten", true);
    a.put("reasonsStated", true);
    a.putAll(d.answers());
    a.put("stage", "after");
    a.put("terminationDate", today);
    return d.with(a);
  }

  private static List<Data.Question> gaps(Data data, Draft d, CaseFile f) {
    Set<String> visible = new HashSet<>();
    for (Data.Question q : Questions.visible(data, d.answers())) visible.add(q.id());
    List<Data.Question> out = new ArrayList<>();
    if (Json.bool(f.event, "causeProven") == null) out.add(data.question("causeProven"));
    for (String id : new String[] {"councilHeld", "resumeCallMade", "economicOpinion"}) if (visible.contains(id) && f.tri(id) == null) out.add(data.question(id));
    if (Boolean.TRUE.equals(f.worker.get("protectedRep")) && f.tri("inspectorOpinion") == null) out.add(data.question("inspectorOpinion"));
    return out;
  }

  private static double weigh(String severity, boolean breach) { int i = Arrays.asList("essential", "medium", "formal").indexOf(severity); return (breach ? new double[] {60, 15, 5} : new double[] {25, 8, 3})[i]; }
  private static Range procedure(Draft d, List<Audit.Result> checks) {
    double low = 95, high = 95;
    for (Audit.Result c : checks) {
      if (c.id().equals("notice.observed")) continue; // réparé par sa propre indemnité
      if (c.status().equals("breach")) { low -= weigh(c.severity(), true); high -= weigh(c.severity(), true); }
      else if (c.status().equals("unknown") || c.status().equals("open") || c.status().equals("ok") && PROOF_OF.containsKey(c.id()) && "missing".equals(d.evidence(PROOF_OF.get(c.id())))) low -= weigh(c.severity(), false);
    }
    return new Range(clamp(low, 5, 100), clamp(high, 5, 100));
  }

  /** Arrondi à 5, jamais moins de 10 points d'écart : la précision affichée ne dépasse pas ce que l'on sait. */
  private static Range band(double low, double high) {
    double lo = clamp(Math.floor(low / 5) * 5, 5, 85);
    return new Range(lo, clamp(Math.max(Math.ceil(high / 5) * 5, lo + 10), 15, 95));
  }

  public static Result of(Data data, Draft input, String today) {
    Draft d = simulate(input, today);
    boolean simulated = d != input;
    Facts.View v = Facts.of(data, d, today);
    CaseFile f = v.converted().file();
    List<Data.Question> gaps = f != null && v.ev() != null ? gaps(data, d, f) : v.converted().missing();
    if (f == null || v.ev() == null || !gaps.isEmpty()) {
      List<GoalResult> none = new ArrayList<>();
      for (Data.Goal g : data.goals) none.add(new GoalResult(g.id(), g.title(), g.meaning(), null, 0));
      return new Result("blocked", gaps, v.raw() == null ? List.of() : v.raw().estimate().errors(), simulated, List.of(), none, "low", List.of());
    }
    return score(data, d, f, v.ev(), simulated);
  }

  private static Result score(Data data, Draft d, CaseFile f, Engine.Evaluation ev, boolean simulated) {
    boolean cause = Boolean.TRUE.equals(Audit.effectiveCause(f)), barred = ev.claim() != null && (ev.claim().state().equals("late") || ev.claim().state().equals("expired"));
    String motive = f.motive();
    Boolean grave = Json.bool(f.event, "graveFault");
    int breaches = 0, doubts = 0, unset = 0;
    boolean essential = false, noCouncil = false;
    for (Audit.Result c : ev.checks()) {
      boolean top = c.severity().equals("essential");
      if (c.status().equals("breach")) { noCouncil |= c.id().equals("council.held"); if (!c.id().equals("notice.observed")) { breaches++; essential |= top; } }
      if (top && (c.status().equals("unknown") || c.status().equals("open"))) doubts++;
    }
    for (Data.Evidence e : evidence(data, d)) if (!e.group().equals("amount") && Texts.empty(d.evidence(e.id()))) unset++;
    double[] byCause = ratio(data, d, "cause"), proof = ratio(data, d, null);
    boolean abandon = motive.equals("abandonment"), economic = motive.equals("economic"), isGrave = Boolean.TRUE.equals(grave);
    List<String> trends = new ArrayList<>();
    if (noCouncil) trends.add("council");
    if (abandon) trends.add("burden");

    Range rCause = cause ? new Range(35 + 60 * byCause[0], 35 + 60 * byCause[1]) : new Range(5, 10), rProcedure = procedure(d, ev.checks()), rEvidence = new Range(5 + 90 * proof[0], 5 + 90 * proof[1]);
    Range rProportion = economic ? null : isGrave ? new Range(60, 85) : grave != null ? new Range(35, 60) : new Range(30, 70), rLaw = noCouncil ? new Range(30, 60) : abandon ? new Range(45, 70) : new Range(65, 80);
    List<Axis> axes = List.of(
      new Axis("admissibility", t("القبول شكلا", "Recevabilité"), barred ? new Range(85, 95) : null, barred ? t("تجاوزت الدعوى أجل السنة (الفصل 23): دفع قوي يثار أولا.", "Action hors du délai d'un an (art. 23) : moyen fort, à soulever d'abord.") : t("الدعوى في أجلها أو ما زال الأجل مفتوحا: لا أثر على المؤشر.", "Action dans le délai, ou délai ouvert : sans effet sur l'indicateur.")),
      new Axis("cause", t("ثبوت السبب", "Preuve de la cause"), rCause, cause ? t("صرحت بأن السبب ثابت. قوته مرتبطة بالأدلة التي سجلتها.", "Cause déclarée établie ; sa force dépend des preuves enregistrées.") : t("السبب غير ثابت، أو ينقصه شرط قانوني (تنبيه بالرجوع أو رأي اللجنة).", "Cause non établie, ou privée d'une condition légale (mise en demeure, avis de la commission).")),
      new Axis("procedure", t("سلامة الإجراءات", "Régularité de la procédure"), rProcedure, t("إخلالات ثابتة: " + breaches + ". نقاط جوهرية غير محسومة: " + doubts + ".", "Manquements établis : " + breaches + ". Points essentiels incertains : " + doubts + ".")),
      new Axis("evidence", t("قوة الأدلة", "Force des preuves"), rEvidence, unset > 0 ? t(unset + " من الأدلة لم تحدد حالتها بعد: المجال أوسع.", unset + " preuve(s) sans état renseigné : la fourchette s'élargit.") : t("حددت حالة كل الأدلة المقترحة.", "Toutes les preuves proposées ont un état.")),
      new Axis("proportion", t("تناسب العقوبة", "Proportionnalité"), rProportion, economic ? t("لا ينطبق على الطرد الاقتصادي.", "Sans objet pour un motif économique.") : isGrave ? t("صرحت بأن الخطأ فادح. القاضي يقدّره حسب الظروف (الفصل 14 رابعا).", "Faute déclarée grave ; le juge apprécie selon les circonstances (art. 14 quater).") : t("الخطأ غير فادح أو غير محدد: قد يرى القاضي الطرد عقوبة مبالغا فيها.", "Faute non grave ou non qualifiée : la sanction peut paraître excessive.")),
      new Axis("caselaw", t("وضوح فقه القضاء", "Clarté de la jurisprudence"), rLaw, trends.isEmpty() ? t("لم نجد تضاربا في ما قرأناه يمس هذا الملف.", "Aucune divergence repérée dans ce qui a été lu.") : t("توجد اتجاهات مختلفة تمس هذا الملف. انظرها كاملة أسفله.", "Des courants divergents touchent ce dossier ; ils sont exposés plus bas.")));

    double avgLow = 0, avgHigh = 0;
    int played = 0;
    for (Axis a : axes) if (!a.id().equals("admissibility") && a.range() != null) { avgLow += a.range().low(); avgHigh += a.range().high(); played++; }
    avgLow /= played;
    avgHigh /= played;
    double[] reject = {mix(Math.min(rCause.low(), rProcedure.low()), avgLow), mix(Math.min(rCause.high(), rProcedure.high()), avgHigh)}, limited = {mix(rCause.low(), avgLow), mix(rCause.high(), avgHigh)};
    if (essential) cap(reject, 20); // art. 14 ter : procédure violée, licenciement abusif
    if (!cause) { cap(reject, 10); cap(limited, 15); }
    if (noCouncil) limited[0] *= 0.45; // la lecture B exclut toute limitation
    reject[0] = Math.min(reject[0], limited[0]);
    reject[1] = Math.min(reject[1], limited[1]);
    double sum = 0, lean = 0;
    int n = 0;
    Map<String, Object> criteria = Json.map(d.options().get("criteria"));
    if (criteria != null) for (Object x : criteria.values()) { sum += ((Number) x).doubleValue(); n++; }
    if (n > 0) lean = (0.5 - sum / n) * 20;
    double[] reduced = {Math.max(limited[0], 0.5 * limited[0] + 0.5 * avgLow + 5 + lean), Math.max(limited[1], 0.5 * limited[1] + 0.5 * avgHigh + 5 + lean)};
    if (barred) for (double[] x : new double[][] {reject, limited, reduced}) { x[0] = 80; x[1] = 95; }

    boolean fixedTerm = false;
    for (Damages.Scenario s : ev.estimate().scenarios()) fixedTerm |= s.id().equals("cdd");
    List<GoalResult> goals = new ArrayList<>();
    double width = 0;
    for (Data.Goal g : data.goals) {
      if (g.id().equals("limited") && fixedTerm) {
        goals.add(new GoalResult(g.id(), g.title(), t("لا ينطبق على العقد محدد المدة: الغرامة هي أجر المدة المتبقية (الفصل 24).", "Sans objet pour un CDD : l’indemnité est le salaire restant à courir (art. 24)."), null, 0));
        continue;
      }
      double[] r = g.id().equals("reject") ? reject : g.id().equals("limited") ? limited : reduced;
      Range b = band(r[0], r[1]);
      width = Math.max(width, b.high() - b.low());
      goals.add(new GoalResult(g.id(), g.title(), g.meaning(), b, (r[0] + r[1]) / 2));
    }
    return new Result("ready", List.of(), List.of(), simulated, axes, goals, unset == 0 && doubts == 0 && width <= 20 ? "high" : width <= 35 && doubts <= 1 ? "medium" : "low", trends);
  }
  private static double mix(double core, double mean) { return 0.65 * core + 0.35 * mean; }
  private static void cap(double[] r, double max) { r[0] = Math.min(r[0], max - 8); r[1] = Math.min(r[1], max); }

  // ── Et si ? ──
  private record Lever(String id, Text2 label, Predicate<Map<String, Object>> when, Predicate<Map<String, Object>> holds, Function<Map<String, Object>, Map<String, Object>> good, Function<Map<String, Object>, Map<String, Object>> bad) {}
  private static Map<String, Object> patch(Object... kv) { Map<String, Object> m = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]); return m; }
  private static boolean disc(Map<String, Object> a) { return Questions.disciplinary(a); }
  private static boolean yes(Map<String, Object> a, String k) { return Boolean.TRUE.equals(a.get(k)); }
  private static boolean met(Map<String, Object> a) { return disc(a) && yes(a, "councilHeld"); }
  private static Lever flag(String id, String ar, String fr, Predicate<Map<String, Object>> when) { return new Lever(id, t(ar, fr), when, (a) -> yes(a, id), (a) -> patch(id, true), (a) -> patch(id, false)); }
  private static Map<String, Object> councilPatch(Map<String, Object> a) {
    String end = String.valueOf(a.get("terminationDate"));
    Map<String, Object> p = patch("councilHeld", true, "hasCouncil", true, "councilDate", Dates.addDays(end, -3), "summonsSentDate", Dates.addDays(end, -20), "summonsReceivedDate", Dates.addDays(end, -18), "summonsRegistered", true,
      "fileRequested", true, "fileGiven", true, "defenceAllowed", true, "rapporteurNeutral", true, "minutesSigned", true);
    if (yes(a, "suspended")) { p.put("suspensionDate", Dates.addDays(end, -21)); p.put("councilConvenedDate", Dates.addDays(end, -20)); }
    return p;
  }
  private static final List<Lever> LEVERS = List.of(
    flag("causeProven", "دليل كاف على السبب", "Preuve suffisante de la cause", (a) -> true),
    flag("graveFault", "ثبوت فداحة الخطأ", "Gravité de la faute établie", (a) -> !"economic".equals(a.get("motive"))),
    new Lever("council", t("انعقاد مجلس التأديب بكل ضماناته", "Conseil de discipline tenu avec ses garanties"), Chances::disc, (a) -> yes(a, "councilHeld"), Chances::councilPatch, (a) -> patch("councilHeld", false, "exemption", "none")),
    new Lever("summonsDelay", t("استدعاء بلغ العامل في أجله", "Convocation reçue dans le délai"), (a) -> met(a) && a.get("councilDate") instanceof String s && !s.equals("unknown"), (a) -> false,
      (a) -> patch("summonsReceivedDate", Dates.addDays((String) a.get("councilDate"), -15), "summonsSentDate", Dates.addDays((String) a.get("councilDate"), -17)), (a) -> patch("summonsReceivedDate", a.get("councilDate"))),
    flag("defenceAllowed", "حق الدفاع والاستعانة", "Défense et assistance", Chances::met),
    flag("fileGiven", "تسليم الملف إلى العامل", "Remise du dossier au salarié", (a) -> met(a) && !Boolean.FALSE.equals(a.get("fileRequested"))),
    flag("minutesSigned", "محضر مجلس ممضى", "Procès-verbal signé", Chances::met),
    flag("summonsRegistered", "استدعاء مضمون الوصول", "Convocation recommandée", Chances::met),
    new Lever("explanations", t("استجواب كتابي ورد العامل", "Questionnaire écrit et réponse"), Chances::disc, (a) -> yes(a, "explanationsGiven") && !Boolean.FALSE.equals(a.get("explanationsWritten")), (a) -> patch("explanationsGiven", true, "explanationsWritten", true), (a) -> patch("explanationsGiven", false)),
    flag("resumeCallMade", "تنبيه رسمي بالرجوع إلى العمل", "Mise en demeure de reprendre", (a) -> "abandonment".equals(a.get("motive"))),
    flag("economicOpinion", "رأي لجنة مراقبة الطرد", "Avis de la commission de contrôle", (a) -> "economic".equals(a.get("motive"))),
    flag("inspectorOpinion", "رأي المدير العام لتفقدية الشغل", "Avis du directeur général de l'inspection", (a) -> yes(a, "protectedRep")),
    flag("decisionWritten", "تبليغ القرار كتابيا", "Décision notifiée par écrit", Chances::disc),
    flag("reasonsStated", "ذكر الأسباب في رسالة الطرد", "Motifs indiqués dans la lettre", (a) -> true));

  private static GoalResult goal(Result r, String id) { for (GoalResult g : r.goals()) if (g.id().equals(id)) return g; throw new IllegalArgumentException(id); }

  /** Rejoue le dossier en changeant un seul élément. Le dossier d'origine n'est jamais modifié. */
  public static WhatIf whatIf(Data data, Draft input, String goalId, String today) {
    Result now = of(data, input, today);
    GoalResult current = goal(now, goalId);
    WhatIf out = new WhatIf(new ArrayList<>(), new ArrayList<>());
    if (now.state().equals("blocked") || current.range() == null) return out;
    Draft d = simulate(input, today);
    Facts.View base = Facts.of(data, d, today);
    boolean delayOk = false;
    if (base.ev() != null) for (Audit.Result c : base.ev().checks()) delayOk |= c.id().equals("council.summons.delay") && c.status().equals("ok");
    for (Lever l : LEVERS) {
      if (!l.when().test(d.answers())) continue;
      boolean holds = l.id().equals("summonsDelay") ? delayOk : l.holds().test(d.answers());
      Map<String, Object> a = new LinkedHashMap<>(d.answers());
      a.putAll((holds ? l.bad() : l.good()).apply(d.answers()));
      replay(data, out, l.id(), l.label(), "fact", d.with(a), !holds, current, base.risk(), today);
    }
    for (Data.Evidence e : evidence(data, d)) {
      boolean held = "have".equals(d.evidence(e.id()));
      Map<String, Object> m = new LinkedHashMap<>(d.m), proofs = new LinkedHashMap<>(d.part("evidence"));
      proofs.put(e.id(), held ? "missing" : "have");
      m.put("evidence", proofs);
      replay(data, out, "proof-" + e.id(), e.label(), "proof", new Draft(m), !held, current, base.risk(), today);
    }
    out.improve().sort((a, b) -> Double.compare(b.gain(), a.gain()));
    out.protect().sort((a, b) -> Double.compare(a.gain(), b.gain()));
    return out;
  }
  private static void replay(Data data, WhatIf out, String id, Text2 label, String kind, Draft changed, boolean good, GoalResult current, Facts.Risk risk, String today) {
    GoalResult next = goal(of(data, changed, today), current.id());
    if (next.range() == null) return;
    double gain = Math.round(next.score() - current.score());
    Facts.Risk after = Facts.of(data, changed, today).risk();
    if (gain == 0 && java.util.Objects.equals(after, risk)) return;
    (good ? out.improve() : out.protect()).add(new Effect(id, label, kind, gain, next.range(), after));
  }

  // ── Arguments adverses ──
  private static final class Args {
    final List<Argument> out = new ArrayList<>();
    final Function<String, Rule> rule;
    Args(Function<String, Rule> rule) { this.rule = rule; }
    void add(String id, String weight, Text2 claim, Text2 reply, List<String> topics, List<String> cases, List<String> articles) {
      List<String> rules = new ArrayList<>();
      for (String x : topics) { Rule r = rule.apply(x); if (r != null) rules.add(r.id()); }
      out.add(new Argument(id, weight, claim, reply, rules, cases, articles));
    }
  }

  public static List<Argument> arguments(Data data, Draft input, String today) {
    Draft d = simulate(input, today);
    Facts.View v = Facts.of(data, d, today);
    CaseFile f = v.converted().file();
    if (f == null || v.ev() == null) return List.of();
    Args x = new Args((topic) -> data.book.resolve(topic, f.agreement, f.endOr(today), f.decisions));
    Set<String> breach = new HashSet<>();
    for (Audit.Result c : v.ev().checks()) if (c.status().equals("breach")) breach.add(c.id());
    String motive = f.motive();
    boolean cause = Boolean.TRUE.equals(Audit.effectiveCause(f)), abandon = motive.equals("abandonment"), called = Boolean.TRUE.equals(f.tri("resumeCallMade"));
    if (breach.contains("council.held")) x.add("no-council", "strong",
      t("لم أُعرض على مجلس التأديب: الطرد تعسفي مهما كان الخطأ.", "Je n'ai pas comparu devant le conseil de discipline : le licenciement est abusif quelle que soit la faute."),
      t("ابحث أولا عن استثناء ثابت (حكم بات أو تلبس). وإلا اطلب احتياطيا تطبيق الفقرة 2 من الفصل 23 مكرر (من شهر إلى 4 أشهر) بعد إثبات السبب. المسألة غير محسومة في ما قرأناه.", "Rechercher d'abord une exception établie (condamnation définitive, flagrant délit). À défaut, demander subsidiairement l'alinéa 2 de l'article 23 bis (1 à 4 mois) en prouvant la cause. Point non tranché dans ce qui a été lu."),
      List.of("council.required", "damages.procedural", "council.exemption"), List.of("52499", "19492"), List.of());
    if (!cause && !abandon && !motive.equals("economic")) x.add("no-cause", "strong",
      t("السبب المذكور غير صحيح أو غير ثابت.", "Le motif invoqué est inexact ou n'est pas prouvé."),
      t("قدّم الوثائق والشهادات المحررة في وقتها، واطلب سماع الشهود أو بحثا. القاضي يقدّر من أدلة الطرفين.", "Produire les écrits et témoignages établis sur le moment, demander l'audition des témoins ou une enquête. Le juge apprécie les preuves des deux parties."),
      List.of("decision.reasons", "damages.abusive"), List.of(), List.of("A-14QQ"));
    if (cause && motive.equals("fault")) x.add("disproportion", "medium",
      t("حتى إن ثبت الخطأ، فالطرد عقوبة مبالغ فيها.", "Même établie, la faute ne justifiait pas un licenciement."),
      t("اربط الخطأ بأمثلة الفصل 14 رابعا، وبيّن الظروف: الضرر، التكرار، الإنذارات السابقة، مسؤوليات العامل.", "Rattacher la faute aux exemples de l'article 14 quater et montrer les circonstances : préjudice, répétition, avertissements, responsabilités."),
      List.of("decision.reasons"), List.of("1701"), List.of("A-14Q"));
    if (abandon && !called) x.add("no-call", "strong",
      t("لم أترك عملي: مُنعت من الدخول، ولم يصلني أي تنبيه.", "Je n'ai pas abandonné mon poste : on m'a refusé l'accès, sans aucune mise en demeure."),
      t("إن وُجد تنبيه فقدّم وصل بلوغه. وإلا استعمل سجل الحضور والشهادات، وتمسك احتياطيا بأن على المدعي إثبات الطرد. الاتجاهان منشوران في المكتبة.", "Si une mise en demeure existe, produire l'accusé de réception. Sinon, relevés de présence et témoignages, et subsidiairement la charge de la preuve sur le demandeur. Les deux courants figurent dans la bibliothèque."),
      List.of("abandonment.call"), List.of("44170", "2129", "63052", "27960"), List.of());
    if (abandon && called) x.add("burden", "medium",
      t("المؤجر هو من يثبت أنني غادرت من تلقاء نفسي.", "C'est à l'employeur de prouver mon départ volontaire."),
      t("قدّم التنبيه ووصل بلوغه وسجل الحضور، وذكّر بالاتجاه الذي يحمّل المدعي عبء إثبات الطرد.", "Produire la mise en demeure, son accusé de réception et le relevé de présence ; rappeler le courant mettant la preuve à la charge du demandeur."),
      List.of("abandonment.call"), List.of("2129", "63052", "27960"), List.of());
    if (motive.equals("economic") && !Boolean.TRUE.equals(f.tri("economicOpinion"))) x.add("no-commission", "strong",
      t("طُردت لأسباب اقتصادية دون رأي مسبق من لجنة مراقبة الطرد.", "Licencié pour motif économique sans avis préalable de la commission."),
      t("لا ينفع إلا إثبات القوة القاهرة أو اتفاق محرر بين الطرفين. وعبء القوة القاهرة على المؤجر.", "Seule la force majeure, à la charge de l'employeur, ou un accord écrit des parties peut être opposé."),
      List.of("economic.opinion"), List.of("13406"), List.of("A-21-11"));
    if (Boolean.TRUE.equals(f.worker.get("protectedRep")) && !Boolean.TRUE.equals(f.tri("inspectorOpinion"))) x.add("no-inspector", "strong",
      t("أنا ممثل للعمال ولم يُطلب رأي المدير العام لتفقدية الشغل.", "Représentant du personnel, mon dossier n'a pas été soumis au directeur général de l'inspection du travail."),
      t("الطرد دون هذا العرض تعسفي بنص الفصل 166. ابحث عن مراسلة سابقة وتاريخ تعهد التفقدية.", "Sans cette saisine, l'article 166 qualifie le licenciement d'abusif. Rechercher un courrier antérieur et la date de saisine."),
      List.of("protected.opinion"), List.of(), List.of("A-167"));
    if (breach.contains("council.summons.delay") || breach.contains("council.defence") || breach.contains("council.file") || breach.contains("council.rapporteur")) x.add("defence", "strong",
      t("لم تُحترم حقوق دفاعي أمام المجلس: الأجل أو الملف أو المساعدة أو الحياد.", "Mes droits de la défense devant le conseil n'ont pas été respectés : délai, dossier, assistance ou neutralité."),
      t("أثبت التبليغ الفعلي والتسليم، وبيّن أن العامل حضر ودافع عن نفسه دون تحفظ. واطلب احتياطيا الحصر في 4 أشهر.", "Prouver la notification et la remise, montrer que le salarié a comparu et s'est défendu sans réserve ; subsidiairement, plafond de 4 mois."),
      List.of("council.summons", "council.defence", "damages.procedural"), List.of("13921", "16484"), List.of());
    if (Boolean.FALSE.equals(f.tri("reasonsStated"))) x.add("no-reasons", "strong",
      t("رسالة الطرد لا تذكر الأسباب.", "La lettre de licenciement n'indique aucun motif."),
      t("بيّن أن العامل علم بالأسباب كتابيا قبل ذلك (استجواب، استدعاء، محضر). لم نجد قرارا مقروءا يقبل أسبابا أضيفت بعد الرسالة.", "Montrer que le salarié connaissait les griefs par écrit (questionnaire, convocation, procès-verbal). Aucun arrêt lu n'admet des motifs ajoutés après la lettre."),
      List.of("decision.reasons"), List.of(), List.of());
    if (!Boolean.TRUE.equals(f.event.get("graveFault")) && !f.fixedTerm()) x.add("dues", "medium",
      t("لم أتقاضَ الإعلام المسبق ولا مكافأة نهاية الخدمة.", "Je n'ai reçu ni préavis ni gratification de fin de service."),
      t("مستحقان ما دام الخطأ الفادح غير ثابت، مستقلان عن الغرامة. تثبّت مما دُفع، واعرض تسوية ما هو ثابت.", "Dus tant que la faute grave n'est pas établie, indépendamment des dommages-intérêts. Vérifier les paiements et proposer de régler ce qui est certain."),
      List.of("notice.period", "gratuity.amount"), List.of(), List.of());
    if (d.is("contractType", "CDD") && !Boolean.TRUE.equals(f.contract.get("exceptional"))) x.add("requalify", "strong",
      t("عقدي غير محدد المدة بحكم القانون عدد 9 لسنة 2025.", "Mon contrat est à durée indéterminée en vertu de la loi n° 2025-9."),
      t("قدّم عقدا كتابيا ينص على المدة وعلى الحالة الاستثنائية وما يثبتها. دون ذلك احسب على أساس عقد غير محدد المدة.", "Produire un contrat écrit mentionnant la durée et le cas légal, avec ses justificatifs. À défaut, raisonner comme pour un CDI."),
      List.of("cdd.validity"), List.of(), List.of("L25-62", "L25-T6"));
    if (motive.equals("fault")) x.add("criminal", "weak",
      t("النيابة حفظت الشكاية أو برّأتني المحكمة الجزائية.", "La plainte a été classée ou j’ai été relaxé."),
      t("الحفظ لا يمنع المؤاخذة التأديبية حسب القرار 52499. أما الحكم البات بالبراءة فأثره لم نجده في ما قرأناه.", "Le classement n'empêche pas l'action disciplinaire (arrêt 52499). L'effet d'une relaxe définitive n'a pas été trouvé dans ce qui a été lu."),
      List.of(), List.of("52499"), List.of());
    List<String> order = List.of("strong", "medium", "weak");
    x.out.sort((a, b) -> order.indexOf(a.weight()) - order.indexOf(b.weight()));
    return x.out;
  }

  /** Compare une offre au coût de la poursuite : montants possibles plus frais. Aucune probabilité. */
  public static Settlement settlement(Facts.Risk risk, String offerText, String costsText) {
    if (risk == null || Texts.empty(offerText)) return null;
    try {
      BigInteger offer = Money.parse(offerText), costs = Texts.empty(costsText) ? Money.ZERO : Money.parse(costsText), min = risk.min().add(costs), max = risk.max().add(costs);
      return new Settlement(offer, costs, min, max, offer.compareTo(min) <= 0 ? "below" : offer.compareTo(max) > 0 ? "above" : "inside");
    } catch (IllegalArgumentException e) {
      return null;
    }
  }
}
