package tn.iustacausa.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/** Textes, questions, étapes, modèles et règles, lus une fois au démarrage. */
public final class Data {
  public record Option(String value, Text2 label, String term) {}
  public record Question(String id, String section, String kind, Text2 label, Text2 why, String term, List<Option> options, Boolean required) {
    boolean must() { return Boolean.TRUE.equals(required); }
  }
  public record Section(String id, Text2 title) {}
  public record StepDef(String id, Text2 title, Text2 aim, Text2 who, List<Text2> todo, List<String> questions, List<String> checks, List<String> topics, List<String> articles, List<String> templates, String plan) {}
  public record Evidence(String id, String group, List<String> motives, Text2 label, String proves) {}
  public record Goal(String id, Text2 title, Text2 meaning) {}
  public record Basis(List<String> topics, List<String> rules) {}
  public record Field(String id, Text2 label, String kind, Boolean required, Basis basis, String from) {
    public boolean must() { return Boolean.TRUE.equals(required); }
  }
  public record Template(String id, String group, Text2 title, Text2 when, List<Text2> mistakes, List<Field> fields, Text2 body) {}
  public record Law(String id, Text2 article, Text2 text, String status, String source) {
    static Law of(Rule r) { return r == null ? null : new Law(r.id(), r.article(), r.text(), r.status(), r.source()); }
  }
  public record Case(String id, String source, String number, String date, String topic, String side, String read, String status, Text2 text) {}
  public record Side(Text2 label, List<String> cases, Text2 effect) {}
  public record Trend(String id, Text2 title, List<Side> sides) {}
  public record Term(String id, Text2 name, String source, String status, Text2 def) {}
  public record SanctionDef(String id, Text2 label, long degree) {}

  public final RuleBook book;
  public final List<Section> sections, groups;
  public final List<Question> questions;
  public final Map<String, StepDef> steps = new LinkedHashMap<>();
  public final List<Evidence> evidence;
  public final List<Goal> goals;
  public final Map<String, Text2> stages, verdicts, labels, words;
  public final Map<String, SanctionDef> sanctions = new LinkedHashMap<>();
  public final List<Template> templates;
  public final List<String> identity;
  public final List<Law> articles;
  public final List<Case> cases;
  public final List<Trend> trends;
  public final Map<String, Term> glossary = new LinkedHashMap<>();
  public final List<Section> open;
  final List<Object> columns;
  final Object workspace;
  private final Map<String, Object> ui;

  public Data(String json) {
    Map<String, Object> d = Json.map(Json.parse(json));
    book = new RuleBook(Json.map(d.get("rules")));
    ui = Json.map(d.get("ui"));
    sections = all(d.get("sections"), (m) -> new Section(s(m, "id"), t(m, "title")));
    groups = all(d.get("groups"), (m) -> new Section(s(m, "id"), t(m, "title")));
    questions = all(d.get("questions"), (m) -> new Question(s(m, "id"), s(m, "section"), s(m, "kind"), t(m, "label"), t(m, "why"), s(m, "term"),
      m.get("options") == null ? null : all(m.get("options"), (o) -> new Option(s(o, "value"), t(o, "label"), s(o, "term"))), Json.bool(m, "required")));
    Json.map(d.get("steps")).forEach((id, o) -> {
      Map<String, Object> m = Json.map(o);
      steps.put(id, new StepDef(id, t(m, "title"), t(m, "aim"), t(m, "who"), texts(m.get("todo")), strings(m.get("questions")), strings(m.get("checks")), strings(m.get("topics")), strings(m.get("articles")), strings(m.get("templates")), s(m, "plan")));
    });
    evidence = all(d.get("evidence"), (m) -> new Evidence(s(m, "id"), s(m, "group"), strings(m.get("motives")), t(m, "label"), s(m, "proves")));
    goals = all(d.get("goals"), (m) -> new Goal(s(m, "id"), t(m, "title"), t(m, "meaning")));
    stages = named(d.get("stages"));
    verdicts = named(d.get("verdicts"));
    labels = named(d.get("labels"));
    words = named(d.get("words"));
    Json.map(d.get("sanctions")).forEach((id, o) -> sanctions.put(id, new SanctionDef(id, t(Json.map(o), "label"), Json.num(Json.map(o), "degree"))));
    templates = all(d.get("templates"), (m) -> new Template(s(m, "id"), s(m, "group"), t(m, "title"), t(m, "when"), texts(m.get("mistakes")), all(m.get("fields"), (x) -> {
      Map<String, Object> b = Json.map(x.get("basis"));
      return new Field(s(x, "id"), t(x, "label"), s(x, "kind"), Json.bool(x, "required"), b == null ? null : new Basis(b.get("topics") == null ? null : strings(b.get("topics")), b.get("rules") == null ? null : strings(b.get("rules"))), s(x, "from"));
    }), t(m, "body")));
    identity = strings(d.get("identity"));
    articles = all(d.get("articles"), (m) -> new Law(s(m, "id"), t(m, "article"), t(m, "text"), s(m, "status"), s(m, "source")));
    Map<String, Object> law = Json.map(d.get("caselaw"));
    cases = all(law.get("cases"), (m) -> new Case(s(m, "id"), s(m, "source"), s(m, "number"), s(m, "date"), s(m, "topic"), s(m, "side"), s(m, "read"), s(m, "status"), t(m, "text")));
    trends = all(law.get("trends"), (m) -> new Trend(s(m, "id"), t(m, "title"), all(m.get("sides"), (x) -> new Side(t(x, "label"), strings(x.get("cases")), t(x, "effect")))));
    Json.map(d.get("glossary")).forEach((id, o) -> { Map<String, Object> m = Json.map(o); glossary.put(id, new Term(id, Text2.from(m), s(m, "source"), s(m, "status"), t(m, "def"))); });
    open = all(d.get("open"), (m) -> new Section(s(m, "id"), t(m, "text")));
    columns = Json.list(d.get("columns"));
    workspace = d.get("workspace");
  }

  private static String s(Map<String, Object> m, String k) { return Json.str(m, k); }
  private static Text2 t(Map<String, Object> m, String k) { return Text2.from(m.get(k)); }
  static <T> List<T> all(Object o, Function<Map<String, Object>, T> f) { List<T> out = new ArrayList<>(); if (o != null) for (Object x : Json.list(o)) out.add(f.apply(Json.map(x))); return out; }
  static List<String> strings(Object o) { List<String> out = new ArrayList<>(); if (o != null) for (Object x : Json.list(o)) out.add((String) x); return out; }
  private static List<Text2> texts(Object o) { List<Text2> out = new ArrayList<>(); if (o != null) for (Object x : Json.list(o)) out.add(Text2.from(x)); return out; }
  private static Map<String, Text2> named(Object o) { Map<String, Text2> out = new LinkedHashMap<>(); Json.map(o).forEach((k, v) -> out.put(k, Text2.from(v))); return out; }

  public String ui(String key, String lang) {
    String x = Json.str(Json.map(ui.get(key)), lang);
    if (x == null) throw new IllegalArgumentException("texte absent : " + key);
    return x;
  }
  public boolean has(String key) { return ui.containsKey(key); }
  public Question question(String id) { for (Question q : questions) if (q.id().equals(id)) return q; return null; }
  public Template template(String id) { for (Template x : templates) if (x.id().equals(id)) return x; return null; }
  public Law article(String id) { for (Law x : articles) if (x.id().equals(id)) return x; return null; }
  public Case ruling(String id) { for (Case x : cases) if (x.id().equals(id)) return x; return null; }
}
