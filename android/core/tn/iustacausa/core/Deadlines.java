package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

public final class Deadlines {
  private Deadlines() {}
  public record Claim(String deadline, String state, long daysLeft, Rule rule) {}
  /** `deadline` : date prudente ; `extended` : report au jour ouvrable suivant, à titre indicatif. */
  public record Appeal(String deadline, String extended, Rule rule) {}
  public record Step(String id, Text2 title, Text2 document, String earliest, String latest, Rule rule) {}
  public record Plan(List<Step> steps, List<Text2> conflicts) {}

  /** Forclusion de l'action. Le jour anniversaire est compté comme dernier jour utile. */
  public static Claim claim(RuleBook book, CaseFile f, String asOf) {
    String end = f.termination(), suit = Json.str(f.event, "lawsuitDate");
    if (end == null) return null;
    Rule rule = book.resolve("claim.timebar", f.agreement, end, f.decisions);
    if (rule == null) return null;
    String deadline = Dates.addMonths(end, 12 * rule.number("years"));
    String state = suit != null ? (suit.compareTo(deadline) <= 0 ? "in-time" : "late") : asOf.compareTo(deadline) <= 0 ? "running" : "expired";
    return new Claim(deadline, state, Math.max(0, Dates.diffDays(asOf, deadline)), rule);
  }

  public static Appeal appeal(RuleBook book, String topic, String notifiedOn, Collection<?> holidays) {
    Rule rule = book.resolve(topic, "code", notifiedOn, null);
    if (rule == null) throw new IllegalStateException("aucune règle pour " + topic);
    String deadline = Dates.addDays(notifiedOn, rule.number("days")), day = deadline;
    while (Dates.weekday(day) == 0 || Dates.weekday(day) == 6 || holidays.contains(day)) day = Dates.addDays(day, 1);
    return new Appeal(deadline, day.equals(deadline) ? null : day, rule);
  }

  private static final class Builder {
    final List<Step> steps = new ArrayList<>();
    final List<Text2> conflicts = new ArrayList<>();
    void add(String id, Text2 title, Text2 document, Rule r, String earliest, String latest) { steps.add(new Step(id, title, document, earliest, latest, r)); }
    void decision(Rule r, String earliest, String latest) { add("decision", t("تبليغ القرار كتابيا مع ذكر الأسباب", "Notifier la décision écrite et motivée"), t("رسالة طرد معللة", "Lettre motivée"), r, earliest, latest); }
    Plan end() {
      add("certificate", t("تسليم شهادة العمل وتصفية الحساب", "Certificat de travail et solde"), t("شهادة عمل، تصفية حساب", "Certificat, solde de tout compte"), null, null, null);
      return new Plan(steps, conflicts);
    }
  }

  /** Plan daté avant licenciement. Une journée de sécurité est ajoutée au délai de convocation. */
  public static Plan plan(RuleBook book, CaseFile f, String asOf) {
    java.util.function.Function<String, Rule> rule = (topic) -> book.resolve(topic, f.agreement, asOf, f.decisions);
    Builder b = new Builder();
    if (Boolean.TRUE.equals(Json.bool(f.worker, "protectedRep"))) b.add("inspector", t("عرض الملف على المدير العام لتفقدية الشغل والمصالحة", "Saisir le directeur général de l'inspection du travail"), t("مراسلة تفقدية الشغل", "Lettre à l'inspection"), rule.apply("protected.opinion"), null, null);
    String motive = f.motive();
    if (motive.equals("economic")) b.add("commission", t("إعلام التفقدية ثم الصلح ثم رأي اللجنة", "Notifier l'inspection, conciliation, avis de la commission"), t("مطلب معلل بالمؤيدات", "Demande motivée et pièces"), rule.apply("economic.opinion"), null, null);
    if (motive.equals("economic") || motive.equals("other")) {
      b.decision(rule.apply("decision.reasons"), null, null);
      return b.end();
    }
    String susp = f.date("suspensionDate");
    if (motive.equals("abandonment")) b.add("resume-call", t("التنبيه بالرجوع إلى العمل", "Mise en demeure de reprendre le travail"), t("تنبيه مضمون الوصول", "Lettre recommandée"), rule.apply("abandonment.call"), asOf, null);
    b.add("explanations", t("استجواب العامل", "Questionnaire au salarié"), t("استجواب كتابي ووصل تسليم", "Questionnaire écrit et récépissé"), rule.apply("explanations"), asOf, null);

    Rule summons = rule.apply("council.summons"), opinion = rule.apply("council.opinion"), convene = rule.apply("council.convene"), prescription = rule.apply("discipline.prescription");
    String councilLatest = susp != null && opinion != null ? Dates.addMonths(susp, opinion.number("months")) : null;
    if (convene != null && susp != null) {
      String latest = Dates.addDays(susp, convene.number("days"));
      b.add("convene", t("دعوة مجلس التأديب", "Convoquer le conseil de discipline"), t("دعوة الأعضاء وتعيين مقرر", "Convocation des membres, rapporteur"), convene, asOf, latest);
      if (f.date("councilConvenedDate") == null && latest.compareTo(asOf) < 0) b.conflicts.add(t("أجل دعوة المجلس انقضى في " + latest + ".", "Le délai de convocation du conseil a expiré le " + latest + "."));
    }
    if (summons == null) {
      b.decision(rule.apply("decision.reasons"), null, null);
      return b.end();
    }
    long gap = summons.number("days") + 1;
    String councilEarliest = Dates.addDays(asOf, gap);
    String limit = f.fact() != null && prescription != null ? Dates.addMonths(f.fact(), prescription.number("months")) : null;
    String back = councilLatest == null ? null : Dates.addDays(councilLatest, -gap);
    String latest = limit == null ? back : back == null || limit.compareTo(back) <= 0 ? limit : back;
    b.add("summons", t("استدعاء العامل", "Convoquer le salarié"), t("استدعاء مضمون الوصول مع الإعلام بالبلوغ", "Lettre recommandée avec accusé de réception"), summons, asOf, latest);
    b.add("council", t("انعقاد المجلس وتحرير المحضر", "Séance du conseil et procès-verbal"), t("تقرير، محضر ممضى، رأي المجلس", "Rapport, procès-verbal signé, avis"), rule.apply("council.required"), councilEarliest, councilLatest);
    if (limit != null && limit.compareTo(asOf) < 0) b.conflicts.add(t("سقط التتبع التأديبي في " + limit + ".", "L'action disciplinaire est prescrite depuis le " + limit + "."));
    if (councilLatest != null && councilEarliest.compareTo(councilLatest) > 0) b.conflicts.add(t(
      "أول جلسة ممكنة " + councilEarliest + "، وأجل رأي المجلس " + councilLatest + ": لا يمكن احترام الأجلين معا.",
      "Première séance possible le " + councilEarliest + ", avis dû le " + councilLatest + " : les deux délais sont incompatibles."));
    b.decision(rule.apply("decision.written"), councilEarliest, councilLatest);
    return b.end();
  }
}
