package tn.iustacausa.mobile;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import tn.iustacausa.core.Court;
import tn.iustacausa.core.Dates;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Exchange;
import tn.iustacausa.core.Facts;
import tn.iustacausa.core.Feedback;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Library;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Report;
import tn.iustacausa.core.Samples;
import tn.iustacausa.core.Store;
import tn.iustacausa.core.Texts;

/** Tableau de bord, calendrier, bibliothèque, registre, copies, guide et menu. */
final class Pages {
  private static final String[][] MODULES = {{"home", "home", "hintHome", "useHome", "home"}, {"files", "files", "hintFiles", "useFiles", "files"}, {"overview", "tabOverview", "hintOverview", "useOverview", null}, {"path", "tabPath", "hintPath", "usePath", null}, {"questions", "tabQuestions", "hintQuestions", "useQuestions", null},
    {"procedure", "tabProcedure", "hintProcedure", "useProcedure", null}, {"estimate", "tabEstimate", "hintEstimate", "useEstimate", null}, {"rules", "tabRules", "hintRules", "useRules", null}, {"chances", "tabChances", "hintChances", "useChances", null}, {"documents", "tabDocuments", "hintDocuments", "useDocuments", null},
    {"court", "tabCourt", "hintCourt", "useCourt", null}, {"calendar", "calendar", "hintCalendar", "useCalendar", "calendar"}, {"library", "library", "hintLibrary", "useLibrary", "library"}, {"feedback", "feedback", "hintFeedback", "useFeedback", "feedback"}, {"settings", "copies", "hintSettings", "useSettings", "settings"}, {"search", "find", "guideFind", "guideFindPhone", null}};
  static final Map<String, String[]> NOTE = Map.of("idea", new String[] {"noteIdea", "feedback"}, "bug", new String[] {"noteBug", "bug"}, "legal", new String[] {"noteLegal", "rules"}, "error", new String[] {"noteError", "bug"}, "gap", new String[] {"noteGap", "questions"},
    "unknown", new String[] {"noteUnknown", "questions"}, "rule", new String[] {"noteRule", "rules"}, "override", new String[] {"noteOverride", "rules"}, "verdict", new String[] {"noteVerdict", "court"});
  private static final Map<String, String[]> STATUS = Map.of("new", new String[] {"noteNew", "ochre"}, "planned", new String[] {"notePlanned", "blue"}, "done", new String[] {"noteDone", "green"}, "rejected", new String[] {"noteRejected", "gray"});
  static final Map<String, String> KIND = Map.of("legal", "kindLegal", "hearing", "kindHearing", "task", "kindTask"), BACKUP = Map.of("auto", "kindAuto", "manual", "kindManual", "update", "kindUpdate", "restore", "kindRestore");
  private static List<Library.Entry> library;

  private final Main a;
  private final App app;
  private final Ui ui;
  Pages(Main a) { this.a = a; app = a.app; ui = a.ui; }
  private static String cap(String s) { return Character.toUpperCase(s.charAt(0)) + s.substring(1); }
  private String title(Draft d) { return Texts.empty(d.title()) ? ui.t("untitled") : Ui.auto(d.title()); }

  // ── Tableau de bord ──
  View home() {
    String today = app.today();
    List<Listing.Row> rows = app.rows(), open = new ArrayList<>();
    for (Listing.Row r : rows) if (!Listing.closed(r.draft())) open.add(r);
    List<Listing.Due> due = Listing.agenda(rows);
    int soon = 0;
    for (Listing.Due x : due) if (x.date().compareTo(Dates.addDays(today, 7)) <= 0) soon++;
    List<View> out = new ArrayList<>();
    out.add(ui.col(2, ui.h1(ui.t("home")), ui.muted(ui.t("hintHome"))));
    if (!rows.isEmpty()) out.add(ui.row(10, ui.grow(figure(open.size(), ui.t("openFiles"), ui.ink, () -> a.go("files"))), ui.grow(figure(soon, ui.t("dueWeek"), soon > 0 ? ui.warn : ui.ink, () -> a.go("calendar")))));
    out.add(ui.choice("path", ui.t("startPath"), ui.t("startPathNote"), () -> a.create("before")));
    out.add(ui.choice("audit", ui.t("startAudit"), ui.t("startAuditNote"), () -> a.create("after")));
    if (rows.isEmpty()) out.add(ui.empty("files", ui.t("noFiles"), ui.t("emptyHome"), ui.button(ui.t("samples"), null, Ui.OUTLINE, this::samples)));
    else {
      out.add(agenda(due, today));
      out.add(exposure(open));
      View status = status(rows);
      if (status != null) out.add(status);
      LinearLayout left = ui.card(ui.h2(ui.t("toComplete")));
      int n = 0;
      for (Listing.Row r : open) if (r.facts().ev() == null && n++ < 5) Ui.add(left, ui.rule(), ui.col(5, ui.link(title(r.draft()), () -> a.open(r.draft().id())), ui.progress(r.facts().answered(), r.facts().questions()), ui.small(Ui.part(r.facts().answered(), r.facts().questions()) + " " + ui.t("answered"))));
      if (n > 0) out.add(left);
    }
    out.add(ui.small(ui.t("localOnly")));
    return a.page(out.toArray(new View[0]));
  }
  private View figure(int n, String label, int color, Runnable run) {
    LinearLayout x = ui.col(0, ui.text(String.valueOf(n), 28, true, color), ui.small(label));
    x.setPadding(ui.px(16), ui.px(10), ui.px(16), ui.px(12));
    x.setBackground(ui.touch(ui.surface, ui.line, 16));
    x.setOnClickListener((v) -> run.run());
    ui.role(x);
    return x;
  }
  private View agenda(List<Listing.Due> all, String today) {
    LinearLayout x = ui.card(ui.h2(ui.t("waiting")));
    if (all.isEmpty()) x.addView(ui.muted(ui.t("waitingNone")));
    String week = Dates.addDays(today, 7), month = Dates.addDays(today, 30), group = "";
    for (Listing.Due d : all) {
      String g = d.date().compareTo(today) < 0 ? "groupLate" : d.date().compareTo(week) <= 0 ? "groupWeek" : d.date().compareTo(month) <= 0 ? "groupMonth" : "groupLater";
      if (!g.equals(group)) Ui.add(x, ui.rule(), ui.text(ui.t(g), 14.5f, true, g.equals("groupLate") ? ui.bad : ui.ink2));
      group = g;
      x.addView(due(d, today, g.equals("groupLate")));
    }
    return x;
  }
  /** Une échéance : la case termine une tâche, le reste ouvre le dossier. */
  private View due(Listing.Due d, String today, boolean late) {
    String label = d.label().in(ui.lang);
    View mark = d.taskId() == null ? ui.disc(ui.icon(d.kind().equals("hearing") ? "court" : "legal", 20, late ? ui.bad : ui.accent), late ? ui.badSoft : ui.soft, 48) : ui.square("task", ui.t("taskDone") + " " + label, ui.ok, () -> {
      done(d, true);
      a.undo(ui.t("finishedTask"), d.draft().id(), (y) -> { for (Map<String, Object> k : y.items("tasks")) if (d.taskId().equals(k.get("id"))) k.put("done", false); });
    });
    if (d.taskId() != null) mark.setBackground(ui.touch(Ui.blend(ui.ok, ui.surface, 0.12f), 0, 24));
    LinearLayout x = ui.row(12, mark, ui.grow(ui.col(1, ui.p(label), ui.small(title(d.draft())), ui.text(Ui.date(d.date()) + " · " + CourtTab.relative(ui, today, d.date()), 14.5f, true, late ? ui.bad : ui.ink))));
    x.setMinimumHeight(ui.px(56));
    x.setBackground(ui.touch(0, 0, 10));
    x.setOnClickListener((v) -> a.open(d.draft().id()));
    ui.role(x);
    return x;
  }
  private void done(Listing.Due d, boolean on) { app.edit(d.draft().id(), (y) -> { for (Map<String, Object> k : y.items("tasks")) if (d.taskId().equals(k.get("id"))) k.put("done", on); }); a.refresh(); }

  private View exposure(List<Listing.Row> open) {
    List<Listing.Row> known = new ArrayList<>(open);
    known.removeIf((r) -> r.facts().risk() == null);
    known.sort((p, q) -> q.facts().risk().max().compareTo(p.facts().risk().max()));
    LinearLayout x = ui.card(ui.h2(ui.t("exposure")));
    if (known.isEmpty()) { x.addView(ui.muted(ui.t("exposureNone"))); return x; }
    BigInteger scale = known.get(0).facts().risk().max(), min = BigInteger.ZERO, max = BigInteger.ZERO;
    int n = 0;
    for (Listing.Row r : known) {
      Facts.Risk k = r.facts().risk();
      min = min.add(k.min());
      max = max.add(k.max());
      if (n++ >= 6) continue;
      LinearLayout y = ui.col(5, ui.h3(title(r.draft())), ui.range(k.min(), null, k.max(), scale, false, null), ui.small(ui.risk(k)), r.facts().breaches() > 0 ? ui.small(ui.t("colIssues") + ui.colon() + r.facts().breaches(), ui.bad) : null);
      y.setPadding(0, ui.px(4), 0, ui.px(4));
      y.setBackground(ui.touch(0, 0, 10));
      y.setOnClickListener((v) -> a.open(r.draft().id()));
      ui.role(y);
      Ui.add(x, ui.rule(), y);
    }
    Ui.add(x, ui.rule(), ui.col(1, ui.small(ui.t("exposureTotal")), ui.text(ui.span(min, max) + " " + ui.t("dinar"), 18, true, ui.ink)));
    return x;
  }
  private View status(List<Listing.Row> rows) {
    Listing.Column c = Listing.find(app.workspace.properties(), Listing.STATUS);
    if (c == null) return null;
    LinearLayout x = ui.card(ui.h2(ui.t("byStatus")));
    for (Listing.Group g : Listing.groups(rows, c)) {
      if (g.rows().isEmpty()) continue;
      String id = g.option() == null ? "" : g.option().id();
      View dot = new View(a);
      dot.setBackground(ui.box(ui.hue(g.option() == null ? "none" : g.option().color()), 0, 6));
      dot.setLayoutParams(new LinearLayout.LayoutParams(ui.px(12), ui.px(12)));
      LinearLayout y = ui.row(10, dot, ui.grow(ui.p(g.option() == null ? ui.t("noValue") : g.option().label().in(ui.lang))), ui.text(String.valueOf(g.rows().size()), 17, true, ui.ink), ui.icon("forward", 18, ui.ink2));
      y.setMinimumHeight(ui.px(48));
      y.setBackground(ui.touch(0, 0, 10));
      y.setOnClickListener((v) -> { app.quick = new Listing.Filter(Listing.STATUS, id.isEmpty() ? "empty" : "is", id); app.viewId = "v_all"; a.go("files"); });
      ui.role(y);
      x.addView(y);
    }
    return x;
  }
  void samples() { for (Draft d : Samples.make(ui.lang, app.today(), app.store.now(), App::id)) app.put(d); a.go("home"); a.refresh(); }

  // ── Calendrier ──
  private record Event(String date, String label, String kind, boolean done, Draft draft) {}
  View calendar() {
    String today = app.today();
    if (app.month.isEmpty()) { app.month = today.substring(0, 7); app.day = today; }
    List<Listing.Row> rows = app.rows();
    List<Event> events = new ArrayList<>();
    for (Listing.Due d : Listing.agenda(rows)) events.add(new Event(d.date(), d.label().in(ui.lang), d.kind(), false, d.draft()));
    // Les audiences tenues et les décisions restent lisibles dans les mois passés.
    for (Listing.Row r : rows) if (!Listing.closed(r.draft())) for (Court.Event e : r.facts().court()) if (!e.open()) events.add(new Event(e.date(), ui.v(e.label()), "hearing", true, r.draft()));
    events.sort((p, q) -> p.date().compareTo(q.date()));
    Locale locale = Locale.forLanguageTag(ui.ar ? "ar-TN" : "fr");
    TextView title = ui.h2(cap(DateTimeFormatter.ofPattern("LLLL yyyy", locale).format(LocalDate.parse(app.month + "-01"))));
    title.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
    LinearLayout nav = ui.row(4, ui.square("back", ui.t("monthPrev"), ui.ink, () -> month(-1)), ui.grow(title), ui.square("forward", ui.t("monthNext"), ui.ink, () -> month(1)));
    LinearLayout grid = ui.card(nav);
    grid.setPadding(ui.px(8), ui.px(6), ui.px(8), ui.px(10));
    if (!today.startsWith(app.month)) grid.addView(ui.button(ui.t("monthToday"), "calendar", Ui.PLAIN, () -> { app.month = today.substring(0, 7); app.day = today; a.refresh(); }));
    List<String> days = Court.month(app.month);
    LinearLayout week = ui.row(0);
    for (int i = 0; i < 7; i++) {
      TextView t = ui.small(DateTimeFormatter.ofPattern(ui.ar ? "EEEE" : "EEEEE", locale).format(LocalDate.parse(days.get(i))));
      if (ui.ar) t.setTextSize(10.5f);
      t.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
      t.setSingleLine(true);
      week.addView(ui.grow(t));
    }
    grid.addView(week);
    for (int w = 0; w < days.size() / 7; w++) {
      LinearLayout line = ui.row(0);
      for (int i = 0; i < 7; i++) line.addView(cell(days.get(w * 7 + i), events, today), new LinearLayout.LayoutParams(0, ui.px(52), 1));
      grid.addView(line);
    }
    LinearLayout legend = ui.row(14);
    for (String k : new String[] {"hearing", "legal", "task"}) legend.addView(ui.row(5, dot(k, false), ui.small(ui.t(KIND.get(k)))));
    List<View> out = new ArrayList<>(List.of(ui.muted(ui.t("hintCalendar")), grid, ui.strip(legend)));
    boolean chosen = app.day.startsWith(app.month);
    LinearLayout list = ui.card(ui.h2(chosen ? cap(DateTimeFormatter.ofPattern("EEEE d MMMM", locale).format(LocalDate.parse(app.day))) : ui.t("waiting")));
    int n = 0;
    for (Event e : events) if (chosen ? e.date().equals(app.day) : e.date().startsWith(app.month)) { n++; Ui.add(list, ui.rule(), event(e, today, !chosen)); }
    if (n == 0) list.addView(ui.muted(ui.t(chosen ? "dayEmpty" : "monthEmpty")));
    out.add(list);
    if (chosen) {
      LinearLayout rest = ui.card(ui.h2(ui.t("monthAll")));
      for (Event e : events) if (e.date().startsWith(app.month) && !e.date().equals(app.day)) Ui.add(rest, ui.rule(), event(e, today, true));
      if (rest.getChildCount() > 1) out.add(rest);
    }
    return a.page(out.toArray(new View[0]));
  }
  private int tone(String kind) { return ui.hue(kind.equals("hearing") ? "blue" : kind.equals("legal") ? "ochre" : "teal"); }
  private View dot(String kind, boolean done) { View v = new View(a); v.setBackground(ui.box(done ? ui.hue("none") : tone(kind), 0, 4)); v.setLayoutParams(new LinearLayout.LayoutParams(ui.px(7), ui.px(7))); return v; }
  private void month(int by) { app.month = Court.shift(app.month, by); app.day = ""; a.refresh(); }
  private View cell(String day, List<Event> events, String today) {
    boolean in = day.startsWith(app.month), now = day.equals(today), on = day.equals(app.day);
    TextView t = ui.text(String.valueOf(Integer.parseInt(day.substring(8))), 15.5f, now || on, on ? ui.onAccent : now ? ui.accent : in ? ui.ink : ui.ink2);
    LinearLayout dots = ui.row(2), x = ui.col(3);
    dots.setGravity(Gravity.CENTER);
    int n = 0;
    StringBuilder said = new StringBuilder(Ui.date(day));
    for (Event e : events) if (e.date().equals(day)) { said.append(", ").append(e.label()); if (n++ < 3) dots.addView(dot(e.kind(), e.done())); }
    FrameLayout number = new FrameLayout(a);
    number.setBackground(ui.box(on ? ui.accent : now ? ui.soft : 0, 0, 16));
    number.addView(t, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
    x.setGravity(Gravity.CENTER);
    x.addView(number, new LinearLayout.LayoutParams(ui.px(32), ui.px(32)));
    x.addView(dots, new LinearLayout.LayoutParams(-1, ui.px(8)));
    x.setAlpha(in ? 1 : 0.45f);
    x.setBackground(ui.touch(0, 0, 14));
    x.setContentDescription(said);
    x.setSelected(on);
    x.setOnClickListener((v) -> { app.month = day.substring(0, 7); app.day = day; a.refresh(); });
    ui.role(x);
    return x;
  }
  private View event(Event e, String today, boolean dated) {
    boolean late = !e.done() && e.date().compareTo(today) < 0;
    LinearLayout x = ui.row(12, dot(e.kind(), e.done()), ui.grow(ui.col(1, ui.tint(ui.p(e.label()), e.done() ? ui.ink2 : late ? ui.bad : ui.ink), ui.small(ui.t(KIND.get(e.kind())) + " · " + title(e.draft())), dated ? ui.text(Ui.date(e.date()), 14.5f, true, late ? ui.bad : ui.ink) : null)));
    x.setMinimumHeight(ui.px(52));
    x.setBackground(ui.touch(0, 0, 10));
    x.setOnClickListener((v) -> a.open(e.draft().id()));
    ui.role(x);
    return x;
  }

  // ── Bibliothèque ──
  View library() {
    if (library == null) library = Library.build(ui.data);
    LinearLayout all = ui.col(0), head = ui.col(10), kinds = ui.row(8);
    head.setPadding(ui.px(16), ui.px(12), ui.px(16), ui.px(8));
    TextView count = ui.small("");
    ListView list = new ListView(a);
    list.setDivider(null);
    list.setClipToPadding(false);
    list.setPadding(ui.px(16), ui.px(4), ui.px(16), ui.px(24));
    list.setSelector(android.R.color.transparent);
    Runnable fill = () -> {
      List<Library.Entry> found = Library.search(library, app.query, app.kind, app.status);
      count.setText(ui.t("libCount") + ui.colon() + found.size());
      List<View> end = new ArrayList<>();
      if (found.isEmpty()) end.add(ui.empty("search", ui.t("libNone"), null, null));
      if ((app.kind.equals("case") || app.kind.equals("all")) && app.query.isEmpty()) ChancesTab.trends(ui, end, null);
      list.setAdapter(new BaseAdapter() {
        @Override public int getCount() { return found.size() + end.size(); }
        @Override public Object getItem(int i) { return i; }
        @Override public long getItemId(int i) { return i; }
        @Override public int getItemViewType(int i) { return IGNORE_ITEM_VIEW_TYPE; }
        @Override public View getView(int i, View old, ViewGroup parent) {
          FrameLayout x = new FrameLayout(a);
          x.setPadding(0, 0, 0, ui.px(10));
          View v = i < found.size() ? entry(found.get(i)) : end.get(i - found.size());
          if (v.getParent() instanceof ViewGroup g) g.removeView(v);
          x.addView(v, new FrameLayout.LayoutParams(-1, -2));
          return x;
        }
      });
    };
    View search = ui.input("library", app.query, ui.t("libSearch"), Ui.TEXT, 100, (s) -> { app.query = s; fill.run(); });
    for (String[] k : new String[][] {{"all", "libAll"}, {"rule", "libRules"}, {"case", "libCases"}, {"term", "libTerms"}, {"open", "libOpen"}}) kinds.addView(ui.pill(ui.t(k[1]), null, k[0].equals(app.kind), () -> { app.kind = k[0]; a.refresh(); }));
    List<Ui.Choice> status = Ui.list(new Ui.Choice("all", ui.t("libAll")));
    for (String s : new String[] {"official", "official-old", "secondary", "unverified"}) status.add(new Ui.Choice(s, ui.t(Report.RULE.get(s))));
    String shown = ui.t("libAll");
    for (Ui.Choice s : status) if (s.id().equals(app.status)) shown = s.label();
    kinds.addView(ui.pill(ui.t("libStatus") + ui.colon() + shown, "filter", !app.status.equals("all"), () -> ui.choose(ui.t("libStatus"), status, app.status, (s) -> { app.status = s; a.refresh(); })));
    Ui.add(head, ui.small(ui.t("hintLibrary")), search, ui.strip(kinds), count);
    all.addView(head);
    all.addView(list, new LinearLayout.LayoutParams(-1, 0, 1));
    fill.run();
    return all;
  }
  private View entry(Library.Entry e) {
    int color = "official".equals(e.status()) ? ui.ok : "unverified".equals(e.status()) ? ui.bad : ui.warn;
    LinearLayout x = ui.card(ui.text(ui.both(e.title()), 16.5f, true, ui.ink));
    if (e.status() != null) x.addView(ui.small(ui.t(Report.RULE.get(e.status())) + (e.read() == null ? "" : " · " + ui.t(ChancesTab.READ.get(e.read()))), color));
    x.addView(ui.text(ui.both(e.text()), 15.5f, false, ui.ink));
    var s = e.source() == null ? null : ui.data.book.sources.get(e.source());
    if (s != null) { TextView l = ui.link(ui.t("source") + ui.colon() + (ui.ar ? s.ar() : s.fr()), () -> ui.open(s.url())); l.setTextSize(14); x.addView(l); }
    return x;
  }

  // ── Erreurs et suggestions ──
  /** Intitulé de l'écran concerné ; « Application » pour un défaut général. */
  private String area(String s) {
    for (String[] x : Main.TABS) if (s.equals("case/" + x[0])) return ui.t(x[1]);
    for (String[] x : Main.PAGES) if (s.equals(x[0])) return ui.t(x[1]);
    return ui.t("areaApp");
  }
  private List<Ui.Choice> priorities() { List<Ui.Choice> out = new ArrayList<>(); for (String p : Feedback.PRIORITIES) out.add(new Ui.Choice(p, ui.t("prio" + cap(p)))); return out; }
  void suggest() {
    String area = a.place().area();
    String[] f = {"idea", "medium", ""};
    ui.sheet(ui.t("suggest"), (body, sheet) -> {
      List<Ui.Choice> kinds = new ArrayList<>();
      for (String k : Feedback.USER_KINDS) kinds.add(new Ui.Choice(k, ui.t(NOTE.get(k)[0])));
      Ui.add(body, ui.small(ui.t("suggestArea") + ui.colon() + area(area)), ui.segmented(kinds, f[0], (x) -> { f[0] = x; sheet.refill(); }), ui.field(ui.t("suggestText"), ui.input("suggest", f[2], ui.t("suggestPlaceholder"), Ui.LONG, 3000, (x) -> f[2] = x)),
        ui.field(ui.t("priority"), ui.segmented(priorities(), f[1], (x) -> { f[1] = x; sheet.refill(); })), ui.small(ui.t("suggestPrivacy")), ui.button(ui.t("suggestSend"), null, Ui.PRIMARY, () -> {
          if (Texts.trim(f[2]).isEmpty()) return;
          String text = Feedback.scrub(f[2], Feedback.names(app.drafts)), id = "n-" + App.id().substring(0, 8);
          sheet.close();
          app.io.execute(() -> { app.note((n) -> Feedback.idea(n, id, f[0], f[1], area, text, app.today(), app.version)); app.main.post(() -> { if (app.screen != null) { app.screen.refresh(); app.screen.say(ui.t("suggestSaved"), null, null); } }); });
        }));
    });
  }
  private static boolean mine(Map<String, Object> n) { return Feedback.USER_KINDS.contains(n.get("kind")); }
  private static boolean active(Map<String, Object> n) { return "new".equals(n.get("status")) || "planned".equals(n.get("status")); }
  private void change(String id, String key, String value) {
    app.io.execute(() -> { app.note((all) -> { List<Object> out = new ArrayList<>(); for (Object o : all) { Map<String, Object> n = new LinkedHashMap<>(Json.map(o)); if (id.equals(n.get("id"))) n.put(key, value); out.add(n); } return out; }); app.main.post(a::refresh); });
  }
  View feedback() {
    int own = 0, auto = 0, hidden = 0;
    for (Object o : app.notes) { Map<String, Object> n = Json.map(o); if (!active(n)) hidden++; else if (mine(n)) own++; else auto++; }
    List<View> out = new ArrayList<>(List.of(ui.muted(ui.t("hintFeedback")), ui.button(ui.t("suggest"), "plus", Ui.PRIMARY, this::suggest),
      ui.card(ui.h2(ui.t("handoff")), ui.p(ui.t("handoffPhone")), ui.button(ui.t("exportFile"), "share", Ui.OUTLINE, () -> {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("notes", app.notes);
        a.files.save("feedback.json", Files.JSON, (Json.write(m) + "\n").getBytes(StandardCharsets.UTF_8), null);
      })), ui.segmented(Ui.list(new Ui.Choice("all", ui.t("libAll")), new Ui.Choice("mine", ui.t("noteMine") + " " + own), new Ui.Choice("auto", ui.t("noteAuto") + " " + auto)), app.origin, (x) -> { app.origin = x; a.refresh(); })));
    if (hidden > 0) out.add(ui.check(ui.t("noteClosed") + " " + hidden, app.closedNotes, (on) -> { app.closedNotes = on; a.refresh(); }));
    int shown = 0;
    for (Object o : Feedback.sorted(app.notes)) {
      Map<String, Object> n = Json.map(o);
      if (!app.origin.equals("all") && app.origin.equals("mine") != mine(n) || !app.closedNotes && !active(n)) continue;
      shown++;
      out.add(note(n));
    }
    if (shown == 0) out.add(ui.empty("feedback", ui.t("noteNone"), ui.t("noteNoneText"), null));
    return a.page(out.toArray(new View[0]));
  }
  private View note(Map<String, Object> n) {
    String id = Json.str(n, "id"), status = Json.str(n, "status"), answer = Json.str(n, "answer"), detail = Json.str(n, "detail");
    String[] kind = NOTE.get(Json.str(n, "kind"));
    long count = Json.num(n, "count");
    LinearLayout x = ui.card(ui.row(10, ui.icon(kind[1], 20, ui.accent), ui.grow(ui.small(ui.t(kind[0]) + " · " + area(Json.str(n, "area"))))), ui.own(ui.p(Json.str(Json.map(n.get("text")), ui.lang))));
    if (Boolean.TRUE.equals(n.get("again"))) x.addView(ui.small(ui.t("noteAgain"), ui.warn));
    if (!Texts.empty(answer)) x.addView(ui.own(ui.p(ui.lead(ui.t("noteAnswer") + ui.colon(), answer))));
    if (!Texts.empty(detail)) x.addView(ui.link(ui.t("noteDetail"), () -> ui.sheet(ui.t("noteDetail"), (body, sheet) -> { TextView t = ui.small(detail); t.setTextDirection(View.TEXT_DIRECTION_LTR); body.addView(t); })));
    List<Ui.Choice> states = new ArrayList<>();
    for (String s : Feedback.STATUSES) states.add(new Ui.Choice(s, ui.t(STATUS.get(s)[0]), STATUS.get(s)[1]));
    Ui.add(x, ui.small((count > 1 ? ui.t("noteCount") + ui.colon() + count + " · " : "") + ui.t("noteLast") + " " + Ui.date(Json.str(n, "lastOn"))),
      ui.field(ui.t("noteStatus"), ui.select(ui.t("noteStatus"), states, status, (s) -> change(id, "status", s))), ui.field(ui.t("priority"), ui.select(ui.t("priority"), priorities(), Json.str(n, "priority"), (s) -> change(id, "priority", s))));
    if (mine(n)) x.addView(ui.button(ui.t("noteRemove"), "remove", Ui.PLAIN, () -> app.io.execute(() -> {
      app.note((all) -> { List<Object> out = new ArrayList<>(all); out.removeIf((o) -> id.equals(Json.map(o).get("id"))); return out; });
      app.main.post(() -> { a.refresh(); a.say(ui.t("noteRemoved"), ui.t("undoRemove"), () -> app.io.execute(() -> { app.note((all) -> { List<Object> out = new ArrayList<>(all); out.add(n); return out; }); app.main.post(a::refresh); })); });
    })));
    return x;
  }

  // ── Copies et mises à jour ──
  private static List<Store.Backup> backups;
  private void work(Runnable r, Runnable after) {
    app.flush();
    app.io.execute(() -> {
      try { r.run(); app.main.post(() -> { if (app.screen != null) app.screen.guard(after); }); }
      catch (RuntimeException e) { app.crash(e, "settings"); app.main.post(() -> { if (app.screen != null) app.screen.say(ui.t("backupFailed"), null, null); }); }
    });
  }
  View settings() {
    if (backups == null) { backups = new ArrayList<>(); reload(); }
    List<View> out = new ArrayList<>();
    out.add(ui.muted(ui.t("hintSettings")));
    out.add(ui.card(ui.h2(ui.t("dataTitle")), ui.p(ui.t("dataPhone")), ui.notice(ui.t("dataPhoneWarning"), true)));
    LinearLayout x = ui.card(ui.h2(ui.t("backups")), ui.p(ui.t("backupsNote")), ui.button(ui.t("backupOut"), "download", Ui.PRIMARY, () -> { String[] text = {""}; work(() -> { app.store.backup("manual"); text[0] = app.store.dump(); backups = app.store.backups(); }, () -> a.files.save("Iusta Causa " + app.today() + ".json", Files.JSON, text[0].getBytes(StandardCharsets.UTF_8), (n) -> { if (app.screen != null) app.screen.refresh(); })); }),
      ui.button(ui.t("backupMake"), "copy", Ui.OUTLINE, () -> work(() -> { app.store.backup("manual"); backups = app.store.backups(); }, () -> { a.refresh(); a.say(ui.t("backupMade"), null, null); })),
      ui.button(ui.t("backupPick"), "files", Ui.OUTLINE, () -> a.files.pick((name, text) -> { try { ask(Ui.auto(name), Exchange.read(text).cases().size(), text); } catch (RuntimeException e) { a.say(ui.t("backupFailed"), null, null); } })), ui.small(ui.t("transferPhone")));
    boolean all = app.unfolded.contains("backups");
    int n = 0;
    if (backups.isEmpty()) x.addView(ui.muted(ui.t("backupNone")));
    for (Store.Backup b : backups) {
      if (!all && n++ >= 6) break;
      String when = Ui.date(b.at().substring(0, 10)) + " " + Ui.ltr(b.at().substring(11, 16));
      Ui.add(x, ui.rule(), ui.row(8, ui.grow(ui.col(1, ui.text(when, 16, true, ui.ink), b.cases() < 0 ? ui.small(ui.t("backupUnreadable"), ui.bad) : ui.small(ui.t(BACKUP.get(b.kind())) + " · " + ui.t("caseCount") + ui.colon() + b.cases()))),
        b.cases() < 0 ? null : ui.button(ui.t("backupRestore"), "history", Ui.PLAIN, () -> { String[] text = {""}; work(() -> text[0] = app.store.backupText(b.name()), () -> ask(when, b.cases(), text[0])); })));
    }
    if (!all && backups.size() > 6) x.addView(ui.link(ui.t("backupAll") + " (" + backups.size() + ")", () -> { app.unfolded.add("backups"); a.refresh(); }));
    out.add(x);
    out.add(ui.card(ui.h2(ui.t("updates")), ui.p(ui.t("versionNow") + ui.colon() + Ui.ltr(app.version)), ui.p(ui.t("updatePhone")), ui.link(ui.t("updatePhoneLink"), () -> ui.open(app.releases))));
    return a.page(out.toArray(new View[0]));
  }
  private void reload() { app.io.execute(() -> { List<Store.Backup> l = app.store.backups(); app.main.post(() -> { backups = l; if (app.screen != null && app.screen.place().page.equals("settings")) app.screen.refresh(); }); }); }
  private void ask(String label, int cases, String text) {
    ui.confirm(ui.t("backupRestore") + ui.colon() + label, ui.t("caseCount") + ui.colon() + cases + "\n" + ui.t("backupConfirm"), ui.t("backupRestore"), "history", () -> work(() -> { app.store.restore(text); backups = app.store.backups(); }, () -> {
      // Relit tout : aucune donnée d'avant ne doit rester à l'écran.
      app.stack.clear();
      app.stack.add(App.Place.page("home"));
      app.io.execute(app::load);
    }));
  }

  // ── Guide et menu ──
  View guide() {
    List<View> out = new ArrayList<>(List.of(ui.muted(ui.t("guideIntro")), ui.button(ui.t("samples"), null, Ui.OUTLINE, this::samples)));
    for (String[] m : MODULES) {
      ImageView i = ui.icon(m[0], 22, ui.accent);
      LinearLayout x = ui.card(ui.row(12, ui.disc(i, ui.soft, 44), ui.grow(ui.h2(ui.t(m[1])))), ui.p(ui.t(m[2])), ui.small(ui.t(m[3])));
      if (m[4] != null) x.addView(ui.button(ui.t("openModule"), "next", Ui.OUTLINE, () -> a.go(m[4])));
      out.add(x);
    }
    return a.page(out.toArray(new View[0]));
  }
  View menu() {
    List<View> out = new ArrayList<>();
    for (String[] p : Main.PAGES) if (List.of("library", "feedback", "settings", "guide").contains(p[0])) out.add(ui.choice(p[2], ui.t(p[1]), null, () -> a.go(p[0])));
    out.add(ui.card(ui.h2(ui.t("pathView")), ui.button(ui.t("langSwitch"), "language", Ui.OUTLINE, () -> { app.set("lang", ui.ar ? "fr" : "ar"); a.restart(); }),
      ui.check(ui.t("theme"), ui.dark, (on) -> { app.set("theme", on ? "dark" : "light"); a.restart(); }), ui.check(ui.t("equivalents"), ui.equivalents, (on) -> { app.set("equivalents", on ? "yes" : "no"); a.restart(); })));
    List<Draft> recent = new ArrayList<>(app.drafts);
    recent.sort((p, q) -> q.text("updatedAt").compareTo(p.text("updatedAt")));
    if (!recent.isEmpty()) {
      LinearLayout x = ui.card(ui.h2(ui.t("recent")));
      for (Draft d : recent.subList(0, Math.min(5, recent.size()))) x.addView(ui.link(title(d), () -> a.open(d.id())));
      out.add(x);
    }
    out.add(ui.small(ui.t("appName") + " " + Ui.ltr(app.version) + " · " + ui.t("localOnly")));
    return a.page(out.toArray(new View[0]));
  }
}
