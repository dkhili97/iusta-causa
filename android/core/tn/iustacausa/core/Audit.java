package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.util.ArrayList;
import java.util.List;

/** Compare ce qui a été fait à ce qui était requis. */
public final class Audit {
  private Audit() {}
  public record Result(String id, String status, String severity, String phase, Text2 title, Text2 detail, Text2 fix, Rule rule) {}
  public record Readiness(boolean ready, List<Result> blocking, boolean causeMissing) {}
  private record Outcome(String status, Text2 detail) {}

  private static final Outcome NA = new Outcome("na", t("لا ينطبق على هذا الملف.", "Sans objet dans ce dossier."));
  private static final Outcome UNKNOWN = new Outcome("unknown", t("معطى ناقص: يجب التثبت منه.", "Information manquante : à vérifier."));
  private static Outcome out(String status, String ar, String fr) { return new Outcome(status, t(ar, fr)); }

  private static Outcome tri(Boolean v, Text2 ok, Text2 no) { return v == null ? UNKNOWN : v ? new Outcome("ok", ok) : new Outcome("breach", no); }
  private static Outcome simple(Boolean v) { return tri(v, t("أُنجز.", "Accompli."), t("لم يُحترم.", "Non respecté.")); }

  /** Compare une date d'acte à une date limite incluse. */
  private static Outcome byDeadline(String act, String limit, String asOf) {
    if (act != null) return act.compareTo(limit) <= 0
      ? out("ok", "تم في " + act + "، والأجل " + limit + ".", "Fait le " + act + ", échéance " + limit + ".")
      : out("breach", "تم في " + act + " بعد انقضاء الأجل في " + limit + ".", "Fait le " + act + ", après l'échéance du " + limit + ".");
    return asOf.compareTo(limit) > 0
      ? out("breach", "انقضى الأجل في " + limit + " دون إنجاز.", "Échéance du " + limit + " dépassée sans exécution.")
      : out("unknown", "يجب إنجازه قبل " + limit + " أو فيه.", "À accomplir au plus tard le " + limit + ".");
  }

  private static Outcome summonsDelay(CaseFile f, Rule rule) {
    String council = f.date("councilDate"), received = f.date("summonsReceivedDate"), from = received != null ? received : f.date("summonsSentDate");
    if (council == null || from == null) return UNKNOWN;
    long need = rule.number("days"), gap = Dates.diffDays(from, council);
    String ar = "بين " + from + " و" + council + ": الفارق بالأيام " + gap + " والمطلوب " + need + ". ", fr = "Du " + from + " au " + council + " : " + gap + " jours, requis " + need + ". ";
    if (gap < need) return out("breach", ar + "الأجل غير محترم.", fr + "Délai non respecté.");
    if (received == null) return out("open", ar + "الحساب من تاريخ الإرسال، ويلزم إثبات تاريخ التسلّم.", fr + "Compté de l'envoi : la date de réception reste à prouver.");
    if (gap == need) return out("open", ar + "على الحد تماما، ولم يحسم النص هل يُحتسب يوم التسلّم.", fr + "Juste à la limite ; le texte ne dit pas si le jour de réception compte.");
    return out("ok", ar + "الأجل محترم.", fr + "Délai respecté.");
  }

  private static Outcome councilBody(CaseFile f, Rule rule) {
    Boolean has = Json.bool(f.establishment, "hasCouncil");
    Long n = f.employees();
    Text2 exists = t("الهيكل موجود.", "L'organe existe.");
    if (Boolean.TRUE.equals(has)) return new Outcome("ok", exists);
    if (n == null) return UNKNOWN;
    long min = rule.number("minEmployees");
    if (n < min) return n >= 20 && rule.id().equals("CT-160")
      ? out("open", n + " أجيرا: نائب العملة يقوم مقام اللجنة (الفصلان 163 و164). تثبّت من انتخابه ومن اجتماع محرر معه.", n + " salariés : le délégué du personnel tient lieu de commission (art. 163 et 164). Vérifier son élection et une réunion écrite avec lui.")
      : out("open", n + " أجيرا، والهيكل وجوبي ابتداء من " + min + ". لا حل صريح في النص المقروء: وثّق حق الدفاع وابحث عن هيكل بديل.", n + " salariés, organe obligatoire dès " + min + ". Pas de solution expresse dans le texte lu : documenter les droits de la défense et chercher un organe de substitution.");
    return tri(has, exists, t("الهيكل وجوبي ابتداء من " + min + " أجيرا وهو غير موجود.", "Organe obligatoire dès " + min + " salariés, inexistant."));
  }

  private static Outcome notice(CaseFile f, Rule rule) {
    if (f.fixedTerm()) return NA;
    Boolean grave = Json.bool(f.event, "graveFault");
    boolean economic = "economic".equals(f.motive());
    if (Boolean.TRUE.equals(grave) && !economic) return out("na", "لا إعلام مسبق عند الخطأ الفادح.", "Pas de préavis en cas de faute grave.");
    if (grave == null && !economic) return UNKNOWN;
    String letter = f.date("noticeLetterDate"), end = f.termination();
    if (end == null) return UNKNOWN;
    if (letter == null && !Boolean.FALSE.equals(f.tri("noticeGiven"))) return UNKNOWN;
    if (letter == null) return out("breach", "لا توجد رسالة إعلام.", "Aucune lettre de préavis.");
    String until = Dates.addMonths(letter, rule.number("months"));
    if (end.compareTo(until) < 0) return out("breach", "تنتهي مدة الإعلام في " + until + " والإنهاء في " + end + ".", "Le préavis court jusqu'au " + until + ", rupture le " + end + ".");
    return tri(f.tri("noticeRegistered"), t("المدة والشكل محترمان.", "Durée et forme respectées."), t("الرسالة ليست مضمونة الوصول.", "La lettre n'est pas recommandée."));
  }

  private static Outcome explanations(CaseFile f, Rule rule) {
    Boolean given = f.tri("explanationsGiven"), written = f.tri("explanationsWritten");
    boolean yes = Boolean.TRUE.equals(given);
    if (yes && Boolean.TRUE.equals(rule.params().get("written"))) return tri(written, t("استجواب كتابي.", "Questionnaire écrit."), t("الاستجواب الكتابي وجوبي في هذه الاتفاقية.", "Cette convention impose un questionnaire écrit."));
    if (yes && Boolean.FALSE.equals(written)) return out("ok", "قدّم العامل شروحه. الكتابة غير مفروضة لكنها أقوى في الإثبات.", "Le salarié s'est expliqué. L'écrit n'est pas imposé mais prouve mieux.");
    return simple(given);
  }

  private static String first(String... x) { for (String s : x) if (s != null) return s; return null; }

  private static Outcome outcome(String id, CaseFile f, Rule rule, String asOf) {
    String susp = f.date("suspensionDate"), council = f.date("councilDate"), decision = f.date("decisionDate");
    Boolean held = f.tri("councilHeld");
    if (id.startsWith("council.")) {
      if (f.date("councilExemption") != null) return !id.equals("council.held") ? NA : out("open", "استثناء ضيق: يجب إثبات شرطه بدقة (حكم بات أو تلبس ثابت).", "Exception étroite : sa condition doit être strictement établie (condamnation définitive ou flagrant délit).");
      if (Boolean.FALSE.equals(held) && !id.equals("council.held") && !id.equals("council.body")) return NA;
    }
    switch (id) {
      case "explanations": return explanations(f, rule);
      case "prescription":
        if (f.fact() == null) return UNKNOWN;
        return byDeadline(first(f.date("summonsSentDate"), f.date("summonsReceivedDate"), council), Dates.addMonths(f.fact(), rule.number("months")), asOf);
      case "council.body": return councilBody(f, rule);
      case "council.held":
        // L'avis précède la décision : un conseil réuni après coup ne répare rien.
        if (Boolean.TRUE.equals(held) && council != null) {
          String end = f.termination(), decided = decision == null ? end : end == null || decision.compareTo(end) <= 0 ? decision : end;
          if (decided != null && council.compareTo(decided) > 0) return out("breach", "انعقد المجلس في " + council + " بعد القرار أو الطرد في " + decided + ".", "Conseil réuni le " + council + ", après la décision ou la rupture du " + decided + ".");
        }
        return tri(held, t("انعقد المجلس.", "Le conseil a siégé."), t("لم يُعرض العامل على مجلس التأديب.", "Le salarié n'a pas comparu devant le conseil."));
      case "council.convene": return susp == null ? NA : byDeadline(f.date("councilConvenedDate"), Dates.addDays(susp, rule.number("days")), asOf);
      case "council.summons.delay": return summonsDelay(f, rule);
      case "council.summons.form": return simple(f.tri("summonsRegistered"));
      case "council.file": return Boolean.FALSE.equals(f.tri("fileRequested")) ? NA : simple(f.tri("fileGiven"));
      case "council.defence": return simple(f.tri("defenceAllowed"));
      case "council.rapporteur": return simple(f.tri("rapporteurNeutral"));
      case "council.minutes": return simple(f.tri("minutesSigned"));
      case "council.opinion": return susp == null ? NA : byDeadline(council, Dates.addMonths(susp, rule.number("months")), asOf);
      case "suspension.max": return susp == null ? NA : byDeadline(first(decision, f.termination()), Dates.addMonths(susp, rule.number("months")), asOf);
      case "abandonment.call": return simple(f.tri("resumeCallMade"));
      case "protected.opinion":
        Boolean rep = Json.bool(f.worker, "protectedRep");
        return rep == null ? UNKNOWN : rep ? simple(f.tri("inspectorOpinion")) : NA;
      case "economic.opinion": return simple(f.tri("economicOpinion"));
      case "decision.written": return simple(f.tri("decisionWritten"));
      case "decision.reasons": return simple(f.tri("reasonsStated"));
      case "notice.observed": return notice(f, rule);
      default: throw new IllegalStateException("contrôle inconnu : " + id);
    }
  }

  /** Un contrôle sans règle applicable n'apparaît pas. */
  public static List<Result> run(RuleBook book, CaseFile f, String asOf) {
    String date = f.endOr(asOf);
    List<Result> out = new ArrayList<>();
    for (RuleBook.Check c : book.checks) {
      if (!c.motives().contains(f.motive())) continue;
      Rule rule = book.resolve(c.topic(), f.agreement, date, f.decisions);
      if (rule == null) continue;
      Outcome o = outcome(c.id(), f, rule, asOf);
      out.add(new Result(c.id(), o.status(), c.severity(), c.phase(), c.title(), o.detail(), c.fix(), rule));
    }
    return out;
  }

  /** Cause retenue après application des textes : elle peut contredire la déclaration de l'utilisateur. */
  public static Boolean effectiveCause(CaseFile f) {
    Boolean proven = Json.bool(f.event, "causeProven");
    Boolean condition = "economic".equals(f.motive()) ? f.tri("economicOpinion") : "abandonment".equals(f.motive()) ? f.tri("resumeCallMade") : Boolean.TRUE;
    if (Boolean.FALSE.equals(proven) || Boolean.FALSE.equals(condition)) return false;
    return Boolean.TRUE.equals(proven) && Boolean.TRUE.equals(condition) ? true : null;
  }

  /** Garde-fou avant licenciement : toute condition essentielle non établie bloque. */
  public static Readiness readiness(RuleBook book, CaseFile f, String asOf) {
    List<Result> blocking = new ArrayList<>();
    for (Result c : run(book, f, asOf)) if (c.phase().equals("before") && c.severity().equals("essential") && !c.status().equals("ok") && !c.status().equals("na")) blocking.add(c);
    boolean missing = !Boolean.TRUE.equals(effectiveCause(f));
    return new Readiness(blocking.isEmpty() && !missing, blocking, missing);
  }

  /** État global des procédures. Le préavis est exclu : il est réparé par sa propre indemnité. */
  static String state(List<Result> checks) {
    boolean unknown = false;
    for (Result c : checks) {
      if (c.id().equals("notice.observed") || c.severity().equals("formal")) continue;
      if (c.status().equals("breach")) return "breach";
      unknown |= c.status().equals("unknown") || c.status().equals("open");
    }
    return unknown ? "unknown" : "sound";
  }
}
