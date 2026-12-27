package tn.iustacausa.mobile;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.animation.DecelerateInterpolator;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Texts;
import tn.iustacausa.mobile.App.Place;

/** Fenêtre unique : barre du haut, écran, barre du bas. Écrans natifs, sans page web. */
public final class Main extends Activity {
  static final String[][] TABS = {{"overview", "tabOverview", "hintOverview"}, {"path", "tabPath", "hintPath"}, {"questions", "tabQuestions", "hintQuestions"}, {"procedure", "tabProcedure", "hintProcedure"},
    {"rules", "tabRules", "hintRules"}, {"estimate", "tabEstimate", "hintEstimate"}, {"chances", "tabChances", "hintChances"}, {"documents", "tabDocuments", "hintDocuments"}, {"court", "tabCourt", "hintCourt"}};
  /** Page, intitulé, icône. */
  static final String[][] PAGES = {{"home", "home", "home"}, {"files", "files", "files"}, {"calendar", "calendar", "calendar"}, {"library", "library", "library"}, {"feedback", "feedback", "feedback"}, {"settings", "copies", "settings"}, {"guide", "guide", "guide"}};
  App app;
  Ui ui;
  Files files;
  final List<Ui.Sheet> sheets = new ArrayList<>();
  private LinearLayout root, top, bottom;
  FrameLayout toast;
  private FrameLayout stage;
  private TextView state;
  /** Partie qui défile de l'écran affiché. */
  ScrollView page;
  /** Parties recalculées pendant la frappe, sans toucher au champ en cours. */
  private final List<Runnable> live = new ArrayList<>();
  private Supplier<String> shape;
  private String shapeNow;

  @Override protected void attachBaseContext(Context base) {
    // Les chiffres du calendrier tunisien sont latins dans les deux langues.
    Locale l = Locale.forLanguageTag(App.of(base).setting("lang", "ar").equals("fr") ? "fr-TN" : "ar-TN");
    Locale.setDefault(l);
    Configuration c = new Configuration(base.getResources().getConfiguration());
    c.setLocale(l);
    c.setLayoutDirection(l);
    super.attachBaseContext(base.createConfigurationContext(c));
  }
  private boolean dark() {
    String s = app.setting("theme", "");
    return s.isEmpty() ? (getApplicationContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES : s.equals("dark");
  }

  @Override protected void onCreate(Bundle saved) {
    app = App.of(this);
    boolean dark = dark();
    setTheme(dark ? R.style.Dark : R.style.Light);
    super.onCreate(null);
    app.screen = this;
    files = new Files(this);
    if (saved != null && app.stack.size() == 1 && saved.getString("page") != null) app.stack.add(new Place(saved.getString("page"), saved.getString("case"), saved.getString("tab"), saved.getString("item")));
    root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setBackgroundColor(0xff0d2440);
    if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
    else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    root.setOnApplyWindowInsetsListener((v, i) -> { insets(i); return i; });
    setContentView(root);
    if (app.ready || app.loadFailed) opened();
  }
  private void insets(WindowInsets i) {
    int l, t, r, b, keys;
    if (Build.VERSION.SDK_INT >= 30) {
      Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
      l = s.left; t = s.top; r = s.right; b = s.bottom;
      keys = i.getInsets(WindowInsets.Type.ime()).bottom;
    } else {
      l = i.getSystemWindowInsetLeft(); t = i.getSystemWindowInsetTop(); r = i.getSystemWindowInsetRight();
      int all = i.getSystemWindowInsetBottom();
      // Avant Android 11, la barre du système et le clavier arrivent dans la même mesure ; seul le clavier est haut.
      keys = all > 120 * getResources().getDisplayMetrics().density ? all : 0;
      b = keys > 0 ? 0 : all;
    }
    root.setPadding(l, t, r, Math.max(b, keys));
    // Pendant la saisie, le champ a besoin de la place de la barre du bas.
    if (bottom != null) bottom.setVisibility(keys > 0 ? View.GONE : View.VISIBLE);
  }

  /** Premier affichage, ou retour après une restauration. */
  void opened() {
    root.removeAllViews();
    if (app.loadFailed || app.data == null) {
      boolean fr = app.setting("lang", "ar").equals("fr");
      TextView x = new TextView(this);
      x.setText(fr ? "Impossible d'ouvrir les dossiers enregistrés. Rien n'a été effacé. Fermez l'application puis rouvrez-la." : "تعذر فتح الملفات المحفوظة. لم يُحذف شيء. أغلق التطبيق ثم أعد فتحه.");
      x.setTextColor(0xffffffff);
      x.setTextSize(18);
      x.setPadding(48, 96, 48, 48);
      root.addView(x);
      return;
    }
    ui = new Ui(this, app.data, app.setting("lang", "ar").equals("fr") ? "fr" : "ar", dark(), !app.setting("equivalents", "yes").equals("no"));
    // Dit clairement : après un changement de langue, Android 8 garde le sens de la langue précédente.
    root.setLayoutDirection(ui.ar ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
    root.setTextDirection(View.TEXT_DIRECTION_LOCALE);
    top = ui.row(0);
    top.setPadding(ui.px(4), 0, ui.px(4), 0);
    top.setMinimumHeight(ui.px(56));
    top.setShowDividers(LinearLayout.SHOW_DIVIDER_NONE);
    stage = new FrameLayout(this);
    stage.setBackgroundColor(ui.bg);
    FrameLayout middle = new FrameLayout(this);
    toast = new FrameLayout(this);
    toast.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    middle.addView(stage, new FrameLayout.LayoutParams(-1, -1));
    middle.addView(toast, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
    bottom = ui.row(0);
    bottom.setBackgroundColor(ui.surface);
    root.addView(top, new LinearLayout.LayoutParams(-1, -2));
    root.addView(middle, new LinearLayout.LayoutParams(-1, 0, 1));
    root.addView(bottom, new LinearLayout.LayoutParams(-1, -2));
    root.requestApplyInsets();
    show(0);
    if (app.unreadable > 0) { say(ui.t("unreadable") + " (" + app.unreadable + ")", null, null); app.unreadable = 0; }
  }

  // ── Déplacements ──
  Place place() { return app.stack.get(app.stack.size() - 1); }
  void go(Place p) {
    if (p.same(place())) { refresh(); return; }
    leave();
    app.stack.add(p);
    // Un parcours très long ne doit pas grossir sans fin.
    if (app.stack.size() > 60) app.stack.remove(1);
    show(1);
  }
  void go(String page) { go(Place.page(page)); }
  /** Barre du bas : chaque entrée ramène à son premier écran. */
  private void root(String page) {
    Place now = place();
    if (now.page.equals(page) && now.caseId == null) { if (this.page != null) this.page.smoothScrollTo(0, 0); return; }
    leave();
    app.stack.clear();
    app.stack.add(Place.page("home"));
    if (!page.equals("home")) app.stack.add(Place.page(page));
    app.quick = null;
    show(0);
  }
  boolean back() {
    if (app.stack.size() < 2) return false;
    leave();
    app.stack.remove(app.stack.size() - 1);
    show(-1);
    return true;
  }
  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() { if (!app.ready || !back()) super.onBackPressed(); }
  private void leave() { if (page != null) place().y = page.getScrollY(); hideKeys(); }
  /** Quitte un écran sans s'en souvenir. */
  void pop() { hideKeys(); page = null; app.stack.remove(app.stack.size() - 1); }
  void hideKeys() { View f = getCurrentFocus(); if (f != null) { ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(f.getWindowToken(), 0); f.clearFocus(); } }
  void open(String id) { Draft d = app.draft(id); go(new Place("files", id, d != null && !d.answers().isEmpty() ? "overview" : "questions", null)); }
  void tab(String id, String tab, String item) {
    Place now = place(), next = new Place("files", id, tab, item);
    // Changer d'onglet ne remplit pas le chemin de retour : « retour » quitte le dossier.
    if (item == null && now.item == null && id.equals(now.caseId)) { leave(); app.stack.remove(app.stack.size() - 1); app.stack.add(next); show(2); } else go(next);
  }
  void create(String stageAnswer) {
    Draft d = Draft.create(App.id(), app.store.now());
    d.need("props").put(Listing.STATUS, "new");
    if (stageAnswer != null) d.answers().put("stage", stageAnswer);
    app.put(d);
    go(new Place("files", d.id(), stageAnswer == null ? "questions" : "path", null));
  }

  // ── Affichage ──
  /** `way` : 1 avance, -1 recule, 2 change d'onglet, 0 sans mouvement. */
  private void show(int way) {
    live.clear();
    shape = null;
    Place p = place();
    if (p.caseId != null && app.draft(p.caseId) == null) { app.stack.remove(app.stack.size() - 1); if (app.stack.isEmpty()) app.stack.add(Place.page("home")); show(way); return; }
    page = null;
    View next = built(p);
    stage.removeAllViews();
    stage.addView(next, new FrameLayout.LayoutParams(-1, -1));
    if (page != null) restore(page, p.y);
    bars(p);
    shapeNow = shape == null ? null : shape.get();
    if (way == 0) return;
    if (way != 2) next.setTranslationX(ui.px(28) * way * (ui.ar ? -1 : 1));
    next.setAlpha(0);
    next.animate().alpha(1).translationX(0).setDuration(190).setInterpolator(new DecelerateInterpolator(2)).start();
    if (Build.VERSION.SDK_INT >= 28) next.setAccessibilityPaneTitle(titleOf(p));
  }
  /** Reconstruit l'écran au même endroit, avec le même champ actif. */
  void refresh() {
    if (stage == null || !app.ready || isDestroyed()) return;
    View f = getCurrentFocus();
    Object key = f instanceof EditText && stage.findFocus() == f ? f.getTag() : null;
    int at = key == null ? 0 : ((EditText) f).getSelectionStart();
    if (page != null) place().y = page.getScrollY();
    show(0);
    if (key != null && stage.findViewWithTag(key) instanceof EditText e) { e.requestFocus(); e.setSelection(Math.min(Math.max(at, 0), e.length())); }
    for (Ui.Sheet s : new ArrayList<>(sheets)) s.refill();
  }
  /** Garde l'endroit lu : la position n'existe qu'une fois l'écran mesuré. */
  void restore(ScrollView s, int y) {
    if (y <= 0) return;
    s.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
      @Override public boolean onPreDraw() { s.getViewTreeObserver().removeOnPreDrawListener(this); s.scrollTo(0, y); return true; }
    });
  }
  /** Partie d'écran recalculée pendant la frappe. */
  View live(Supplier<View> make) {
    FrameLayout box = new FrameLayout(this);
    Runnable fill = () -> { View v = make.get(); box.removeAllViews(); if (v != null) box.addView(v, new FrameLayout.LayoutParams(-1, -2)); };
    fill.run();
    live.add(fill);
    return box;
  }
  /** Ce qui, en changeant, impose de reconstruire l'écran : par exemple les questions visibles. */
  void shape(Supplier<String> s) { shape = s; }
  private final Runnable settle = () -> {
    if (shape != null && !shape.get().equals(shapeNow)) { refresh(); return; }
    guard(() -> { for (Runnable r : new ArrayList<>(live)) r.run(); });
  };
  void typed() { app.main.removeCallbacks(settle); app.main.postDelayed(settle, 350); }

  private View built(Place p) {
    try {
      Draft d = p.caseId == null ? null : app.draft(p.caseId);
      return d != null ? new CaseScreen(this, d, p).build() : switch (p.page) {
        case "files" -> new FilesScreen(this).build();
        case "calendar" -> new Pages(this).calendar();
        case "library" -> new Pages(this).library();
        case "feedback" -> new Pages(this).feedback();
        case "settings" -> new Pages(this).settings();
        case "guide" -> new Pages(this).guide();
        case "menu" -> new Pages(this).menu();
        default -> new Pages(this).home();
      };
    } catch (RuntimeException e) {
      app.crash(e, p.area());
      return page(ui.empty("bug", ui.t("crashTitle"), ui.t("crashText"), ui.actions(ui.button(ui.t("retry"), null, Ui.PRIMARY, this::refresh), ui.button(ui.t("home"), "home", Ui.OUTLINE, () -> root("home")))));
    }
  }
  /** Un défaut n'emporte pas l'application : il est noté et le reste continue. */
  void guard(Runnable r) {
    try { r.run(); } catch (RuntimeException e) {
      app.crash(e, place().area());
      say(ui.t("crashNoted"), ui.t("details"), () -> go("feedback"));
    }
  }
  /** Écran qui défile, avec ses marges. */
  ScrollView page(View... views) {
    LinearLayout x = ui.col(16, views);
    x.setPadding(ui.px(16), ui.px(16), ui.px(16), ui.px(32));
    ScrollView s = new ScrollView(this);
    s.setClipToPadding(false);
    s.addView(x);
    page = s;
    return s;
  }

  // ── Barres ──
  private String titleOf(Place p) {
    if (p.caseId != null) { Draft d = app.draft(p.caseId); return Texts.empty(d.title()) ? ui.t("untitled") : d.title(); }
    if (p.page.equals("menu")) return ui.t("openMenu");
    for (String[] x : PAGES) if (x[0].equals(p.page)) return ui.t(x[1]);
    return ui.t("appName");
  }
  private void bars(Place p) {
    top.removeAllViews();
    boolean home = p.page.equals("home") && p.caseId == null;
    if (home) {
      ImageView logo = ui.icon("brand", 26, 0xffe8b45c);
      LinearLayout.LayoutParams m = new LinearLayout.LayoutParams(ui.px(26), ui.px(26));
      m.setMargins(ui.px(14), 0, ui.px(14), 0);
      logo.setLayoutParams(m);
      top.addView(logo);
    } else top.addView(ui.square("prev", ui.t("goBack"), ui.sideInk, this::back));
    TextView title = ui.text(home ? ui.t("appName") : titleOf(p), 18.5f, true, ui.sideInk);
    title.setSingleLine(true);
    title.setEllipsize(android.text.TextUtils.TruncateAt.END);
    if (p.caseId != null) ui.own(title);
    state = ui.text("", 12.5f, false, ui.sideInk2);
    top.addView(ui.grow(ui.col(0, title, state)));
    top.addView(ui.square("search", ui.t("find"), ui.sideInk, () -> new Finder(this).open()));
    top.addView(ui.square("feedback", ui.t("suggest"), ui.sideInk, () -> new Pages(this).suggest()));
    if (p.caseId != null) top.addView(ui.square("more", ui.t("moreActions"), ui.sideInk, () -> new CaseScreen(this, app.draft(p.caseId), p).more()));
    saveState();

    bottom.removeAllViews();
    int waiting = 0;
    for (Object o : app.notes) { var n = Json.map(o); if ("new".equals(n.get("status")) && ("error".equals(n.get("kind")) || "high".equals(n.get("priority")))) waiting++; }
    boolean files = p.caseId != null || p.page.equals("files"), other = !files && !home && !p.page.equals("calendar");
    place("home", "homeShort", "home", home, false);
    place("files", "files", "files", files, false);
    ImageView plus = ui.square("plus", ui.t("newFile"), ui.onAccent, this::newFile);
    plus.setBackground(ui.touch(ui.accent, 0, 17));
    LinearLayout.LayoutParams m = new LinearLayout.LayoutParams(ui.px(56), ui.px(50));
    m.setMargins(ui.px(4), ui.px(6), ui.px(4), ui.px(6));
    bottom.addView(plus, m);
    place("calendar", "calendar", "calendar", p.page.equals("calendar"), false);
    place("menu", "openMenu", "menu", other, waiting > 0);
  }
  private void place(String page, String key, String icon, boolean on, boolean dot) {
    int color = on ? ui.accent : ui.ink2;
    ImageView i = ui.icon(icon, 23, color);
    FrameLayout f = new FrameLayout(this);
    f.setBackground(ui.box(on ? ui.soft : 0, 0, 15));
    f.addView(i, new FrameLayout.LayoutParams(ui.px(23), ui.px(23), Gravity.CENTER));
    if (dot) { View d = new View(this); d.setBackground(ui.box(ui.bad, 0, 4)); FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(ui.px(8), ui.px(8), Gravity.TOP | Gravity.END); at.setMargins(0, ui.px(4), ui.px(14), 0); f.addView(d, at); }
    TextView t = ui.text(ui.t(key), 12 * Math.min(1, 1.25f / getResources().getConfiguration().fontScale), on, color);
    t.setSingleLine(true);
    LinearLayout x = ui.col(1);
    x.setGravity(Gravity.CENTER);
    x.addView(f, new LinearLayout.LayoutParams(ui.px(56), ui.px(30)));
    x.addView(t, new LinearLayout.LayoutParams(-2, -2));
    x.setPadding(0, ui.px(6), 0, ui.px(6));
    x.setMinimumHeight(ui.px(60));
    x.setBackground(ui.touch(0, 0, 14));
    x.setSelected(on);
    x.setOnClickListener((v) -> { Ui.play(i.getDrawable()); root(page); });
    ui.role(x);
    bottom.addView(x, new LinearLayout.LayoutParams(0, -2, 1));
  }
  void saveState() {
    if (state == null || ui == null) return;
    Place p = place();
    String s = app.saveFailed ? ui.t("saveError") : p.caseId != null ? (app.saving ? ui.t("saving") : ui.t("saved")) : p.page.equals("home") ? ui.t("appTagline") : "";
    state.setText(s);
    state.setVisibility(s.isEmpty() ? View.GONE : View.VISIBLE);
    state.setTextColor(app.saveFailed ? 0xfff29b8a : ui.sideInk2);
    if (app.saveFailed) say(ui.t("saveError"), ui.t("retry"), app::flush);
  }
  /** Bouton « + » : pas à pas, audit ou dossier vide. */
  void newFile() {
    ui.sheet(ui.t("newFile"), (body, sheet) -> Ui.add(body,
      ui.choice("path", ui.t("startPath"), ui.t("startPathNote"), () -> { sheet.close(); create("before"); }),
      ui.choice("audit", ui.t("startAudit"), ui.t("startAuditNote"), () -> { sheet.close(); create("after"); }),
      ui.choice("files", ui.t("newBlank"), null, () -> { sheet.close(); create(null); })));
  }

  // ── Message bref ──
  private final Runnable hush = () -> { if (toast != null) toast.removeAllViews(); };
  void say(String message, String action, Runnable run) {
    if (toast == null) return;
    app.main.removeCallbacks(hush);
    toast.removeAllViews();
    LinearLayout x = ui.row(8, ui.grow(ui.text(message, 15, false, 0xffffffff)));
    if (action != null) { TextView b = ui.link(action, () -> { hush.run(); guard(run); }); b.setTextColor(0xff9cc6f7); b.setPadding(ui.px(10), 0, ui.px(10), 0); x.addView(b); }
    x.setPadding(ui.px(16), ui.px(8), ui.px(8), ui.px(8));
    x.setMinimumHeight(ui.px(52));
    x.setBackground(ui.box(0xff0d2440, ui.dark ? 0xff2c3a4a : 0, 14));
    x.setElevation(ui.px(8));
    FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(-1, -2);
    at.setMargins(ui.px(12), ui.px(12), ui.px(12), ui.px(12));
    toast.addView(x, at);
    x.setTranslationY(ui.px(60));
    x.setAlpha(0);
    x.animate().translationY(0).alpha(1).setDuration(200).setInterpolator(new DecelerateInterpolator(2)).start();
    app.main.postDelayed(hush, action == null ? 4000 : 10_000);
  }
  /** Suppression annulable : `restore` s'applique à la version actuelle du dossier. */
  void undo(String message, String caseId, App.Change restore) { say(message, ui.t("undoRemove"), () -> { app.edit(caseId, restore); refresh(); }); }

  // ── Cycle de vie ──
  void restart() { leave(); new ArrayList<>(sheets).forEach(Ui.Sheet::close); app.flush(); recreate(); }
  @Override protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    Place p = place();
    out.putString("page", p.page); out.putString("case", p.caseId); out.putString("tab", p.tab); out.putString("item", p.item);
  }
  @Override protected void onStop() { super.onStop(); if (app.ready) app.flushNow(); }
  @Override protected void onStart() { super.onStart(); if (ui != null && app.ready) { refresh(); app.io.execute(() -> { try { app.store.daily(); } catch (RuntimeException e) { app.crash(e, "settings"); } }); } }
  @Override protected void onDestroy() {
    if (app.screen == this) app.screen = null;
    new ArrayList<>(sheets).forEach(Ui.Sheet::close);
    app.main.removeCallbacks(hush);
    app.main.removeCallbacks(settle);
    super.onDestroy();
  }
  @Override protected void onActivityResult(int request, int result, Intent data) { files.result(request, result == RESULT_OK ? data : null); }
}
