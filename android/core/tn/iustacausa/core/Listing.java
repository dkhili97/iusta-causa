package tn.iustacausa.core;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.text.Collator;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

/** Base des dossiers : propriétés libres, filtres, tris et vues. Aucune règle de droit ici. Même format enregistré que sous Windows. */
public final class Listing {
  private Listing() {}
  /** Nom écrit par l'utilisateur (`plain`) ou fourni dans les deux langues (`both`). */
  public record Name(String plain, Text2 both) {
    public String in(String lang) { return both == null ? plain : both.in(lang); }
    static Name of(Object o) { return o instanceof String s ? s.isEmpty() ? null : new Name(s, null) : Text2.from(o) == null ? null : new Name(null, Text2.from(o)); }
    Object json() { if (both == null) return plain; Map<String, Object> m = new LinkedHashMap<>(); m.put("ar", both.ar()); m.put("fr", both.fr()); return m; }
  }
  public record Option(String id, Name label, String color) {}
  /** `computed` : colonne calculée par l'application, en lecture seule. */
  public record Column(String id, Name name, String type, List<Option> options, boolean computed, boolean money) {}
  public record Filter(String prop, String op, String value) {}
  public record Sort(String prop, boolean desc) {}
  public record View(String id, Name name, String kind, String match, List<Filter> filters, List<Sort> sorts, List<String> columns, String group) {}
  public record Workspace(List<Column> properties, List<View> views) {}
  public record Row(Draft draft, Facts.View facts, Map<String, Object> cells) {}
  public record Group(Option option, List<Row> rows) {}
  public record Due(Draft draft, String date, Name label, String kind, String taskId, String key) {}

  public static final String STATUS = "p_status", CLOSED = "closed";
  public static final List<String> TYPES = List.of("text", "number", "date", "select", "multi", "check"), COLORS = List.of("gray", "blue", "green", "ochre", "red", "teal");
  public static final Map<String, List<String>> OPS = new LinkedHashMap<>();
  static {
    OPS.put("text", List.of("contains", "is", "empty", "filled"));
    OPS.put("number", List.of("is", "gt", "lt", "empty", "filled"));
    OPS.put("date", List.of("within", "before", "after", "is", "empty", "filled"));
    OPS.put("select", List.of("is", "not", "empty", "filled"));
    OPS.put("multi", List.of("is", "not", "empty", "filled"));
    OPS.put("check", List.of("is"));
  }
  /** Ordre des textes. Android le remplace par celui de la langue, où « 2 » précède « 10 ». */
  public static Function<String, Comparator<Object>> order = (lang) -> Collator.getInstance(Locale.forLanguageTag(lang));

  private static Column column(Object o) {
    Map<String, Object> m = Json.map(o);
    if (m == null) return null;
    String id = Json.str(m, "id"), type = Json.str(m, "type");
    Name name = Name.of(m.get("name"));
    if (id == null || name == null || !TYPES.contains(type)) return null;
    List<Option> options = null;
    if (m.get("options") != null || type.equals("select") || type.equals("multi")) {
      if (Json.list(m.get("options")) == null) return null;
      options = new ArrayList<>();
      for (Object x : Json.list(m.get("options"))) {
        Map<String, Object> y = Json.map(x);
        Name label = y == null ? null : Name.of(y.get("label"));
        if (label == null || Json.str(y, "id") == null || !COLORS.contains(y.get("color"))) return null;
        options.add(new Option(Json.str(y, "id"), label, Json.str(y, "color")));
      }
    }
    return new Column(id, name, type, options, Boolean.TRUE.equals(m.get("computed")), Boolean.TRUE.equals(m.get("money")));
  }
  public static List<Column> computed(Data data) { List<Column> out = new ArrayList<>(); for (Object o : data.columns) out.add(column(o)); return out; }
  public static List<Column> columns(Data data, Workspace w) { List<Column> out = computed(data); out.addAll(w.properties()); return out; }
  public static Column find(List<Column> all, String id) { for (Column c : all) if (c.id().equals(id)) return c; return null; }

  /** Relit la configuration enregistrée. Une partie abîmée est écartée, le reste est gardé. */
  public static Workspace parse(Data data, Object o) {
    Map<String, Object> x = Json.map(o);
    if (x == null || Json.list(x.get("properties")) == null || Json.list(x.get("views")) == null) return x == data.workspace ? null : parse(data, data.workspace);
    Set<String> seen = new HashSet<>();
    for (Column c : computed(data)) seen.add(c.id());
    List<Column> properties = new ArrayList<>();
    for (Object p : Json.list(x.get("properties"))) { Column c = column(p); if (c != null && seen.add(c.id())) properties.add(c); }
    List<View> views = new ArrayList<>();
    for (Object y : Json.list(x.get("views"))) {
      Map<String, Object> v = Json.map(y);
      Name name = v == null ? null : Name.of(v.get("name"));
      if (name == null || Json.str(v, "id") == null) continue;
      List<Filter> filters = new ArrayList<>();
      for (Object z : items(v, "filters")) {
        Map<String, Object> f = Json.map(z);
        if (f == null || !seen.contains(f.get("prop")) || Json.str(f, "value") == null) continue;
        Column own = find(properties, Json.str(f, "prop"));
        boolean ok = false;
        for (Map.Entry<String, List<String>> e : OPS.entrySet()) ok |= (own == null || own.type().equals(e.getKey())) && e.getValue().contains(f.get("op"));
        if (ok) filters.add(new Filter(Json.str(f, "prop"), Json.str(f, "op"), Json.str(f, "value")));
      }
      List<Sort> sorts = new ArrayList<>();
      for (Object z : items(v, "sorts")) { Map<String, Object> s = Json.map(z); if (s != null && seen.contains(s.get("prop")) && Json.bool(s, "desc") != null) sorts.add(new Sort(Json.str(s, "prop"), Json.bool(s, "desc"))); }
      Set<String> shown = new LinkedHashSet<>(List.of("title"));
      for (Object z : items(v, "columns")) if (seen.contains(z)) shown.add((String) z);
      views.add(new View(Json.str(v, "id"), name, "board".equals(v.get("kind")) ? "board" : "table", "any".equals(v.get("match")) ? "any" : "all", filters, sorts, new ArrayList<>(shown), seen.contains(v.get("group")) ? Json.str(v, "group") : "stage"));
    }
    return new Workspace(properties, views.isEmpty() && o != data.workspace ? parse(data, data.workspace).views() : views);
  }
  private static List<Object> items(Map<String, Object> m, String k) { List<Object> l = Json.list(m.get(k)); return l == null ? List.of() : l; }
  private static Map<String, Object> obj(Object... kv) { Map<String, Object> m = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]); return m; }

  public static Map<String, Object> json(Workspace w) {
    List<Object> properties = new ArrayList<>(), views = new ArrayList<>();
    for (Column c : w.properties()) {
      Map<String, Object> m = obj("id", c.id(), "name", c.name().json(), "type", c.type());
      if (c.options() != null) { List<Object> l = new ArrayList<>(); for (Option o : c.options()) l.add(obj("id", o.id(), "label", o.label().json(), "color", o.color())); m.put("options", l); }
      properties.add(m);
    }
    for (View v : w.views()) {
      List<Object> filters = new ArrayList<>(), sorts = new ArrayList<>();
      for (Filter f : v.filters()) filters.add(obj("prop", f.prop(), "op", f.op(), "value", f.value()));
      for (Sort s : v.sorts()) sorts.add(obj("prop", s.prop(), "desc", s.desc()));
      views.add(obj("id", v.id(), "name", v.name().json(), "kind", v.kind(), "match", v.match(), "filters", filters, "sorts", sorts, "columns", new ArrayList<Object>(v.columns()), "group", v.group()));
    }
    return obj("properties", properties, "views", views);
  }

  /** Remplace, ajoute (identifiant nouveau) ou retire (`next` nul) une vue ou une propriété. */
  public static Workspace view(Workspace w, String id, View next) {
    List<View> out = new ArrayList<>();
    boolean found = false;
    for (View v : w.views()) if (!v.id().equals(id)) out.add(v); else { found = true; if (next != null) out.add(next); }
    if (!found && next != null) out.add(next);
    return new Workspace(w.properties(), out);
  }
  public static Workspace property(Workspace w, String id, Column next, String viewId) {
    List<Column> properties = new ArrayList<>();
    boolean found = false;
    for (Column c : w.properties()) if (!c.id().equals(id)) properties.add(c); else { found = true; if (next != null) properties.add(next); }
    if (!found && next != null) properties.add(next);
    List<View> views = new ArrayList<>();
    for (View v : w.views()) {
      List<String> columns = new ArrayList<>(v.columns());
      List<Filter> filters = new ArrayList<>(v.filters());
      List<Sort> sorts = new ArrayList<>(v.sorts());
      if (next == null) { columns.remove(id); filters.removeIf((f) -> f.prop().equals(id)); sorts.removeIf((s) -> s.prop().equals(id)); }
      else if (!found && v.id().equals(viewId)) columns.add(id);
      views.add(new View(v.id(), v.name(), v.kind(), v.match(), filters, sorts, columns, next == null && v.group().equals(id) ? "stage" : v.group()));
    }
    return new Workspace(properties, views);
  }

  private static boolean known(Column p, Object id) { if (p.options() != null) for (Option o : p.options()) if (o.id().equals(id)) return true; return false; }
  /** Une valeur dont le type ne correspond plus à sa propriété est traitée comme vide. */
  public static Object cell(Column p, Object x) {
    switch (p.type()) {
      case "check": return Boolean.TRUE.equals(x);
      case "number": return x instanceof Number n ? (Object) n.doubleValue() : null;
      case "multi":
        List<Object> ids = new ArrayList<>();
        if (x instanceof List<?> l) for (Object o : l) if (known(p, o)) ids.add(o);
        return ids.isEmpty() ? null : ids;
      default:
        if (!(x instanceof String s) || s.isEmpty()) return null;
        return p.type().equals("date") ? Dates.isDate(s) ? s : null : p.type().equals("select") ? known(p, s) ? s : null : s;
    }
  }

  private static Double dinars(BigInteger x) { return x.doubleValue() / 1000; }
  public static Row row(Data data, Draft d, List<Column> properties, String today) {
    Facts.View f = Facts.of(data, d, today);
    Map<String, Object> c = new LinkedHashMap<>();
    c.put("title", Texts.empty(d.title()) ? null : d.title());
    for (String k : new String[] {"stage", "motive", "activity"}) c.put(k, d.known(k));
    c.put("agreement", d.agreement());
    c.put("progress", f.questions() == 0 ? 0.0 : (double) Math.round((double) f.answered() / f.questions() * 100));
    c.put("breaches", f.ev() == null ? null : (double) f.breaches());
    c.put("toCheck", f.ev() == null ? null : (double) f.toCheck());
    c.put("riskMin", f.risk() == null ? null : dinars(f.risk().min()));
    c.put("riskMax", f.risk() == null ? null : dinars(f.risk().max()));
    String deadline = f.next() == null ? null : f.next().date(), task = null;
    for (Court.Event e : f.court()) if (e.open() && (deadline == null || e.date().compareTo(deadline) < 0)) deadline = e.date();
    for (Map<String, Object> k : d.items("tasks")) { String due = Json.str(k, "due"); if (!Boolean.TRUE.equals(k.get("done")) && !Texts.empty(due) && (task == null || due.compareTo(task) < 0)) task = due; }
    c.put("deadline", deadline);
    c.put("task", task);
    c.put("hireDate", d.known("hireDate"));
    c.put("terminationDate", "after".equals(d.known("stage")) ? d.known("terminationDate") : null);
    c.put("created", head(d.text("createdAt")));
    c.put("updated", head(d.text("updatedAt")));
    for (Column p : properties) c.put(p.id(), cell(p, d.part("props").get(p.id())));
    return new Row(d, f, c);
  }
  private static String head(String s) { return s.length() > 10 ? s.substring(0, 10) : s; }

  private static final Pattern MARKS = Pattern.compile("\\p{M}");
  static String fold(String s) {
    return MARKS.matcher(Normalizer.normalize(s, Normalizer.Form.NFKD)).replaceAll("").toLowerCase(Locale.ROOT).replaceAll("[أإآ]", "ا").replace('ة', 'ه').replace('ى', 'ي');
  }
  static String plain(double n) { return BigDecimal.valueOf(n).stripTrailingZeros().toPlainString(); }

  private static boolean matches(Object cell, Column c, Filter f, String today) {
    if (f.op().equals("empty")) return cell == null;
    if (f.op().equals("filled")) return cell != null;
    if (c.type().equals("check")) return Boolean.TRUE.equals(cell) == f.value().equals("yes");
    // Un critère pas encore rempli ne cache rien.
    if (f.value().isEmpty()) return true;
    boolean is = f.op().equals("is");
    switch (c.type()) {
      case "number":
        double n;
        try { n = Double.parseDouble(Texts.trim(f.value())); } catch (NumberFormatException e) { return true; }
        if (Double.isNaN(n) || Double.isInfinite(n)) return true;
        return cell instanceof Double x && (f.op().equals("gt") ? x > n : f.op().equals("lt") ? x < n : x == n);
      case "multi": return (cell instanceof List<?> l && l.contains(f.value())) == is;
      case "select": return f.value().equals(cell) == is;
      default:
    }
    if (cell == null) return false;
    String s = String.valueOf(cell);
    if (c.type().equals("date")) {
      if (f.op().equals("within")) return !f.value().matches("[0-9]{1,4}") || s.compareTo(Dates.addDays(today, Long.parseLong(f.value()))) <= 0;
      return f.op().equals("before") ? s.compareTo(f.value()) < 0 : f.op().equals("after") ? s.compareTo(f.value()) > 0 : s.equals(f.value());
    }
    return is ? fold(s).equals(fold(f.value())) : fold(s).contains(fold(f.value()));
  }

  public static String text(Object cell, Column c, String lang) {
    if (cell == null || cell instanceof Boolean) return "";
    if (c.options() != null) {
      List<String> out = new ArrayList<>();
      for (Object id : cell instanceof List<?> l ? l : List.of(cell)) { Option o = option(c, id); out.add(o == null ? "" : o.label().in(lang)); }
      return Texts.join(out, " ");
    }
    return cell instanceof Double n ? plain(n) : String.valueOf(cell);
  }
  public static Option option(Column c, Object id) { if (c != null && c.options() != null) for (Option o : c.options()) if (o.id().equals(id)) return o; return null; }

  private static int compare(Object a, Object b, Column c, String lang) {
    if (a instanceof Double x && b instanceof Double y) return Double.compare(x, y);
    if (a instanceof Boolean x && b instanceof Boolean y) return Boolean.compare(x, y);
    // Ordre des options tel que l'utilisateur l'a défini.
    if (c.options() != null) return rank(a, c) - rank(b, c);
    return order.apply(lang).compare(String.valueOf(a), String.valueOf(b));
  }
  private static int rank(Object x, Column c) { Object id = x instanceof List<?> l ? l.get(0) : x; for (int i = 0; i < c.options().size(); i++) if (c.options().get(i).id().equals(id)) return i; return -1; }

  public static List<Row> apply(List<Row> rows, View view, List<Column> columns, String today, String search, String lang) {
    List<String> words = new ArrayList<>();
    for (String w : fold(search).split(Texts.SPACE + "+")) if (!w.isEmpty()) words.add(w);
    List<Row> out = new ArrayList<>();
    for (Row r : rows) {
      if (!words.isEmpty()) {
        // Texte cherchable : titre, notes, tâches et propriétés.
        List<String> parts = new ArrayList<>(Arrays.asList(r.draft().title(), r.draft().text("notes") == null ? "" : r.draft().text("notes")));
        for (Map<String, Object> k : r.draft().items("tasks")) parts.add(Json.str(k, "text"));
        for (Column c : columns) parts.add(text(r.cells().get(c.id()), c, lang));
        String all = fold(Texts.join(parts, " "));
        boolean every = true;
        for (String w : words) every &= all.contains(w);
        if (!every) continue;
      }
      int tests = 0, hits = 0;
      for (Filter f : view.filters()) { Column c = find(columns, f.prop()); if (c != null) { tests++; if (matches(r.cells().get(f.prop()), c, f, today)) hits++; } }
      if (tests == 0 || (view.match().equals("any") ? hits > 0 : hits == tests)) out.add(r);
    }
    out.sort((a, b) -> {
      for (Sort s : view.sorts()) {
        Column c = find(columns, s.prop());
        if (c == null) continue;
        Object x = a.cells().get(s.prop()), y = b.cells().get(s.prop());
        // Les vides restent en bas, quel que soit le sens.
        if (x == null && y == null) continue;
        if (x == null || y == null) return x == null ? 1 : -1;
        int n = compare(x, y, c, lang);
        if (n != 0) return s.desc() ? -n : n;
      }
      // Départage stable : modifier un dossier ne le fait pas sauter de ligne.
      return b.draft().text("createdAt").compareTo(a.draft().text("createdAt"));
    });
    return out;
  }

  /** Colonnes du suivi, options d'abord puis « sans valeur ». */
  public static List<Group> groups(List<Row> rows, Column c) {
    List<Group> out = new ArrayList<>();
    if (c.options() != null) for (Option o : c.options()) { List<Row> l = new ArrayList<>(); for (Row r : rows) if (o.id().equals(r.cells().get(c.id()))) l.add(r); out.add(new Group(o, l)); }
    List<Row> none = new ArrayList<>();
    for (Row r : rows) if (r.cells().get(c.id()) == null) none.add(r);
    out.add(new Group(null, none));
    return out;
  }

  public static boolean closed(Draft d) { return CLOSED.equals(d.part("props").get(STATUS)); }

  /** Échéances légales et tâches datées des dossiers ouverts, de la plus proche à la plus lointaine. */
  public static List<Due> agenda(List<Row> rows) {
    List<Due> out = new ArrayList<>();
    for (Row r : rows) {
      Draft d = r.draft();
      if (closed(d)) continue;
      Facts.Next n = r.facts().next();
      if (n != null) out.add(new Due(d, n.date(), new Name(null, n.label()), "legal", null, d.id() + "-legal"));
      for (Court.Event e : r.facts().court()) if (e.open()) out.add(new Due(d, e.date(), new Name(null, e.label()), e.kind().equals("hearing") ? "hearing" : "legal", null, d.id() + "-" + e.id()));
      for (Map<String, Object> k : d.items("tasks")) if (!Boolean.TRUE.equals(k.get("done")) && !Texts.empty(Json.str(k, "due"))) out.add(new Due(d, Json.str(k, "due"), new Name(Json.str(k, "text"), null), "task", Json.str(k, "id"), d.id() + "-" + k.get("id")));
    }
    out.sort((a, b) -> a.date().compareTo(b.date()));
    return out;
  }
}
