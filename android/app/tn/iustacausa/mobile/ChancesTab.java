package tn.iustacausa.mobile;

import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import tn.iustacausa.core.Chances;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Rule;
import tn.iustacausa.core.Text2;
import tn.iustacausa.core.Texts;

/** Chances, preuves, arguments adverses, jurisprudence et transaction. */
final class ChancesTab {
  static final Map<String, String> READ = Map.of("summary", "readSummary", "headline", "readHeadline", "secondhand", "readSecondhand");
  private final CaseScreen c;
  private final Ui ui;
  ChancesTab(CaseScreen c) { this.c = c; ui = c.ui; }
  private static String band(double low, double high) { long a = Math.round(low), b = Math.round(high); return Ui.ltr(a == b ? String.valueOf(a) : a + " – " + b); }
  private static String cap(String s) { return Character.toUpperCase(s.charAt(0)) + s.substring(1); }

  void build(List<View> out) {
    String today = c.app.today();
    Chances.Result r = Chances.of(ui.data, c.d, today);
    if (r.state().equals("blocked")) {
      LinearLayout x = ui.card(ui.h2(ui.t("chancesBlocked")), ui.p(ui.t("chancesBlockedNote")));
      for (Data.Question q : r.missing()) x.addView(ui.link(ui.v(q.label()), () -> c.go(q)));
      for (Text2 e : r.errors()) x.addView(ui.tint(ui.p(ui.v(e)), ui.bad));
      out.add(x);
    } else ready(out, r, today);
    evidence(out);
    List<Chances.Argument> args = Chances.arguments(ui.data, c.d, today);
    if (!args.isEmpty()) out.add(ui.h2(ui.t("arguments")));
    for (Chances.Argument x : args) out.add(argument(x));
    if (!r.trends().isEmpty()) trends(ui, out, r.trends());
    if (c.facts.risk() != null) settlement(out);
  }

  private void ready(List<View> out, Chances.Result r, String today) {
    String picked = c.app.goals.getOrDefault(c.id, "reject"), goal = "reject";
    for (Chances.GoalResult g : r.goals()) if (g.id().equals(picked) && g.range() != null) goal = picked;
    LinearLayout x = ui.card(ui.h2(ui.t("goal")), ui.small(ui.t("confidence") + ui.colon() + ui.t("conf" + cap(r.confidence())), r.confidence().equals("low") ? ui.warn : ui.ink2), ui.notice(ui.t("chancesNote") + (r.simulated() ? " " + ui.t("chancesSimulated") : ""), false));
    for (Chances.GoalResult g : r.goals()) {
      boolean on = g.id().equals(goal), off = g.range() == null;
      LinearLayout y = ui.col(6, ui.row(8, ui.grow(ui.h3(ui.v(g.title()))), ui.text(off ? ui.t("statusNa") : band(g.range().low(), g.range().high()), 17, true, off ? ui.ink2 : ui.accent)), off ? null : ui.band(g.range().low(), g.range().high()), ui.small(ui.v(g.meaning())));
      y.setPadding(ui.px(14), ui.px(12), ui.px(14), ui.px(12));
      y.setBackground(ui.touch(on ? ui.soft : ui.surface, on ? ui.accent : ui.line, 14));
      y.setSelected(on);
      if (off) y.setAlpha(0.65f); else { y.setOnClickListener((v) -> { c.app.goals.put(c.id, g.id()); c.a.refresh(); }); ui.role(y); }
      x.addView(y);
    }
    out.add(x);
    LinearLayout axes = ui.card(ui.h2(ui.t("axes")), ui.small(ui.t("axesNote")));
    for (Chances.Axis a : r.axes()) Ui.add(axes, ui.rule(), ui.col(5, ui.row(8, ui.grow(ui.h3(ui.v(a.title()))), ui.text(a.range() == null ? ui.t("noEffect") : band(a.range().low(), a.range().high()), 15.5f, a.range() != null, a.range() == null ? ui.ink2 : ui.ink)),
      a.range() == null ? null : ui.band(a.range().low(), a.range().high()), ui.small(Ui.rich(ui.v(a.why())))));
    out.add(axes);
    Chances.WhatIf w = Chances.whatIf(ui.data, c.d, goal, today);
    LinearLayout e = ui.card(ui.h2(ui.t("whatIf")), ui.small(ui.t("whatIfNote")));
    effects(e, "improves", null, w.improve());
    if (!w.protect().isEmpty()) effects(e, "protects", "protectsNote", w.protect());
    out.add(e);
  }
  private void effects(LinearLayout box, String title, String note, List<Chances.Effect> list) {
    Ui.add(box, ui.rule(), ui.h3(ui.t(title)), note == null ? null : ui.small(ui.t(note)));
    if (list.isEmpty()) { box.addView(ui.muted(ui.t("noLever"))); return; }
    String key = c.id + title;
    boolean all = c.app.unfolded.contains(key);
    for (Chances.Effect e : all ? list : list.subList(0, Math.min(5, list.size()))) {
      int color = e.gain() > 0 ? ui.ok : e.gain() < 0 ? ui.bad : ui.ink2;
      TextView gain = ui.text(Ui.ltr((e.gain() > 0 ? "+" : e.gain() < 0 ? "−" : "") + (long) Math.abs(e.gain())), 17, true, color);
      box.addView(ui.row(10, ui.icon(e.kind().equals("proof") ? "documents" : "procedure", 20, ui.ink2), ui.grow(ui.col(1, ui.p(ui.v(e.label())), ui.small(ui.t("after") + ui.colon() + band(e.range().low(), e.range().high())), e.risk() == null ? null : ui.small(ui.risk(e.risk())))), gain));
    }
    if (list.size() > 5 && !all) box.addView(ui.link(ui.t("showAll") + " (" + list.size() + ")", () -> { c.app.unfolded.add(key); c.a.refresh(); }));
  }

  private void evidence(List<View> out) {
    List<Data.Evidence> list = Chances.evidence(ui.data, c.d);
    if (list.isEmpty()) return;
    LinearLayout x = ui.card(ui.h2(ui.t("evidence")), ui.small(ui.t("evidenceNote")));
    for (String g : new String[] {"cause", "procedure", "amount"}) {
      boolean first = true;
      for (Data.Evidence e : list) if (e.group().equals(g)) {
        if (first) Ui.add(x, ui.rule(), ui.h3(ui.t("ev" + cap(g))));
        first = false;
        x.addView(ui.field(ui.v(e.label()), ui.segmented(Ui.list(new Ui.Choice("have", ui.t("proofHave")), new Ui.Choice("weak", ui.t("proofWeak")), new Ui.Choice("missing", ui.t("proofMissing"))), c.d.evidence(e.id()), (v) -> c.set((y) -> y.need("evidence").put(e.id(), v)))));
      }
    }
    out.add(x);
  }

  private View argument(Chances.Argument x) {
    int color = x.weight().equals("strong") ? ui.bad : x.weight().equals("medium") ? ui.warn : ui.ink2;
    LinearLayout box = ui.card(ui.small(ui.t("weight" + cap(x.weight())), color), ui.h3("« " + ui.v(x.claim()) + " »"), ui.p(ui.lead(ui.t("reply") + " ", ui.v(x.reply()))));
    List<Rule> rules = new ArrayList<>();
    for (Rule r : ui.data.book.rules) if (x.rules().contains(r.id())) rules.add(r);
    LawTabs law = new LawTabs(c);
    if (!rules.isEmpty()) box.addView(law.basis(rules));
    for (Data.Law l : ui.data.articles) if (x.articles().contains(l.id())) box.addView(law.basis(ui.v(l.article()), l.article(), l.text(), l.status(), l.source()));
    for (Data.Case k : ui.data.cases) if (x.cases().contains(k.id())) box.addView(ruling(ui, k));
    return box;
  }
  /** Un arrêt : on dit toujours ce qui a réellement été lu. */
  static View ruling(Ui ui, Data.Case k) {
    var s = ui.data.book.sources.get(k.source());
    TextView l = ui.link(Ui.ltr(k.number()) + " · " + Ui.date(k.date()) + " · " + ui.t(READ.get(k.read())), () -> ui.sheet(Ui.ltr(k.number()), (body, sheet) -> {
      Ui.add(body, ui.small(Ui.date(k.date()) + " · " + ui.t(READ.get(k.read())), k.status().equals("unverified") ? ui.warn : ui.ink2), ui.p(ui.v(k.text())));
      if (s != null) body.addView(ui.link(ui.t("source") + ui.colon() + (ui.ar ? s.ar() : s.fr()), () -> ui.open(s.url())));
    }));
    l.setTextSize(13.5f);
    return l;
  }
  /** Tous les courants sont exposés, même défavorables. */
  static void trends(Ui ui, List<View> out, List<String> ids) {
    out.add(ui.col(4, ui.h2(ui.t("trends")), ui.small(ui.t("trendsNote"))));
    for (Data.Trend x : ui.data.trends) if (ids == null || ids.contains(x.id())) {
      LinearLayout box = ui.card(ui.h3(ui.v(x.title())));
      for (Data.Side s : x.sides()) {
        LinearLayout side = ui.col(3, ui.text(ui.v(s.label()), 15.5f, true, ui.ink), ui.p(ui.v(s.effect())));
        if (s.cases().isEmpty()) side.addView(ui.small(ui.t("noCase")));
        for (Data.Case k : ui.data.cases) if (s.cases().contains(k.id())) side.addView(ruling(ui, k));
        Ui.add(box, ui.rule(), side);
      }
      out.add(box);
    }
  }

  private void settlement(List<View> out) {
    Map<String, Object> s = c.d.part("settlement");
    String offer = Json.str(s, "offer"), costs = Json.str(s, "costs");
    out.add(ui.card(ui.h2(ui.t("settlement")), ui.small(ui.t("settlementNote")),
      ui.field(ui.t("offer"), ui.input("offer", offer == null ? "" : offer, "1000.000", Ui.NUMBER, 40, (x) -> c.type((y) -> y.need("settlement").put("offer", Texts.number(x))))),
      ui.field(ui.t("costs"), ui.input("costs", costs == null ? "" : costs, "1000.000", Ui.NUMBER, 40, (x) -> c.type((y) -> y.need("settlement").put("costs", Texts.number(x))))),
      c.a.live(() -> {
        Map<String, Object> now = c.now().part("settlement");
        Chances.Settlement v = Chances.settlement(c.app.row(c.now()).facts().risk(), Json.str(now, "offer"), Json.str(now, "costs"));
        return v == null ? null : ui.col(4, ui.small(ui.t("goingOn")), ui.text(ui.span(v.min(), v.max()) + " " + ui.t("dinar"), 17, true, ui.ink), ui.p(ui.t("offer" + cap(v.verdict()))));
      })));
  }
}
