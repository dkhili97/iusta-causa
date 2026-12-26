package tn.iustacausa.mobile;

import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tn.iustacausa.core.Court;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Path;
import tn.iustacausa.core.Report;
import tn.iustacausa.core.Rule;
import tn.iustacausa.core.Text2;
import tn.iustacausa.core.Texts;

/** Parcours guidé et avis. Sur le téléphone, chaque étape a son propre écran. */
final class PathTab {
  static final Map<String, String> MARK = Map.of("ok", "ok", "breach", "breach", "unknown", "questions", "open", "open", "na", "na");
  private final CaseScreen c;
  private final Main a;
  private final Ui ui;
  private final Path.Route path;
  private final boolean audit;
  PathTab(CaseScreen c) { this.c = c; a = c.a; ui = c.ui; path = Path.build(ui.data, c.d, c.app.today()); audit = path.mode().equals("audit"); }

  void build(List<View> out) {
    if (c.place.item != null) for (int i = 0; i < path.steps().size(); i++) if (path.steps().get(i).id().equals(c.place.item)) { step(out, i); return; }
    String view = c.app.pathViews.getOrDefault(c.id, "steps");
    out.add(ui.segmented(Ui.list(new Ui.Choice("steps", ui.t("pathSteps")), new Ui.Choice("opinion", ui.t("pathOpinion"))), view, (x) -> { c.app.pathViews.put(c.id, x); a.refresh(); }));
    if (view.equals("opinion")) { opinion(out); return; }
    out.add(ui.col(6, ui.progress(path.done(), path.steps().size()), ui.small(Ui.part(path.done(), path.steps().size()) + " " + ui.t("pathDone"))));
    for (Text2 x : path.conflicts()) out.add(ui.notice(Ui.rich(ui.v(x)), true));
    LinearLayout list = ui.card();
    list.setPadding(ui.px(12), ui.px(6), ui.px(12), ui.px(6));
    for (int i = 0; i < path.steps().size(); i++) {
      Path.Step s = path.steps().get(i);
      if (i > 0) list.addView(ui.rule());
      list.addView(line(s, i));
    }
    out.add(list);
  }
  private int color(String state) { return state.equals("done") ? ui.ok : state.equals("breach") ? ui.bad : state.equals("check") ? ui.warn : ui.ink2; }
  private View line(Path.Step s, int i) {
    boolean now = s.id().equals(path.current());
    int color = now && s.state().equals("todo") ? ui.accent : color(s.state());
    String icon = s.state().equals("done") ? "check" : s.state().equals("breach") ? "close" : s.state().equals("check") ? "questions" : null;
    TextView number = ui.text(String.valueOf(i + 1), 16, true, now ? ui.onAccent : color);
    FrameLayout disc = ui.disc(icon == null ? number : ui.icon(icon, 20, color), now && icon == null ? ui.accent : Ui.blend(color, ui.surface, 0.14f), 40);
    String state = ui.t(now && s.state().equals("todo") ? "pathStateNow" : "pathState" + Character.toUpperCase(s.state().charAt(0)) + s.state().substring(1));
    if (!audit && s.latest() != null && !s.state().equals("done")) state += " · " + ui.t("pathUntil") + " " + Ui.date(s.latest());
    LinearLayout x = ui.row(12, disc, ui.grow(ui.col(1, ui.text(ui.both(s.title()), 16.5f, true, ui.ink), ui.small(state, color))), ui.icon("forward", 20, ui.ink2));
    x.setMinimumHeight(ui.px(64));
    x.setPadding(0, ui.px(6), 0, ui.px(6));
    x.setBackground(ui.touch(0, 0, 12));
    x.setOnClickListener((v) -> a.tab(c.id, "path", s.id()));
    ui.role(x);
    return x;
  }

  // ── Une étape ──
  private void step(List<View> out, int i) {
    Path.Step s = path.steps().get(i);
    c.watch();
    int at = -1;
    for (int k = 0; k < path.steps().size(); k++) if (path.steps().get(k).id().equals(path.current())) at = k;
    out.add(ui.col(6, ui.small(ui.t("planStep") + " " + Ui.part(i + 1, path.steps().size())), ui.progress(i + 1, path.steps().size())));
    TextView title = ui.h1(ui.both(s.title()));
    out.add(ui.col(6, title, ui.p(ui.v(s.aim()))));
    if (!audit && at >= 0 && i > at) out.add(ui.notice(ui.t("pathWait"), true));
    LinearLayout who = ui.card(ui.col(1, ui.small(ui.t("pathWho")), ui.p(ui.v(s.who()))));
    if (!audit) {
      String when = (s.earliest() == null ? "" : ui.t("pathFrom") + " " + Ui.date(s.earliest())) + (s.latest() == null ? "" : (s.earliest() == null ? "" : "\n") + ui.t("pathUntil") + " " + Ui.date(s.latest()));
      boolean late = s.latest() != null && s.latest().compareTo(c.app.today()) < 0 && !s.state().equals("done");
      who.addView(ui.col(1, ui.small(ui.t("pathWhen")), ui.text(when.isEmpty() ? ui.t("pathNoDate") : when, 16, s.latest() != null, late ? ui.bad : when.isEmpty() ? ui.ink2 : ui.ink)));
    }
    out.add(who);
    if (!audit && !s.todo().isEmpty()) {
      LinearLayout todo = ui.card(ui.h2(ui.t("pathDo")), ui.small(ui.t("pathDoNote")));
      for (int k = 0; k < s.todo().size(); k++) todo.addView(ui.row(10, ui.text((k + 1) + ".", 16, true, ui.accent), ui.grow(ui.p(ui.v(s.todo().get(k))))));
      out.add(todo);
    }
    out.add(fold("law-" + s.id(), ui.t("pathLaw"), !audit, () -> laws(s.law())));
    if (s.id().equals("qualify") || s.id().equals("sanction")) out.add(sanctions(s.id().equals("sanction")));
    if (!audit && !s.templates().isEmpty()) {
      LinearLayout docs = ui.card(ui.h2(ui.t("pathDocs")));
      for (String t : s.templates()) { Data.Template x = ui.data.template(t); if (x != null) docs.addView(ui.button(ui.v(x.title()), "documents", Ui.OUTLINE, () -> new DocumentsTab(c).create(x))); }
      out.add(docs);
    }
    if (!s.questions().isEmpty()) {
      out.add(ui.h2(ui.t("pathAnswer")));
      for (Data.Question q : s.questions()) out.add(ui.card(new Fields(a).question(q, c.d.answers().get(q.id()), c.answer(q.id()))));
    }
    out.add(a.live(() -> {
      for (Path.Step x : Path.build(ui.data, c.now(), c.app.today()).steps()) if (x.id().equals(s.id()) && !x.points().isEmpty()) return points("pathResult", x.points(), !audit, false);
      return null;
    }));
    boolean last = i == path.steps().size() - 1;
    LinearLayout go = ui.actions(ui.button(ui.t(last ? "pathSee" : "pathNext"), "next", Ui.PRIMARY, () -> {
      if (last) c.app.pathViews.put(c.id, "opinion");
      swap(last ? null : path.steps().get(i + 1).id());
    }));
    if (i > 0) go.addView(ui.button(ui.t("previous"), "prev", Ui.OUTLINE, () -> swap(path.steps().get(i - 1).id())));
    out.add(go);
  }
  /** Passe d'une étape à l'autre : « retour » ramène toujours à la liste. */
  private void swap(String step) { a.pop(); a.tab(c.id, "path", step); }

  /** Partie repliable. Son état est gardé pendant la séance. */
  View fold(String key, String title, boolean open, java.util.function.Supplier<View> make) {
    String k = c.id + key;
    boolean on = c.app.unfolded.contains(k) != open;
    LinearLayout head = ui.row(8, ui.grow(ui.h3(title)), ui.icon(on ? "up" : "down", 20, ui.ink2)), x = ui.card(head);
    head.setMinimumHeight(ui.px(44));
    head.setBackground(ui.touch(0, 0, 10));
    head.setOnClickListener((v) -> { if (!c.app.unfolded.remove(k)) c.app.unfolded.add(k); a.refresh(); });
    ui.role(head);
    x.setPadding(ui.px(16), ui.px(6), ui.px(16), ui.px(on ? 14 : 6));
    if (on) x.addView(make.get());
    return x;
  }
  View laws(List<Data.Law> list) {
    if (list.isEmpty()) return ui.muted(ui.t("pathNoLaw"));
    LinearLayout x = ui.col(14);
    for (Data.Law l : list) x.addView(law(l.article(), l.text(), l.status(), l.source()));
    return x;
  }
  /** Texte de droit : fondement, degré de vérification, résumé et source à ouvrir. */
  View law(Text2 article, Text2 text, String status, String source) {
    LinearLayout x = ui.col(3, ui.text(ui.v(article), 15.5f, true, ui.ink), ui.small(ui.t(Report.RULE.get(status)), status.equals("official") ? ui.ok : ui.warn), ui.p(ui.v(text)));
    var s = source == null ? null : ui.data.book.sources.get(source);
    if (s != null) { TextView l = ui.link(ui.t("source") + ui.colon() + (ui.ar ? s.ar() : s.fr()), () -> ui.open(s.url())); l.setTextSize(14); x.addView(l); }
    return x;
  }

  LinearLayout points(String title, List<Path.Point> list, boolean fix, boolean open) {
    LinearLayout x = ui.card(ui.row(8, ui.grow(ui.h2(ui.t(title))), ui.small(String.valueOf(list.size()))));
    for (Path.Point p : list) {
      LinearLayout t = ui.col(3, ui.h3(ui.v(p.title())), ui.small(ui.t(Report.CHECK.get(p.status())) + (p.status().equals("ok") ? "" : " · " + ui.t(severity(p.severity()))), c.color(p.status())), ui.p(Ui.rich(ui.v(p.detail()))));
      if (fix && !p.status().equals("ok")) { TextView f = ui.p(ui.v(p.fix())); f.setBackground(ui.box(ui.soft, 0, 10)); f.setPadding(ui.px(12), ui.px(8), ui.px(12), ui.px(8)); t.addView(f); }
      if (p.law() != null) t.addView(ui.small(ui.v(p.law().article()) + " · " + ui.t(Report.RULE.get(p.law().status()))));
      if (open) t.addView(ui.link(ui.t("pathOpen"), () -> { for (Path.Step s : path.steps()) for (Path.Point y : s.points()) if (y.id().equals(p.id())) { a.tab(c.id, "path", s.id()); return; } }));
      LinearLayout line = ui.row(12, ui.icon(MARK.get(p.status()), 22, c.color(p.status())), ui.grow(t));
      line.setGravity(android.view.Gravity.TOP);
      Ui.add(x, ui.rule(), line);
    }
    return x;
  }
  static String severity(String s) { return "sev" + Character.toUpperCase(s.charAt(0)) + s.substring(1); }

  // ── Sanctions antérieures ──
  private View sanctions(boolean current) {
    List<Map<String, Object>> list = c.d.items("sanctions"), sorted = new ArrayList<>(list);
    sorted.sort((p, q) -> Json.str(q, "date").compareTo(Json.str(p, "date")));
    LinearLayout x = ui.card(ui.h2(ui.t("sanctions")), ui.small(ui.t("sanctionsNote")));
    if (list.isEmpty()) x.addView(ui.muted(ui.t("sanctionsNone")));
    Rule rule = ui.data.book.resolve("sanction.erase", c.d.agreement(), c.app.today(), c.d.decisions());
    for (Map<String, Object> s : sorted) {
      String end = Court.erasedOn(ui.data, s, list, rule), label = ui.v(ui.data.sanctions.get(Json.str(s, "kind")).label());
      boolean gone = end != null && end.compareTo(c.app.today()) <= 0;
      LinearLayout t = ui.col(1, ui.h3(label + " " + Ui.date(Json.str(s, "date"))), Texts.empty(Json.str(s, "facts")) ? null : ui.own(ui.p(Json.str(s, "facts"))), ui.small(end == null ? ui.t("sanctionKept") : ui.t(gone ? "sanctionErased" : "sanctionUntil") + " " + Ui.date(end)));
      t.setAlpha(gone ? 0.6f : 1);
      Ui.add(x, ui.rule(), ui.row(4, ui.grow(t), ui.square("close", ui.t("sanctionRemove") + " " + label, ui.ink2, () -> c.removed("sanctions", s, "removedSanction"))));
    }
    String fact = c.d.known("factDate");
    String[] f = c.form("sanction-" + current, "warning", "", current && fact != null ? fact : "", "");
    List<Ui.Choice> kinds = new ArrayList<>();
    for (Data.SanctionDef k : ui.data.sanctions.values()) kinds.add(new Ui.Choice(k.id(), ui.v(k.label())));
    boolean reversed = !f[1].isEmpty() && !f[2].isEmpty() && f[1].compareTo(f[2]) < 0;
    Ui.add(x, ui.rule(), ui.field(ui.t("sanctionKind"), ui.select(ui.t("sanctionKind"), kinds, f[0], (v) -> { f[0] = v; a.refresh(); })), ui.field(ui.t("sanctionFact"), ui.day(ui.t("sanctionFact"), f[2], (v) -> { f[2] = v == null ? "" : v; a.refresh(); })),
      ui.field(ui.t("sanctionDate"), ui.day(ui.t("sanctionDate"), f[1], (v) -> { f[1] = v == null ? "" : v; a.refresh(); })), ui.field(ui.t("sanctionFacts"), ui.input("sanction-facts", f[3], "", Ui.TEXT, 200, (v) -> f[3] = v)), reversed ? ui.small(ui.t("sanctionReversed"), ui.bad) : null,
      ui.enabled(ui.button(ui.t("sanctionAdd"), "plus", Ui.OUTLINE, () -> {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("id", App.id());
        s.put("kind", f[0]);
        s.put("date", f[1]);
        if (!f[2].isEmpty()) s.put("factDate", f[2]);
        if (!Texts.trim(f[3]).isEmpty()) s.put("facts", Texts.trim(f[3]));
        c.done("sanction-" + current);
        c.set((y) -> y.needList("sanctions").add(s));
      }), !f[1].isEmpty() && !reversed));
    return x;
  }

  // ── Avis ──
  private void opinion(List<View> out) {
    boolean decision = false;
    for (Path.Step s : path.steps()) decision |= s.id().equals("decision");
    if (!audit && path.steps().size() > 1 && !decision) { out.add(ui.card(ui.h2(ui.t("opinionSmall")), ui.p(ui.t("opinionSmallNote")))); return; }
    Path.Opinion o = Path.opinion(ui.data, c.d, path, c.app.today());
    int color = switch (o.verdict()) { case "breach" -> ui.bad; case "compliant" -> ui.ok; case "reserved" -> ui.warn; default -> ui.ink2; };
    LinearLayout head = ui.col(6, ui.small(ui.t("opinionTitle"), color), ui.text(ui.v(o.title()), 22, true, color), ui.p(ui.v(o.summary())), ui.small(ui.t("opinionLimit")));
    head.setBackground(ui.box(Ui.blend(color, ui.surface, 0.10f), color, 16));
    head.setPadding(ui.px(16), ui.px(14), ui.px(16), ui.px(14));
    out.add(head);
    boolean amount = audit && c.facts.risk() != null;
    if (!o.effects().isEmpty() || amount) {
      LinearLayout x = ui.card(ui.h2(ui.t("opinionEffects")));
      if (!o.effects().isEmpty()) x.addView(laws(o.effects()));
      if (amount) Ui.add(x, ui.small(ui.t("opinionMoney")), ui.text(ui.risk(c.facts.risk()), 18, true, ui.ink), ui.link(ui.t("tabEstimate"), () -> c.tab("estimate")));
      out.add(x);
    }
    if (!o.breaches().isEmpty()) out.add(points("opinionBreaches", o.breaches(), !audit, true));
    if (!o.doubts().isEmpty()) out.add(points("opinionDoubts", o.doubts(), !audit, true));
    if (!o.unproven().isEmpty()) out.add(ui.card(ui.h2(ui.t("opinionUnproven")), c.bullets(o.unproven(), ui.ink), ui.button(ui.t("opinionProofs"), "chances", Ui.OUTLINE, () -> c.tab("chances"))));
    if (!o.respected().isEmpty()) out.add(points("opinionOk", o.respected(), false, false));
    if (o.unofficial() > 0) out.add(ui.col(0, ui.notice(o.unofficial() + " " + ui.t("opinionUnofficial") + ".", false), ui.link(ui.t("tabRules"), () -> c.tab("rules"))));
    out.add(new DocumentsTab(c).exports("opinionReport", "opinionReportNote", null, () -> Report.audit(ui.data, c.now(), ui.lang, c.app.today())));
  }
}
