package tn.iustacausa.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Copie de tous les dossiers dans un fichier texte lisible par la version Windows et par la version Android. */
public final class Exchange {
  private Exchange() {}
  public record Content(List<Draft> cases, Map<String, List<Object>> history, Object workspace) {}
  private static final String FORMAT = "iusta-causa";
  private static final long VERSION = 1;
  public static final int MAX_CASE = 1_000_000;

  public static boolean caseId(String x) { return x != null && x.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"); }

  public static String write(List<Draft> cases, Map<String, List<Object>> history, Object workspace, String at) {
    Map<String, Object> m = new LinkedHashMap<>();
    List<Object> list = new ArrayList<>();
    for (Draft d : cases) list.add(d.m);
    m.put("format", FORMAT);
    m.put("version", VERSION);
    m.put("at", at);
    m.put("cases", list);
    m.put("history", history);
    m.put("workspace", workspace);
    return Json.write(m);
  }

  /** Refuse tout le fichier au premier dossier illisible : une copie incomplète ne doit pas passer pour entière. */
  public static Content read(String text) {
    Map<String, Object> x = Json.map(Json.parse(text.startsWith("\ufeff") ? text.substring(1) : text));
    if (x == null || !FORMAT.equals(x.get("format")) || Json.num(x, "version") == null || Json.num(x, "version") < 1 || Json.num(x, "version") > VERSION || Json.list(x.get("cases")) == null) throw new IllegalArgumentException("copie illisible: format refusé");
    Map<String, Draft> cases = new LinkedHashMap<>();
    for (Object c : Json.list(x.get("cases"))) {
      if (!Draft.valid(c) || !caseId(Json.str(Json.map(c), "id")) || Json.write(c).length() > MAX_CASE) throw new IllegalArgumentException("copie illisible: dossier refusé");
      Draft d = new Draft(Json.map(c));
      if (cases.put(d.id(), d) != null) throw new IllegalArgumentException("copie illisible: dossier en double");
    }
    Map<String, List<Object>> history = new LinkedHashMap<>();
    if (Json.map(x.get("history")) != null) for (Map.Entry<String, Object> e : Json.map(x.get("history")).entrySet()) {
      List<Object> l = Json.list(e.getValue());
      boolean ok = l != null && cases.containsKey(e.getKey());
      if (ok) for (Object o : l) ok &= History.valid(o);
      if (ok) history.put(e.getKey(), l);
    }
    return new Content(new ArrayList<>(cases.values()), history, x.get("workspace"));
  }
}
