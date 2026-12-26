package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/** Audiences, jugements, délais de recours et sanctions antérieures d'un dossier. */
public final class Court {
  private Court() {}
  /** `open` : encore à traiter, figure à l'agenda. */
  public record Event(String id, String kind, String date, Text2 label, String note, boolean open) {}

  /** Échéance de recours contre une décision notifiée, ou `null` s'il n'y en a pas. */
  public static Deadlines.Appeal recourse(Data data, Map<String, Object> r) {
    String on = Json.str(r, "notifiedOn");
    if (Texts.empty(on) || "cassation".equals(r.get("stage")) || "settled".equals(r.get("verdict"))) return null;
    return Deadlines.appeal(data.book, "first".equals(r.get("stage")) ? "appeal.delay" : "cassation.delay", on, List.of());
  }

  public static List<Event> events(Data data, Draft d) {
    List<Event> out = new ArrayList<>();
    for (Map<String, Object> h : d.items("hearings")) {
      List<String> note = new ArrayList<>();
      String result = Json.str(h, "result");
      for (String x : new String[] {Json.str(h, "time"), Json.str(h, "court"), result != null ? result : Json.str(h, "note")}) if (!Texts.empty(x)) note.add(x);
      Text2 s = data.stages.get(Json.str(h, "stage"));
      out.add(new Event(Json.str(h, "id"), "hearing", Json.str(h, "date"), t("جلسة: " + s.ar(), "Audience : " + s.fr()), note.isEmpty() ? null : Texts.join(note, " - "), Texts.empty(result)));
    }
    for (Map<String, Object> r : d.items("rulings")) {
      Text2 v = data.verdicts.get(Json.str(r, "verdict"));
      out.add(new Event(Json.str(r, "id"), "ruling", Json.str(r, "date"), t("حكم: " + v.ar(), "Décision : " + v.fr()), null, false));
      Deadlines.Appeal limit = recourse(data, r);
      if (limit != null) out.add(new Event(Json.str(r, "id") + "-limit", "appeal", limit.deadline(), "first".equals(r.get("stage")) ? t("آخر أجل للاستئناف", "Dernier jour pour faire appel") : t("آخر أجل للتعقيب", "Dernier jour pour se pourvoir en cassation"), null, !Boolean.TRUE.equals(r.get("settled"))));
    }
    out.sort((a, b) -> a.date().compareTo(b.date()));
    return out;
  }

  /** Points de procédure à surveiller (art. 202 et 207 C. trav.). */
  public static List<Text2> warnings(Draft d) {
    List<Text2> out = new ArrayList<>();
    List<String> talks = new ArrayList<>();
    for (Map<String, Object> h : d.items("hearings")) if ("conciliation".equals(h.get("stage"))) talks.add(Json.str(h, "date"));
    Collections.sort(talks);
    if (talks.size() > 3) out.add(t("أكثر من تأخيرين للتصالح: الفصل 207 يسمح باثنين فقط.", "Plus de deux renvois pour conciliation : l'article 207 n'en admet que deux."));
    for (int i = 1; i < talks.size(); i++) if (Dates.diffDays(talks.get(i - 1), talks.get(i)) > 15) { out.add(t("بين جلستي صلح أكثر من 15 يوما، وهو الحد في الفصل 207.", "Plus de 15 jours entre deux séances de conciliation, limite de l'article 207.")); break; }
    return out;
  }

  /** Jours affichés par le calendrier d'un mois, semaines complètes à partir du lundi. */
  public static List<String> month(String month) {
    String first = month + "-01";
    int back = (Dates.weekday(first) + 6) % 7, days = YearMonth.parse(month).lengthOfMonth();
    List<String> out = new ArrayList<>();
    for (int i = 0; i < (back + days + 6) / 7 * 7; i++) out.add(Dates.addDays(first, i - back));
    return out;
  }
  public static String shift(String month, int by) { return YearMonth.parse(month).plusMonths(by).toString(); }

  /** Date d'effacement d'une sanction, ou `null` si une autre est intervenue avant ou si aucun texte ne la fixe. */
  public static String erasedOn(Data data, Map<String, Object> s, List<Map<String, Object>> all, Rule rule) {
    if (rule == null) return null;
    String date = Json.str(s, "date"), end = Dates.addMonths(date, 12 * rule.number(data.sanctions.get(Json.str(s, "kind")).degree() == 1 ? "firstYears" : "secondYears"));
    for (Map<String, Object> x : all) { String on = Json.str(x, "date"); if (!x.get("id").equals(s.get("id")) && on.compareTo(date) > 0 && on.compareTo(end) <= 0) return null; }
    return end;
  }
}
