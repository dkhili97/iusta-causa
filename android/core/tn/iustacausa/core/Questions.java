package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Quelles questions poser, quelles réponses accepter, et comment en faire un dossier calculable. */
public final class Questions {
  private Questions() {}
  public static final String UNKNOWN = "unknown";
  /** `file` : `null` tant qu'une réponse indispensable manque ; `gaps` : « je ne sais pas » non indispensables. */
  public record Converted(CaseFile file, List<Data.Question> missing, List<Data.Question> gaps, List<Data.Question> invalid) {}

  private static boolean is(Map<String, Object> a, String k, Object v) { return v.equals(a.get(k)); }
  static boolean disciplinary(Map<String, Object> a) { return is(a, "motive", "fault") || is(a, "motive", "abandonment"); }

  private static boolean asked(String id, Map<String, Object> a) {
    boolean after = is(a, "stage", "after"), disc = disciplinary(a), council = disc && (!is(a, "councilHeld", false) || !after), cdd = is(a, "contractType", "CDD");
    // Depuis la loi de 2025, un CDD hors des cas admis est un CDI : le préavis redevient pertinent.
    boolean notice = after && (!cdd || is(a, "cddException", false)) && (!is(a, "graveFault", true) || is(a, "motive", "economic"));
    return switch (id) {
      case "hasCouncil", "factDate", "explanationsGiven", "suspended", "councilHeld" -> disc;
      case "endDate", "cddException", "cddWritten" -> cdd;
      case "paidNotice", "paidGratuity", "terminationDate", "lawsuitFiled", "reasonsStated", "certificateGiven" -> after;
      case "faultKind" -> is(a, "motive", "fault");
      case "graveFault" -> disc || is(a, "motive", "other");
      case "response" -> is(a, "motive", "fault") && !after;
      case "lawsuitDate" -> after && is(a, "lawsuitFiled", true);
      case "resumeCallMade" -> is(a, "motive", "abandonment");
      case "economicOpinion" -> is(a, "motive", "economic");
      case "inspectorOpinion" -> is(a, "protectedRep", true);
      case "explanationsWritten" -> disc && is(a, "explanationsGiven", true);
      case "suspensionDate" -> disc && is(a, "suspended", true);
      case "councilConvenedDate" -> council && is(a, "suspended", true);
      case "exemption" -> disc && after && is(a, "councilHeld", false);
      case "councilDate", "summonsSentDate", "summonsReceivedDate", "summonsRegistered", "fileRequested", "defenceAllowed", "rapporteurNeutral", "minutesSigned" -> council;
      case "fileGiven" -> council && !is(a, "fileRequested", false);
      case "decisionDate", "decisionWritten" -> disc && after;
      case "noticeGiven" -> notice;
      case "noticeLetterDate", "noticeRegistered" -> notice && is(a, "noticeGiven", true);
      default -> true;
    };
  }

  /** Une condition peut dépendre d'une question elle-même masquée : on résout dans l'ordre d'affichage. */
  public static List<Data.Question> visible(Data data, Map<String, Object> answers) {
    Map<String, Object> seen = new LinkedHashMap<>();
    List<Data.Question> out = new ArrayList<>();
    for (Data.Question q : data.questions) {
      if (!asked(q.id(), seen)) continue;
      if (answers.get(q.id()) != null) seen.put(q.id(), answers.get(q.id()));
      out.add(q);
    }
    return out;
  }

  public static boolean money(String x) { try { Money.parse(x); return true; } catch (IllegalArgumentException e) { return false; } }

  /** Erreur de saisie, ou `null`. Une valeur invalide n'entre jamais dans le calcul. */
  public static Text2 error(Data.Question q, Object v) {
    if (v == null || UNKNOWN.equals(v) || "".equals(v)) return null;
    Text2 amount = t("الصيغة المقبولة: 1000.500", "Format attendu : 1000.500");
    switch (q.kind()) {
      case "date": return v instanceof String s && Dates.isDate(s) && s.compareTo("1940-01-01") >= 0 && s.compareTo("2100-12-31") <= 0 ? null : t("تاريخ غير صحيح.", "Date invalide.");
      case "int": return String.valueOf(v).matches("[0-9]{1,6}") ? null : t("أدخل عددا صحيحا.", "Saisissez un nombre entier.");
      case "money": return money(String.valueOf(v)) ? null : amount;
      case "wages":
        if (v instanceof List<?> l) for (Object o : l) { String a = Json.str(Json.map(o), "amount"); if (!"".equals(a) && !money(a)) return amount; }
        return null;
      default: return null;
    }
  }

  private static boolean answered(Data.Question q, Object v) {
    if (v == null || "".equals(v) || UNKNOWN.equals(v) || error(q, v) != null) return false;
    if (!(v instanceof List<?> l)) return true;
    for (Object o : l) { Map<String, Object> x = Json.map(o); if (!"".equals(x.get("amount")) && !Boolean.TRUE.equals(x.get("expense")) && Money.parse(Json.str(x, "amount")).signum() > 0) return true; }
    return false;
  }

  private static final class Part {
    final Map<String, Object> out = new LinkedHashMap<>(), known;
    Part(Map<String, Object> known) { this.known = known; }
    Part put(String k, Object v) { if (v != null) out.put(k, v); return this; }
    Part as(String k, String id) { return put(k, known.get(id)); }
    Part str(String... ids) { for (String id : ids) as(id, id); return this; }
    Part triAs(String k, String id) { return known.get(id) instanceof Boolean b ? put(k, b) : this; }
    Part tri(String... ids) { for (String id : ids) triAs(id, id); return this; }
  }

  /** Traduit les réponses visibles en dossier calculable. Les réponses masquées sont ignorées. */
  public static Converted convert(Data data, Draft d) {
    List<Data.Question> missing = new ArrayList<>(), gaps = new ArrayList<>(), invalid = new ArrayList<>();
    Map<String, Object> known = new LinkedHashMap<>();
    for (Data.Question q : visible(data, d.answers())) {
      Object v = d.answers().get(q.id());
      boolean ok = answered(q, v);
      if (ok) known.put(q.id(), v);
      if (q.must() && !ok) missing.add(q);
      if (!q.must() && UNKNOWN.equals(v)) gaps.add(q);
      if (error(q, v) != null) invalid.add(q);
    }
    if (!missing.isEmpty()) return new Converted(null, missing, gaps, invalid);

    Map<String, Object> f = new LinkedHashMap<>();
    f.put("id", d.id());
    f.put("agreement", d.agreement());
    f.put("decisions", d.decisions());
    f.put("options", d.options());
    Object staff = known.get("employees"), held = known.get("councilHeld"), exemption = known.get("exemption");
    f.put("establishment", new Part(known).str("activity").put("employees", staff == null ? null : Long.valueOf(String.valueOf(staff))).tri("hasCouncil").out);
    f.put("worker", new Part(known).str("hireDate", "category").tri("protectedRep").out);
    f.put("contract", new Part(known).as("type", "contractType").str("endDate").tri("inTrial").triAs("exceptional", "cddException").triAs("written", "cddWritten").out);
    List<Object> lines = new ArrayList<>();
    for (Object o : Json.list(known.get("wages"))) if (!"".equals(Json.map(o).get("amount"))) lines.add(o);
    f.put("wage", new Part(known).put("lastMonth", lines).str("average12").out);
    f.put("event", new Part(known).str("motive", "factDate", "terminationDate").tri("causeProven", "graveFault").str("lawsuitDate").out);
    // Avant le licenciement, « non » veut dire « pas encore » : ce n'est pas un manquement.
    boolean pending = "before".equals(known.get("stage")) && Boolean.FALSE.equals(held);
    f.put("procedure", new Part(known).tri("explanationsGiven", "explanationsWritten").str("suspensionDate").str("councilConvenedDate").put("councilHeld", pending || !(held instanceof Boolean) ? null : held)
      .put("councilExemption", "none".equals(exemption) ? null : exemption).str("councilDate", "summonsSentDate", "summonsReceivedDate").tri("summonsRegistered", "fileRequested", "fileGiven", "defenceAllowed", "rapporteurNeutral", "minutesSigned")
      .str("decisionDate").tri("decisionWritten", "reasonsStated").tri("noticeGiven").str("noticeLetterDate").tri("noticeRegistered").tri("resumeCallMade", "inspectorOpinion", "economicOpinion").out);
    f.put("paid", new Part(known).as("notice", "paidNotice").as("gratuity", "paidGratuity").out);
    return new Converted(new CaseFile(f), missing, gaps, invalid);
  }
}
