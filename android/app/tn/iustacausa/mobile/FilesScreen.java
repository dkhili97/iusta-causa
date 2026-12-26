package tn.iustacausa.mobile;

import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.BiFunction;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Listing.Column;
import tn.iustacausa.core.Listing.Filter;
import tn.iustacausa.core.Listing.Sort;
import tn.iustacausa.core.Texts;

/** Base des dossiers : recherche, vues, filtres, tris, tableau de suivi et propriétés libres. */
final class FilesScreen {
  private static final String[][] TYPE = {{"text", "typeText"}, {"number", "typeNumber"}, {"date", "typeDate"}, {"select", "typeSelect"}, {"multi", "typeMulti"}, {"check", "typeCheck"}};
  private final Main a;
  private final App app;
  private final Ui ui;
  FilesScreen(Main a) { this.a = a; app = a.app; ui = a.ui; }

  private List<Column> columns() { return Listing.columns(ui.data, app.workspace); }
  private Listing.View view() { for (Listing.View v : app.workspace.views()) if (v.id().equals(app.viewId)) return v; return app.workspace.views().get(0); }
  private void save(Listing.View v) { app.workspace(Listing.view(app.workspace, v.id(), v)); a.refresh(); }
  private static Listing.View with(Listing.View v, List<Filter> f, List<Sort> s, List<String> c) { return new Listing.View(v.id(), v.name(), v.kind(), v.match(), f, s, c, v.group()); }
  private static Listing.View named(Listing.View v, Listing.Name name, String kind, String match, String group) { return new Listing.View(v.id(), name, kind, match, v.filters(), v.sorts(), v.columns(), group); }
  private static Listing.Name name(String s) { return new Listing.Name(Texts.trim(s), null); }
  private static String fresh(String prefix) { return prefix + "_" + App.id().substring(0, 8); }
  private static <T> List<T> changed(List<T> list, int at, T x) { List<T> out = new ArrayList<>(list); if (x == null) out.remove(at); else if (at == out.size()) out.add(x); else out.set(at, x); return out; }

  private List<Listing.Row> found() {
    Listing.View v = view();
    List<Column> columns = columns();
    List<Listing.Row> rows = app.rows();
    if (app.quick != null) rows = Listing.apply(rows, new Listing.View("quick", v.name(), v.kind(), "all", List.of(app.quick), v.sorts(), v.columns(), v.group()), columns, app.today(), "", ui.lang);
    return Listing.apply(rows, v, columns, app.today(), app.search, ui.lang);
  }

  View build() {
    Listing.View v = view();
    LinearLayout head = ui.col(10), all = ui.col(0);
    head.setPadding(ui.px(16), ui.px(12), ui.px(16), ui.px(8));
    if (app.drafts.isEmpty()) return a.page(ui.muted(ui.t("hintFiles")), ui.empty("files", ui.t("noFiles"), ui.t("emptyHome"), ui.actions(ui.button(ui.t("newFile"), "plus", Ui.PRIMARY, a::newFile), ui.button(ui.t("samples"), null, Ui.OUTLINE, () -> new Pages(a).samples()))));

    FrameLayout list = new FrameLayout(a);
    TextView count = ui.small("");
    Runnable fill = () -> {
      List<Listing.Row> rows = found();
      count.setText(ui.t("count") + ui.colon() + Ui.part(rows.size(), app.drafts.size()));
      list.removeAllViews();
      list.addView(rows.isEmpty() ? a.page(ui.empty("search", ui.t("noMatch"), null, ui.button(ui.t("clear"), null, Ui.OUTLINE, () -> { app.search = ""; app.quick = null; save(with(view(), List.of(), view().sorts(), view().columns())); })))
        : view().kind().equals("board") ? board(rows) : table(rows), new FrameLayout.LayoutParams(-1, -1));
    };
    EditText search = ui.input("search", app.search, ui.t("search"), Ui.TEXT, 100, (s) -> { app.search = s; fill.run(); });
    search.setCompoundDrawablesRelative(ui.drawable("search", 20, ui.ink2), null, null, null);
    search.setCompoundDrawablePadding(ui.px(8));
    search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);

    LinearLayout views = ui.row(8);
    for (Listing.View x : app.workspace.views()) views.addView(ui.pill(x.name().in(ui.lang), x.kind(), x.id().equals(v.id()), () -> { app.viewId = x.id(); a.refresh(); }));
    views.addView(ui.square("plus", ui.t("viewNew"), ui.ink2, () -> {
      Listing.View x = new Listing.View(fresh("v"), name(ui.t("viewNew")), v.kind(), v.match(), List.of(), List.of(), v.columns(), v.group());
      app.viewId = x.id();
      save(x);
    }));
    LinearLayout tools = ui.row(8);
    if (app.quick != null) {
      Column c = Listing.find(columns(), app.quick.prop());
      Listing.Option o = Listing.option(c, app.quick.value());
      tools.addView(ui.pill(c.name().in(ui.lang) + ui.colon() + (o == null ? ui.t("noValue") : o.label().in(ui.lang)), "close", true, () -> { app.quick = null; a.refresh(); }));
    }
    Ui.add(tools, ui.pill(ui.t("filter") + (v.filters().isEmpty() ? "" : " " + v.filters().size()), "filter", !v.filters().isEmpty(), this::filters), ui.pill(ui.t("sort") + (v.sorts().isEmpty() ? "" : " " + v.sorts().size()), "sort", !v.sorts().isEmpty(), this::sorts),
      ui.pill(ui.t("properties"), "properties", false, this::properties), ui.pill(ui.t("viewSettings"), "settings", false, this::settings));
    for (int i = 0; i < tools.getChildCount(); i++) tools.getChildAt(i).setLayoutParams(new LinearLayout.LayoutParams(-2, -2));
    Ui.add(head, search, ui.strip(views), ui.strip(tools), count);
    all.addView(head);
    all.addView(list, new LinearLayout.LayoutParams(-1, 0, 1));
    fill.run();
    return all;
  }

  // ── Liste ──
  /** Position lue, par vue. */
  private static int first, offset;
  private View table(List<Listing.Row> rows) {
    ListView list = new ListView(a);
    list.setDivider(null);
    list.setClipToPadding(false);
    list.setPadding(ui.px(16), ui.px(4), ui.px(16), ui.px(24));
    list.setSelector(android.R.color.transparent);
    list.setAdapter(new BaseAdapter() {
      @Override public int getCount() { return rows.size(); }
      @Override public Object getItem(int i) { return rows.get(i); }
      @Override public long getItemId(int i) { return i; }
      @Override public View getView(int i, View old, ViewGroup parent) {
        FrameLayout x = new FrameLayout(a);
        x.setPadding(0, 0, 0, ui.px(10));
        x.addView(card(rows.get(i), null));
        return x;
      }
    });
    list.setSelectionFromTop(Math.min(first, rows.size() - 1), offset);
    list.setOnScrollListener(new AbsListView.OnScrollListener() {
      @Override public void onScrollStateChanged(AbsListView v, int s) {}
      @Override public void onScroll(AbsListView v, int at, int seen, int total) { if (v.getChildCount() > 0) { first = at; offset = v.getChildAt(0).getTop() - v.getPaddingTop(); } }
    });
    return list;
  }
  private View card(Listing.Row r, Column group) {
    Draft d = r.draft();
    List<Column> columns = columns();
    Fields fields = new Fields(a);
    TextView title = ui.own(ui.h3(Texts.empty(d.title()) ? ui.t("untitled") : d.title()));
    LinearLayout x = ui.card(ui.row(0, ui.grow(title), ui.square("properties", ui.t("properties") + ", " + title.getText(), ui.ink2, () -> values(d.id()))));
    ((LinearLayout) x.getChildAt(0)).setShowDividers(LinearLayout.SHOW_DIVIDER_NONE);
    for (String id : view().columns()) {
      Column c = Listing.find(columns, id);
      Object cell = r.cells().get(id);
      if (c == null || id.equals("title") || group != null && id.equals(group.id()) || cell == null || Boolean.FALSE.equals(cell)) continue;
      TextView name = ui.small(c.name().in(ui.lang));
      View value = fields.cell(c, cell);
      if (value instanceof TextView t) t.setTextSize(14.5f);
      x.addView(ui.row(10, ui.grow(name), value));
    }
    x.setPadding(ui.px(16), ui.px(4), ui.px(16), ui.px(12));
    x.setBackground(ui.touch(ui.surface, ui.line, 16));
    x.setOnClickListener((v) -> a.open(d.id()));
    x.setOnLongClickListener((v) -> { values(d.id()); return true; });
    return x;
  }
  /** Propriétés d'un dossier, modifiables sans l'ouvrir. */
  void values(String id) {
    Draft now = app.draft(id);
    ui.sheet(Texts.empty(now.title()) ? ui.t("untitled") : now.title(), (body, sheet) -> {
      Draft d = app.draft(id);
      if (d == null) { sheet.close(); return; }
      Ui.add(body, own(d, "s-"), ui.button(ui.t("openModule"), "files", Ui.PRIMARY, () -> { sheet.close(); a.open(id); }));
      sheet.dialog.setOnCancelListener((x) -> a.refresh());
    });
  }
  /** Champs des propriétés de l'utilisateur, dans la liste comme dans le dossier. */
  LinearLayout own(Draft d, String prefix) {
    LinearLayout box = ui.col(12);
    for (Column c : app.workspace.properties()) box.addView(new Fields(a).property(c, Listing.cell(c, d.part("props").get(c.id())), prefix + c.id(), (x, rebuild) -> {
      app.edit(d.id(), (y) -> { if (x == null) y.need("props").remove(c.id()); else y.need("props").put(c.id(), x); });
      if (rebuild) a.refresh(); else a.typed();
    }));
    return box;
  }

  // ── Tableau de suivi : une colonne par statut, à faire glisser de côté ──
  private View board(List<Listing.Row> rows) {
    Column group = Listing.find(columns(), view().group());
    if (group == null || !group.type().equals("select")) group = Listing.find(columns(), "stage");
    Column by = group;
    LinearLayout line = ui.row(12);
    line.setGravity(Gravity.TOP);
    line.setPadding(ui.px(16), ui.px(4), ui.px(16), ui.px(8));
    int width = Math.min(ui.px(320), Math.round(a.getResources().getDisplayMetrics().widthPixels * 0.82f));
    for (Listing.Group g : Listing.groups(rows, by)) {
      if (g.option() == null && g.rows().isEmpty()) continue;
      String label = g.option() == null ? ui.t("noValue") : g.option().label().in(ui.lang), at = g.option() == null ? "" : g.option().id();
      int hue = ui.hue(g.option() == null ? "none" : g.option().color());
      View dot = new View(a);
      dot.setBackground(ui.box(hue, 0, 5));
      dot.setLayoutParams(new LinearLayout.LayoutParams(ui.px(10), ui.px(10)));
      LinearLayout cards = ui.col(10);
      for (Listing.Row r : g.rows()) {
        LinearLayout x = (LinearLayout) card(r, by);
        if (!by.computed()) x.addView(ui.button(ui.t("moveTo"), "forward", Ui.PLAIN, () -> ui.choose(ui.t("moveTo"), new Fields(a).options(by, true), at, (to) -> {
          app.edit(r.draft().id(), (d) -> { if (to.isEmpty()) d.need("props").remove(by.id()); else d.need("props").put(by.id(), to); });
          a.refresh();
        })));
        cards.addView(x);
      }
      ScrollView down = new ScrollView(a);
      down.addView(cards);
      LinearLayout column = ui.col(8, ui.row(8, dot, ui.grow(ui.h3(label)), ui.small(String.valueOf(g.rows().size()))));
      column.addView(down, new LinearLayout.LayoutParams(-1, 0, 1));
      column.setPadding(ui.px(10), ui.px(12), ui.px(10), ui.px(4));
      column.setBackground(ui.box(Ui.blend(hue, ui.bg, 0.10f), 0, 18));
      line.addView(column, new LinearLayout.LayoutParams(width, -1));
    }
    HorizontalScrollView side = ui.strip(line);
    side.setFillViewport(true);
    return side;
  }

  // ── Filtres et tris ──
  private List<Ui.Choice> names(List<Column> columns) { List<Ui.Choice> out = new ArrayList<>(); for (Column c : columns) out.add(new Ui.Choice(c.id(), c.name().in(ui.lang))); return out; }
  private static String op(String x) { return "op" + Character.toUpperCase(x.charAt(0)) + x.substring(1); }
  private static String initial(Column c) { return c.type().equals("check") ? "yes" : c.options() == null || c.options().isEmpty() ? "" : c.options().get(0).id(); }
  private void filters() {
    ui.sheet(ui.t("filter"), (body, sheet) -> {
      Listing.View v = view();
      List<Column> columns = columns();
      BiFunction<Integer, Filter, Runnable> change = (i, f) -> () -> save(with(view(), changed(view().filters(), i, f), view().sorts(), view().columns()));
      if (v.filters().size() > 1) body.addView(ui.field(ui.t("filterMatch"), ui.segmented(Ui.list(new Ui.Choice("all", ui.t("matchAll")), new Ui.Choice("any", ui.t("matchAny"))), v.match(), (x) -> save(named(v, v.name(), v.kind(), x, v.group())))));
      for (int i = 0; i < v.filters().size(); i++) {
        Filter f = v.filters().get(i);
        Column c = Listing.find(columns, f.prop());
        if (c == null) continue;
        int at = i;
        List<Ui.Choice> ops = new ArrayList<>();
        for (String o : Listing.OPS.get(c.type())) ops.add(new Ui.Choice(o, ui.t(op(o))));
        View value = null;
        if (!f.op().equals("empty") && !f.op().equals("filled")) {
          if (c.type().equals("check")) value = ui.segmented(Ui.list(new Ui.Choice("yes", ui.t("yes")), new Ui.Choice("no", ui.t("no"))), f.value(), (x) -> change.apply(at, new Filter(f.prop(), f.op(), x)).run());
          else if (c.options() != null) value = ui.select(ui.t("filterValue"), new Fields(a).options(c, false), f.value(), (x) -> change.apply(at, new Filter(f.prop(), f.op(), x)).run());
          else if (c.type().equals("date") && !f.op().equals("within")) value = ui.day(ui.t("filterValue"), f.value(), (x) -> change.apply(at, new Filter(f.prop(), f.op(), x == null ? "" : x)).run());
          else value = ui.input("filter-" + i, f.value(), ui.t("filterValue"), c.type().equals("text") ? Ui.TEXT : Ui.NUMBER, 100, (x) -> {
            // Enregistré sans reconstruire la feuille : le champ garde le clavier.
            Listing.View w = view();
            app.workspace(Listing.view(app.workspace, w.id(), with(w, changed(w.filters(), at, new Filter(f.prop(), f.op(), c.type().equals("text") ? x : Texts.number(x).replace(',', '.'))), w.sorts(), w.columns())));
          });
        }
        LinearLayout box = ui.col(8, ui.select(ui.t("filterProp"), names(columns), f.prop(), (x) -> { Column n = Listing.find(columns, x); change.apply(at, new Filter(x, Listing.OPS.get(n.type()).get(0), initial(n))).run(); }),
          ui.select(ui.t("filterOp"), ops, f.op(), (x) -> change.apply(at, new Filter(f.prop(), x, c.type().equals("date") ? "" : f.value())).run()), value, ui.button(ui.t("filterRemove"), "close", Ui.PLAIN, change.apply(at, null)));
        box.setBackground(ui.box(ui.bg, ui.line, 14));
        box.setPadding(ui.px(12), ui.px(12), ui.px(12), ui.px(4));
        body.addView(box);
      }
      body.addView(ui.button(ui.t("filterAdd"), "plus", v.filters().isEmpty() ? Ui.PRIMARY : Ui.OUTLINE, change.apply(v.filters().size(), new Filter("title", "contains", ""))));
      sheet.dialog.setOnDismissListener((d) -> { a.sheets.remove(sheet); a.refresh(); });
    });
  }
  private void sorts() {
    ui.sheet(ui.t("sort"), (body, sheet) -> {
      Listing.View v = view();
      List<Column> columns = columns(), free = new ArrayList<>(columns);
      free.removeIf((c) -> { for (Sort s : v.sorts()) if (s.prop().equals(c.id())) return true; return false; });
      for (int i = 0; i < v.sorts().size(); i++) {
        Sort s = v.sorts().get(i);
        int at = i;
        List<Column> own = new ArrayList<>(free);
        Column now = Listing.find(columns, s.prop());
        if (now != null) own.add(0, now);
        LinearLayout box = ui.col(8, ui.select(ui.t("filterProp"), names(own), s.prop(), (x) -> save(with(view(), view().filters(), changed(view().sorts(), at, new Sort(x, s.desc())), view().columns()))),
          ui.segmented(Ui.list(new Ui.Choice("asc", ui.t("sortUp")), new Ui.Choice("desc", ui.t("sortDown"))), s.desc() ? "desc" : "asc", (x) -> save(with(view(), view().filters(), changed(view().sorts(), at, new Sort(s.prop(), x.equals("desc"))), view().columns()))),
          ui.button(ui.t("sortRemove"), "close", Ui.PLAIN, () -> save(with(view(), view().filters(), changed(view().sorts(), at, null), view().columns()))));
        box.setBackground(ui.box(ui.bg, ui.line, 14));
        box.setPadding(ui.px(12), ui.px(12), ui.px(12), ui.px(4));
        body.addView(box);
      }
      if (!free.isEmpty()) body.addView(ui.button(ui.t("sortAdd"), "plus", v.sorts().isEmpty() ? Ui.PRIMARY : Ui.OUTLINE, () -> save(with(view(), view().filters(), changed(view().sorts(), view().sorts().size(), new Sort(free.get(0).id(), false)), view().columns()))));
    });
  }
  private void settings() {
    ui.sheet(ui.t("viewSettings"), (body, sheet) -> {
      Listing.View v = view();
      Ui.add(body, ui.field(ui.t("viewName"), ui.input("view-name", v.name().in(ui.lang), "", Ui.TEXT, 60, (x) -> { if (!Texts.trim(x).isEmpty()) { Listing.View w = view(); app.workspace(Listing.view(app.workspace, w.id(), named(w, name(x), w.kind(), w.match(), w.group()))); } })),
        ui.field(ui.t("viewKind"), ui.segmented(Ui.list(new Ui.Choice("table", ui.t("viewList")), new Ui.Choice("board", ui.t("viewBoard"))), v.kind(), (x) -> save(named(view(), view().name(), x, view().match(), view().group())))));
      if (v.kind().equals("board")) {
        List<Column> groups = new ArrayList<>(columns());
        groups.removeIf((c) -> !c.type().equals("select"));
        body.addView(ui.field(ui.t("viewGroup"), ui.select(ui.t("viewGroup"), names(groups), v.group(), (x) -> save(named(view(), view().name(), view().kind(), view().match(), x)))));
      }
      if (app.workspace.views().size() > 1) body.addView(ui.button(ui.t("viewRemove"), "remove", Ui.PLAIN, () -> {
        sheet.close();
        app.workspace(Listing.view(app.workspace, v.id(), null));
        app.viewId = app.workspace.views().get(0).id();
        a.refresh();
        a.say(ui.t("viewRemoved"), ui.t("undoRemove"), () -> { app.viewId = v.id(); save(v); });
      }));
      sheet.dialog.setOnDismissListener((d) -> { a.sheets.remove(sheet); a.refresh(); });
    });
  }

  // ── Propriétés ──
  private String type(String id) { for (String[] x : TYPE) if (x[0].equals(id)) return ui.t(x[1]); return id; }
  private void property(Column next, String id) { app.workspace(Listing.property(app.workspace, id, next, view().id())); a.refresh(); }
  private void properties() {
    String[] form = {"", "text"};
    ui.sheet(ui.t("properties"), (body, sheet) -> {
      Listing.View v = view();
      List<Ui.Choice> types = new ArrayList<>();
      for (String[] x : TYPE) types.add(new Ui.Choice(x[0], ui.t(x[1])));
      LinearLayout add = ui.col(8, ui.h3(ui.t("propertyNew")), ui.input("new-property", form[0], ui.t("propertyName"), Ui.TEXT, 60, (x) -> form[0] = x), ui.select(ui.t("propertyType"), types, form[1], (x) -> { form[1] = x; sheet.refill(); }),
        ui.button(ui.t("propertyAdd"), "plus", Ui.PRIMARY, () -> {
          if (Texts.trim(form[0]).isEmpty()) return;
          boolean list = form[1].equals("select") || form[1].equals("multi");
          Column c = new Column(fresh("p"), name(form[0]), form[1], list ? List.of(new Listing.Option(fresh("o"), name(ui.t("optionNew")), "blue")) : null, false, false);
          form[0] = "";
          property(c, c.id());
        }));
      add.setBackground(ui.box(ui.bg, ui.line, 14));
      add.setPadding(ui.px(12), ui.px(12), ui.px(12), ui.px(12));
      Ui.add(body, ui.small(ui.t("propertiesNote")), add);
      List<Column> all = columns(), ordered = new ArrayList<>();
      for (String id : v.columns()) { Column c = Listing.find(all, id); if (c != null) ordered.add(c); }
      for (Column c : all) if (!v.columns().contains(c.id())) ordered.add(c);
      for (Column c : ordered) {
        int at = v.columns().indexOf(c.id());
        String name = c.name().in(ui.lang);
        View box = ui.check(name, at >= 0, (on) -> { List<String> next = new ArrayList<>(view().columns()); if (on) next.add(c.id()); else next.remove(c.id()); save(with(view(), view().filters(), view().sorts(), next)); });
        box.setEnabled(!c.id().equals("title"));
        LinearLayout line = ui.row(0, ui.grow(ui.col(0, box, ui.small(c.computed() ? ui.t("computed") : type(c.type())))));
        if (at > 1) line.addView(ui.square("up", ui.t("moveUp") + " " + name, ui.ink2, () -> move(at, -1)));
        if (at > 0 && at < v.columns().size() - 1) line.addView(ui.square("down", ui.t("moveDown") + " " + name, ui.ink2, () -> move(at, 1)));
        if (!c.computed()) line.addView(ui.square("settings", ui.t("propertyEdit") + " " + name, ui.accent, () -> editor(c.id())));
        Ui.add(body, line, ui.rule());
      }
    });
  }
  private void move(int at, int by) { List<String> next = new ArrayList<>(view().columns()); Collections.swap(next, at, at + by); save(with(view(), view().filters(), view().sorts(), next)); }
  private void editor(String id) {
    ui.sheet(ui.t("propertyEdit"), (body, sheet) -> {
      Column c = Listing.find(app.workspace.properties(), id);
      if (c == null) { sheet.close(); return; }
      body.addView(ui.field(ui.t("propertyName"), ui.input("property-name", c.name().in(ui.lang), "", Ui.TEXT, 60, (x) -> { if (!Texts.trim(x).isEmpty()) { Column n = Listing.find(app.workspace.properties(), id); app.workspace(Listing.property(app.workspace, id, new Column(id, name(x), n.type(), n.options(), false, false), view().id())); } })));
      if (c.options() != null) {
        for (int i = 0; i < c.options().size(); i++) {
          Listing.Option o = c.options().get(i);
          int at = i;
          List<Ui.Choice> colors = new ArrayList<>();
          for (String x : Listing.COLORS) colors.add(new Ui.Choice(x, ui.t("color" + Character.toUpperCase(x.charAt(0)) + x.substring(1)), x));
          View label = ui.input("option-" + i, o.label().in(ui.lang), ui.t("optionLabel"), Ui.TEXT, 60, (x) -> { if (!Texts.trim(x).isEmpty()) { Column n = Listing.find(app.workspace.properties(), id); app.workspace(Listing.property(app.workspace, id, options(n, changed(n.options(), at, new Listing.Option(o.id(), name(x), n.options().get(at).color()))), view().id())); } });
          LinearLayout box = ui.col(6, ui.row(4, ui.grow(label), ui.square("close", ui.t("optionRemove"), ui.ink2, () -> { Column n = Listing.find(app.workspace.properties(), id); property(options(n, changed(n.options(), at, null)), id); })),
            ui.select(ui.t("optionColor"), colors, o.color(), (x) -> { Column n = Listing.find(app.workspace.properties(), id); property(options(n, changed(n.options(), at, new Listing.Option(o.id(), n.options().get(at).label(), x))), id); }));
          body.addView(box);
        }
        body.addView(ui.button(ui.t("optionAdd"), "plus", Ui.OUTLINE, () -> { Column n = Listing.find(app.workspace.properties(), id); property(options(n, changed(n.options(), n.options().size(), new Listing.Option(fresh("o"), name(ui.t("optionNew")), Listing.COLORS.get(n.options().size() % Listing.COLORS.size())))), id); }));
      }
      body.addView(ui.button(ui.t("propertyRemove"), "remove", Ui.PLAIN, () -> ui.confirm(ui.t("propertyRemove") + " « " + c.name().in(ui.lang) + " »", ui.t("propertyRemoveConfirm"), ui.t("propertyRemove"), () -> {
        sheet.close();
        for (Draft d : app.drafts) if (d.part("props").containsKey(id)) app.edit(d.id(), (x) -> x.need("props").remove(id));
        property(null, id);
      })));
      sheet.dialog.setOnDismissListener((d) -> { a.sheets.remove(sheet); a.refresh(); });
    });
  }
  private static Column options(Column c, List<Listing.Option> o) { return new Column(c.id(), c.name(), c.type(), o, false, false); }
}
