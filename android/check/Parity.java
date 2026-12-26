import java.io.BufferedReader;
import java.lang.reflect.RecordComponent;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import tn.iustacausa.core.*;

/** Compare le moteur Android au moteur Windows, dossier par dossier. Chaque ligne : { kind, input, today, expected }. */
public final class Parity {
  /** Tout résultat en objets simples ; une valeur absente ou nulle est omise des deux côtés. */
  static Object plain(Object o) throws ReflectiveOperationException {
    if (o == null || o instanceof String || o instanceof Boolean) return o;
    if (o instanceof BigInteger) return o.toString();
    if (o instanceof CaseFile f) return plain(f.all);
    if (o instanceof Draft d) return plain(d.m);
    if (o instanceof Number n) return n.doubleValue();
    if (o instanceof Map<?, ?> m) { Map<String, Object> out = new TreeMap<>(); for (var e : m.entrySet()) if (e.getValue() != null) out.put(String.valueOf(e.getKey()), plain(e.getValue())); return out; }
    if (o instanceof Collection<?> l) { List<Object> out = new ArrayList<>(); for (Object x : l) out.add(plain(x)); return out; }
    if (o instanceof Record r) {
      Map<String, Object> out = new TreeMap<>();
      for (RecordComponent c : r.getClass().getRecordComponents()) { Object v = c.getAccessor().invoke(r); if (v != null) out.put(c.getName().equals("fin") ? "final" : c.getName(), plain(v)); }
      return out;
    }
    throw new IllegalArgumentException(o.getClass().toString());
  }

  static String diff(String path, Object a, Object b) {
    if (Objects.equals(a, b)) return null;
    if (a instanceof Map<?, ?> x && b instanceof Map<?, ?> y) {
      Set<Object> keys = new TreeSet<>(x.keySet());
      keys.addAll(y.keySet());
      for (Object k : keys) { String d = diff(path + "." + k, x.get(k), y.get(k)); if (d != null) return d; }
    }
    if (a instanceof List<?> x && b instanceof List<?> y) {
      for (int i = 0; i < Math.min(x.size(), y.size()); i++) { String d = diff(path + "[" + i + "]", x.get(i), y.get(i)); if (d != null) return d; }
      return path + " : " + x.size() + " éléments au lieu de " + y.size();
    }
    return path + "\n    Android : " + a + "\n    Windows : " + b;
  }

  static Data data;
  static List<Library.Entry> library;
  static Map<String, Object> in(Map<String, Object> line) { return Json.map(line.get("input")); }
  static String today(Map<String, Object> line) { return (String) line.get("today"); }
  static String lang(Map<String, Object> line) { return Json.str(in(line), "lang"); }
  static Draft draft(Map<String, Object> line, String k) { return new Draft(Json.map(in(line).get(k))); }
  static List<Draft> drafts(Map<String, Object> line) { List<Draft> out = new ArrayList<>(); for (Object o : Json.list(in(line).get("drafts"))) out.add(new Draft(Json.map(o))); return out; }
  static String sha(byte[] b) { try { return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(b)); } catch (java.security.GeneralSecurityException e) { throw new IllegalStateException(e); } }

  static Object listing(Map<String, Object> line) {
    Listing.Workspace w = Listing.parse(data, null);
    List<Listing.Column> columns = Listing.columns(data, w);
    List<Listing.Row> rows = new ArrayList<>();
    List<Object> cells = new ArrayList<>(), views = new ArrayList<>(), groups = new ArrayList<>(), due = new ArrayList<>();
    for (Draft d : drafts(line)) { Listing.Row r = Listing.row(data, d, w.properties(), today(line)); rows.add(r); cells.add(r.cells()); }
    Map<String, Object> raw = new HashMap<>(Map.of("properties", Json.list(Listing.json(w).get("properties")), "views", in(line).get("views")));
    for (Listing.View v : Listing.parse(data, raw).views()) { List<Object> ids = new ArrayList<>(); for (Listing.Row r : Listing.apply(rows, v, columns, today(line), Json.str(in(line), "search"), lang(line))) ids.add(r.draft().id()); views.add(ids); }
    for (Listing.Group g : Listing.groups(rows, Listing.find(columns, "p_status"))) groups.add(g.rows().size());
    for (Listing.Due x : Listing.agenda(rows)) { Map<String, Object> m = new HashMap<>(Map.of("date", x.date(), "label", x.label().in(lang(line)), "kind", x.kind(), "key", x.key(), "id", x.draft().id())); m.put("taskId", x.taskId()); due.add(m); }
    return Map.of("cells", cells, "views", views, "groups", groups, "agenda", due);
  }

  static Object attempt(String kind, Map<String, Object> line, RuleBook book) throws ReflectiveOperationException {
    boolean refused = line.get("expected") instanceof Map<?, ?> m && Boolean.TRUE.equals(m.get("refused"));
    try {
      return plain(answer(kind, line, book));
    } catch (IllegalArgumentException | IllegalStateException e) {
      if (refused) return Map.of("refused", true);
      throw e;
    }
  }

  static Object answer(String kind, Map<String, Object> line, RuleBook book) {
    return switch (kind) {
      case "engine" -> Engine.evaluate(new CaseFile(Json.map(line.get("input"))), (String) line.get("today"), book);
      case "facts" -> Facts.of(data, new Draft(in(line)), today(line));
      case "path" -> { Draft d = new Draft(in(line)); Path.Route p = Path.build(data, d, today(line)); yield Map.of("path", p, "opinion", Path.opinion(data, d, p, today(line))); }
      case "chances" -> { Draft d = new Draft(in(line)); Map<String, Object> m = new HashMap<>(); m.put("chances", Chances.of(data, d, today(line))); m.put("arguments", Chances.arguments(data, d, today(line)));
        m.put("settlement", Chances.settlement(Facts.of(data, d, today(line)).risk(), Json.str(d.part("settlement"), "offer"), Json.str(d.part("settlement"), "costs"))); yield m; }
      case "whatIf" -> Chances.whatIf(data, draft(line, "d"), Json.str(in(line), "goal"), today(line));
      case "report" -> { Docs.Doc a = Report.full(data, draft(line, "d"), lang(line), today(line)), b = Report.audit(data, draft(line, "d"), lang(line), today(line)); yield Map.of("a", a, "b", b, "word", List.of(sha(Docs.word(a)), sha(Docs.word(b)))); }
      case "document" -> { Data.Template tpl = data.template(Json.str(in(line), "tpl")); Map<String, Object> s = Docs.create("x", tpl, draft(line, "d"), lang(line), today(line)), values = new LinkedHashMap<>(Json.map(s.get("values")));
        values.put("facts", "Ligne 1\n- a\n- b\n\n12/03 عربي 5"); values.put("reasons", " "); Docs.Doc doc = Docs.render(tpl, values, lang(line), today(line), Json.bool(in(line), "draft"), null);
        yield Map.of("s", s, "mentions", Docs.mentions(tpl, values, null, lang(line)), "doc", doc, "word", sha(Docs.word(doc))); }
      case "court" -> { Draft d = new Draft(in(line)); List<Object> erased = new ArrayList<>(); Rule r = data.book.resolve("sanction.erase", d.agreement(), today(line), d.decisions());
        for (Map<String, Object> s : d.items("sanctions")) { String x = Court.erasedOn(data, s, d.items("sanctions"), r); erased.add(x == null ? "jamais" : x); } yield Map.of("warnings", Court.warnings(d), "erased", erased); }
      case "history" -> { List<Object> entries = History.recorded(Json.list(in(line).get("log")), draft(line, "before"), draft(line, "after")), out = new ArrayList<>();
        if (!entries.isEmpty()) for (Object c : Json.list(Json.map(entries.get(0)).get("changes"))) out.add(History.describe(data, c, lang(line), Listing.parse(data, null).properties())); yield Map.of("entries", entries, "lines", out); }
      case "listing" -> listing(line);
      case "feedback" -> { List<Feedback.Signal> s = Feedback.signals(data, drafts(line), today(line)); yield Map.of("signals", s, "notes", Feedback.sync(Feedback.sync(List.of(), s.subList(Math.min(3, s.size()), s.size()), "2026-01-01", "1"), s, today(line), "2")); }
      case "exchange" -> Exchange.read(Json.str(in(line), "text"));
      case "valid" -> Map.of("ok", Draft.valid(in(line).get("x")));
      case "workspace" -> Listing.json(Listing.parse(data, in(line).get("x")));
      case "library" -> { List<Object> ids = new ArrayList<>(); for (Library.Entry e : Library.search(library, Json.str(in(line), "q"), Json.str(in(line), "kind"), Json.str(in(line), "status"))) ids.add(e.id()); yield Map.of("ids", ids); }
      case "month" -> { String m = Json.str(in(line), "month"); yield Map.of("grid", Court.month(m), "next", Court.shift(m, 1), "back", Court.shift(m, -13)); }
      case "samples" -> { int[] n = {0}; List<Object> l = new ArrayList<>(); for (Draft d : Samples.make(lang(line), today(line), "2026-06-15T10:00:00.000Z", () -> String.valueOf(n[0]++))) l.add(d.m); yield Map.of("list", l); }
      case "appeal" -> { Map<String, Object> in = Json.map(line.get("input")); yield Deadlines.appeal(book, Json.str(in, "topic"), Json.str(in, "date"), Json.list(in.get("holidays"))); }
      default -> throw new IllegalArgumentException(kind);
    };
  }

  public static void main(String[] args) throws Exception {
    System.setOut(new java.io.PrintStream(System.out, true, StandardCharsets.UTF_8));
    data = new Data(Files.readString(java.nio.file.Path.of(args[0])));
    library = Library.build(data);
    RuleBook book = data.book;
    Map<String, int[]> count = new TreeMap<>();
    int shown = 0;
    try (BufferedReader in = Files.newBufferedReader(java.nio.file.Path.of(args[1]))) {
      for (String s; (s = in.readLine()) != null; ) {
        Map<String, Object> line = Json.map(Json.parse(s));
        String kind = (String) line.get("kind"), d;
        try { d = diff("", attempt(kind, line, book), plain(line.get("expected"))); } catch (RuntimeException e) { d = " exception " + e + " " + e.getStackTrace()[0]; }
        int[] n = count.computeIfAbsent(kind, (k) -> new int[2]);
        n[0]++;
        if (d != null) { n[1]++; if (n[1] <= 2 && shown++ < 24) System.out.println("DIFFÉRENCE " + kind + d); }
      }
    }
    int bad = 0;
    for (var e : count.entrySet()) { System.out.println(e.getKey() + " : " + e.getValue()[0] + " comparés, " + e.getValue()[1] + " différences"); bad += e.getValue()[1]; }
    if (bad > 0 || count.isEmpty()) System.exit(1);
  }
}
