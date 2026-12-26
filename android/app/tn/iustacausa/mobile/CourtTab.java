package tn.iustacausa.mobile;

import android.icu.text.RelativeDateTimeFormatter;
import android.icu.util.ULocale;
import android.view.View;
import android.widget.LinearLayout;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tn.iustacausa.core.Chances;
import tn.iustacausa.core.Court;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Dates;
import tn.iustacausa.core.Deadlines;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Money;
import tn.iustacausa.core.Text2;
import tn.iustacausa.core.Texts;

/** Audiences, décisions et délais de recours. */
final class CourtTab {
  private static final String MIN = "1990-01-01", MAX = "2100-12-31";
  private final CaseScreen c;
  private final Ui ui;
  CourtTab(CaseScreen c) { this.c = c; ui = c.ui; }

  /** « dans 3 jours », « hier ». */
  static String relative(Ui ui, String today, String date) {
    long n = Dates.diffDays(today, date);
    RelativeDateTimeFormatter f = RelativeDateTimeFormatter.getInstance(new ULocale(ui.ar ? "ar_TN@numbers=latn" : "fr"));
    if (n == 0) return f.format(RelativeDateTimeFormatter.Direction.THIS, RelativeDateTimeFormatter.AbsoluteUnit.DAY);
    if (n == 1) return f.format(RelativeDateTimeFormatter.Direction.NEXT, RelativeDateTimeFormatter.AbsoluteUnit.DAY);
    if (n == -1) return f.format(RelativeDateTimeFormatter.Direction.LAST, RelativeDateTimeFormatter.AbsoluteUnit.DAY);
    return f.format(Math.abs(n), n > 0 ? RelativeDateTimeFormatter.Direction.NEXT : RelativeDateTimeFormatter.Direction.LAST, RelativeDateTimeFormatter.RelativeUnit.DAYS);
  }
  private static BigInteger money(String s) { try { return Texts.empty(s) ? null : Money.parse(s); } catch (IllegalArgumentException e) { return null; } }
  private List<Ui.Choice> choices(Map<String, Text2> m, boolean all) { List<Ui.Choice> out = new ArrayList<>(); m.forEach((k, v) -> { if (all || !k.equals("conciliation")) out.add(new Ui.Choice(k, ui.v(v))); }); return out; }
  private App.Change on(String list, Object id, java.util.function.Consumer<Map<String, Object>> with) { return (y) -> { for (Map<String, Object> x : y.items(list)) if (id.equals(x.get("id"))) with.accept(x); }; }

  void build(List<View> out) {
    hearings(out);
    rulings(out);
    LinearLayout x = ui.card(ui.h2(ui.t("courtBasics")));
    for (Data.Law l : ui.data.articles) if (List.of("A-183", "A-202", "A-204", "A-205", "A-207").contains(l.id())) Ui.add(x, ui.rule(), ui.col(3, ui.h3(ui.v(l.article())), ui.p(ui.v(l.text()))));
    out.add(x);
  }

  private void hearings(List<View> out) {
    String today = c.app.today();
    List<Map<String, Object>> list = c.d.items("hearings");
    list.sort((p, q) -> Json.str(p, "date").compareTo(Json.str(q, "date")));
    LinearLayout x = ui.card(ui.h2(ui.t("hearings")));
    if (list.isEmpty()) x.addView(ui.muted(ui.t("hearingNone")));
    for (Map<String, Object> h : list) {
      String date = Json.str(h, "date"), result = Json.str(h, "result"), time = Json.str(h, "time"), court = Json.str(h, "court");
      int color = !Texts.empty(result) ? ui.ink2 : date.compareTo(today) < 0 ? ui.bad : ui.accent;
      Ui.add(x, ui.rule(), ui.row(4, ui.grow(ui.col(1, ui.text(Ui.date(date) + (Texts.empty(time) ? "" : " · " + Ui.ltr(time)), 17, true, color), ui.small(relative(ui, today, date)), ui.p(ui.v(ui.data.stages.get(Json.str(h, "stage"))) + (Texts.empty(court) ? "" : " · " + court)))),
        ui.square("close", ui.t("hearingRemove") + " " + Texts.date(date), ui.ink2, () -> c.removed("hearings", h, "removedHearing"))),
        ui.input("result-" + h.get("id"), result == null ? "" : result, ui.t("hearingResult"), Ui.TEXT, 300, (s) -> c.type(on("hearings", h.get("id"), (m) -> m.put("result", Texts.trim(s))))));
    }
    for (Text2 w : Court.warnings(c.d)) x.addView(ui.small(ui.v(w), ui.warn));
    String[] f = c.form("hearing", "", "", "conciliation", "");
    Ui.add(x, ui.rule(), ui.field(ui.t("hearingDate"), ui.day(ui.t("hearingDate"), f[0], MIN, MAX, (s) -> { f[0] = s == null ? "" : s; c.a.refresh(); })), ui.field(ui.t("hearingTime"), ui.time(ui.t("hearingTime"), f[1], (s) -> { f[1] = s; c.a.refresh(); })),
      ui.field(ui.t("hearingStage"), ui.select(ui.t("hearingStage"), choices(ui.data.stages, true), f[2], (s) -> { f[2] = s; c.a.refresh(); })), ui.field(ui.t("hearingCourt"), ui.input("hearing-court", f[3], "", Ui.TEXT, 120, (s) -> f[3] = s)),
      ui.enabled(ui.button(ui.t("hearingAdd"), "plus", Ui.PRIMARY, () -> {
        Map<String, Object> h = new LinkedHashMap<>();
        h.put("id", App.id());
        h.put("date", f[0]);
        h.put("stage", f[2]);
        if (!f[1].isEmpty()) h.put("time", f[1]);
        if (!Texts.trim(f[3]).isEmpty()) h.put("court", Texts.trim(f[3]));
        f[0] = "";
        f[1] = "";
        c.set((y) -> y.needList("hearings").add(h));
      }), !f[0].isEmpty()));
    out.add(x);
  }

  private void rulings(List<View> out) {
    List<Map<String, Object>> list = c.d.items("rulings");
    list.sort((p, q) -> Json.str(p, "date").compareTo(Json.str(q, "date")));
    LinearLayout x = ui.card(ui.h2(ui.t("rulings")));
    if (list.isEmpty()) x.addView(ui.muted(ui.t("rulingNone")));
    for (Map<String, Object> r : list) Ui.add(x, ui.rule(), ruling(r));
    String[] f = c.form("ruling", "first", "", "rejected", "");
    Ui.add(x, ui.rule(), ui.field(ui.t("hearingStage"), ui.select(ui.t("hearingStage"), choices(ui.data.stages, false), f[0], (s) -> { f[0] = s; c.a.refresh(); })), ui.field(ui.t("rulingDate"), ui.day(ui.t("rulingDate"), f[1], MIN, MAX, (s) -> { f[1] = s == null ? "" : s; c.a.refresh(); })),
      ui.field(ui.t("rulingVerdict"), ui.select(ui.t("rulingVerdict"), choices(ui.data.verdicts, true), f[2], (s) -> { f[2] = s; c.a.refresh(); })), ui.field(ui.t("rulingAmount"), ui.input("ruling-amount", f[3], "1000.000", Ui.NUMBER, 40, (s) -> { f[3] = Texts.number(s); c.a.typed(); })),
      c.a.live(() -> ui.enabled(ui.button(ui.t("rulingAdd"), "plus", Ui.PRIMARY, () -> add(f)), !f[1].isEmpty() && (f[3].isEmpty() || money(f[3]) != null))));
    out.add(x);
  }
  private void add(String[] f) {
    if (!f[3].isEmpty() && money(f[3]) == null) return;
    Map<String, Object> r = new LinkedHashMap<>();
    r.put("id", App.id());
    r.put("stage", f[0]);
    r.put("date", f[1]);
    r.put("verdict", f[2]);
    if (!f[3].isEmpty()) r.put("amount", f[3]);
    var risk = c.app.row(c.now()).facts().risk();
    if (risk != null) {
      // Estimation gardée telle qu'elle était : elle sera comparée au jugement.
      Map<String, Object> e = new LinkedHashMap<>();
      e.put("min", Money.format(risk.min()));
      e.put("max", Money.format(risk.max()));
      for (Chances.GoalResult g : Chances.of(ui.data, c.now(), c.app.today()).goals()) if (g.id().equals("reject") && g.range() != null) { Map<String, Object> m = new LinkedHashMap<>(); m.put("low", (long) g.range().low()); m.put("high", (long) g.range().high()); e.put("goal", m); }
      r.put("estimate", e);
    }
    c.done("ruling");
    c.set((y) -> y.needList("rulings").add(r));
  }
  private View ruling(Map<String, Object> r) {
    String today = c.app.today(), date = Json.str(r, "date");
    BigInteger amount = money(Json.str(r, "amount"));
    Map<String, Object> e = Json.map(r.get("estimate"));
    BigInteger min = money(Json.str(e, "min")), max = money(Json.str(e, "max"));
    LinearLayout x = ui.col(8, ui.row(4, ui.grow(ui.col(1, ui.h3(ui.v(ui.data.stages.get(Json.str(r, "stage"))) + " · " + Ui.date(date)), ui.p(ui.v(ui.data.verdicts.get(Json.str(r, "verdict"))) + (amount == null ? "" : " · " + Ui.money(amount) + " " + ui.t("dinar"))))),
      ui.square("close", ui.t("rulingRemove") + " " + Texts.date(date), ui.ink2, () -> c.removed("rulings", r, "removedRuling"))));
    if (!"settled".equals(r.get("verdict")) && !"cassation".equals(r.get("stage"))) {
      x.addView(ui.field(ui.t("rulingNotified"), ui.day(ui.t("rulingNotified"), Json.str(r, "notifiedOn"), date, MAX, (s) -> c.set(on("rulings", r.get("id"), (m) -> { if (s == null) m.remove("notifiedOn"); else m.put("notifiedOn", s); })))));
      Deadlines.Appeal limit = Court.recourse(ui.data, r);
      if (limit == null) x.addView(ui.small(ui.t("rulingNoDate"), ui.warn));
      else {
        boolean settled = Boolean.TRUE.equals(r.get("settled")), late = !settled && limit.deadline().compareTo(today) < 0;
        LinearLayout y = ui.col(3, ui.small(ui.t("rulingLimit")), ui.text(Ui.date(limit.deadline()), 19, true, late ? ui.bad : ui.ink), ui.small(relative(ui, today, limit.deadline())), limit.extended() == null ? null : ui.small(ui.t("rulingExtended") + " " + Ui.date(limit.extended())), ui.small(ui.t("rulingRule")),
          ui.check(ui.t("rulingSettled"), settled, (on) -> c.set(on("rulings", r.get("id"), (m) -> m.put("settled", on)))));
        y.setBackground(ui.box(late ? ui.badSoft : ui.bg, 0, 12));
        y.setPadding(ui.px(14), ui.px(12), ui.px(14), ui.px(4));
        x.addView(y);
      }
    }
    if (min != null && max != null) {
      Map<String, Object> g = Json.map(e.get("goal"));
      Ui.add(x, ui.small(ui.t("compareRuling")), ui.p(ui.t("estimatedThen") + " " + ui.span(min, max) + " " + ui.t("dinar") + (g == null ? "" : " · " + ui.t("indicator") + " " + Ui.ltr(g.get("low") + " – " + g.get("high")))));
      if (amount != null) { boolean above = amount.compareTo(max) > 0; x.addView(ui.tint(ui.p(ui.t(amount.compareTo(min) < 0 ? "compareBelow" : above ? "compareAbove" : "compareInside")), above ? ui.warn : ui.ink)); }
    }
    return x;
  }
}
