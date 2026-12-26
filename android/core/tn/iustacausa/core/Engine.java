package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.util.List;

/** Point d'entrée unique. Déterministe : la date du jour est toujours fournie par l'appelant. */
public final class Engine {
  private Engine() {}
  /** `readiness` et `plan` : avant licenciement seulement. */
  public record Evaluation(RuleBook.Suggestion suggestion, Damages.Estimate estimate, List<Audit.Result> checks, Deadlines.Claim claim, Audit.Readiness readiness, Deadlines.Plan plan) {}

  /** Loi n° 2025-9 : hors des cas admis, ou sans écrit pour un contrat conclu depuis, le CDD est un CDI. */
  public static boolean deemedIndefinite(RuleBook book, CaseFile f, String asOf) {
    if (!f.fixedTerm()) return false;
    Rule rule = book.resolve("cdd.validity", f.agreement, f.endOr(asOf), f.decisions);
    if (rule == null) return false;
    long from = rule.number("writtenFrom");
    if (Boolean.FALSE.equals(f.contract.get("exceptional"))) return true;
    String hired = Json.str(f.worker, "hireDate").replace("-", "");
    return Boolean.FALSE.equals(f.contract.get("written")) && hired.matches("[0-9]{1,17}") && Long.parseLong(hired) >= from;
  }

  public static Evaluation evaluate(CaseFile input, String asOf, RuleBook book) {
    boolean converted = deemedIndefinite(book, input, asOf);
    CaseFile f = converted ? input.withContract("CDI") : input;
    RuleBook.Suggestion s = book.suggest(Json.str(f.establishment, "activity"), f.employees(), f.agreement);
    Damages.Estimate e = Damages.estimate(book, f, asOf);
    if (!e.ok()) return new Evaluation(s, e, List.of(), null, null, null);
    if (converted) e.alerts().add(0, t("العقد مكتوب كمحدد المدة، لكن القانون عدد 9 لسنة 2025 يعتبره غير محدد المدة: حُسب على هذا الأساس.", "Contrat présenté comme CDD, mais réputé à durée indéterminée par la loi n° 2025-9 : calcul fait sur cette base."));
    boolean before = f.termination() == null;
    return new Evaluation(s, e, Audit.run(book, f, asOf), Deadlines.claim(book, f, asOf), before ? Audit.readiness(book, f, asOf) : null, before ? Deadlines.plan(book, f, asOf) : null);
  }
}
