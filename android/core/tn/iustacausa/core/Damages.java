package tn.iustacausa.core;

import static tn.iustacausa.core.Money.ZERO;
import static tn.iustacausa.core.Money.big;
import static tn.iustacausa.core.Money.format;
import static tn.iustacausa.core.Money.mulDiv;
import static tn.iustacausa.core.Text2.t;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Chiffrage de tous les scénarios. Aucun arrondi hors de `Money.mulDiv`. */
public final class Damages {
  public record Variant(Text2 label, BigInteger min, BigInteger max) {}
  /** `pending` : règles non officielles que l'utilisateur n'a pas encore acceptées. */
  public record Item(String id, Text2 label, List<Rule> rules, List<Text2> steps, List<Variant> variants, BigInteger min, BigInteger likely, BigInteger max, BigInteger paid, List<String> pending) {}
  public record Totals(BigInteger min, BigInteger likely, BigInteger max) {}
  public record Excluded(Text2 label, Text2 reason) {}
  /** `fin` : `null` tant qu'une règle non officielle utilisée n'est pas acceptée. */
  public record Reading(String id, Text2 title, List<Item> items, List<Excluded> excluded, Totals indicative, Totals fin, List<String> pending) {}
  public record Scenario(String id, Text2 title, String match, List<Reading> readings) {}
  public record Estimate(boolean ok, List<Text2> errors, List<Text2> alerts, long seniorityMonths, BigInteger monthlyWage, List<Scenario> scenarios) {}

  private static final Text2 DAMAGES = t("غرامة الطرد التعسفي", "Dommages-intérêts"), PROCEDURAL = t("غرامة خرق الإجراءات", "Réparation du vice de procédure"),
    GRATUITY = t("مكافأة نهاية الخدمة", "Gratification de fin de service"), NOTICE = t("تعويض الإعلام المسبق", "Indemnité de préavis"), REMAINING = t("أجر المدة المتبقية من العقد", "Salaires de la période restante"),
    GRAVE = t("الخطأ الفادح الثابت يسقط هذا العنصر.", "La faute grave établie exclut cet élément."), NO_RULE = t("لا توجد قاعدة مقبولة لحسابه: الحصيلة ناقصة.", "Aucune règle acceptée pour le calculer : total incomplet."),
    NOTHING_DUE = t("لا شيء مستحق.", "Rien n’est dû."), NO_CUMUL = t("لا تُجمع غرامة خرق الإجراءات مع غرامة الطرد التعسفي: لكل واحدة شرط مختلف.", "Les deux réparations ne se cumulent pas : leurs conditions diffèrent.");
  private static final BigInteger TWELVE = big(12);
  /** Rien n'est dû ; à distinguer de `null` : aucune règle applicable. */
  private static final Item NONE = new Item("", NOTHING_DUE, List.of(), List.of(), List.of(), ZERO, ZERO, ZERO, ZERO, List.of());

  private final RuleBook book;
  private final CaseFile f;
  private final String end;
  private final BigInteger wage;
  private final long months;

  private Damages(RuleBook book, CaseFile f, String asOf) {
    this.book = book;
    this.f = f;
    end = f.endOr(asOf);
    wage = monthlyWage(f);
    months = Dates.fullMonths(Json.str(f.worker, "hireDate"), end);
  }

  private static BigInteger monthlyWage(CaseFile f) {
    BigInteger s = ZERO;
    for (Object o : f.lastMonth) { Map<String, Object> l = Json.map(o); if (!Boolean.TRUE.equals(l.get("expense"))) s = s.add(Money.parse(Json.str(l, "amount"))); }
    return s;
  }

  /** Erreurs qui interdisent tout chiffrage. Mieux vaut s'abstenir que chiffrer sur une donnée douteuse. */
  public static List<Text2> validate(RuleBook book, CaseFile f, String asOf) {
    List<Text2> errors = new ArrayList<>();
    RuleBook.Pack pack = book.packs.get(f.agreement);
    if (pack == null || !pack.selectable()) errors.add(t("اتفاقية غير معروفة: " + f.agreement, "Convention inconnue : " + f.agreement));
    boolean datesOk = badDate(errors, "asOf", asOf);
    for (Map<String, Object> part : List.of(f.worker, f.contract, f.event, f.procedure)) for (Map.Entry<String, Object> e : part.entrySet()) if (e.getKey().endsWith("Date")) datesOk &= badDate(errors, e.getKey(), e.getValue());
    if (datesOk && Json.str(f.worker, "hireDate").compareTo(f.endOr(asOf)) >= 0) errors.add(t("تاريخ الانتداب يجب أن يسبق تاريخ الإنهاء.", "La date d'embauche doit précéder la rupture."));
    String term = Json.str(f.contract, "endDate");
    if (f.fixedTerm() && (term == null || term.isEmpty())) errors.add(t("أدخل تاريخ نهاية العقد محدد المدة.", "Indiquez le terme du CDD."));
    if (Boolean.TRUE.equals(f.contract.get("inTrial"))) errors.add(t("الإنهاء خلال فترة التجربة يخضع لنظام خاص غير مبرمج بعد: لا تقدير آلي.", "Rupture pendant l'essai : régime spécial non programmé, pas d'estimation automatique."));

    List<String> amounts = new ArrayList<>();
    for (Object o : f.lastMonth) amounts.add(Json.str(Json.map(o), "amount"));
    for (Object o : f.otherClaims) amounts.add(Json.str(Json.map(o), "amount"));
    for (String x : new String[] {Json.str(f.wage, "average12"), Json.str(f.paid, "notice"), Json.str(f.paid, "gratuity")}) if (x != null) amounts.add(x);
    boolean amountsOk = true;
    for (String a : amounts) {
      try {
        Money.parse(a);
      } catch (IllegalArgumentException e) {
        amountsOk = false;
        errors.add(t("مبلغ غير صحيح: «" + a + "». الصيغة المقبولة: 1000.500", "Montant invalide : « " + a + " ». Format attendu : 1000.500"));
      }
    }
    if (amountsOk && monthlyWage(f).signum() == 0) errors.add(t("أدخل أجر الشهر الأخير.", "Indiquez le salaire du dernier mois."));
    boolean bad = false;
    for (Object v : values(f.options.get("criteria"))) bad |= !(v instanceof Number n && n.doubleValue() >= 0 && n.doubleValue() <= 1);
    for (Object v : values(f.options.get("weights"))) bad |= !(v instanceof Number n && n.doubleValue() >= 0 && !Double.isInfinite(n.doubleValue()));
    if (bad) errors.add(t("المعيار بين 0 و1، والوزن موجب.", "Critère entre 0 et 1, poids positif."));
    return errors;
  }

  private static java.util.Collection<Object> values(Object o) { Map<String, Object> m = Json.map(o); return m == null ? List.of() : m.values(); }
  private static boolean badDate(List<Text2> errors, String k, Object v) {
    if (v instanceof String s && Dates.isDate(s)) return true;
    errors.add(t("تاريخ غير صحيح (" + k + "): " + v, "Date invalide (" + k + ") : " + v));
    return false;
  }

  /** Position dans la fourchette (en dix-millièmes) selon les critères de l'art. 23 bis ; milieu par défaut. */
  private BigInteger position() {
    double sum = 0, total = 0;
    Map<String, Object> criteria = Json.map(f.options.get("criteria")), weights = Json.map(f.options.get("weights"));
    if (criteria != null) for (Map.Entry<String, Object> e : criteria.entrySet()) {
      double w = weights != null && weights.get(e.getKey()) instanceof Number n ? n.doubleValue() : 1;
      sum += ((Number) e.getValue()).doubleValue() * w;
      total += w;
    }
    return big(Math.round((total > 0 ? sum / total : 0.5) * 10_000));
  }

  private Rule resolve(String topic) { return resolve(topic, f.agreement); }
  private Rule resolve(String topic, String pack) { return book.resolve(topic, pack, end, f.decisions); }

  /** `uncertain` : droit discuté, la borne basse est zéro. */
  private Item item(String id, Text2 label, Iterable<Rule> rules, List<Text2> before, List<Variant> variants, String paidText, boolean uncertain, BigInteger position) {
    BigInteger paid = paidText == null ? ZERO : Money.parse(paidText), min = null, max = null;
    for (Variant v : variants) { min = min == null ? v.min() : min.min(v.min()); max = max == null ? v.max() : max.max(v.max()); }
    min = uncertain ? ZERO : min.subtract(paid).max(ZERO);
    max = max.subtract(paid).max(ZERO);
    List<Text2> steps = new ArrayList<>(before);
    if (uncertain) steps.add(t("الاستحقاق نفسه غير محسوم: الحد الأدنى صفر.", "Le droit lui-même est discuté : borne basse à zéro."));
    if (paid.signum() > 0) steps.add(t("طُرح المبلغ المدفوع: " + format(paid) + " د.", "Déduction du montant versé : " + format(paid) + " D."));
    List<Rule> used = new ArrayList<>();
    List<String> pending = new ArrayList<>();
    for (Rule r : rules) { used.add(r); if (!r.official() && !"accept".equals(RuleBook.decision(f.decisions, r.id()))) pending.add(r.id()); }
    return new Item(id, label, used, steps, variants, min, min.add(mulDiv(max.subtract(min), position, big(10_000))), max, paid, pending);
  }
  private static final BigInteger MIDDLE = big(5000);

  private record Years(Text2 label, long months) {}
  /** Lectures possibles des années d'ancienneté, exprimées en mois. */
  private List<Years> yearReadings() {
    Years complete = new Years(t("سنوات كاملة فقط", "Années entières seulement"), months - months % 12), prorata = new Years(t("كسور السنة بالنسبة", "Fractions d'année au prorata"), months);
    Object choice = f.options.get("yearFraction");
    if ("prorata".equals(choice)) return List.of(prorata);
    return "complete".equals(choice) || months % 12 == 0 ? List.of(complete) : List.of(complete, prorata);
  }

  private Item damages(Rule extra) {
    Rule rule = resolve("damages.abusive");
    if (rule == null) return null;
    long lo = rule.number("minMonthsPerYear"), hi = rule.number("maxMonthsPerYear"), capMonths = rule.number("capMonths");
    BigInteger cap = wage.multiply(big(capMonths));
    String w = format(wage);
    List<Text2> steps = new ArrayList<>();
    steps.add(t("الأجر الشهري " + w + " د، والأقدمية " + months + " شهرا.", "Salaire mensuel " + w + " D, ancienneté " + months + " mois."));
    List<Variant> variants = new ArrayList<>();
    boolean capped = false;
    for (Years y : yearReadings()) {
      BigInteger a = mulDiv(wage, big(lo * y.months()), TWELVE), b = mulDiv(wage, big(hi * y.months()), TWELVE);
      Variant v = new Variant(y.label(), a.min(cap), b.min(cap));
      variants.add(v);
      capped |= v.max().equals(cap);
      steps.add(t(y.label().ar() + ": " + w + " × " + lo + " × " + y.months() + " ÷ 12 = " + format(a) + " د، و" + w + " × " + hi + " × " + y.months() + " ÷ 12 = " + format(b) + " د.",
        y.label().fr() + " : " + w + " × " + lo + " × " + y.months() + " ÷ 12 = " + format(a) + " D ; " + w + " × " + hi + " × " + y.months() + " ÷ 12 = " + format(b) + " D."));
    }
    steps.add(t("السقف " + capMonths + " شهرا = " + format(cap) + " د: " + (capped ? "طُبّق" : "لم يُبلغ") + ".", "Plafond " + capMonths + " mois = " + format(cap) + " D : " + (capped ? "appliqué" : "non atteint") + "."));
    return item("damages", DAMAGES, extra == null ? List.of(rule) : List.of(rule, extra), steps, variants, null, false, position());
  }

  private Item procedural() {
    Rule rule = resolve("damages.procedural");
    if (rule == null) return null;
    long lo = rule.number("minMonths"), hi = rule.number("maxMonths");
    BigInteger a = wage.multiply(big(lo)), b = wage.multiply(big(hi));
    String w = format(wage);
    return item("damages", PROCEDURAL, List.of(rule), List.of(t(w + " × " + lo + " = " + format(a) + " د، و" + w + " × " + hi + " = " + format(b) + " د.", w + " × " + lo + " = " + format(a) + " D ; " + w + " × " + hi + " = " + format(b) + " D.")),
      List.of(new Variant(t("المجال القانوني", "Fourchette légale"), a, b)), null, false, position());
  }

  private record Sum(Rule rule, BigInteger amount, String formula) {}
  /** Montant d'une règle de gratification pour un couple (diviseur, lecture des années). */
  private Sum gratuityOf(Rule rule, BigInteger base, long divisor, long yearMonths) {
    BigInteger cap = base.multiply(big(rule.number("capMonths"))), raw;
    String b = format(base), formula;
    if ("perMonth".equals(rule.params().get("mode"))) {
      long days = rule.number("days") * months;
      raw = mulDiv(base, big(days), big(divisor));
      formula = b + " × " + days + " ÷ " + divisor;
    } else if ("perYear".equals(rule.params().get("mode"))) {
      Map<String, Object> p = Json.map(rule.params().get(Json.str(f.worker, "category")));
      Long perMonths = Json.num(p, "months"), days = Json.num(p, "days");
      if (perMonths != null) {
        raw = mulDiv(base, big(perMonths * yearMonths), TWELVE);
        formula = b + " × " + perMonths + " × " + yearMonths + " ÷ 12";
      } else {
        raw = mulDiv(base, big((days == null ? 0 : days) * yearMonths), big(12 * divisor));
        formula = b + " × " + days + " × " + yearMonths + " ÷ (12 × " + divisor + ")";
      }
    } else throw new IllegalStateException(rule.id() + " : mode de calcul inconnu");
    return new Sum(rule, raw.min(cap), formula + " = " + format(raw) + (raw.compareTo(cap) > 0 ? " → " + format(cap) : ""));
  }

  private static String how(List<Sum> all, String lang) {
    StringBuilder b = new StringBuilder();
    for (Sum s : all) b.append(b.length() == 0 ? "" : " | ").append(s.rule().article().in(lang)).append(": ").append(s.formula());
    return b.toString();
  }

  private Item gratuity(boolean uncertain) {
    Rule own = resolve("gratuity.amount");
    if (own == null) return null;
    boolean referred = "refer".equals(own.params().get("mode"));
    Rule legal = resolve("gratuity.amount", referred ? String.valueOf(own.params().get("to")) : "code"), main = referred ? legal : own;
    if (main == null) return null;
    Set<Rule> rules = new LinkedHashSet<>();
    if (referred) rules.add(own);
    Rule baseRule = resolve("gratuity.base");
    BigInteger base = wage;
    if (baseRule != null && Boolean.TRUE.equals(baseRule.params().get("atLeastAverage12"))) {
      rules.add(baseRule);
      String average = Json.str(f.wage, "average12");
      if (average != null) base = base.max(Money.parse(average));
    }
    List<Rule> candidates = legal != null && legal != main ? List.of(main, legal) : List.of(main);
    List<Text2> steps = new ArrayList<>();
    steps.add(t("الأساس " + format(base) + " د، و" + months + " شهرا كاملا.", "Assiette " + format(base) + " D, " + months + " mois entiers."));
    List<Variant> variants = new ArrayList<>();
    Long divisor = Json.num(f.options, "dayDivisor");
    for (Years y : "perYear".equals(main.params().get("mode")) ? yearReadings() : List.of(new Years(null, months))) for (long n : divisor != null ? new long[] {divisor} : new long[] {30, 26}) {
      List<Sum> results = new ArrayList<>();
      Sum best = null;
      for (Rule r : candidates) { Sum s = gratuityOf(r, base, n, y.months()); results.add(s); if (best == null || s.amount().compareTo(best.amount()) > 0) best = s; }
      rules.add(best.rule());
      String ar = "أجر اليوم = الأجر ÷ " + n, fr = "Salaire journalier = salaire ÷ " + n;
      Text2 label = y.label() == null ? t(ar, fr) : t(ar + "، " + y.label().ar(), fr + ", " + y.label().fr());
      steps.add(t(label.ar() + ": " + how(results, "ar") + ". يُعتمد الأنفع للعامل.", label.fr() + " : " + how(results, "fr") + ". Le plus favorable est retenu."));
      variants.add(new Variant(label, best.amount(), best.amount()));
    }
    return item("gratuity", GRATUITY, rules, steps, variants, Json.str(f.paid, "gratuity"), uncertain, MIDDLE);
  }

  private Item notice(boolean uncertain) {
    Rule indemnity = resolve("notice.indemnity"), period = resolve("notice.period");
    if (indemnity == null || period == null) return null;
    String letter = f.date("noticeLetterDate"), start = letter != null && letter.compareTo(end) < 0 ? letter : end;
    long total = Dates.diffDays(start, Dates.addMonths(start, period.number("months"))), missing = Math.max(0, total - Dates.diffDays(start, end));
    if (missing == 0) return NONE;
    BigInteger amount = mulDiv(wage.multiply(big(period.number("months"))), big(missing), big(total));
    String sum = format(wage) + " × " + missing + " ÷ " + total + " = " + format(amount);
    return item("notice", NOTICE, List.of(indemnity, period), List.of(t("بقي " + missing + " يوما من " + total + ": " + sum + " د.", "Reste " + missing + " jours sur " + total + " : " + sum + " D.")),
      List.of(new Variant(t("المدة غير المحترمة", "Durée non respectée"), amount, amount)), Json.str(f.paid, "notice"), uncertain, MIDDLE);
  }

  private Item remaining() {
    Rule rule = resolve("cdd.remaining");
    if (rule == null) return null;
    String term = Json.str(f.contract, "endDate");
    if (term.compareTo(end) <= 0) return NONE;
    long m = Dates.fullMonths(end, term);
    String from = Dates.addMonths(end, m);
    long days = Dates.diffDays(from, term), span = Dates.diffDays(from, Dates.addMonths(end, m + 1));
    BigInteger amount = wage.multiply(big(m)).add(mulDiv(wage, big(days), big(span)));
    return item("remaining", REMAINING, List.of(rule), List.of(t("من " + end + " إلى " + term + ": " + m + " شهرا و" + days + " يوما من " + span + " = " + format(amount) + " د.", "Du " + end + " au " + term + " : " + m + " mois et " + days + " jours sur " + span + " = " + format(amount) + " D.")),
      List.of(new Variant(t("المدة المتبقية", "Période restante"), amount, amount)), null, false, MIDDLE);
  }

  private final class Composer {
    private final List<Item> items = new ArrayList<>();
    private final List<Excluded> excluded = new ArrayList<>();
    private boolean incomplete;

    Composer() {
      int i = 0;
      for (Object o : f.otherClaims) {
        Map<String, Object> c = Json.map(o);
        BigInteger amount = Money.parse(Json.str(c, "amount"));
        Text2 label = t(Json.str(c, "label"), Json.str(c, "label"));
        items.add(item("other-" + ++i, label, List.of(), List.of(t("مبلغ أدخله المستعمل.", "Montant saisi par l'utilisateur.")), List.of(new Variant(label, amount, amount)), null, false, MIDDLE));
      }
    }
    Composer add(Item x, Text2 label, Text2 nothingDue) {
      if (x != null && x != NONE) { items.add(x); return this; }
      incomplete |= x == null;
      return exclude(label, x == null ? NO_RULE : nothingDue);
    }
    /** Préavis et gratification, selon que la faute grave est établie, exclue ou incertaine. */
    Composer severance(Boolean grave) {
      if (Boolean.TRUE.equals(grave)) return exclude(GRATUITY, GRAVE).exclude(NOTICE, GRAVE);
      return add(gratuity(grave == null), GRATUITY, NOTHING_DUE).add(notice(grave == null), NOTICE, t("أجل الإعلام محترم.", "Préavis respecté."));
    }
    Composer exclude(Text2 label, Text2 reason) { excluded.add(new Excluded(label, reason)); return this; }
    Reading done(String id, Text2 title) {
      BigInteger min = ZERO, likely = ZERO, max = ZERO;
      Set<String> pending = new LinkedHashSet<>();
      for (Item i : items) { min = min.add(i.min()); likely = likely.add(i.likely()); max = max.add(i.max()); pending.addAll(i.pending()); }
      Totals sum = new Totals(min, likely, max);
      return new Reading(id, title, items, excluded, sum, pending.isEmpty() && !incomplete ? sum : null, new ArrayList<>(pending));
    }
  }

  private Reading unproven(String id, Text2 title) { return new Composer().add(damages(null), DAMAGES, NOTHING_DUE).severance(false).exclude(PROCEDURAL, NO_CUMUL).done(id, title); }

  private List<Scenario> permanent(String state) {
    String motive = f.motive();
    Boolean grave = motive.equals("economic") ? Boolean.FALSE : Json.bool(f.event, "graveFault"), cause = Audit.effectiveCause(f);
    boolean no = Boolean.FALSE.equals(cause), yes = Boolean.TRUE.equals(cause);
    List<Reading> breach = new ArrayList<>();
    breach.add(new Composer().add(procedural(), PROCEDURAL, NOTHING_DUE).severance(grave).exclude(DAMAGES, NO_CUMUL).done("procedural", t("قراءة أ: خرق إجرائي فقط", "Lecture A : simple vice de procédure")));
    Rule omission = resolve("council.omission");
    if ((motive.equals("fault") || motive.equals("abandonment")) && !Boolean.TRUE.equals(f.tri("councilHeld")) && f.date("councilExemption") == null && omission != null && resolve("council.required") != null) {
      breach.add(new Composer().add(damages(omission), DAMAGES, NOTHING_DUE).severance(Boolean.FALSE.equals(grave) ? Boolean.FALSE : null).exclude(PROCEDURAL, NO_CUMUL)
        .done("abusive", t("قراءة ب: غياب المجلس يجعل الطرد تعسفيا كاملا", "Lecture B : l'absence du conseil rend le licenciement pleinement abusif")));
    }
    return List.of(
      new Scenario("sound", t("السبب ثابت والإجراءات سليمة", "Cause établie, procédure régulière"), no || state.equals("breach") ? "no" : yes && state.equals("sound") ? "yes" : "possible",
        List.of(new Composer().severance(grave).done("sound", t("لا غرامة", "Pas de dommages-intérêts")))),
      new Scenario("breach", t("السبب ثابت والإجراءات مخروقة", "Cause établie, procédure violée"), no || state.equals("sound") ? "no" : yes && state.equals("breach") ? "yes" : "possible", breach),
      new Scenario("unproven", t("السبب غير ثابت", "Cause non établie"), no ? "yes" : yes ? "no" : "possible", List.of(unproven("unproven", t("طرد تعسفي", "Licenciement abusif")))));
  }

  private List<Scenario> fixedTerm() {
    Boolean grave = Json.bool(f.event, "graveFault"), cause = Audit.effectiveCause(f);
    boolean no = Boolean.FALSE.equals(cause) || Boolean.FALSE.equals(grave), yes = !no && Boolean.TRUE.equals(cause) && Boolean.TRUE.equals(grave);
    return List.of(
      new Scenario("cdd-justified", t("قطع العقد محدد المدة لخطأ فادح ثابت", "CDD rompu pour faute grave établie"), yes ? "yes" : no ? "no" : "possible",
        List.of(new Composer().exclude(REMAINING, GRAVE).done("justified", t("لا أجر عن المدة المتبقية", "Pas de salaires pour la période restante")))),
      new Scenario("cdd", t("قطع العقد محدد المدة دون موجب", "Rupture injustifiée du CDD"), yes ? "no" : no ? "yes" : "possible", List.of(
        new Composer().add(remaining(), REMAINING, t("انتهى أجل العقد.", "Le contrat était échu.")).done("remaining", t("العقد محدد المدة فعلا", "Le contrat est bien un CDD")),
        unproven("requalified", t("إعادة تكييف العقد إلى غير محدد المدة", "Requalification en CDI")))));
  }

  private static List<Text2> alerts(RuleBook book, CaseFile f, String asOf, String state) {
    List<Text2> out = new ArrayList<>();
    Deadlines.Claim c = Deadlines.claim(book, f, asOf);
    if (c != null) switch (c.state()) {
      case "late" -> out.add(t("رُفعت الدعوى بعد انقضاء أجل السنة في " + c.deadline() + ": أثر سقوط الحق قبل كل نقاش في الأصل.", "Action introduite après le délai d'un an expiré le " + c.deadline() + " : soulever la forclusion avant tout débat au fond."));
      case "expired" -> out.add(t("انقضى أجل السنة للقيام في " + c.deadline() + ".", "Le délai d'un an pour agir a expiré le " + c.deadline() + "."));
      case "running" -> out.add(t("يمكن للعامل القيام إلى غاية " + c.deadline() + " (بقي " + c.daysLeft() + " يوما).", "Le salarié peut agir jusqu'au " + c.deadline() + " (" + c.daysLeft() + " jours)."));
      default -> { }
    }
    if (f.termination() == null) out.add(t("لم يحصل الطرد: حُسب التقدير كأنه وقع في " + asOf + ".", "Licenciement non prononcé : estimation simulée au " + asOf + "."));
    if ("abandonment".equals(f.motive()) && Boolean.FALSE.equals(f.tri("resumeCallMade"))) out.add(t("دون تنبيه بالرجوع إلى العمل لا يثبت ترك المركز: يُعامل السبب كغير ثابت.", "Sans mise en demeure de reprendre, l'abandon de poste n'est pas établi : la cause est traitée comme non prouvée."));
    if ("economic".equals(f.motive()) && Boolean.FALSE.equals(f.tri("economicOpinion"))) out.add(t("الطرد الاقتصادي دون رأي اللجنة المسبق يُعد تعسفيا، ما عدا القوة القاهرة أو الاتفاق.", "Sans avis préalable de la commission, le licenciement économique est abusif, sauf force majeure ou accord."));
    Text2 warning = book.suggest(Json.str(f.establishment, "activity"), f.employees(), f.agreement).warning();
    if (warning != null) out.add(warning);
    if (Boolean.TRUE.equals(f.worker.get("protectedRep"))) out.add(t("ممثل للعمال: قد يضاف نظام خاص لم يُبرمج مقداره.", "Représentant du personnel : un régime spécial, non chiffré ici, peut s'ajouter."));
    if (Json.str(f.wage, "average12") == null && book.resolve("gratuity.base", f.agreement, f.endOr(asOf), f.decisions) != null) out.add(t("أدخل معدل أجور 12 شهرا: قد يرفع مكافأة نهاية الخدمة.", "Indiquez la moyenne des 12 mois : elle peut relever la gratification."));
    if (f.fixedTerm()) {
      out.add(t("تثبّت من شروط العقد محدد المدة بعد قانون 2025: قد يعاد تكييفه.", "Vérifiez les conditions du CDD depuis la loi de 2025 : requalification possible."));
      if (state.equals("breach")) out.add(t("أثر خرق الإجراءات التأديبية في العقد محدد المدة غير محسوم في النصوص المقروءة.", "L'effet du vice de procédure sur un CDD n'est pas tranché par les textes lus."));
    }
    return out;
  }

  /** Les scénarios contraires aux faits restent visibles, marqués « no ». */
  public static Estimate estimate(RuleBook book, CaseFile f, String asOf) {
    List<Text2> errors = validate(book, f, asOf);
    if (!errors.isEmpty()) return new Estimate(false, errors, List.of(), 0, ZERO, List.of());
    Damages d = new Damages(book, f, asOf);
    String state = Audit.state(Audit.run(book, f, asOf));
    return new Estimate(true, errors, alerts(book, f, asOf, state), d.months, d.wage, f.fixedTerm() ? d.fixedTerm() : d.permanent(state));
  }
}
