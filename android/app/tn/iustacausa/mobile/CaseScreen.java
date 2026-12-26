package tn.iustacausa.mobile;

import android.view.View;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.BiConsumer;
import tn.iustacausa.core.Audit;
import tn.iustacausa.core.Chances;
import tn.iustacausa.core.Court;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Facts;
import tn.iustacausa.core.History;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Path;
import tn.iustacausa.core.Questions;
import tn.iustacausa.core.RuleBook;
import tn.iustacausa.core.Text2;
import tn.iustacausa.core.Texts;
import tn.iustacausa.mobile.App.Place;

/** Un dossier : onglets, bandeau du résultat et contenu de chaque onglet. */
final class CaseScreen {
  final Main a;
  final App app;
  final Ui ui;
  final String id;
  final Place place;
  /** Version affichée. Pendant la frappe, `now()` donne la plus récente. */
  final Draft d;
  final Facts.View facts;
  CaseScreen(Main a, Draft d, Place place) {
    this.a = a;
    app = a.app;
    ui = a.ui;
    this.d = d;
    id = d.id();
    this.place = place;
    facts = app.row(d).facts();
  }
  Draft now() { Draft x = app.draft(id); return x == null ? d : x; }
  /** Change le dossier puis reconstruit l'écran. */
  void set(App.Change change) { app.edit(id, change); a.refresh(); }
  /** Change le dossier pendant la frappe. */
  void type(App.Change change) { app.edit(id, change); a.typed(); }
  void tab(String tab) { a.tab(id, tab, null); }

  View build() {
    LinearLayout all = ui.col(0), tabs = ui.row(4);
    tabs.setPadding(ui.px(10), ui.px(4), ui.px(10), ui.px(4));
    View on = null;
    String hint = "";
    for (String[] x : Main.TABS) {
      boolean now = x[0].equals(place.tab);
      TextView t = ui.text(ui.t(x[1]), 14.5f, now, now ? ui.accent : ui.ink2);
      t.setCompoundDrawablesRelative(ui.drawable(x[0], 18, now ? ui.accent : ui.ink2), null, null, null);
      t.setCompoundDrawablePadding(ui.px(6));
      t.setGravity(android.view.Gravity.CENTER_VERTICAL);
      t.setMinHeight(ui.px(48));
      t.setPadding(ui.px(12), 0, ui.px(12), 0);
      t.setBackground(ui.touch(now ? ui.soft : 0, 0, 14));
      t.setSelected(now);
      t.setOnClickListener((v) -> tab(x[0]));
      ui.role(t);
      tabs.addView(t);
      if (now) { on = t; hint = ui.t(x[2]); }
    }
    HorizontalScrollView strip = ui.strip(tabs);
    strip.setBackgroundColor(ui.surface);
    View shown = on;
    if (on != null) strip.addOnLayoutChangeListener((v, l, t, r, b, l2, t2, r2, b2) -> { if (r - l != r2 - l2) strip.scrollTo(shown.getLeft() - (strip.getWidth() - shown.getWidth()) / 2, 0); });
    all.addView(strip);
    all.addView(ui.rule());
    all.addView(a.live(this::summary));
    ScrollView page = a.page(content(place.item == null ? ui.muted(hint) : null));
    all.addView(page, new LinearLayout.LayoutParams(-1, 0, 1));
    a.page = page;
    return all;
  }

  private View[] content(View hint) {
    List<View> out = new ArrayList<>();
    if (hint != null) out.add(hint);
    switch (place.tab) {
      case "path" -> new PathTab(this).build(out);
      case "questions" -> questions(out);
      case "procedure" -> new LawTabs(this).procedure(out);
      case "rules" -> new LawTabs(this).rules(out);
      case "estimate" -> new LawTabs(this).estimate(out);
      case "chances" -> new ChancesTab(this).build(out);
      case "documents" -> new DocumentsTab(this).build(out);
      case "court" -> new CourtTab(this).build(out);
      default -> overview(out);
    }
    if (place.item == null && !place.tab.equals("questions")) out.add(pager());
    return out.toArray(new View[0]);
  }
  private View pager() {
    int at = 0;
    for (int i = 0; i < Main.TABS.length; i++) if (Main.TABS[i][0].equals(place.tab)) at = i;
    String[] b = at > 0 ? Main.TABS[at - 1] : null, n = at < Main.TABS.length - 1 ? Main.TABS[at + 1] : null;
    android.widget.Button prev = b == null ? null : ui.button(ui.t(b[1]), "prev", Ui.OUTLINE, () -> tab(b[0])), next = n == null ? null : ui.button(ui.t(n[1]), "next", Ui.OUTLINE, () -> tab(n[0]));
    return prev == null ? next : next == null ? prev : ui.pair(prev, next);
  }

  // ── Résultat du dossier ──
  /** Bandeau toujours visible : montant et manquements. Il ouvre l'état complet. */
  private View summary() {
    Facts.View f = app.row(now()).facts();
    String text = f.risk() == null ? ui.t("risk") + ui.colon() + ui.t("incomplete") : ui.risk(f.risk());
    int late = f.next() != null && f.next().overdue() ? ui.bad : ui.ink2;
    String more = f.ev() == null ? ui.t("missing") + ui.colon() + f.converted().missing().size() : ui.t("breaches") + ui.colon() + f.breaches() + " · " + ui.t("toCheck") + ui.colon() + f.toCheck();
    if (f.next() != null) more += " · " + Ui.date(f.next().date());
    ImageView down = ui.icon("up", 20, ui.ink2);
    LinearLayout x = ui.row(8, ui.grow(ui.col(0, ui.text(text, 15.5f, true, ui.ink), ui.small(more, f.breaches() > 0 ? ui.bad : late))), down);
    x.setPadding(ui.px(16), ui.px(8), ui.px(16), ui.px(8));
    x.setBackground(ui.touch(ui.surface, 0, 0));
    x.setContentDescription(ui.t("outcome") + ", " + text + ", " + more);
    x.setOnClickListener((v) -> outcome());
    ui.role(x);
    return ui.col(0, x, ui.rule());
  }
  void outcome() {
    ui.sheet(ui.t("outcome"), (body, sheet) -> {
      Draft d = now();
      Facts.View f = app.row(d).facts();
      Ui.add(body, ui.small(ui.t("risk")), ui.text(f.risk() == null ? ui.t("incomplete") : ui.risk(f.risk()), 22, true, f.risk() == null ? ui.ink2 : ui.ink), f.risk() == null ? null : ui.small(ui.t("riskNote")));
      if (f.raw() != null && !f.raw().estimate().ok()) for (Text2 e : f.raw().estimate().errors()) body.addView(ui.tint(ui.p(ui.v(e)), ui.bad));
      go(body, "missing", f.converted().missing(), sheet);
      if (f.ev() != null) {
        body.addView(ui.h3(ui.t("breaches")));
        if (f.breaches() == 0) body.addView(ui.muted(ui.t("none")));
        for (Audit.Result c : f.ev().checks()) if (c.status().equals("breach")) body.addView(ui.tint(ui.p("• " + Ui.rich(ui.v(c.detail()))), ui.bad));
        if (f.toCheck() > 0) body.addView(ui.link(ui.t("toCheck") + ui.colon() + f.toCheck(), () -> { sheet.close(); tab("procedure"); }));
      }
      if (f.next() != null) Ui.add(body, ui.h3(ui.t("colDeadline")), ui.tint(ui.p(Ui.date(f.next().date()) + " " + ui.v(f.next().label())), f.next().overdue() ? ui.bad : ui.ink));
      for (Court.Event e : f.court()) if (e.open()) { Ui.add(body, ui.h3(ui.t("nextCourt")), ui.tint(ui.p(Ui.date(e.date()) + " " + ui.v(e.label())), e.date().compareTo(app.today()) < 0 ? ui.bad : ui.ink)); break; }
      List<Ui.Choice> packs = new ArrayList<>();
      for (RuleBook.Pack p : ui.data.book.packs.values()) if (p.selectable()) packs.add(new Ui.Choice(p.id(), ui.v(p.name())));
      Ui.add(body, ui.h3(ui.t("agreement")), ui.select(ui.t("agreement"), packs, d.agreement(), (x) -> set((y) -> y.m.put("agreement", x))));
      RuleBook.Suggestion s = f.raw() == null ? null : f.raw().suggestion();
      if (s != null && s.warning() != null) body.addView(ui.small(ui.v(s.warning()), ui.warn));
      if (s != null) for (RuleBook.Suggested x : s.suggested()) body.addView(ui.small(ui.v(x.reason())));
      go(body, "gaps", f.converted().gaps(), sheet);
    });
  }
  /** Ce qui manque ; chaque ligne ramène à sa question. */
  private void go(LinearLayout body, String title, List<Data.Question> list, Ui.Sheet sheet) {
    if (list.isEmpty()) return;
    body.addView(ui.h3(ui.t(title)));
    for (Data.Question q : list) body.addView(ui.link(ui.v(q.label()), () -> { if (sheet != null) sheet.close(); go(q); }));
  }
  void go(Data.Question q) {
    app.sections.put(id, q.section());
    target = q.id();
    if ("questions".equals(a.place().tab)) a.refresh(); else tab("questions");
  }
  private static String target;
  View waiting() {
    LinearLayout x = ui.card();
    go(x, "missing", facts.converted().missing(), null);
    if (facts.raw() != null) for (Text2 e : facts.raw().estimate().errors()) x.addView(ui.tint(ui.p(ui.v(e)), ui.bad));
    return x;
  }
  LinearLayout bullets(List<Text2> list, int color) { LinearLayout x = ui.col(6); for (Text2 t : list) x.addView(ui.tint(ui.p("• " + Ui.rich(ui.v(t))), color)); return x; }
  /** Amène une partie de l'écran en haut, une fois l'écran mesuré. */
  void reveal(View v) {
    v.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
      @Override public void onLayoutChange(View x, int l, int t, int r, int b, int l2, int t2, int r2, int b2) {
        x.removeOnLayoutChangeListener(this);
        a.app.main.post(() -> {
          ScrollView at = a.page;
          int y = 0;
          for (View p = x; p != at && p.getParent() instanceof View up; p = up) y += p.getTop();
          at.scrollTo(0, Math.max(0, y - ui.px(12)));
        });
      }
    });
  }

  // ── Vue d'ensemble ──
  private record Step(String tab, String title, boolean done, String text) {}
  private void overview(List<View> out) {
    String title = d.title();
    out.add(ui.field(ui.t("titleLabel"), ui.input("title", title, ui.t("titlePlaceholder"), Ui.TEXT, 120, (x) -> type((y) -> y.m.put("title", x)))));
    Facts.View f = facts;
    boolean ev = f.ev() != null;
    int pending = 0;
    if (ev) for (Facts.Used u : Facts.used(f.ev())) if (u.inEstimate() && !u.rule().official() && !d.decisions().containsKey(u.rule().id())) pending++;
    Path.Route path = Path.build(ui.data, d, app.today());
    List<Data.Evidence> proofs = Chances.evidence(ui.data, d);
    int set = 0;
    for (Data.Evidence e : proofs) if (!Texts.empty(d.evidence(e.id()))) set++;
    List<Step> steps = List.of(
      new Step("path", "stepPath", path.steps().size() > 1 && path.current() == null, Ui.part(path.done(), path.steps().size()) + " " + ui.t("pathDone")),
      new Step("questions", "stepAnswer", ev, Ui.part(f.answered(), f.questions()) + " " + ui.t("answered")),
      new Step("procedure", "stepProcedure", ev && f.breaches() + f.toCheck() == 0, ev ? ui.t("breaches") + ui.colon() + f.breaches() + " · " + ui.t("toCheck") + ui.colon() + f.toCheck() : ui.t("stepLocked")),
      new Step("rules", "stepRules", ev && pending == 0, !ev ? ui.t("stepLocked") : pending == 0 ? ui.t("rulesDecided") : pending + " " + ui.t("rulesPending")),
      new Step("estimate", "stepEstimate", false, f.risk() == null ? ui.t("stepLocked") : ui.risk(f.risk())),
      new Step("chances", "stepChances", ev && set == proofs.size(), ev ? Ui.part(set, proofs.size()) + " " + ui.t("proofsSet") : ui.t("stepLocked")));
    LinearLayout list = ui.card(ui.h2(ui.t("path")));
    Step next = null;
    for (Step s : steps) if (next == null && !s.done()) next = s;
    for (Step s : steps) {
      boolean now = s == next;
      FrameLayout i = ui.disc(ui.icon(s.done() ? "check" : s.tab(), 20, s.done() ? ui.ok : now ? ui.onAccent : ui.accent), s.done() ? Ui.blend(ui.ok, ui.surface, 0.14f) : now ? ui.accent : ui.soft, 40);
      LinearLayout x = ui.row(12, i, ui.grow(ui.col(1, now ? ui.small(ui.t("stepNext"), ui.accent) : null, ui.h3(ui.t(s.title())), ui.small(s.text()))), s.done() ? ui.small(ui.t("stepDone"), ui.ok) : null);
      x.setMinimumHeight(ui.px(60));
      x.setPadding(0, ui.px(4), 0, ui.px(4));
      x.setBackground(ui.touch(0, 0, 12));
      x.setOnClickListener((v) -> tab(s.tab()));
      ui.role(x);
      list.addView(x);
    }
    out.add(list);
    out.add(tasks());
    out.add(ui.card(ui.h2(ui.t("properties")), new FilesScreen(a).own(d, "p-")));
    out.add(ui.card(ui.h2(ui.t("notes")), ui.input("notes", d.text("notes") == null ? "" : d.text("notes"), ui.t("notesPlaceholder"), Ui.LONG, 20_000, (x) -> type((y) -> y.m.put("notes", x)))));
  }
  private static final Map<String, String[]> forms = new LinkedHashMap<>();
  /** Saisie en cours, gardée si l'écran est reconstruit. */
  String[] form(String name, String... start) { return forms.computeIfAbsent(id + name, (k) -> start.clone()); }
  void done(String name) { forms.remove(id + name); }

  private View tasks() {
    LinearLayout x = ui.card(ui.h2(ui.t("tasks")));
    for (Map<String, Object> k : d.items("tasks")) {
      String task = Json.str(k, "id"), due = Json.str(k, "due");
      boolean over = Boolean.TRUE.equals(k.get("done"));
      View box = ui.check(Json.str(k, "text") + (Texts.empty(due) ? "" : "\n" + Ui.date(due)), over, (on) -> set((y) -> { for (Map<String, Object> z : y.items("tasks")) if (task.equals(z.get("id"))) z.put("done", on); }));
      box.setAlpha(over ? 0.6f : 1);
      x.addView(ui.row(0, ui.grow(box), ui.square("close", ui.t("taskRemove") + " " + k.get("text"), ui.ink2, () -> removed("tasks", k, "removedTask"))));
    }
    String[] f = form("task", "", "");
    Ui.add(x, ui.input("task-new", f[0], ui.t("taskNew"), Ui.TEXT, 200, (s) -> f[0] = s), ui.day(ui.t("taskDue"), f[1], (s) -> { f[1] = s == null ? "" : s; a.refresh(); }), ui.button(ui.t("taskAdd"), "plus", Ui.OUTLINE, () -> {
      if (Texts.trim(f[0]).isEmpty()) return;
      Map<String, Object> k = new LinkedHashMap<>();
      k.put("id", App.id());
      k.put("text", Texts.trim(f[0]));
      k.put("done", false);
      if (!f[1].isEmpty()) k.put("due", f[1]);
      done("task");
      set((y) -> y.needList("tasks").add(k));
    }));
    return x;
  }
  /** Retire un élément d'une liste du dossier, avec possibilité de le rétablir. */
  void removed(String list, Map<String, Object> item, String message) {
    set((y) -> y.needList(list).removeIf((o) -> item.get("id").equals(Json.map(o).get("id"))));
    a.undo(ui.t(message), id, (y) -> y.needList(list).add(item));
  }

  // ── Questions ──
  BiConsumer<Object, Boolean> answer(String q) {
    return (x, rebuild) -> { App.Change c = (y) -> { if (x == null) y.answers().remove(q); else y.answers().put(q, x); }; if (rebuild) set(c); else type(c); };
  }
  /** Reconstruit l'écran si une réponse tapée fait apparaître ou disparaître une question. */
  void watch() { a.shape(() -> { StringBuilder b = new StringBuilder(); for (Data.Question q : Questions.visible(ui.data, now().answers())) b.append(q.id()).append(' '); return b.toString(); }); }
  private void questions(List<View> out) {
    watch();
    List<Data.Section> sections = ui.data.sections;
    String section = app.sections.getOrDefault(id, sections.get(0).id());
    List<Data.Question> visible = Questions.visible(ui.data, d.answers());
    LinearLayout pills = ui.row(8);
    int at = 0;
    for (int i = 0; i < sections.size(); i++) {
      Data.Section s = sections.get(i);
      int total = 0, done = 0;
      for (Data.Question q : visible) if (q.section().equals(s.id())) { total++; if (d.answers().containsKey(q.id())) done++; }
      if (s.id().equals(section)) at = i;
      pills.addView(ui.pill(ui.v(s.title()) + " " + Ui.part(done, total), done == total && total > 0 ? "check" : null, s.id().equals(section), () -> move(s.id())));
    }
    HorizontalScrollView strip = ui.strip(pills);
    View on = pills.getChildAt(at);
    strip.addOnLayoutChangeListener((v, l, t, r, b, l2, t2, r2, b2) -> { if (r - l != r2 - l2) strip.scrollTo(on.getLeft() - (strip.getWidth() - on.getWidth()) / 2, 0); });
    out.add(strip);
    int total = 0, done = 0;
    for (Data.Question q : visible) { total++; if (d.answers().containsKey(q.id())) done++; }
    out.add(ui.col(6, ui.progress(done, total), ui.small(Ui.part(done, total) + " " + ui.t("answered"))));
    out.add(ui.h2(ui.v(sections.get(at).title())));
    Fields fields = new Fields(a);
    for (Data.Question q : visible) if (q.section().equals(section)) {
      LinearLayout card = ui.card(fields.question(q, d.answers().get(q.id()), answer(q.id())));
      out.add(card);
      if (q.id().equals(target)) { target = null; reveal(card); }
    }
    LinearLayout next = ui.actions();
    if (at + 1 < sections.size()) { Data.Section s = sections.get(at + 1); next.addView(ui.button(ui.t("next") + ui.colon() + ui.v(s.title()), "next", Ui.PRIMARY, () -> move(s.id()))); }
    else next.addView(ui.button(ui.t("toResult"), "check", Ui.PRIMARY, () -> tab("overview")));
    if (at > 0) { Data.Section s = sections.get(at - 1); next.addView(ui.button(ui.t("previous"), "prev", Ui.OUTLINE, () -> move(s.id()))); }
    out.add(next);
  }
  private void move(String section) { app.sections.put(id, section); a.hideKeys(); a.page.scrollTo(0, 0); a.refresh(); }

  int color(String status) { return status.equals("ok") ? ui.ok : status.equals("breach") ? ui.bad : status.equals("na") ? ui.ink2 : ui.warn; }

  // ── Autres actions ──
  void more() {
    ui.sheet(ui.t("moreActions"), (body, sheet) -> Ui.add(body,
      ui.choice("overview", ui.t("outcome"), null, () -> { sheet.close(); outcome(); }),
      ui.choice("history", ui.t("history"), null, () -> { sheet.close(); history(); }),
      ui.choice("remove", ui.t("remove"), null, () -> { sheet.close(); ui.confirm(ui.t("remove"), ui.t("removeConfirm"), ui.t("remove"), () -> { app.remove(id); a.refresh(); }); })));
  }
  private void history() {
    app.flush();
    app.io.execute(() -> {
      List<Object> entries = app.store.history(id);
      app.main.post(() -> { if (app.screen == a) ui.sheet(ui.t("history"), (body, sheet) -> history(body, entries)); });
    });
  }
  private void history(LinearLayout body, List<Object> entries) {
    DateTimeFormatter when = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withLocale(ui.ar ? Locale.forLanguageTag("ar-TN") : Locale.FRENCH).withZone(ZoneId.systemDefault());
    List<Listing.Column> properties = app.workspace.properties();
    body.addView(ui.small(ui.t("historyNote")));
    if (entries.isEmpty()) body.addView(ui.p(ui.t("historyNone")));
    int shown = 0;
    for (Object o : entries) {
      if (shown++ == 60) break;
      Map<String, Object> e = Json.map(o);
      LinearLayout x = ui.col(6, ui.h3(when.format(Instant.parse(Json.str(e, "at")))));
      if (Json.list(e.get("changes")).isEmpty()) x.addView(ui.p(ui.t("historyCreated")));
      for (Object c : Json.list(e.get("changes"))) {
        History.Line l = History.describe(ui.data, c, ui.lang, properties);
        Ui.add(x, ui.text(l.label(), 15, true, ui.ink), ui.small(ui.t("historyFrom") + ui.colon() + (l.from().isEmpty() ? ui.t("historyEmpty") : Ui.auto(Ui.rich(l.from())))), ui.text(ui.t("historyTo") + ui.colon() + (l.to().isEmpty() ? ui.t("historyEmpty") : Ui.auto(Ui.rich(l.to()))), 14.5f, false, ui.ink));
      }
      Ui.add(body, x, ui.rule());
    }
  }
}
