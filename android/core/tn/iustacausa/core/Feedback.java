package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Registre unique des erreurs détectées et des suggestions. Jamais de donnée personnelle : ni nom, ni titre de dossier, ni montant. */
public final class Feedback {
  private Feedback() {}
  public static final List<String> USER_KINDS = List.of("idea", "bug", "legal"), KINDS = List.of("idea", "bug", "legal", "error", "gap", "unknown", "rule", "override", "verdict"), STATUSES = List.of("new", "planned", "done", "rejected"), PRIORITIES = List.of("high", "medium", "low");
  public record Signal(String key, String kind, String priority, String area, Text2 text, int count) {}
  private static final int MAX = 500;
  private static final Pattern MAIL = Pattern.compile("[A-Za-z0-9_.+-]+@[A-Za-z0-9_-]+\\.[A-Za-z0-9_.]+"), PATH = Pattern.compile("[A-Za-z]:[\\\\/][^\\t\\n\\r \\u00a0\"')]+|/(?:home|Users)/[^\\t\\n\\r \\u00a0\"')]+"), DIGITS = Pattern.compile("[0-9](?:[\\t\\n\\r \\u00a0\\u202f.-]?[0-9]){6,}");

  private static boolean text(Object x, int max) { return x instanceof String s && s.length() <= max; }
  public static boolean valid(Object o) {
    Map<String, Object> n = Json.map(o);
    Map<String, Object> x = n == null ? null : Json.map(n.get("text"));
    return x != null && text(n.get("id"), 120) && KINDS.contains(n.get("kind")) && STATUSES.contains(n.get("status")) && PRIORITIES.contains(n.get("priority")) && text(n.get("area"), 60) && text(x.get("ar"), 4000) && text(x.get("fr"), 4000)
      && Json.num(n, "count") != null && text(n.get("firstOn"), 10) && text(n.get("lastOn"), 10) && text(n.get("version"), 30) && (n.get("detail") == null || text(n.get("detail"), 4000)) && (n.get("answer") == null || text(n.get("answer"), 4000));
  }

  /** Retire adresses, chemins, longs numéros et noms connus du dossier. */
  public static String scrub(String text, Collection<String> names) {
    Set<String> known = new LinkedHashSet<>();
    for (String n : names) if (n != null && Texts.trim(n).length() >= 3) known.add(Texts.trim(n));
    List<String> longest = new ArrayList<>(known);
    longest.sort((a, b) -> b.length() - a.length());
    String s = text;
    for (String n : longest) s = s.replace(n, "[…]");
    return DIGITS.matcher(PATH.matcher(MAIL.matcher(s).replaceAll("[…]")).replaceAll("[…]")).replaceAll("[…]");
  }
  /** Noms saisis dans les dossiers : à masquer s'ils apparaissent dans une suggestion. */
  public static List<String> names(List<Draft> drafts) {
    List<String> out = new ArrayList<>();
    for (Draft d : drafts) { out.add(d.title()); for (String k : new String[] {"company", "companyAddress", "signer", "worker", "workerAddress"}) out.add(Json.str(d.part("identity"), k)); }
    return out;
  }

  private static Map<String, Object> note(String id, String kind, String priority, String area, Text2 text, String detail, int count, String today, String version) {
    Map<String, Object> n = new LinkedHashMap<>(), x = new LinkedHashMap<>();
    x.put("ar", text.ar());
    x.put("fr", text.fr());
    n.put("id", id);
    n.put("kind", kind);
    n.put("status", "new");
    n.put("priority", priority);
    n.put("area", area);
    n.put("text", x);
    if (detail != null) n.put("detail", detail);
    n.put("count", (long) count);
    n.put("firstOn", today);
    n.put("lastOn", today);
    n.put("version", version);
    return n;
  }
  private static String area(String s) { String x = s.replaceAll("[^A-Za-z0-9_/:-]", ""); return x.length() > 60 ? x.substring(0, 60) : x; }

  /** Défaut du programme : le message peut citer une donnée, seuls le type et l'endroit du code sont gardés. */
  public static List<Object> crash(List<Object> notes, Throwable e, String area, String today, String version) {
    StringBuilder where = new StringBuilder();
    int n = 0;
    for (Throwable x = e; x != null && n < 6; x = x.getCause()) for (StackTraceElement s : x.getStackTrace()) if (s.getClassName().startsWith("tn.iustacausa") && n < 6) { where.append(n++ == 0 ? "" : " < ").append(s.getFileName()).append(':').append(s.getLineNumber()); }
    String name = e.getClass().getSimpleName(), id = ("auto:error:" + name + ":" + where.toString().replaceAll("[0-9]+", "#") + ":" + area(area)).replace(' ', '_');
    if (id.length() > 111) id = id.substring(0, 111);
    List<Object> out = new ArrayList<>();
    boolean found = false;
    for (Object o : notes) {
      Map<String, Object> x = new LinkedHashMap<>(Json.map(o));
      if (id.equals(x.get("id"))) {
        found = true;
        x.put("count", Json.num(x, "count") + 1);
        x.put("lastOn", today);
        x.put("version", version);
        if ("done".equals(x.get("status"))) { x.put("status", "new"); x.put("again", true); }
      }
      out.add(x);
    }
    if (!found && out.size() < MAX) out.add(note(id, "error", "high", area(area), t("خلل في البرنامج: " + name, "Défaut du programme : " + name), name + "\n" + where, 1, today, version));
    return out;
  }

  public static List<Object> idea(List<Object> notes, String id, String kind, String priority, String area, String raw, String today, String version) {
    String s = Texts.trim(scrub(raw, List.of()));
    if (!USER_KINDS.contains(kind) || !PRIORITIES.contains(priority) || s.isEmpty() || s.length() > 4000) throw new IllegalArgumentException("suggestion invalide");
    if (notes.size() >= MAX) throw new IllegalStateException("registre plein");
    List<Object> out = new ArrayList<>(notes);
    out.add(note(id, kind, priority, area(area), t(s, s), null, 1, today, version));
    return out;
  }

  /** Remplace le constat précédent. Un constat disparu s'efface, sauf si quelqu'un l'a déjà traité. */
  public static List<Object> sync(List<Object> notes, List<Signal> signals, String today, String version) {
    Map<String, Signal> now = new LinkedHashMap<>();
    for (Signal s : signals) now.put("auto:" + s.key(), s);
    List<Object> out = new ArrayList<>();
    for (Object o : notes) {
      Map<String, Object> n = Json.map(o), x = Json.map(n.get("text"));
      String id = Json.str(n, "id");
      Signal s = now.remove(id);
      if (s == null && id.startsWith("auto:") && !"error".equals(n.get("kind")) && "new".equals(n.get("status"))) continue;
      if (s != null && (Json.num(n, "count") != s.count() || !s.text().fr().equals(x.get("fr")) || !s.text().ar().equals(x.get("ar")))) {
        n = new LinkedHashMap<>(n);
        x = new LinkedHashMap<>();
        x.put("ar", s.text().ar());
        x.put("fr", s.text().fr());
        n.put("text", x);
        n.put("count", (long) s.count());
        n.put("lastOn", today);
      }
      out.add(n);
    }
    for (Map.Entry<String, Signal> e : now.entrySet()) { Signal s = e.getValue(); if (out.size() < MAX) out.add(note(e.getKey(), s.kind(), s.priority(), s.area(), s.text(), null, s.count(), today, version)); }
    return out;
  }

  /** Ce que les dossiers révèlent sur l'application elle-même. Compte des dossiers, jamais leur identité. */
  public static List<Signal> signals(Data data, List<Draft> drafts, String today) {
    Map<String, Signal> all = new LinkedHashMap<>();
    for (Draft d : drafts) {
      if (d.sample()) continue;
      Facts.View f = Facts.of(data, d, today);
      for (Data.Question q : Questions.visible(data, d.answers())) if ("unknown".equals(d.answers().get(q.id()))) add(all, "unknown:" + q.id(), "unknown", "low", "case/questions", "جواب «لا أعرف» متكرر: " + q.label().ar(), "Réponse « Inconnu » répétée : " + q.label().fr());
      // Les autres erreurs d'estimation viennent d'une saisie à corriger, pas d'une lacune de l'application.
      if (f.raw() != null) for (Text2 e : f.raw().estimate().errors()) if (e.fr().contains("non programmé")) { add(all, "gap:trial", "gap", "medium", "case/estimate", "وضعية غير مبرمجة: الإنهاء خلال فترة التجربة", "Situation non programmée : rupture pendant l'essai"); break; }
      if (f.ev() != null) {
        for (Audit.Result c : f.ev().checks()) if (c.status().equals("open")) add(all, "gap:" + c.id(), "gap", "medium", "case/procedure", "نقطة غير محسومة: " + c.title().ar(), "Point non tranché : " + c.title().fr());
        Set<String> sources = new LinkedHashSet<>();
        for (Facts.Used u : Facts.used(f.ev())) if (u.inEstimate() && !u.rule().official()) sources.add(u.rule().source());
        for (String id : sources) { RuleBook.Source s = data.book.sources.get(id); add(all, "rule:" + id, "rule", "medium", "case/rules", "مبلغ محسوب بقواعد غير رسمية: " + s.ar(), "Montant calculé avec des règles non officielles : " + s.fr()); }
      }
      for (String id : d.decisions().keySet()) { Rule r = data.book.rule(id); if (r != null && "reject".equals(RuleBook.decision(d.decisions(), id))) add(all, "override:" + id, "override", "medium", "case/rules", "قاعدة رفضها المستعمل: " + r.article().ar(), "Règle rejetée par l'utilisateur : " + r.article().fr()); }
      for (Map<String, Object> r : d.items("rulings")) {
        Map<String, Object> e = Json.map(r.get("estimate"));
        if (Texts.empty(Json.str(r, "amount")) || e == null) continue;
        BigInteger got = Money.parse(Json.str(r, "amount"));
        boolean above = got.compareTo(Money.parse(Json.str(e, "max"))) > 0, below = got.compareTo(Money.parse(Json.str(e, "min"))) < 0;
        if (!above && !below) continue;
        Text2 stage = data.stages.get(Json.str(r, "stage")), v = data.verdicts.get(Json.str(r, "verdict"));
        add(all, "verdict:" + r.get("stage") + ":" + r.get("verdict") + ":" + (above ? "above" : "below"), "verdict", "high", "case/court", (above ? "حكم فوق التقدير: " : "حكم دون التقدير: ") + stage.ar() + "، " + v.ar(), (above ? "Décision au-dessus de l'estimation : " : "Décision sous l'estimation : ") + stage.fr() + ", " + v.fr());
      }
    }
    List<Signal> out = new ArrayList<>();
    // Un « Inconnu » isolé est normal ; répété, il signale une question mal posée.
    for (Signal s : all.values()) if (!s.kind().equals("unknown") || s.count() >= 2) out.add(s);
    return out;
  }
  private static void add(Map<String, Signal> all, String key, String kind, String priority, String area, String ar, String fr) { Signal old = all.get(key); all.put(key, new Signal(key, kind, priority, area, t(ar, fr), old == null ? 1 : old.count() + 1)); }

  /** À traiter d'abord ; à égalité, ce qu'a écrit l'utilisateur, puis les défauts du programme. */
  public static List<Object> sorted(List<Object> notes) {
    List<Object> out = new ArrayList<>(notes);
    List<String> steps = List.of("new", "planned", "rejected", "done");
    out.sort((p, q) -> {
      Map<String, Object> a = Json.map(p), b = Json.map(q);
      int n = steps.indexOf(a.get("status")) - steps.indexOf(b.get("status"));
      if (n == 0) n = PRIORITIES.indexOf(a.get("priority")) - PRIORITIES.indexOf(b.get("priority"));
      if (n == 0) n = Boolean.compare(USER_KINDS.contains(b.get("kind")), USER_KINDS.contains(a.get("kind")));
      if (n == 0) n = Boolean.compare("error".equals(b.get("kind")), "error".equals(a.get("kind")));
      return n == 0 ? Long.compare(Json.num(b, "count"), Json.num(a, "count")) : n;
    });
    return out;
  }
}
