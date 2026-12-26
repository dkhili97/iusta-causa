package tn.iustacausa.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Dossier tel qu'il est enregistré, même format que sous Windows. Une modification passe par `edit()`, jamais sur place. */
public final class Draft {
  public final Map<String, Object> m;
  Facts facts;
  public Draft(Map<String, Object> m) { this.m = m; }

  public static Draft create(String id, String now) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", id);
    m.put("title", "");
    m.put("agreement", "cadre");
    for (String k : new String[] {"answers", "decisions", "options"}) m.put(k, new LinkedHashMap<String, Object>());
    m.put("createdAt", now);
    m.put("updatedAt", now);
    return new Draft(m);
  }
  public Draft edit() { return new Draft(Json.map(Json.copy(m))); }
  public Draft with(Map<String, Object> answers) { Map<String, Object> x = new LinkedHashMap<>(m); x.put("answers", answers); return new Draft(x); }

  public String id() { return Json.str(m, "id"); }
  public String title() { return Json.str(m, "title"); }
  public String agreement() { return Json.str(m, "agreement"); }
  public String text(String k) { return Json.str(m, k); }
  public Map<String, Object> answers() { return Json.map(m.get("answers")); }
  public Map<String, Object> decisions() { return Json.map(m.get("decisions")); }
  public Map<String, Object> options() { return Json.map(m.get("options")); }
  /** Partie facultative en lecture : vide si absente. */
  public Map<String, Object> part(String k) { Map<String, Object> x = Json.map(m.get(k)); return x == null ? new LinkedHashMap<>() : x; }
  /** Partie facultative à modifier : créée si absente. */
  public Map<String, Object> need(String k) { Map<String, Object> x = Json.map(m.get(k)); if (x == null) m.put(k, x = new LinkedHashMap<>()); return x; }
  public List<Map<String, Object>> items(String k) { List<Map<String, Object>> out = new ArrayList<>(); List<Object> l = Json.list(m.get(k)); if (l != null) for (Object o : l) out.add(Json.map(o)); return out; }
  public List<Object> needList(String k) { List<Object> x = Json.list(m.get(k)); if (x == null) m.put(k, x = new ArrayList<>()); return x; }
  public String evidence(String id) { return Json.str(part("evidence"), id); }
  public boolean sample() { return Boolean.TRUE.equals(m.get("sample")); }
  /** Réponse écrite, connue et non vide. */
  public String known(String id) { String v = Json.str(answers(), id); return v == null || v.isEmpty() || v.equals("unknown") ? null : v; }
  public boolean is(String id, Object v) { return v.equals(answers().get(id)); }

  private static boolean texts(Object o) {
    if (o == null) return true;
    Map<String, Object> x = Json.map(o);
    if (x == null) return false;
    for (Object v : x.values()) if (!(v instanceof String)) return false;
    return true;
  }
  private interface Test { boolean ok(Map<String, Object> x); }
  private static boolean every(Object o, Test t) {
    if (o == null) return true;
    if (Json.list(o) == null) return false;
    for (Object v : Json.list(o)) { Map<String, Object> x = Json.map(v); if (x == null || Json.str(x, "id") == null || !t.ok(x)) return false; }
    return true;
  }
  private static boolean day(Map<String, Object> x, String k) { return Dates.isDate(Json.str(x, k)); }

  /** Contrôle minimal d'un dossier relu depuis le téléphone. */
  public static boolean valid(Object o) {
    Map<String, Object> d = Json.map(o);
    if (d == null) return false;
    for (String k : new String[] {"id", "title", "agreement", "updatedAt", "createdAt"}) if (Json.str(d, k) == null) return false;
    for (String k : new String[] {"answers", "decisions", "options"}) if (Json.map(d.get(k)) == null) return false;
    return (d.get("props") == null || Json.map(d.get("props")) != null) && (d.get("notes") == null || Json.str(d, "notes") != null)
      && texts(d.get("evidence")) && texts(d.get("settlement")) && texts(d.get("identity"))
      && every(d.get("sanctions"), (s) -> day(s, "date") && (s.get("factDate") == null || day(s, "factDate"))) && every(d.get("hearings"), (h) -> day(h, "date")) && every(d.get("rulings"), (r) -> day(r, "date"))
      && every(d.get("documents"), (x) -> Json.str(x, "template") != null && ("ar".equals(x.get("lang")) || "fr".equals(x.get("lang"))) && x.get("values") != null && texts(x.get("values")))
      && every(d.get("tasks"), (k) -> Json.str(k, "text") != null && Json.bool(k, "done") != null);
  }
}
