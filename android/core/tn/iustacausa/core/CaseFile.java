package tn.iustacausa.core;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Faits d'un dossier. Une clé absente signifie « je ne sais pas » : ce n'est jamais traité comme un « non ». */
public final class CaseFile {
  public final Map<String, Object> all;
  public final String agreement;
  public final Map<String, Object> decisions, options, establishment, worker, contract, wage, event, procedure, paid;
  public final List<Object> lastMonth, otherClaims;

  public CaseFile(Map<String, Object> m) {
    all = m;
    agreement = Json.str(m, "agreement");
    decisions = part(m, "decisions");
    options = part(m, "options");
    establishment = part(m, "establishment");
    worker = part(m, "worker");
    contract = part(m, "contract");
    wage = part(m, "wage");
    event = part(m, "event");
    procedure = part(m, "procedure");
    paid = part(m, "paid");
    lastMonth = items(wage.get("lastMonth"));
    otherClaims = items(m.get("otherClaims"));
  }
  private static Map<String, Object> part(Map<String, Object> m, String k) { Map<String, Object> x = Json.map(m.get(k)); return x == null ? new LinkedHashMap<>() : x; }
  private static List<Object> items(Object o) { List<Object> l = Json.list(o); return l == null ? List.of() : l; }

  public CaseFile withContract(String type) {
    Map<String, Object> copy = new LinkedHashMap<>(all), c = new LinkedHashMap<>(contract);
    c.put("type", type);
    copy.put("contract", c);
    return new CaseFile(copy);
  }
  public String motive() { return Json.str(event, "motive"); }
  public String fact() { return Json.str(event, "factDate"); }
  public String termination() { return Json.str(event, "terminationDate"); }
  public String endOr(String asOf) { String d = termination(); return d == null ? asOf : d; }
  public boolean fixedTerm() { return "CDD".equals(contract.get("type")); }
  public Long employees() { return Json.num(establishment, "employees"); }
  public String date(String k) { return Json.str(procedure, k); }
  public Boolean tri(String k) { return Json.bool(procedure, k); }
}
