package tn.iustacausa.mobile;

import android.app.Application;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Feedback;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Store;

/** État de l'application, gardé quand l'écran est recréé (langue, thème, rotation). */
public final class App extends Application {
  /** Lieu ouvert. `item` : document ou étape. */
  static final class Place {
    final String page, caseId, tab, item;
    int y;
    Place(String page, String caseId, String tab, String item) { this.page = page; this.caseId = caseId; this.tab = tab; this.item = item; }
    static Place page(String p) { return new Place(p, null, null, null); }
    boolean same(Place o) { return page.equals(o.page) && String.valueOf(caseId).equals(String.valueOf(o.caseId)) && String.valueOf(tab).equals(String.valueOf(o.tab)) && String.valueOf(item).equals(String.valueOf(o.item)); }
    String area() { return caseId == null ? page : "case/" + tab; }
  }
  private static final long SAVE_DELAY = 250, SIGNAL_DELAY = 1500;

  final Handler main = new Handler(Looper.getMainLooper());
  final ExecutorService io = Executors.newSingleThreadExecutor();
  String version = "", releases = "";
  Store store;
  Data data;
  Map<String, Object> settings = new LinkedHashMap<>();
  List<Draft> drafts = new ArrayList<>();
  List<Object> notes = new ArrayList<>();
  Listing.Workspace workspace;
  boolean ready, loadFailed, saveFailed, saving;
  int unreadable;
  Main screen;
  final List<Place> stack = new ArrayList<>(List.of(Place.page("home")));

  // Choix de l'écran, gardés d'un écran à l'autre mais jamais enregistrés.
  String search = "", viewId = "v_all", month = "", day = "", query = "", kind = "all", status = "all", origin = "all";
  Listing.Filter quick;
  boolean closedNotes;
  final Map<String, String> sections = new HashMap<>(), pathViews = new HashMap<>(), goals = new HashMap<>();
  final java.util.Set<String> unfolded = new java.util.HashSet<>();

  static App of(Context c) { return (App) c.getApplicationContext(); }

  @Override public void onCreate() {
    super.onCreate();
    try {
      Map<String, Object> info = Json.map(Json.parse(asset("app.json")));
      version = Json.str(info, "version");
      releases = Json.str(info, "releases");
      store = new Store(new File(getFilesDir(), "dossiers"), version, Instant::now);
      settings = store.settings();
    } catch (RuntimeException | IOException e) {
      Log.e("IustaCausa", "ouverture impossible", e);
      loadFailed = true;
    }
    Thread.UncaughtExceptionHandler system = Thread.getDefaultUncaughtExceptionHandler();
    Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
      try { store.crash(e, "app"); } catch (Throwable x) { Log.e("IustaCausa", "défaut non noté", x); }
      if (system != null) system.uncaughtException(t, e);
    });
    order();
    io.execute(this::load);
  }
  String asset(String name) throws IOException {
    try (InputStream in = getAssets().open(name)) {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] b = new byte[65_536];
      for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
      return new String(out.toByteArray(), StandardCharsets.UTF_8);
    }
  }
  /** Tri des textes selon la langue ; « 2 » avant « 10 ». */
  private static void order() {
    Map<String, java.util.Comparator<Object>> made = new HashMap<>();
    Listing.order = (lang) -> made.computeIfAbsent(lang, (l) -> {
      android.icu.text.Collator c = android.icu.text.Collator.getInstance(Locale.forLanguageTag(l));
      if (c instanceof android.icu.text.RuleBasedCollator r) try { r = r.cloneAsThawed(); r.setNumericCollation(true); c = r; } catch (RuntimeException e) { Log.w("IustaCausa", e); }
      android.icu.text.Collator used = c;
      return (a, b) -> used.compare(String.valueOf(a), String.valueOf(b));
    });
  }

  /** Lit tout hors de l'écran, puis l'affiche. Aucun fichier illisible n'est effacé. */
  void load() {
    try {
      Data d = data == null ? new Data(asset("data.json")) : data;
      Store.Loaded all = store.cases();
      Listing.Workspace w = Listing.parse(d, store.workspace());
      List<Object> n = all.unreadable() > 0 ? store.crash(new IllegalStateException("UnreadableDraft"), "files") : store.notes();
      Map<String, Object> s = store.settings();
      main.post(() -> {
        data = d;
        settings = s;
        drafts = all.drafts();
        unreadable = all.unreadable();
        workspace = w;
        notes = n;
        ready = true;
        rows.clear();
        if (screen != null) screen.opened();
        signals();
      });
      store.daily();
    } catch (Exception e) {
      Log.e("IustaCausa", "lecture impossible", e);
      main.post(() -> { loadFailed = true; if (screen != null) screen.opened(); });
    }
  }

  String setting(String k, String missing) { String v = Json.str(settings, k); return v == null ? missing : v; }
  void set(String key, String value) { settings.put(key, value); io.execute(() -> { try { store.setting(key, value); } catch (RuntimeException e) { main.post(this::failed); } }); }
  String today() { return store.today(); }
  static String id() { return UUID.randomUUID().toString(); }

  // ── Dossiers ──
  private final Map<String, Draft> pending = new LinkedHashMap<>();
  private Listing.Workspace pendingWorkspace;
  private final Runnable flush = this::flush, sync = this::syncSignals;
  Draft draft(String id) { for (Draft d : drafts) if (d.id().equals(id)) return d; return null; }
  /** Enregistre tel quel ; un nouveau dossier passe en tête. */
  void put(Draft d) {
    int at = -1;
    for (int i = 0; i < drafts.size(); i++) if (drafts.get(i).id().equals(d.id())) at = i;
    drafts = new ArrayList<>(drafts);
    if (at < 0) drafts.add(0, d); else drafts.set(at, d);
    pending.put(d.id(), d);
    later();
    signals();
  }
  interface Change { void on(Draft d); }
  Draft edit(String id, Change change) {
    Draft old = draft(id);
    if (old == null) return null;
    Draft d = old.edit();
    change.on(d);
    d.m.put("updatedAt", store.now());
    put(d);
    return d;
  }
  void workspace(Listing.Workspace w) { workspace = w; pendingWorkspace = w; rows.clear(); later(); }
  private void later() { saving = true; main.removeCallbacks(flush); main.postDelayed(flush, SAVE_DELAY); if (screen != null) screen.saveState(); }
  void failed() { saveFailed = true; saving = false; if (screen != null) screen.saveState(); }
  void flush() {
    main.removeCallbacks(flush);
    List<Draft> batch = new ArrayList<>(pending.values());
    Listing.Workspace w = pendingWorkspace;
    if (batch.isEmpty() && w == null) return;
    pending.clear();
    pendingWorkspace = null;
    io.execute(() -> {
      List<Draft> left = new ArrayList<>(batch);
      try {
        for (Draft d : batch) { store.save(d); left.remove(0); }
        if (w != null) store.workspace(Listing.json(w));
        main.post(() -> { saveFailed = false; saving = !pending.isEmpty(); if (screen != null) screen.saveState(); });
      } catch (RuntimeException e) {
        Log.e("IustaCausa", "écriture impossible", e);
        // On garde ce qui n'a pas été écrit, sauf si une version plus récente attend déjà.
        main.post(() -> { for (Draft d : left) if (!pending.containsKey(d.id())) pending.put(d.id(), d); if (pendingWorkspace == null) pendingWorkspace = w; failed(); });
      }
    });
  }
  /** Écran quitté : tout est écrit avant de rendre la main au téléphone. */
  void flushNow() {
    flush();
    try { io.submit(() -> { }).get(2, TimeUnit.SECONDS); } catch (Exception e) { Log.w("IustaCausa", "écriture encore en cours"); }
  }
  void remove(String id) {
    pending.remove(id);
    drafts = new ArrayList<>(drafts);
    drafts.removeIf((d) -> d.id().equals(id));
    stack.removeIf((p) -> id.equals(p.caseId));
    if (stack.isEmpty()) stack.add(Place.page("files"));
    io.execute(() -> { try { store.remove(id); } catch (RuntimeException e) { main.post(this::failed); } });
    signals();
  }

  /** Résultats déjà calculés : un dossier inchangé n'est pas recalculé. */
  private final Map<Draft, Listing.Row> rows = new IdentityHashMap<>();
  private String rowsDay = "";
  Listing.Row row(Draft d) {
    if (!rowsDay.equals(today())) { rows.clear(); rowsDay = today(); }
    if (rows.size() > 400) rows.clear();
    Listing.Row r = rows.get(d);
    if (r == null) rows.put(d, r = Listing.row(data, d, workspace.properties(), today()));
    return r;
  }
  List<Listing.Row> rows() { List<Listing.Row> out = new ArrayList<>(); for (Draft d : drafts) out.add(row(d)); return out; }

  // ── Registre des erreurs et suggestions ──
  private void signals() { main.removeCallbacks(sync); main.postDelayed(sync, SIGNAL_DELAY); }
  private void syncSignals() { if (!ready) return; List<Draft> now = drafts; io.execute(() -> { List<Feedback.Signal> s = Feedback.signals(data, now, today()); note((n) -> Feedback.sync(n, s, today(), version)); }); }
  void note(java.util.function.UnaryOperator<List<Object>> change) {
    try { List<Object> n = store.notes(change); main.post(() -> notes = n); }
    catch (RuntimeException e) { Log.e("IustaCausa", "registre non écrit", e); main.post(() -> { if (screen != null) screen.say(screen.ui.t("feedbackError"), null, null); }); }
  }
  /** Défaut d'un écran : noté sans aucune donnée du dossier. */
  void crash(Throwable e, String area) { Log.e("IustaCausa", "défaut", e); io.execute(() -> { try { List<Object> n = store.crash(e, area); main.post(() -> notes = n); } catch (RuntimeException x) { Log.e("IustaCausa", "défaut non noté", x); } }); }
}
