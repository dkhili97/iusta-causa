package tn.iustacausa.mobile;

import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Docs;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Report;
import tn.iustacausa.core.Rule;
import tn.iustacausa.core.Texts;

/** Modèles, mentions obligatoires, aperçu et export. Une date de création n'est jamais choisie. */
final class DocumentsTab {
  private static final Set<String> BEFORE = Set.of("questionnaire", "suspension", "summons", "rapporteur", "minutes", "opinion", "dismissal", "notice", "resumeCall");
  private final CaseScreen c;
  private final Main a;
  private final Ui ui;
  DocumentsTab(CaseScreen c) { this.c = c; a = c.a; ui = c.ui; }

  void build(List<View> out) {
    for (Map<String, Object> s : c.d.items("documents")) {
      Data.Template t = ui.data.template(Json.str(s, "template"));
      if (t != null && s.get("id").equals(c.place.item)) { editor(out, s, t); return; }
    }
    String key = c.id + "report", lang = c.app.goals.getOrDefault(key, ui.lang);
    out.add(exports("docReport", "docReportNote", ui.field(ui.t("docLang"), languages(lang, (x) -> { c.app.goals.put(key, x); a.refresh(); })), () -> Report.full(ui.data, c.now(), c.app.goals.getOrDefault(key, ui.lang), c.app.today())));
    LinearLayout saved = ui.card(ui.h2(ui.t("docSaved")));
    for (Map<String, Object> s : c.d.items("documents")) {
      Data.Template t = ui.data.template(Json.str(s, "template"));
      if (t != null) Ui.add(saved, ui.rule(), line("documents", ui.v(t.title()), ui.t("docCreated") + " " + Ui.date(Json.str(s, "createdAt")), () -> a.tab(c.id, "documents", Json.str(s, "id"))));
    }
    if (saved.getChildCount() > 1) out.add(saved);
    out.add(ui.col(4, ui.h2(ui.t("docNew")), ui.small(ui.t("docReview"))));
    for (Data.Section g : ui.data.groups) {
      LinearLayout x = ui.card(ui.h3(ui.v(g.title())));
      for (Data.Template t : ui.data.templates) if (t.group().equals(g.id())) Ui.add(x, ui.rule(), line("plus", ui.v(t.title()), ui.v(t.when()), () -> create(t)));
      out.add(x);
    }
  }
  private View line(String icon, String title, String note, Runnable run) {
    LinearLayout x = ui.row(12, ui.icon(icon, 22, ui.accent), ui.grow(ui.col(1, ui.text(title, 16, true, ui.ink), ui.small(note))));
    x.setMinimumHeight(ui.px(52));
    x.setBackground(ui.touch(0, 0, 10));
    x.setOnClickListener((v) -> run.run());
    ui.role(x);
    return x;
  }
  void create(Data.Template t) {
    Map<String, Object> doc = Docs.create(App.id(), t, c.now(), ui.lang, c.app.today());
    c.app.edit(c.id, (y) -> y.needList("documents").add(doc));
    a.tab(c.id, "documents", Json.str(doc, "id"));
  }
  private View languages(String value, java.util.function.Consumer<String> on) { return ui.segmented(Ui.list(new Ui.Choice("ar", "العربية"), new Ui.Choice("fr", "Français")), value, on); }
  /** Rapport : Word, PDF ou partage. */
  View exports(String title, String note, View more, Supplier<Docs.Doc> doc) {
    return ui.card(ui.h2(ui.t(title)), ui.small(ui.t(note)), more, ui.pair(ui.button(ui.t("docPdf"), "download", Ui.OUTLINE, () -> a.files.export(doc.get(), "pdf", null)), ui.button(ui.t("docWord"), "download", Ui.OUTLINE, () -> a.files.export(doc.get(), "docx", null))),
      ui.button(ui.t("docShare"), "share", Ui.PRIMARY, () -> a.files.export(doc.get(), "share", (x) -> { })));
  }

  // ── Un document ──
  private Map<String, Object> saved(String id) { for (Map<String, Object> s : c.now().items("documents")) if (id.equals(s.get("id"))) return s; return null; }
  private App.Change change(String id, java.util.function.Consumer<Map<String, Object>> with) { return (y) -> { for (Map<String, Object> s : y.items("documents")) if (id.equals(s.get("id"))) with.accept(s); }; }
  private String basis(Data.Field f) {
    Set<String> out = new LinkedHashSet<>();
    if (f.basis() != null) {
      if (f.basis().topics() != null) for (String t : f.basis().topics()) { Rule r = ui.data.book.resolve(t, c.d.agreement(), c.app.today(), c.d.decisions()); if (r != null) out.add(ui.v(r.article())); }
      if (f.basis().rules() != null) for (String id : f.basis().rules()) { Rule r = ui.data.book.rule(id); Data.Law l = r == null ? ui.data.article(id) : null; if (r != null) out.add(ui.v(r.article())); else if (l != null) out.add(ui.v(l.article())); }
    }
    return Texts.join(new ArrayList<>(out), ui.ar ? "، " : ", ");
  }

  private void editor(List<View> out, Map<String, Object> s, Data.Template t) {
    String id = Json.str(s, "id"), lang = Json.str(s, "lang"), text = Json.str(s, "text");
    Map<String, Object> values = Json.map(s.get("values"));
    out.add(ui.h1(ui.v(t.title())));
    if (c.d.is("stage", "after") && BEFORE.contains(t.id())) out.add(ui.notice(ui.t("docLate"), true));
    LinearLayout advice = ui.card(ui.field(ui.t("docLang"), languages(lang, (x) -> c.set(change(id, (m) -> { m.put("lang", x); m.remove("text"); })))), ui.col(1, ui.small(ui.t("docWhen")), ui.p(ui.v(t.when()))));
    if (!t.mistakes().isEmpty()) advice.addView(ui.col(3, ui.small(ui.t("docMistakes")), c.bullets(t.mistakes(), ui.ink)));
    out.add(advice);

    Map<String, View> places = new LinkedHashMap<>();
    LinearLayout fields = ui.card(ui.h2(ui.t("docFields")));
    for (Data.Field f : t.fields()) {
      String now = values.get(f.id()) instanceof String v ? v : "";
      java.util.function.BiConsumer<String, Boolean> set = (x, rebuild) -> {
        App.Change ch = (y) -> {
          change(id, (m) -> Json.map(m.get("values")).put(f.id(), x)).on(y);
          // L'identité sert aux autres documents du dossier.
          if (ui.data.identity.contains(f.id())) y.need("identity").put(f.id(), x);
        };
        if (rebuild) c.set(ch); else c.type(ch);
      };
      View control = f.kind().equals("date") ? ui.day(ui.v(f.label()), now, (x) -> set.accept(x == null ? "" : x, true))
        : ui.input("doc-" + f.id(), now, "", f.kind().equals("long") ? Ui.LONG : f.kind().equals("money") ? Ui.NUMBER : Ui.TEXT, f.kind().equals("long") ? 8000 : 300, (x) -> set.accept(f.kind().equals("money") ? Texts.number(x) : x, false));
      LinearLayout box = ui.field(ui.v(f.label()), control);
      if (f.must()) {
        String basis = basis(f);
        Ui.add(box, a.live(() -> {
          for (Docs.Mention m : mentions(id, t)) if (m.field().id().equals(f.id()) && !m.ok()) return ui.small(ui.t("docAbsent"), ui.warn);
          return null;
        }), ui.small(basis.isEmpty() ? ui.t("docPractical") : ui.t("basis") + ui.colon() + basis));
      }
      places.put(f.id(), box);
      fields.addView(box);
    }
    out.add(fields);
    out.add(new PathTab(c).fold("text-" + id, ui.t("docText"), false, () -> {
      EditText e = ui.input("doc-text", text == null ? t.body().in(lang) : text, "", Ui.LONG, 30_000, (x) -> c.type(change(id, (m) -> m.put("text", x))));
      e.setMinLines(10);
      e.setTextDirection(lang.equals("ar") ? View.TEXT_DIRECTION_RTL : View.TEXT_DIRECTION_LTR);
      return ui.col(8, ui.small(ui.t("docTextNote")), e, text == null ? null : ui.button(ui.t("docReset"), "undo", Ui.OUTLINE, () -> c.set(change(id, (m) -> m.remove("text")))));
    }));

    out.add(a.live(() -> {
      List<Docs.Mention> all = mentions(id, t);
      int ok = 0;
      for (Docs.Mention m : all) if (m.ok()) ok++;
      boolean full = ok == all.size();
      LinearLayout x = ui.card(ui.row(8, ui.grow(ui.h2(ui.t("docCheck"))), ui.text(Ui.part(ok, all.size()), 16, true, full ? ui.ok : ui.warn)), ui.p(ui.t(full ? "docPresent" : "docBlocked")));
      for (Docs.Mention m : all) if (!m.ok()) x.addView(ui.link(ui.v(m.field().label()), () -> focus(places.get(m.field().id()))));
      Ui.add(x, ui.enabled(ui.button(ui.t("docShare"), "share", Ui.PRIMARY, () -> export(id, t, "share", false)), full),
        ui.pair(ui.enabled(ui.button(ui.t("docPdf"), "download", Ui.OUTLINE, () -> export(id, t, "pdf", false)), full), ui.enabled(ui.button(ui.t("docWord"), "download", Ui.OUTLINE, () -> export(id, t, "docx", false)), full)),
        ui.pair(ui.button(ui.t("docDraftPdf"), null, Ui.PLAIN, () -> export(id, t, "pdf", true)), ui.button(ui.t("docDraftWord"), null, Ui.PLAIN, () -> export(id, t, "docx", true))), ui.small(ui.t("docDate")));
      return x;
    }));
    out.add(ui.h2(ui.t("docPreview")));
    out.add(a.live(() -> paper(doc(id, t, false))));
    out.add(ui.button(ui.t("docRemove"), "remove", Ui.PLAIN, () -> { a.pop(); c.removed("documents", s, "removedDoc"); }));
  }
  private void focus(View box) {
    int y = 0;
    for (View p = box; p != a.page && p.getParent() instanceof View up; p = up) y += p.getTop();
    a.page.smoothScrollTo(0, Math.max(0, y - ui.px(12)));
    if (box instanceof ViewGroup g) for (int i = 0; i < g.getChildCount(); i++) if (g.getChildAt(i) instanceof EditText e) e.requestFocus();
  }
  private List<Docs.Mention> mentions(String id, Data.Template t) { Map<String, Object> s = saved(id); return s == null ? List.of() : Docs.mentions(t, Json.map(s.get("values")), Json.str(s, "text"), Json.str(s, "lang")); }
  private Docs.Doc doc(String id, Data.Template t, boolean draft) {
    Map<String, Object> s = saved(id);
    return s == null ? null : Docs.render(t, Json.map(s.get("values")), Json.str(s, "lang"), c.app.today(), draft, Json.str(s, "text"));
  }
  private void export(String id, Data.Template t, String format, boolean draft) {
    Docs.Doc doc = doc(id, t, draft);
    if (doc == null) return;
    // Le rapport du dossier accompagne toujours le courrier à l'avocat.
    if (t.id().equals("lawyer")) doc.blocks().addAll(Report.full(ui.data, c.now(), doc.lang(), c.app.today()).blocks());
    a.files.export(doc, format, (name) -> c.app.edit(c.id, change(id, (m) -> {
      List<Object> list = Json.list(m.get("exports"));
      if (list == null) m.put("exports", list = new ArrayList<>());
      Map<String, Object> x = new LinkedHashMap<>();
      x.put("on", doc.createdOn());
      x.put("format", format);
      x.put("draft", draft);
      list.add(x);
    })));
  }
  private View paper(Docs.Doc doc) {
    if (doc == null) return null;
    LinearLayout x = ui.col(10);
    int side = doc.rtl() ? View.TEXT_DIRECTION_RTL : View.TEXT_DIRECTION_LTR, dark = 0xff14202e;
    for (Docs.Block b : doc.blocks()) {
      if (b.kind().equals("table")) continue;
      if (b.kind().equals("sign")) {
        LinearLayout line = ui.row(8);
        for (String s : b.items()) { TextView t = ui.text(s, 14, false, dark); t.setTextDirection(side); line.addView(ui.grow(t)); }
        x.addView(line);
        continue;
      }
      for (String s : b.kind().equals("list") ? b.items() : List.of(b.text())) {
        boolean title = b.kind().equals("title");
        TextView t = ui.text(b.kind().equals("list") ? "• " + s : s, title ? 18 : 14.5f, title || b.kind().equals("heading"), dark);
        t.setTextDirection(side);
        if (title) t.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
        x.addView(t);
      }
    }
    x.setLayoutDirection(doc.rtl() ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
    // Le papier reste blanc, même en mode sombre.
    x.setBackground(ui.box(0xffffffff, ui.line, 6));
    x.setPadding(ui.px(20), ui.px(24), ui.px(20), ui.px(24));
    return x;
  }
}
