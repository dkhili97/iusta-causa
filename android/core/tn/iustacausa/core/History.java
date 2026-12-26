package tn.iustacausa.core;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** Journal des modifications d'un dossier : quoi, avant, après, quand. Enregistré au même format que sous Windows. */
public final class History {
  private History() {}
  public record Line(String label, String from, String to) {}
  /** Une série de frappes rapprochées forme une seule entrée. */
  private static final long MERGE_MS = 10 * 60_000L;
  private static final int MAX = 500;
  private static final String[] FIELDS = {"title", "agreement", "notes"}, MAPS = {"answers", "decisions", "options", "props", "evidence", "settlement", "identity"}, LISTS = {"tasks", "hearings", "rulings", "documents", "sanctions"};

  private static void change(List<Object> out, String path, Object from, Object to) {
    if (from == null && to == null || from != null && to != null && Json.write(from).equals(Json.write(to))) return;
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("path", path);
    if (from != null) m.put("from", from);
    if (to != null) m.put("to", to);
    out.add(m);
  }
  private static Map<String, Object> byId(Draft d, String k) { Map<String, Object> out = new LinkedHashMap<>(); for (Map<String, Object> x : d.items(k)) out.put(Json.str(x, "id"), x); return out; }

  public static List<Object> diff(Draft a, Draft b) {
    List<Object> out = new ArrayList<>();
    for (String k : FIELDS) change(out, k, a.m.get(k), b.m.get(k));
    for (String[] group : new String[][] {MAPS, LISTS}) for (String k : group) {
      Map<String, Object> x = group == MAPS ? a.part(k) : byId(a, k), y = group == MAPS ? b.part(k) : byId(b, k);
      Set<String> ids = new LinkedHashSet<>(x.keySet());
      ids.addAll(y.keySet());
      for (String id : ids) change(out, k + "." + id, x.get(id), y.get(id));
    }
    return out;
  }

  /** Réunit deux séries : on garde la première valeur d'avant et la dernière d'après. */
  static List<Object> merge(List<Object> old, List<Object> next) {
    Map<String, Object> all = new LinkedHashMap<>();
    for (Object c : old) all.put(Json.str(Json.map(c), "path"), c);
    for (Object o : next) {
      Map<String, Object> c = Json.map(o);
      String path = Json.str(c, "path");
      Map<String, Object> first = Json.map(all.remove(path));
      List<Object> m = new ArrayList<>();
      change(m, path, first != null ? first.get("from") : c.get("from"), c.get("to"));
      if (!m.isEmpty()) all.put(path, m.get(0));
    }
    return new ArrayList<>(all.values());
  }

  private static Map<String, Object> entry(String at, List<Object> changes) { Map<String, Object> m = new LinkedHashMap<>(); m.put("at", at); m.put("changes", changes); return m; }
  private static boolean apart(String a, String b) { try { return Instant.parse(a).toEpochMilli() - Instant.parse(b).toEpochMilli() >= MERGE_MS; } catch (DateTimeParseException e) { return false; } }

  /** Journal d'un dossier après un enregistrement, la plus récente entrée d'abord. */
  public static List<Object> recorded(List<Object> entries, Draft before, Draft after) {
    String at = after.text("updatedAt");
    List<Object> out = new ArrayList<>(entries);
    if (before == null) { out.add(0, entry(at, new ArrayList<>())); return out; }
    List<Object> changes = diff(before, after);
    if (changes.isEmpty()) return entries;
    Map<String, Object> last = out.isEmpty() ? null : Json.map(out.get(0));
    if (last == null || Json.list(last.get("changes")).isEmpty() || apart(at, Json.str(last, "at"))) {
      out.add(0, entry(at, changes));
      return out.size() > MAX ? new ArrayList<>(out.subList(0, MAX)) : out;
    }
    out.remove(0);
    List<Object> merged = merge(Json.list(last.get("changes")), changes);
    if (!merged.isEmpty()) out.add(0, entry(Json.str(last, "at"), merged));
    return out;
  }
  static boolean valid(Object o) {
    Map<String, Object> e = Json.map(o);
    if (Json.str(e, "at") == null || Json.list(e.get("changes")) == null) return false;
    for (Object c : Json.list(e.get("changes"))) if (Json.str(Json.map(c), "path") == null) return false;
    return true;
  }

  private interface Show { String of(Object x); }
  private static String text(Object x, Show show) {
    if (x == null || "".equals(x)) return "";
    String s = show.of(x).replaceAll(Texts.SPACE + "+", " ");
    return s.length() > 160 ? s.substring(0, 160) : s;
  }
  private static String js(Object x) {
    if (x instanceof Double n) return Listing.plain(n);
    if (x instanceof Collection<?> l) { List<String> out = new ArrayList<>(); for (Object y : l) out.add(js(y)); return Texts.join(out, ","); }
    return x instanceof Map ? "[object Object]" : String.valueOf(x);
  }
  private static String dots(String... parts) { List<String> out = new ArrayList<>(); for (String s : parts) if (!Texts.empty(s)) out.add(s); return Texts.join(out, " · "); }

  /** Traduit un changement en ligne lisible ; un identifiant inconnu garde un intitulé général. */
  public static Line describe(Data data, Object change, String lang, List<Listing.Column> properties) {
    Map<String, Object> c = Json.map(change);
    String path = Json.str(c, "path"), group = path.contains(".") ? path.substring(0, path.indexOf('.')) : path, id = path.substring(path.indexOf('.') + 1);
    String general = data.labels.containsKey(group) ? data.labels.get(group).in(lang) : group, label = general;
    Show word = (x) -> x instanceof String s && data.words.containsKey(s) ? data.words.get(s).in(lang) : js(x), show = History::js;
    switch (group) {
      case "answers" -> { Data.Question q = data.question(id); label = q == null ? id : q.label().in(lang); if (q != null) show = (x) -> Texts.answer(q, x, lang); }
      case "agreement" -> show = (x) -> { RuleBook.Pack p = data.book.packs.get(js(x)); return p == null ? js(x) : p.name().in(lang); };
      case "decisions" -> { Rule r = data.book.rule(id); label = general + " " + (r == null ? id : r.article().in(lang)); show = (x) -> word.of(Json.map(x).get("decision")); }
      case "props" -> { Listing.Column p = Listing.find(properties, id); if (p != null) label = p.name().in(lang); show = (x) -> p == null ? "" : Listing.text(Listing.cell(p, x), p, lang); }
      case "evidence" -> { for (Data.Evidence e : data.evidence) if (e.id().equals(id)) label = e.label().in(lang); show = word; }
      case "settlement" -> label = general + " (" + word.of(id) + ")";
      case "identity" -> { for (Data.Template x : data.templates) for (Data.Field f : x.fields()) if (label.equals(general) && f.id().equals(id)) label = f.label().in(lang); }
      case "options" -> show = (x) -> { if (!(x instanceof Map<?, ?> m)) return js(x); List<String> out = new ArrayList<>(); for (Object y : m.values()) out.add(js(y)); return Texts.join(out, " / "); };
      case "tasks" -> show = (x) -> { Map<String, Object> k = Json.map(x); String due = Json.str(k, "due"); return k.get("text") + (Texts.empty(due) ? "" : " (" + Texts.date(due) + ")") + (Boolean.TRUE.equals(k.get("done")) ? ", " + data.words.get("done").in(lang) : ""); };
      case "hearings" -> show = (x) -> { Map<String, Object> h = Json.map(x); return dots(Texts.date(Json.str(h, "date")), Json.str(h, "time"), in(data.stages, h.get("stage"), lang), Json.str(h, "court"), Json.str(h, "result")); };
      case "rulings" -> show = (x) -> { Map<String, Object> r = Json.map(x); return dots(Texts.date(Json.str(r, "date")), in(data.stages, r.get("stage"), lang), in(data.verdicts, r.get("verdict"), lang), Json.str(r, "amount")); };
      case "sanctions" -> show = (x) -> { Map<String, Object> s = Json.map(x); Data.SanctionDef k = data.sanctions.get(Json.str(s, "kind")); return dots(Texts.date(Json.str(s, "date")), k == null ? null : k.label().in(lang), Json.str(s, "facts")); };
      case "documents" -> show = (x) -> { Data.Template k = data.template(Json.str(Json.map(x), "template")); return k == null ? general : k.title().in(lang); };
      default -> { }
    }
    String from = text(c.get("from"), show), to = text(c.get("to"), show);
    if (group.equals("documents") && Objects.equals(from, to)) to += " (" + data.words.get("edited").in(lang) + ")";
    return new Line(label, from, to);
  }
  private static String in(Map<String, Text2> m, Object k, String lang) { Text2 x = m.get(k); return x == null ? null : x.in(lang); }
}
