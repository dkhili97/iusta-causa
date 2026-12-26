package tn.iustacausa.mobile;

import android.view.View;
import android.widget.LinearLayout;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tn.iustacausa.core.Audit;
import tn.iustacausa.core.CaseFile;
import tn.iustacausa.core.Damages;
import tn.iustacausa.core.Deadlines;
import tn.iustacausa.core.Engine;
import tn.iustacausa.core.Facts;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Report;
import tn.iustacausa.core.Rule;
import tn.iustacausa.core.RuleBook;
import tn.iustacausa.core.Text2;

/** Procédure, règles et estimation : les tableaux de Windows deviennent des fiches. */
final class LawTabs {
  private static final String[][] CRITERIA = {{"qualification", "cQualification"}, {"seniority", "cSeniority"}, {"age", "cAge"}, {"wage", "cWage"}, {"family", "cFamily"}, {"pension", "cPension"}, {"procedure", "cProcedure"}, {"circumstances", "cCircumstances"}};
  private final CaseScreen c;
  private final Ui ui;
  private final PathTab path;
  LawTabs(CaseScreen c) { this.c = c; ui = c.ui; path = new PathTab(c); }

  /** Fondements d'un résultat, sans répétition ; toucher ouvre le texte. */
  View basis(List<Rule> rules) {
    Set<String> seen = new LinkedHashSet<>();
    LinearLayout x = ui.col(0);
    for (Rule r : rules) if (seen.add(ui.v(r.article()))) x.addView(basis(ui.v(r.article()) + " · " + ui.t(Report.RULE.get(r.status())), r.article(), r.text(), r.status(), r.source()));
    return x;
  }
  View basis(String label, Text2 article, Text2 text, String status, String source) {
    var l = ui.link(label, () -> ui.sheet(ui.t("basis"), (body, sheet) -> body.addView(path.law(article, text, status, source))));
    l.setTextSize(13.5f);
    return l;
  }
  private View alerts(List<Text2> list) { LinearLayout x = c.bullets(list, ui.ink); x.setBackground(ui.box(ui.soft, 0, 14)); x.setPadding(ui.px(14), ui.px(12), ui.px(14), ui.px(12)); return x; }

  // ── Procédure ──
  void procedure(List<View> out) {
    Engine.Evaluation ev = c.facts.ev();
    if (ev == null) { out.add(c.waiting()); return; }
    Audit.Readiness ready = ev.readiness();
    if (ready != null) {
      int color = ready.ready() ? ui.ok : ui.bad;
      LinearLayout x = ui.col(8, ui.text(ui.t(ready.ready() ? "gateOpen" : "gateClosed"), 19, true, color), ui.p(ui.t(ready.ready() ? "gateOpenNote" : "gateMissing")));
      if (!ready.ready()) {
        List<Text2> list = new ArrayList<>();
        if (ready.causeMissing()) list.add(new Text2(ui.data.ui("gateCause", "ar"), ui.data.ui("gateCause", "fr")));
        for (Audit.Result r : ready.blocking()) list.add(r.title());
        x.addView(c.bullets(list, ui.ink));
      }
      x.setBackground(ui.box(Ui.blend(color, ui.surface, 0.10f), color, 16));
      x.setPadding(ui.px(16), ui.px(14), ui.px(16), ui.px(14));
      out.add(x);
    }
    Deadlines.Plan plan = ev.plan();
    if (plan != null) {
      LinearLayout x = ui.card(ui.h2(ui.t("plan")));
      for (Text2 t : plan.conflicts()) x.addView(ui.notice(Ui.rich(ui.v(t)), true));
      for (Deadlines.Step s : plan.steps()) {
        String when = (s.earliest() == null ? "" : ui.t("planFrom") + " " + Ui.date(s.earliest())) + (s.latest() == null ? "" : (s.earliest() == null ? "" : "\n") + ui.t("planUntil") + " " + Ui.date(s.latest()));
        Ui.add(x, ui.rule(), ui.col(3, ui.text(ui.both(s.title()), 16.5f, true, ui.ink), when.isEmpty() ? null : ui.text(when, 15, true, s.latest() != null && s.latest().compareTo(c.app.today()) < 0 ? ui.bad : ui.accent),
          ui.small(ui.t("planDoc") + ui.colon() + ui.v(s.document())), s.rule() == null ? null : basis(List.of(s.rule()))));
      }
      out.add(x);
    }
    if (!ev.estimate().alerts().isEmpty()) out.add(alerts(ev.estimate().alerts()));
    LinearLayout x = ui.card(ui.h2(ui.t("checks")), plan == null ? ui.small(ui.t("integrity")) : null);
    List<Audit.Result> checks = new ArrayList<>(ev.checks());
    List<String> order = List.of("breach", "unknown", "open", "ok", "na");
    checks.sort((p, q) -> order.indexOf(p.status()) - order.indexOf(q.status()));
    for (Audit.Result r : checks) {
      boolean act = !r.status().equals("ok") && !r.status().equals("na");
      LinearLayout t = ui.col(3, ui.text(ui.both(r.title()), 16.5f, true, ui.ink), ui.small(ui.t(Report.CHECK.get(r.status())) + (act ? " · " + ui.t(PathTab.severity(r.severity())) : ""), c.color(r.status())), ui.p(Ui.rich(ui.v(r.detail()))),
        act ? ui.small(ui.t(plan == null ? "fixAfter" : "fixBefore") + ui.colon() + ui.v(r.fix())) : null, r.rule() == null ? null : basis(List.of(r.rule())));
      LinearLayout line = ui.row(12, ui.icon(PathTab.MARK.get(r.status()), 22, c.color(r.status())), ui.grow(t));
      line.setGravity(android.view.Gravity.TOP);
      Ui.add(x, ui.rule(), line);
    }
    out.add(x);
  }

  // ── Règles ──
  void rules(List<View> out) {
    Engine.Evaluation ev = c.facts.ev();
    if (ev == null) { out.add(ui.empty("rules", ui.t("noRules"), null, null)); return; }
    out.add(ui.p(ui.t("rulesIntro")));
    List<Rule> rejected = new ArrayList<>(), inside = new ArrayList<>(), checks = new ArrayList<>();
    for (Rule r : ui.data.book.rules) if ("reject".equals(RuleBook.decision(c.d.decisions(), r.id()))) rejected.add(r);
    for (Facts.Used u : Facts.used(ev)) (u.inEstimate() ? inside : checks).add(u.rule());
    group(out, "rulesRejected", rejected);
    group(out, "rulesInEstimate", inside);
    group(out, "rulesInChecks", checks);
  }
  private void group(List<View> out, String title, List<Rule> rules) {
    if (rules.isEmpty()) return;
    out.add(ui.h2(ui.t(title)));
    for (Rule r : rules) {
      LinearLayout x = ui.card(path.law(r.article(), r.text(), r.status(), r.source()));
      Map<String, Object> made = Json.map(c.d.decisions().get(r.id()));
      if (!r.official()) {
        if (made != null) x.addView(ui.row(8, ui.grow(ui.p(ui.t("accept".equals(made.get("decision")) ? "accepted" : "rejected") + " " + Ui.date(Json.str(made, "date")))), ui.button(ui.t("undo"), null, Ui.OUTLINE, () -> decide(r.id(), null))));
        else x.addView(ui.pair(ui.button(ui.t("accept"), null, Ui.OUTLINE, () -> decide(r.id(), "accept")), ui.button(ui.t("reject"), null, Ui.OUTLINE, () -> decide(r.id(), "reject"))));
      }
      out.add(x);
    }
  }
  private void decide(String rule, String decision) {
    c.set((y) -> {
      if (decision == null) { y.decisions().remove(rule); return; }
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("decision", decision);
      m.put("date", c.app.today());
      y.decisions().put(rule, m);
    });
  }

  // ── Estimation ──
  void estimate(List<View> out) {
    Engine.Evaluation ev = c.facts.ev();
    CaseFile file = c.facts.converted().file();
    if (ev == null || file == null) { out.add(c.waiting()); return; }
    if (!ev.estimate().alerts().isEmpty()) out.add(alerts(ev.estimate().alerts()));
    List<Damages.Scenario> scenarios = new ArrayList<>(ev.estimate().scenarios());
    List<String> order = List.of("yes", "possible", "no");
    scenarios.sort((p, q) -> order.indexOf(p.match()) - order.indexOf(q.match()));
    BigInteger scale = BigInteger.ZERO;
    for (Damages.Scenario s : scenarios) for (Damages.Reading r : s.readings()) scale = scale.max(r.indicative().max());
    Map<String, Object> criteria = Json.map(c.d.options().get("criteria"));
    String mid = criteria == null || criteria.isEmpty() ? "middle" : "likely";
    out.add(ui.col(4, ui.h2(ui.t("scenarios")), ui.small(ui.t("scenariosNote"))));
    for (Damages.Scenario s : scenarios) {
      boolean faded = s.match().equals("no");
      int color = s.match().equals("yes") ? ui.ok : faded ? ui.ink2 : ui.warn;
      LinearLayout x = ui.card(ui.h3(ui.v(s.title())), ui.small(ui.t(s.match().equals("yes") ? "matchYes" : faded ? "matchNo" : "matchPossible"), color));
      for (Damages.Reading r : s.readings()) { Ui.add(x, ui.rule(), reading(s.id() + r.id(), r, scale, faded, mid)); }
      out.add(x);
    }
    options(out, criteria);
    LinearLayout x = ui.card(ui.h2(ui.t("compare")));
    for (RuleBook.Pack p : ui.data.book.packs.values()) if (p.selectable()) {
      Map<String, Object> m = new LinkedHashMap<>(file.all);
      m.put("agreement", p.id());
      Facts.Risk risk = Facts.exposure(Engine.evaluate(new CaseFile(m), c.app.today(), ui.data.book).estimate());
      boolean now = p.id().equals(file.agreement);
      Ui.add(x, ui.rule(), ui.col(1, ui.text(ui.v(p.name()) + (now ? " (" + ui.t("chosen") + ")" : ""), 15.5f, now, ui.ink), ui.text(risk == null ? "—" : ui.risk(risk), 15, true, now ? ui.accent : ui.ink2)));
    }
    out.add(x);
  }
  private View amount(String key, BigInteger v, boolean strong) { return ui.grow(ui.col(0, ui.small(ui.t(key)), ui.text(Ui.money(v), 15.5f, strong, ui.ink))); }
  private View reading(String key, Damages.Reading r, BigInteger scale, boolean faded, String mid) {
    Damages.Totals t = r.indicative();
    LinearLayout x = ui.col(8, ui.text(ui.v(r.title()), 15.5f, true, ui.ink), ui.range(t.min(), t.likely(), t.max(), scale, faded, mid), ui.row(8, amount("min", t.min(), false), amount(mid, t.likely(), true), amount("max", t.max(), false)));
    String k = c.id + "why-" + key;
    boolean open = c.app.unfolded.contains(k);
    x.addView(ui.button(ui.t("whyAmount"), open ? "up" : "down", Ui.PLAIN, () -> { if (!c.app.unfolded.remove(k)) c.app.unfolded.add(k); c.a.refresh(); }));
    if (open) {
      for (Damages.Item i : r.items()) {
        LinearLayout y = ui.col(5, ui.text(ui.both(i.label()), 15.5f, true, ui.ink), ui.text(ui.span(i.min(), i.max()) + " " + ui.t("dinar"), 15, true, ui.accent));
        for (int n = 0; n < i.steps().size(); n++) y.addView(ui.text((n + 1) + ". " + Ui.rich(ui.v(i.steps().get(n))), 14.5f, false, ui.ink));
        if (!i.rules().isEmpty()) y.addView(basis(i.rules()));
        y.setBackground(ui.box(ui.bg, 0, 12));
        y.setPadding(ui.px(12), ui.px(10), ui.px(12), ui.px(10));
        x.addView(y);
      }
      if (!r.excluded().isEmpty()) {
        x.addView(ui.h3(ui.t("notCounted")));
        for (Damages.Excluded e : r.excluded()) x.addView(ui.small("• " + ui.v(e.label()) + ui.colon() + Ui.rich(ui.v(e.reason()))));
      }
    }
    if (!faded) {
      if (r.fin() != null) x.addView(ui.small(ui.t("finalOk"), ui.ok));
      else Ui.add(x, ui.small(r.pending().isEmpty() ? ui.t("finalBlocked") : ui.t("finalPending") + " (" + r.pending().size() + ")", ui.warn), ui.link(ui.t("reviewRules"), () -> c.tab("rules")));
    }
    return x;
  }
  private void option(String key, Object value) { c.set((y) -> { if (value == null) y.options().remove(key); else y.options().put(key, value); }); }
  private void options(List<View> out, Map<String, Object> criteria) {
    Object day = c.d.options().get("dayDivisor"), year = c.d.options().get("yearFraction");
    out.add(ui.card(ui.h2(ui.t("settings")),
      ui.field(ui.t("dayDivisor"), ui.segmented(Ui.list(new Ui.Choice("both", ui.t("bothReadings")), new Ui.Choice("26", ui.t("divBy") + " 26"), new Ui.Choice("30", ui.t("divBy") + " 30")), day == null ? "both" : String.valueOf(day), (x) -> option("dayDivisor", x.equals("both") ? null : (Object) Long.valueOf(x)))),
      ui.field(ui.t("yearFraction"), ui.segmented(Ui.list(new Ui.Choice("both", ui.t("bothReadings")), new Ui.Choice("complete", ui.t("yearComplete")), new Ui.Choice("prorata", ui.t("yearProrata"))), year == null ? "both" : String.valueOf(year), (x) -> option("yearFraction", x.equals("both") ? null : x)))));
    out.add(path.fold("criteria", ui.t("criteria"), false, () -> {
      LinearLayout x = ui.col(12, ui.small(ui.t("criteriaNote")));
      List<Ui.Choice> values = Ui.list(new Ui.Choice("", ui.t("notSet")), new Ui.Choice("0", ui.t("favEmployer")), new Ui.Choice("0.5", ui.t("neutral")), new Ui.Choice("1", ui.t("favWorker")));
      for (String[] k : CRITERIA) {
        Object now = criteria == null ? null : criteria.get(k[0]);
        String shown = now == null ? "" : ((Number) now).doubleValue() == 0 ? "0" : ((Number) now).doubleValue() == 1 ? "1" : "0.5";
        x.addView(ui.field(ui.t(k[1]), ui.select(ui.t(k[1]), values, shown, (s) -> c.set((y) -> {
          Map<String, Object> m = Json.map(y.options().get("criteria"));
          if (m == null) y.options().put("criteria", m = new LinkedHashMap<>());
          if (s.isEmpty()) m.remove(k[0]); else m.put(k[0], s.equals("0.5") ? (Object) 0.5 : Long.valueOf(s));
        }))));
      }
      return x;
    }));
  }
}
