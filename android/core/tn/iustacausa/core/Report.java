package tn.iustacausa.core;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Rapport complet du dossier et rapport d'audit : ce que l'application sait, avec ses sources et ses lacunes. */
public final class Report {
  public static final Map<String, String> CHECK = Map.of("ok", "statusOk", "breach", "statusBreach", "unknown", "statusUnknown", "open", "statusOpen", "na", "statusNa"), RULE = Map.of("official", "official", "official-old", "officialOld", "secondary", "secondary", "unverified", "unverified"),
    STEP = Map.of("done", "pathStateDone", "breach", "pathStateBreach", "check", "pathStateCheck", "todo", "pathStateTodo"), PROOF = Map.of("have", "proofHave", "weak", "proofWeak", "missing", "proofMissing");
  private final Data data;
  private final Draft d;
  private final String lang, today, colon;
  private final List<Docs.Block> blocks = new ArrayList<>();
  private Report(Data data, Draft d, String lang, String today) { this.data = data; this.d = d; this.lang = lang; this.today = today; colon = lang.equals("ar") ? ": " : "\u00a0: "; }

  private String t(String key) { return data.ui(key, lang); }
  private String v(Text2 x) { return Texts.of(x, lang); }
  private String say(String ar, String fr) { return lang.equals("ar") ? ar : fr; }
  private void p(String s) { blocks.add(Docs.Block.text("p", s)); }
  private void h(String s) { blocks.add(Docs.Block.text("heading", s)); }
  private void note(String s) { blocks.add(Docs.Block.text("note", s)); }
  private void list(List<String> items) { blocks.add(Docs.Block.items("list", items)); }
  private void table(List<String> head, List<List<String>> rows) { if (!rows.isEmpty()) blocks.add(Docs.Block.table(head, rows)); }
  private List<String> all(List<Text2> x) { List<String> out = new ArrayList<>(); for (Text2 y : x) out.add(v(y)); return out; }
  private String span(BigInteger min, BigInteger max) { return min.equals(max) ? Texts.amount(min) : say("من " + Texts.amount(min) + " إلى " + Texts.amount(max), "de " + Texts.amount(min) + " à " + Texts.amount(max)); }
  private String title() { return Texts.empty(d.title()) ? t("untitled") : d.title(); }
  private String agreement() { RuleBook.Pack p = data.book.packs.get(d.agreement()); return p == null ? d.agreement() : p.name().in(lang); }
  private String source(String id) { RuleBook.Source s = data.book.sources.get(id); return s == null ? id : lang.equals("ar") ? s.ar() : s.fr(); }
  /** Un arrêt connu par un tiers est toujours signalé comme non lu. */
  private String cite(List<String> ids) {
    List<String> out = new ArrayList<>();
    for (String id : ids) { Data.Case c = data.ruling(id); out.add(c == null ? id : c.number() + " (" + Texts.date(c.date()) + (c.read().equals("secondhand") ? say("، لم يُقرأ", ", non lu") : "") + ")"); }
    return Texts.join(out, say("، ", ", "));
  }

  public static Docs.Doc full(Data data, Draft d, String lang, String today) { return new Report(data, d, lang, today).full(); }
  public static Docs.Doc audit(Data data, Draft d, String lang, String today) { return new Report(data, d, lang, today).audit(); }

  private Docs.Doc full() {
    Facts.View f = Facts.of(data, d, today);
    Engine.Evaluation ev = f.ev();
    blocks.add(Docs.Block.text("title", say("تقرير الملف", "Rapport du dossier") + colon + title()));
    note(say("وثيقة عمل داخلية مبنية على المعطيات المدخلة، لا تعوض رأي المحامي.", "Document de travail interne établi d'après les données saisies ; il ne remplace pas l'avis d'un avocat."));
    p(t("agreement") + colon + agreement());
    if (f.risk() != null) p(t("risk") + colon + span(f.risk().min(), f.risk().max()) + " " + t("dinar"));
    if (!f.converted().missing().isEmpty()) {
      h(t("missing"));
      List<String> out = new ArrayList<>();
      for (Data.Question q : f.converted().missing()) out.add(v(q.label()));
      list(out);
    }
    h(say("المعطيات", "Données du dossier"));
    List<List<String>> rows = new ArrayList<>();
    for (Data.Question q : Questions.visible(data, d.answers())) { String a = Texts.answer(q, d.answers().get(q.id()), lang); if (!a.isEmpty()) rows.add(List.of(v(q.label()), a)); }
    table(List.of(say("السؤال", "Question"), say("الجواب", "Réponse")), rows);
    if (ev != null) evaluation(ev);

    h(t("evidence"));
    rows = new ArrayList<>();
    for (Data.Evidence e : Chances.evidence(data, d)) { String s = d.evidence(e.id()); rows.add(List.of(v(e.label()), t(Texts.empty(s) ? "proofUnset" : PROOF.get(s)))); }
    table(List.of(t("proofName"), t("checkState")), rows);
    if (!f.court().isEmpty()) {
      h(t("tabCourt"));
      rows = new ArrayList<>();
      for (Court.Event e : f.court()) rows.add(List.of(Texts.date(e.date()), v(e.label()) + (e.note() == null ? "" : " - " + e.note())));
      table(List.of(say("التاريخ", "Date"), say("البيان", "Objet")), rows);
    }
    if (ev != null) {
      h(say("القواعد والمصادر", "Règles et sources"));
      rows = new ArrayList<>();
      Set<String> sources = new LinkedHashSet<>();
      for (Facts.Used u : Facts.used(ev)) { Rule r = u.rule(); sources.add(r.source()); rows.add(List.of(v(r.article()), t(RULE.get(r.status())), v(r.text()), source(r.source()))); }
      table(List.of(t("basis"), t("checkState"), say("النص المختصر", "Résumé"), t("source")), rows);
      // Les adresses sont à part : trop longues pour une colonne.
      p(say("روابط المصادر", "Adresses des sources"));
      for (String id : sources) { note(source(id)); note(data.book.sources.get(id).url()); }
    }
    return new Docs.Doc(say("تقرير الملف", "Rapport du dossier"), lang, today, false, blocks);
  }

  private void evaluation(Engine.Evaluation ev) {
    h(t("checks"));
    List<List<String>> rows = new ArrayList<>();
    for (Audit.Result c : ev.checks()) if (!c.status().equals("na")) rows.add(List.of(v(c.title()), t(CHECK.get(c.status())), v(c.detail()), c.rule() == null ? "" : v(c.rule().article())));
    table(List.of(t("checkName"), t("checkState"), t("checkDetail"), t("basis")), rows);
    h(t("scenarios"));
    for (Damages.Scenario s : Facts.relevant(ev.estimate())) for (Damages.Reading r : s.readings()) {
      p(v(s.title()) + " - " + v(r.title()) + colon + span(r.indicative().min(), r.indicative().max()) + " " + t("dinar"));
      rows = new ArrayList<>();
      for (Damages.Item i : r.items()) {
        Set<String> basis = new LinkedHashSet<>();
        for (Rule x : i.rules()) basis.add(v(x.article()));
        rows.add(List.of(v(i.label()), span(i.min(), i.max()), Texts.join(new ArrayList<>(basis), " / ")));
      }
      table(List.of(t("detail"), t("total") + " (" + t("dinar") + ")", t("basis")), rows);
    }
    if (!ev.estimate().alerts().isEmpty()) list(all(ev.estimate().alerts()));

    Chances.Result c = Chances.of(data, d, today);
    if (c.state().equals("ready")) {
      h(t("tabChances"));
      note(t("chancesNote") + (c.simulated() ? " " + t("chancesSimulated") : ""));
      p(t("confidence") + colon + t(c.confidence().equals("high") ? "confHigh" : c.confidence().equals("medium") ? "confMedium" : "confLow"));
      rows = new ArrayList<>();
      for (Chances.GoalResult g : c.goals()) rows.add(List.of(v(g.title()), g.range() == null ? t("statusNa") : (long) g.range().low() + "\u00a0-\u00a0" + (long) g.range().high(), v(g.meaning())));
      table(List.of(t("goal"), t("indicator"), say("المعنى", "Sens")), rows);
      for (Data.Trend x : data.trends) if (c.trends().contains(x.id())) {
        p(t("trends") + colon + v(x.title()));
        rows = new ArrayList<>();
        for (Data.Side s : x.sides()) rows.add(List.of(v(s.label()), v(s.effect()), s.cases().isEmpty() ? t("noCase") : cite(s.cases())));
        table(List.of(say("الاتجاه", "Courant"), say("أثره", "Effet"), t("libCases")), rows);
      }
    }
    List<Chances.Argument> args = Chances.arguments(data, d, today);
    if (args.isEmpty()) return;
    h(t("arguments"));
    rows = new ArrayList<>();
    for (Chances.Argument a : args) rows.add(List.of(v(a.claim()), v(a.reply()) + (a.cases().isEmpty() ? "" : " " + say("القرارات", "Arrêts") + colon + cite(a.cases()) + ".")));
    table(List.of(t("claim"), t("reply")), rows);
  }

  private void points(String key, List<Path.Point> list, boolean fix) {
    if (list.isEmpty()) return;
    h(t(key));
    List<List<String>> rows = new ArrayList<>();
    for (Path.Point p : list) rows.add(List.of(v(p.title()), t(CHECK.get(p.status())), fix ? v(p.detail()) + " " + v(p.fix()) : v(p.detail()), p.law() == null ? "" : v(p.law().article()) + " (" + t(RULE.get(p.law().status())) + ")"));
    table(List.of(t("checkName"), t("checkState"), t("checkDetail"), t("basis")), rows);
  }

  private Docs.Doc audit() {
    Path.Route path = Path.build(data, d, today);
    Path.Opinion o = Path.opinion(data, d, path, today);
    Facts.Risk risk = Facts.of(data, d, today).risk();
    boolean audit = path.mode().equals("audit");
    blocks.add(Docs.Block.text("title", t("opinionReport") + colon + title()));
    note(t("opinionLimit"));
    p(t("agreement") + colon + agreement());
    h(t("opinionTitle") + colon + v(o.title()));
    p(v(o.summary()));
    if (!o.effects().isEmpty() || audit && risk != null) {
      h(t("opinionEffects"));
      List<String> out = new ArrayList<>();
      for (Data.Law l : o.effects()) out.add(v(l.article()) + colon + v(l.text()));
      if (!out.isEmpty()) list(out);
      if (audit && risk != null) p(t("opinionMoney") + colon + Texts.amount(risk.min()) + " - " + Texts.amount(risk.max()) + " " + t("dinar"));
    }
    points("opinionBreaches", o.breaches(), !audit);
    points("opinionDoubts", o.doubts(), !audit);
    if (!o.unproven().isEmpty()) { h(t("opinionUnproven")); list(all(o.unproven())); }
    points("opinionOk", o.respected(), false);
    h(t("pathSteps"));
    List<List<String>> rows = new ArrayList<>();
    Map<String, Data.Law> laws = new LinkedHashMap<>();
    for (Path.Step s : path.steps()) { rows.add(List.of(v(s.title()), t(STEP.get(s.state())))); for (Data.Law l : s.law()) laws.put(l.id(), l); }
    blocks.add(Docs.Block.table(List.of(t("planStep"), t("checkState")), rows));
    if (o.unofficial() > 0) note(o.unofficial() + " " + t("opinionUnofficial") + ".");
    for (Data.Law l : o.effects()) laws.put(l.id(), l);
    h(t("pathLaw"));
    rows = new ArrayList<>();
    for (Data.Law l : laws.values()) rows.add(List.of(v(l.article()) + " (" + t(RULE.get(l.status())) + ")", v(l.text()), source(l.source())));
    blocks.add(Docs.Block.table(List.of(t("basis"), t("detail"), t("source")), rows));
    return new Docs.Doc(t("opinionReport"), lang, today, false, blocks);
  }
}
