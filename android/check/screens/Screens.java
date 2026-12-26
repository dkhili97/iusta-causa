package tn.iustacausa.mobile;

import android.app.Activity;
import android.app.DatePickerDialog;
import android.app.Dialog;
import android.app.TimePickerDialog;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.StaticLayout;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.widget.CompoundButton;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.TextView;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import javax.imageio.ImageIO;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Samples;
import tn.iustacausa.mobile.App.Place;

/**
 * Ouvre tous les écrans de l'application sur un Android simulé, contrôle leur mise en page et touche chaque bouton.
 *   Screens ar|fr light|dark shots|taps dossier [dossiers.jsonl] [nombre]
 * Ce contrôle ne remplace pas un téléphone : il trouve les défauts avant.
 */
public final class Screens {
  static App app;
  static Main m;
  static String lang, theme;
  static File out;
  static final Map<String, List<String>> faults = new TreeMap<>();
  static int screens, taps;

  static void fault(String what, String where) { List<String> l = faults.computeIfAbsent(what, (k) -> new ArrayList<>()); if (l.size() < 400) l.add(where); }
  static void pump(long ms) {
    long limit = Handler.now() + ms;
    try { for (int i = 0; i < 3; i++) { app.io.submit(() -> { }).get(); for (int n = 0; Handler.step(limit); n++) if (n > 10_000) throw new IllegalStateException("boucle sans fin"); } }
    catch (java.util.concurrent.ExecutionException | InterruptedException e) { throw new IllegalStateException(e); }
  }
  static void drain(String where) {
    synchronized (Log.errors) {
      for (Throwable e : Log.errors) { Throwable c = e; while (c.getCause() != null) c = c.getCause(); StackTraceElement at = null; for (StackTraceElement s : c.getStackTrace()) if (s.getClassName().startsWith("tn.iustacausa")) { at = s; break; } fault("DÉFAUT " + c + " @ " + at, where); }
      Log.errors.clear();
    }
  }
  static void start() {
    m = new Main();
    m.attachBaseContext(app);
    m.onCreate(null);
    m.onStart();
    pump(100);
  }
  static void alive() { if (m.recreate) { m.onStop(); m.onDestroy(); start(); } }

  // ── Mise en page ──
  static void place(View v, int w, int h) {
    v.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
    v.layout(0, 0, w, h);
  }
  /** Deux passes : un travail en attente peut avoir reconstruit l'écran. */
  static void lay() { once(); pump(0); once(); ViewTreeObserver.run(); }
  static void once() {
    place(m.content, Resources.WIDTH, Resources.HEIGHT);
    for (Dialog d : Dialog.open) if (d.content != null) {
      d.content.measure(View.MeasureSpec.makeMeasureSpec(Resources.WIDTH, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(Resources.HEIGHT, View.MeasureSpec.AT_MOST));
      d.content.layout(0, Resources.HEIGHT - d.content.mh, Resources.WIDTH, Resources.HEIGHT);
    }
  }
  static String said(View v) {
    if (v.description != null) return v.description.toString();
    if (v instanceof TextView t) return t.text.toString();
    if (v instanceof ViewGroup g) for (View k : g.kids) { String s = said(k); if (!s.isEmpty()) return s; }
    return "";
  }
  static boolean touchable(View v) { return v.enabled && (v.click != null || v instanceof CompoundButton c && c.listens()); }
  static void check(View v, String where, boolean side) {
    if (v.visibility != 0) return;
    float dp = Resources.DENSITY;
    String name = v.getClass().getSimpleName() + " « " + said(v).replace('\n', ' ') + " »";
    if (name.length() > 90) name = name.substring(0, 90);
    if (v.parent != null && !side && (v.left < -1 || v.right > v.parent.getWidth() + 1)) fault("déborde de côté", where + " " + name + " " + v.left + ".." + v.right + "/" + v.parent.getWidth());
    if (v.parent != null && v.getWidth() <= 0 && !said(v).isEmpty()) fault("largeur nulle", where + " " + name);
    if (touchable(v)) {
      if (v.getHeight() < 44 * dp - 1 || v.getWidth() < 40 * dp - 1) fault("zone tactile trop petite", where + " " + name + " " + Math.round(v.getWidth() / dp) + "x" + Math.round(v.getHeight() / dp));
      if (said(v).isBlank()) fault("bouton sans nom", where + " " + name);
    }
    if (v instanceof TextView t) {
      String s = t.text.toString();
      if (s.matches("(?s).*(\\bnull\\b|undefined|NaN|\\{[a-z]+\\}).*")) fault("texte brut", where + " " + name);
      if (t.lines != null && !t.single && t.lines.broken() != null && s.length() < 400) fault("mot coupé", where + " " + name);
      if (t.lines != null && t.lines.getHeight() + t.pt + t.pb > t.getHeight() + 2) fault("texte coupé en hauteur", where + " " + name);
      if (t.single && t.lines != null && t.lines.widest() > t.getWidth() + 1 && t.id != 1 && !(t.parent != null && t.color == 0xffe9f0f8)) fault("texte tronqué", where + " " + name);
    }
    if (v instanceof ViewGroup g) for (View k : g.kids) check(k, where, side || g instanceof HorizontalScrollView);
  }
  static void look(String where) {
    lay();
    drain(where);
    screens++;
    check(m.content, where, false);
    for (Dialog d : Dialog.open) if (d.content != null) check(d.content, where + "+feuille", false);
  }
  static void shot(String name) throws Exception {
    look(name);
    float k = 0.42f;
    BufferedImage b = new BufferedImage(Math.round(Resources.WIDTH * k), Math.round(Resources.HEIGHT * k), BufferedImage.TYPE_INT_RGB);
    Graphics2D g = b.createGraphics();
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
    g.scale(k, k);
    m.content.draw(g);
    for (Dialog d : Dialog.open) if (d.content != null) { g.setColor(new java.awt.Color(0, 0, 0, 110)); g.fillRect(0, 0, Resources.WIDTH, Resources.HEIGHT); d.content.draw(g); }
    ImageIO.write(b, "png", new File(out, name.replaceAll("[^A-Za-z0-9-]+", "_") + "-" + lang + "-" + theme + ".png"));
  }

  // ── État ──
  record State(List<Draft> drafts, Listing.Workspace w, List<Object> notes, List<Place> stack, Map<String, Object> settings, Map<String, String> sections, Map<String, String> pathViews, Map<String, String> goals, java.util.Set<String> unfolded) {}
  static State state() { return new State(app.drafts, app.workspace, app.notes, new ArrayList<>(app.stack), new LinkedHashMap<>(app.settings), Map.copyOf(app.sections), Map.copyOf(app.pathViews), Map.copyOf(app.goals), java.util.Set.copyOf(app.unfolded)); }
  static void back(State s) {
    for (Dialog d : new ArrayList<>(Dialog.open)) d.dismiss();
    pump(0);
    alive();
    m.toast.removeAllViews();
    app.drafts = s.drafts; app.workspace = s.w; app.notes = s.notes; app.quick = null; app.search = ""; app.viewId = "v_all"; app.query = ""; app.kind = "all"; app.status = "all"; app.origin = "all";
    app.sections.clear(); app.sections.putAll(s.sections); app.pathViews.clear(); app.pathViews.putAll(s.pathViews); app.goals.clear(); app.goals.putAll(s.goals); app.unfolded.clear(); app.unfolded.addAll(s.unfolded); app.closedNotes = false; app.month = "";
    boolean again = !app.settings.equals(s.settings);
    app.settings = new LinkedHashMap<>(s.settings);
    app.stack.clear();
    app.stack.addAll(s.stack);
    if (again) { m.recreate = true; alive(); } else m.refresh();
    lay();
  }
  static void at(Place p) { app.stack.clear(); app.stack.add(Place.page("home")); if (!p.page.equals("home") || p.caseId != null) app.stack.add(p); m.refresh(); }

  // ── Toucher ──
  static void all(View v, List<View> into) { if (v.visibility != 0) return; if (touchable(v) || v.longClick != null || v instanceof EditText) into.add(v); if (v instanceof ViewGroup g) for (View k : new ArrayList<>(g.kids)) all(k, into); }
  static List<View> targets() { List<View> l = new ArrayList<>(); all(Dialog.open.isEmpty() ? m.content : Dialog.open.get(Dialog.open.size() - 1).content, l); return l; }
  static final String[] TYPED = {"", "12", "1000,500", "٣٠", "Texte d'essai \"é\" <b>", "نص للتجربة", "2026-13-45", "."};
  static void tap(View v, int n) {
    taps++;
    if (v instanceof EditText e) { e.requestFocus(); e.typed(TYPED[n % TYPED.length]); }
    else if (v instanceof CompoundButton c && c.click == null) c.toggle();
    else { if (v.longClick != null && n % 2 == 1) v.longClick.onLongClick(v); else if (v.click != null) v.click.onClick(v); }
    pump(400);
    if (!Dialog.open.isEmpty()) {
      Dialog d = Dialog.open.get(Dialog.open.size() - 1);
      if (d instanceof DatePickerDialog x) { if (x.clear != null && n % 2 == 0) { x.clear.onClick(x, 0); x.dismiss(); } else x.choose(2026, n % 12, 1 + n % 28); pump(400); }
      else if (d instanceof TimePickerDialog x) { x.choose(9, 5); pump(400); }
    }
    if (!Activity.started.isEmpty()) {
      Intent i = Activity.started.remove(0);
      Activity.started.clear();
      if (i.action.endsWith("CREATE_DOCUMENT")) { m.onActivityResult(Activity.request, -1, new Intent("", Uri.parse("content://x/fichier"))); pump(400); if (ContentResolver.out == null || ContentResolver.out.size() == 0) fault("fichier vide", said(v)); ContentResolver.out = null; }
      else if (i.action.endsWith("OPEN_DOCUMENT")) { ContentResolver.in = (n % 2 == 0 ? "{" : app.store.dump()).getBytes(java.nio.charset.StandardCharsets.UTF_8); m.onActivityResult(Activity.request, -1, new Intent("", Uri.parse("content://x/copie.json"))); pump(400); }
    }
    alive();
  }
  /** Touche chaque élément de l'écran, puis ceux de la feuille qu'il ouvre. */
  /** Le travail se partage entre plusieurs lancements : -Dshard=1/6. */
  static final int SHARD = Integer.parseInt(System.getProperty("shard", "0/1").split("/")[0]), SHARDS = Integer.parseInt(System.getProperty("shard", "0/1").split("/")[1]);
  static final long START = System.nanoTime(), LIMIT = Long.getLong("seconds", 3600) * 1_000_000_000L;
  static int unit, skipped;
  static void explore(String where, int deep) {
    if (unit++ % SHARDS != SHARD) return;
    if (System.nanoTime() - START > LIMIT) { skipped++; return; }
    m.toast.removeAllViews();
    State s = state();
    look(where);
    List<View> first = targets();
    for (int i = 0; i < first.size(); i++) {
      if (i > 0) back(s);
      List<View> now = targets();
      if (i >= now.size()) { fault("écran instable", where + " " + now.size() + "/" + first.size()); break; }
      String name = where + " > " + said(now.get(i)).replace('\n', ' ');
      if (name.length() > 110) name = name.substring(0, 110);
      try {
        tap(now.get(i), i);
        look(name);
        if (Dialog.open.isEmpty() || deep == 0) continue;
        int count = targets().size();
        for (int k = 0; k < Math.min(count, 30); k++) {
          if (k > 0) { back(s); tap(targets().get(i), i); lay(); }
          List<View> inside = targets();
          if (k >= inside.size()) break;
          String deeper = name + " > " + said(inside.get(k)).replace('\n', ' ');
          tap(inside.get(k), k);
          look(deeper.length() > 150 ? deeper.substring(0, 150) : deeper);
        }
      } catch (Throwable e) {
        StackTraceElement at = null;
        for (StackTraceElement x : e.getStackTrace()) if (x.getClassName().startsWith("tn.iustacausa") && !x.getClassName().endsWith("Screens")) { at = x; break; }
        fault("ARRÊT " + e + " @ " + at, name);
        if (System.getProperty("trace") != null) e.printStackTrace();
      }
    }
    back(s);
  }

  /** L'application garde ses propres fils : sans sortie explicite, un défaut du contrôle resterait muet. */
  public static void main(String[] a) { try { run(a); } catch (Throwable e) { e.printStackTrace(); System.exit(2); } }
  static void run(String[] a) throws Exception {
    lang = a[0];
    theme = a[1];
    out = new File(a[3]);
    out.mkdirs();
    if (theme.equals("dark")) Configuration.night = 32;
    Path dir = Files.createTempDirectory("iusta");
    Context.files = dir.toFile();
    Context.cache = new File(dir.toFile(), "cache");
    Context.application = app = new App();
    app.onCreate();
    pump(100);
    app.set("lang", lang);
    start();
    drain("ouverture");
    boolean shots = a[2].equals("shots");
    if (shots) shot("home-empty"); else explore("home-empty", 1);
    List<Draft> samples = Samples.make(lang, app.today(), app.store.now(), App::id);
    for (Draft d : samples) app.put(d);
    pump(3000);
    m.refresh();
    if (shots) {
      for (String p : List.of("home", "files", "calendar", "library", "feedback", "settings", "guide", "menu")) { at(Place.page(p)); shot(p); }
      at(Place.page("home"));
      m.newFile(); shot("sheet-new"); back(state());
      new Finder(m).open(); shot("sheet-find"); back(state());
      new Pages(m).suggest(); shot("sheet-suggest"); back(state());
      at(Place.page("files"));
      app.workspace(Listing.view(app.workspace, "v_board", app.workspace.views().stream().filter((v) -> v.kind().equals("board")).findFirst().get()));
      app.viewId = "v_board"; m.refresh(); shot("board"); app.viewId = "v_all";
      new FilesScreen(m).values(samples.get(0).id()); shot("sheet-properties"); back(state());
      int n = 0;
      for (Draft d : samples) { n++; for (String[] t : Main.TABS) { at(new Place("files", d.id(), t[0], null)); shot("case" + n + "-" + t[0]); } }
      Draft d = samples.get(0);
      Place over = new Place("files", d.id(), "overview", null);
      at(over); new CaseScreen(m, d, over).outcome(); shot("sheet-outcome"); back(state());
      new CaseScreen(m, d, over).more(); shot("sheet-more"); back(state());
      app.pathViews.put(d.id(), "opinion"); at(new Place("files", d.id(), "path", null)); shot("opinion");
      for (var s : tn.iustacausa.core.Path.build(app.data, d, app.today()).steps()) { at(new Place("files", d.id(), "path", s.id())); shot("step-" + s.id()); }
      Data.Template t = app.data.templates.get(0);
      new DocumentsTab(new CaseScreen(m, app.draft(d.id()), over)).create(t); shot("document");
      var doc = tn.iustacausa.core.Report.full(app.data, d, lang, app.today());
      new Pdf(doc).bytes();
      for (int i = 0; i < Math.min(3, android.graphics.pdf.PdfDocument.last.size()); i++) ImageIO.write(android.graphics.pdf.PdfDocument.last.get(i), "png", new File(out, "pdf-" + i + "-" + lang + ".png"));
    } else {
      List<Draft> drafts = new ArrayList<>(samples);
      int skip = a.length > 6 ? Integer.parseInt(a[6]) : 0, take = a.length > 5 ? Integer.parseInt(a[5]) : 0;
      if (take > 0) for (String l : Files.readAllLines(Path.of(a[4]))) if (l.startsWith("{\"kind\":\"facts\"") && skip-- <= 0 && take-- > 0) { Draft d = new Draft(Json.map(Json.map(Json.parse(l)).get("input"))); if (app.draft(d.id()) == null) { app.put(d); drafts.add(d); } }
      pump(3000);
      drain("dossiers fictifs");
      if (skip < 0 && a.length > 6 && !a[6].equals("0")) drafts.removeAll(samples); else for (String p : List.of("home", "files", "calendar", "library", "feedback", "settings", "guide", "menu")) { at(Place.page(p)); explore(p, 1); }
      int n = 0;
      for (Draft d : drafts) {
        n++;
        for (String[] t : Main.TABS) { at(new Place("files", d.id(), t[0], null)); explore("case" + n + "/" + t[0], n <= 2 ? 1 : 0); }
        for (var s : tn.iustacausa.core.Path.build(app.data, d, app.today()).steps()) { at(new Place("files", d.id(), "path", s.id())); look("case" + n + "/path/" + s.id()); }
        for (Map<String, Object> x : d.items("documents")) { at(new Place("files", d.id(), "documents", Json.str(x, "id"))); explore("case" + n + "/document", 0); }
        for (var s : app.data.sections) { app.sections.put(d.id(), s.id()); at(new Place("files", d.id(), "questions", null)); look("case" + n + "/questions/" + s.id()); }
      }
      for (Data.Template t : app.data.templates) { Draft d = drafts.get(0); at(new Place("files", d.id(), "documents", null)); new DocumentsTab(new CaseScreen(m, app.draft(d.id()), app.stack.get(app.stack.size() - 1))).create(t); pump(400); look("modèle/" + t.id()); }
    }
    if (!StaticLayout.missing.isEmpty()) fault("caractère absent des polices", String.join(" ", StaticLayout.missing));
    System.out.println(lang + " " + theme + " : " + screens + " écrans contrôlés, " + taps + " touches, " + faults.size() + " sorte(s) de défaut" + (skipped == 0 ? "" : ", " + skipped + " écran(s) non explorés faute de temps") + ", " + (System.nanoTime() - START) / 1_000_000_000 + " s");
    faults.forEach((k, v) -> { System.out.println("× " + k + "  (" + v.size() + ")"); v.stream().distinct().limit(6).forEach((x) -> System.out.println("     " + x)); });
    System.exit(faults.isEmpty() ? 0 : 1);
  }
}
