package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/** Règles contrôlées et assemblées. Une convention s'ajoute en déposant un fichier dans `rules/packs`. */
public final class RuleBook {
  public record Match(String activity, Long minEmployees, String confidence, Text2 reason) {}
  public record Pack(String id, Text2 name, boolean selectable, boolean isDefault, String fallback, List<Match> matches) {}
  public record Check(String id, String topic, List<Object> motives, String phase, String severity, Text2 title, Text2 fix) {}
  public record Source(String ar, String fr, String url, String consulted) {}
  public record Suggested(String pack, String confidence, Text2 reason) {}
  /** `initial` : convention présélectionnée (décision D-06). */
  public record Suggestion(String initial, List<Suggested> suggested, Text2 warning) {}

  private static final Set<String> STATUSES = Set.of("official", "official-old", "secondary", "unverified");
  public final Map<String, Pack> packs = new LinkedHashMap<>();
  public final List<Rule> rules = new ArrayList<>();
  public final List<Check> checks = new ArrayList<>();
  public final Map<String, Source> sources = new LinkedHashMap<>();

  /** `raw` : `{ sources, checks: { checks }, packs: { fichier: { pack, rules } } }`. */
  public RuleBook(Map<String, Object> raw) {
    Json.map(raw.get("sources")).forEach((id, o) -> {
      Map<String, Object> m = Json.map(o);
      sources.put(id, new Source(Json.str(m, "ar"), Json.str(m, "fr"), Json.str(m, "url"), Json.str(m, "consulted")));
    });
    for (Object o : Json.list(Json.map(raw.get("checks")).get("checks"))) {
      Map<String, Object> m = Json.map(o);
      checks.add(new Check(Json.str(m, "id"), Json.str(m, "topic"), Json.list(m.get("motives")), Json.str(m, "phase"), Json.str(m, "severity"), Text2.from(m.get("title")), Text2.from(m.get("fix"))));
    }
    Set<String> seen = new HashSet<>();
    new TreeMap<>(Json.map(raw.get("packs"))).forEach((file, content) -> {
      Map<String, Object> p = Json.map(Json.map(content).get("pack"));
      String id = Json.str(p, "id");
      Text2 name = Text2.from(p.get("name"));
      if (id == null || packs.containsKey(id) || name == null) throw new IllegalStateException(file + " : convention invalide");
      List<Match> matches = new ArrayList<>();
      for (Object o : Json.list(p.get("matches"))) {
        Map<String, Object> m = Json.map(o);
        matches.add(new Match(Json.str(m, "activity"), Json.num(m, "minEmployees"), Json.str(m, "confidence"), Text2.from(m.get("reason"))));
      }
      packs.put(id, new Pack(id, name, Boolean.TRUE.equals(p.get("selectable")), Boolean.TRUE.equals(p.get("default")), Json.str(p, "fallback"), matches));
      for (Object o : Json.list(Json.map(content).get("rules"))) {
        Map<String, Object> m = Json.map(o);
        Rule r = new Rule(Json.str(m, "id"), id, Json.str(m, "topic"), Text2.from(m.get("article")), Json.str(m, "source"), Json.str(m, "status"), Json.str(m, "validFrom"), Json.str(m, "validTo"), Json.map(m.get("params")), Text2.from(m.get("text")));
        String error = error(r, seen);
        if (error != null) throw new IllegalStateException(file + " / " + r.id() + " : " + error);
        seen.add(r.id());
        rules.add(r);
      }
    });
    for (Pack p : packs.values()) if (p.fallback() != null && !packs.containsKey(p.fallback())) throw new IllegalStateException(p.id() + " : convention de repli inconnue");
  }

  private String error(Rule r, Set<String> seen) {
    if (r.id() == null || r.id().isEmpty() || seen.contains(r.id())) return "identifiant absent ou en double";
    if (r.topic() == null || r.topic().isEmpty()) return "sujet absent";
    if (r.status() == null || !STATUSES.contains(r.status())) return "degré de vérification inconnu « " + r.status() + " »";
    if (!sources.containsKey(r.source())) return "source inconnue « " + r.source() + " »";
    if (r.validFrom() != null && !Dates.isDate(r.validFrom()) || r.validTo() != null && !Dates.isDate(r.validTo())) return "période de validité invalide";
    if (r.text() == null || r.article() == null) return "texte ou article absent dans une des deux langues";
    return r.params() == null ? "paramètres absents" : null;
  }

  /** Convention choisie, puis ses replis, puis la jurisprudence. */
  private List<String> chain(String packId) {
    List<String> out = new ArrayList<>();
    for (String id = packId; id != null && !out.contains(id); ) {
      Pack p = packs.get(id);
      if (p == null) throw new IllegalArgumentException("convention inconnue : " + id);
      out.add(id);
      id = p.fallback();
    }
    for (Pack p : packs.values()) if (!p.selectable() && !out.contains(p.id())) out.add(p.id());
    return out;
  }

  public static String decision(Map<String, Object> decisions, String ruleId) {
    return decisions == null ? null : Json.str(Json.map(decisions.get(ruleId)), "decision");
  }

  /** Règle applicable à une date donnée, ou `null`. Une règle rejetée par l'utilisateur est ignorée. */
  public Rule resolve(String topic, String packId, String date, Map<String, Object> decisions) {
    for (String id : chain(packId)) for (Rule r : rules) {
      if (r.pack().equals(id) && r.topic().equals(topic) && (r.validFrom() == null || r.validFrom().compareTo(date) <= 0) && (r.validTo() == null || r.validTo().compareTo(date) >= 0)
        && !"reject".equals(decision(decisions, r.id()))) return r;
    }
    return null;
  }

  public Rule rule(String id) { for (Rule r : rules) if (r.id().equals(id)) return r; return null; }

  /** `chosen` : convention retenue dans le dossier ; l'avertissement compare la suggestion à ce choix. */
  public Suggestion suggest(String activity, Long employees, String chosen) {
    String initial = "code";
    for (Pack p : packs.values()) if (p.isDefault()) { initial = p.id(); break; }
    List<Suggested> found = new ArrayList<>();
    boolean unknownSize = false;
    for (Pack p : packs.values()) for (Match m : p.matches()) {
      if (!m.activity().equals(activity)) continue;
      if (m.minEmployees() != null && employees == null) unknownSize = true;
      else if ((employees == null ? 0 : employees) >= (m.minEmployees() == null ? 0 : m.minEmployees())) found.add(new Suggested(p.id(), m.confidence(), m.reason()));
    }
    Text2 warning = null;
    String kept = chosen == null ? initial : chosen;
    boolean among = false;
    for (Suggested s : found) among |= s.pack().equals(kept);
    if (unknownSize) warning = t("أدخل عدد الأجراء: اختيار الاتفاقية يتوقف عليه.", "Indiquez l'effectif : le choix de la convention en dépend.");
    else if (found.isEmpty()) warning = t("لا توجد اتفاقية قطاعية مبرمجة لهذا النشاط وهذا العدد. تثبّت من النظام المنطبق.", "Aucune convention sectorielle programmée pour cette activité et cet effectif. Vérifiez le régime applicable.");
    else if (!among) {
      Text2 name = packs.get(found.get(0).pack()).name();
      warning = t("قد تنطبق اتفاقية أخرى على هذا النشاط: " + name.ar() + ".", "Une autre convention peut s'appliquer à cette activité : " + name.fr() + ".");
    }
    return new Suggestion(initial, found, warning);
  }
}
