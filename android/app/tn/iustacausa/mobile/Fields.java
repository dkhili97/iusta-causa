package tn.iustacausa.mobile;

import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Listing;
import tn.iustacausa.core.Questions;
import tn.iustacausa.core.Text2;
import tn.iustacausa.core.Texts;

/** Saisie d'une question du dossier ou d'une propriété libre. */
final class Fields {
  private final Main a;
  private final Ui ui;
  Fields(Main a) { this.a = a; ui = a.ui; }

  /** `answer(valeur, reconstruire)` : une frappe n'a pas à reconstruire l'écran. */
  View question(Data.Question q, Object value, BiConsumer<Object, Boolean> answer) {
    LinearLayout box = ui.col(8);
    box.setTag("f-" + q.id());
    boolean needed = Boolean.TRUE.equals(q.required());
    LinearLayout head = ui.row(8, ui.grow(ui.h3(ui.v(q.label()))));
    if (needed && (value == null || "".equals(value))) head.addView(ui.small(ui.t("required"), ui.warn));
    LinearLayout intro = ui.col(3, head);
    Data.Term term = q.term() == null || !ui.equivalents ? null : ui.data.glossary.get(q.term());
    if (term != null) {
      View x = ui.link(ui.v(term.name()) + " (" + Ui.auto(term.name().in(ui.ar ? "fr" : "ar")) + ")", () -> ui.sheet(ui.v(term.name()), (body, sheet) -> Ui.add(body, ui.muted(term.name().in(ui.ar ? "fr" : "ar")), ui.p(ui.v(term.def())))));
      intro.addView(x);
    }
    intro.addView(ui.small(ui.v(q.why())));
    Ui.add(box, intro, control(q, value, answer), a.live(() -> { Text2 e = Questions.error(q, current(q, value)); return e == null ? null : ui.small(ui.v(e), ui.bad); }));
    return box;
  }
  /** Valeur au moment de l'affichage : pendant la frappe, celle du dossier et non celle de l'écran. */
  private Object current(Data.Question q, Object shown) {
    App.Place p = a.place();
    return p.caseId == null || a.app.draft(p.caseId) == null ? shown : a.app.draft(p.caseId).answers().get(q.id());
  }

  private View control(Data.Question q, Object value, BiConsumer<Object, Boolean> answer) {
    boolean unknown = Questions.UNKNOWN.equals(value);
    Ui.Choice dont = new Ui.Choice(Questions.UNKNOWN, ui.t("dontKnow"));
    switch (q.kind()) {
      case "tri":
        return ui.segmented(Ui.list(new Ui.Choice("yes", ui.t("yes")), new Ui.Choice("no", ui.t("no")), dont), Boolean.TRUE.equals(value) ? "yes" : Boolean.FALSE.equals(value) ? "no" : unknown ? Questions.UNKNOWN : null,
          (x) -> answer.accept(x.equals("yes") ? Boolean.TRUE : x.equals("no") ? Boolean.FALSE : Questions.UNKNOWN, true));
      case "choice":
        List<Ui.Choice> options = new ArrayList<>();
        for (Data.Option o : q.options()) options.add(new Ui.Choice(o.value(), ui.v(o.label())));
        if (!Boolean.TRUE.equals(q.required())) options.add(dont);
        return ui.segmented(options, value instanceof String s && !s.isEmpty() ? s : null, (x) -> answer.accept(x, true));
      case "wages":
        return wages(value, answer);
      default:
    }
    String shown = value instanceof String s && !unknown ? s : "";
    View field = q.kind().equals("date") ? ui.day(ui.v(q.label()), shown, (x) -> answer.accept(x, true))
      : ui.input("q-" + q.id(), shown, q.kind().equals("money") ? "1000.000" : "", Ui.NUMBER, 40, (x) -> { String n = Texts.number(x); answer.accept(n.isEmpty() ? null : n, unknown); });
    field.setContentDescription(field instanceof EditText ? null : field.getContentDescription());
    if (field instanceof EditText e) e.setHint(q.kind().equals("money") ? "1000.000" : ui.v(q.label()));
    LinearLayout x = ui.col(2, field);
    if (!Boolean.TRUE.equals(q.required())) x.addView(ui.check(ui.t("dontKnow"), unknown, (on) -> answer.accept(on ? Questions.UNKNOWN : null, true)));
    return x;
  }

  private static Map<String, Object> wage(String label) { Map<String, Object> m = new LinkedHashMap<>(); m.put("label", label); m.put("amount", ""); return m; }
  private View wages(Object value, BiConsumer<Object, Boolean> answer) {
    List<Object> lines = new ArrayList<>();
    List<Object> old = Json.list(Json.copy(value));
    if (old != null) lines.addAll(old);
    if (lines.isEmpty()) lines.add(wage(ui.t("wageDefault")));
    LinearLayout box = ui.col(12);
    for (int i = 0; i < lines.size(); i++) {
      Map<String, Object> l = Json.map(lines.get(i));
      int at = i;
      LinearLayout line = ui.col(8,
        ui.field(ui.t("wageLabel"), ui.input("wage-label-" + i, Json.str(l, "label"), ui.t("wageLabel"), Ui.TEXT, 80, (x) -> { l.put("label", x); answer.accept(Json.copy(lines), false); })),
        ui.field(ui.t("wageAmount"), ui.input("wage-amount-" + i, Json.str(l, "amount"), "1000.000", Ui.NUMBER, 40, (x) -> { l.put("amount", Texts.number(x)); answer.accept(Json.copy(lines), false); })),
        ui.check(ui.t("wageExpense"), Boolean.TRUE.equals(l.get("expense")), (on) -> { l.put("expense", on); answer.accept(Json.copy(lines), true); }));
      if (lines.size() > 1) line.addView(ui.button(ui.t("wageRemove"), "close", Ui.PLAIN, () -> { lines.remove(at); answer.accept(Json.copy(lines), true); }));
      line.setBackground(ui.box(ui.bg, ui.line, 14));
      line.setPadding(ui.px(12), ui.px(12), ui.px(12), ui.px(4));
      box.addView(line);
    }
    box.addView(ui.button(ui.t("wageAdd"), "plus", Ui.OUTLINE, () -> { lines.add(wage("")); answer.accept(Json.copy(lines), true); }));
    return box;
  }

  // ── Propriétés libres ──
  List<Ui.Choice> options(Listing.Column c, boolean none) {
    List<Ui.Choice> out = new ArrayList<>();
    if (none) out.add(new Ui.Choice("", "—"));
    if (c.options() != null) for (Listing.Option o : c.options()) out.add(new Ui.Choice(o.id(), o.label().in(ui.lang), o.color()));
    return out;
  }
  /** Valeur en lecture seule ; `null` si elle est vide. */
  View cell(Listing.Column c, Object x) {
    if (c.type().equals("check")) return ui.p(ui.t(Boolean.TRUE.equals(x) ? "yes" : "no"));
    if (x == null) return null;
    if (c.options() != null) {
      LinearLayout box = ui.row(4);
      for (Object id : x instanceof List<?> l ? l : List.of(x)) { Listing.Option o = Listing.option(c, id); if (o != null) box.addView(ui.chip(o.label().in(ui.lang), o.color())); }
      return box;
    }
    if (c.type().equals("date")) return ui.p(Ui.date(String.valueOf(x)));
    if (c.type().equals("number")) return ui.p(c.money() ? Ui.money(new BigDecimal((Double) x).multiply(BigDecimal.valueOf(1000)).setScale(0, java.math.RoundingMode.HALF_UP).toBigInteger()) : Ui.ltr(Listing.text(x, c, ui.lang)));
    return ui.own(ui.p(String.valueOf(x)));
  }
  /** `change(null)` efface la valeur. */
  View property(Listing.Column c, Object cell, String key, BiConsumer<Object, Boolean> change) {
    String name = c.name().in(ui.lang);
    switch (c.type()) {
      case "check": return ui.check(name, Boolean.TRUE.equals(cell), (on) -> change.accept(on, true));
      case "select": return ui.field(name, ui.select(name, options(c, true), cell == null ? "" : String.valueOf(cell), (x) -> change.accept(x.isEmpty() ? null : x, true)));
      case "multi": {
        LinearLayout box = ui.col(0);
        List<?> now = cell instanceof List<?> l ? l : List.of();
        for (Listing.Option o : c.options()) box.addView(ui.check(o.label().in(ui.lang), now.contains(o.id()), (on) -> {
          List<Object> next = new ArrayList<>();
          for (Listing.Option y : c.options()) if (y.id().equals(o.id()) ? on : now.contains(y.id())) next.add(y.id());
          change.accept(next.isEmpty() ? null : next, true);
        }));
        return ui.field(name, box);
      }
      case "date": return ui.field(name, ui.day(name, cell == null ? "" : String.valueOf(cell), (x) -> change.accept(x, true)));
      default:
    }
    boolean number = c.type().equals("number");
    Consumer<String> typed = (s) -> {
      if (!number) { String x = Texts.trim(s); change.accept(x.isEmpty() ? null : x, false); return; }
      try { String x = Texts.number(s).replace(',', '.'); change.accept(x.isEmpty() ? null : (Object) number(x), false); } catch (NumberFormatException e) { /* Nombre en cours de frappe : on attend la suite. */ }
    };
    return ui.field(name, ui.input(key, cell == null ? "" : number ? Listing.text(cell, c, ui.lang) : String.valueOf(cell), "", number ? Ui.NUMBER : Ui.TEXT, 300, typed));
  }
  /** Entier ou décimal, comme les enregistre la version Windows. */
  private static Object number(String s) {
    BigDecimal n = new BigDecimal(s);
    if (n.stripTrailingZeros().scale() <= 0 && n.abs().compareTo(BigDecimal.valueOf(1L << 53)) < 0) return n.longValue();
    return n.doubleValue();
  }
}
