package tn.iustacausa.core;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Supplier;
import java.util.function.UnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Fichiers privés de l'application. Mêmes noms et même contenu que la version 0.7 : les dossiers déjà sur le téléphone restent lisibles. */
public final class Store {
  public record Backup(String name, String kind, String at, int cases) {}
  public record Loaded(List<Draft> drafts, int unreadable) {}

  private static final Pattern NAME = Pattern.compile("(auto|manual|update|restore)-([0-9]{4}-[0-9]{2}-[0-9]{2})T([0-9]{2})([0-9]{2})([0-9]{2})");
  /** Copies gardées par sorte. Une copie faite par l'utilisateur n'est jamais supprimée. */
  private static final Map<String, Integer> KEEP = Map.of("auto", 14, "manual", Integer.MAX_VALUE, "update", 5, "restore", 5);
  private static final Set<String> SETTINGS = Set.of("lang", "theme", "equivalents", "bounds", "autocheck", "legacy");
  private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneId.of("UTC"));

  private final File dir;
  private final String version;
  private final Supplier<Instant> clock;
  public Store(File dir, String version, Supplier<Instant> clock) {
    this.dir = dir;
    this.version = version;
    this.clock = clock;
    if (!dir.isDirectory() && !dir.mkdirs()) throw new IllegalStateException("dossier de données impossible");
  }
  public String now() { return ISO.format(clock.get()); }
  /** Date civile du téléphone : un dossier ouvert à minuit passé doit compter le bon jour. */
  public String today() { return LocalDateTime.ofInstant(clock.get(), ZoneId.systemDefault()).toLocalDate().toString(); }

  // ── Fichiers : une écriture est entière ou n'a pas eu lieu ──
  private File file(String name) {
    if (!name.matches("[A-Za-z0-9._-]{1,120}") || name.contains("..")) throw new IllegalArgumentException("nom refusé");
    return new File(dir, name);
  }
  private String read(String name) {
    File f = file(name), old = new File(dir, name + ".bak");
    try {
      // Écriture interrompue par une version antérieure : la copie `.bak` est la bonne.
      if (old.exists()) Files.move(old.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
      return f.isFile() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null;
    } catch (IOException e) {
      throw new IllegalStateException("lecture impossible", e);
    }
  }
  private void write(String name, String text) {
    File f = file(name), next = new File(dir, name + ".new");
    try {
      try (FileOutputStream out = new FileOutputStream(next)) {
        out.write(text.getBytes(StandardCharsets.UTF_8));
        out.getFD().sync();
      }
      Files.move(next.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
      Files.deleteIfExists(new File(dir, name + ".bak").toPath());
    } catch (IOException e) {
      throw new IllegalStateException("écriture impossible", e);
    }
  }
  private void drop(String name) {
    try {
      Files.deleteIfExists(new File(dir, name + ".bak").toPath());
      Files.deleteIfExists(file(name).toPath());
    } catch (IOException e) {
      throw new IllegalStateException("suppression impossible", e);
    }
  }
  private List<String> names(String prefix) {
    Set<String> out = new TreeSet<>();
    String[] all = dir.list();
    if (all != null) for (String n : all) if (n.startsWith(prefix) && !n.endsWith(".new")) out.add(n.endsWith(".bak") ? n.substring(0, n.length() - 4) : n);
    return new ArrayList<>(out);
  }
  /** Contenu, ou `null` s'il manque ou s'il est illisible. L'original n'est jamais effacé. */
  private Object get(String name) {
    try {
      String s = read(name);
      return s == null ? null : Json.parse(s);
    } catch (RuntimeException e) {
      return null;
    }
  }
  private List<Object> entries(String id) {
    List<Object> out = new ArrayList<>(), all = Json.list(get("history." + id));
    if (all != null) for (Object o : all) if (History.valid(o)) out.add(o);
    return out;
  }

  // ── Dossiers ──
  public synchronized Loaded cases() {
    List<Draft> out = new ArrayList<>();
    List<String> names = names("case.");
    for (String n : names) { Object o = get(n); if (Draft.valid(o)) out.add(new Draft(Json.map(o))); }
    out.sort((a, b) -> b.text("updatedAt").compareTo(a.text("updatedAt")));
    return new Loaded(out, names.size() - out.size());
  }
  public synchronized void save(Draft d) {
    if (!Draft.valid(d.m) || !Exchange.caseId(d.id())) throw new IllegalArgumentException("dossier invalide");
    String text = Json.write(d.m), key = "case." + d.id();
    if (text.length() > Exchange.MAX_CASE) throw new IllegalArgumentException("dossier trop volumineux");
    boolean known = names(key).contains(key);
    Object old = get(key);
    List<Object> log = entries(d.id());
    // Version précédente illisible : on n'invente pas ce qui a changé.
    List<Object> next = known && !Draft.valid(old) ? log : History.recorded(log, known ? new Draft(Json.map(old)) : null, d);
    write(key, text);
    if (next != log) write("history." + d.id(), Json.write(next));
  }
  public synchronized void remove(String id) {
    if (!Exchange.caseId(id)) throw new IllegalArgumentException("identifiant invalide");
    drop("history." + id);
    drop("case." + id);
  }
  public synchronized List<Object> history(String id) { return entries(id); }

  // ── Présentation et réglages ──
  public synchronized Object workspace() { return get("workspace"); }
  public synchronized void workspace(Map<String, Object> w) { write("workspace", Json.write(w)); }
  public synchronized Map<String, Object> settings() { Map<String, Object> m = Json.map(get("settings")); return m == null ? new LinkedHashMap<>() : m; }
  public synchronized void setting(String key, String value) {
    if (!SETTINGS.contains(key)) throw new IllegalArgumentException("réglage invalide");
    Map<String, Object> m = settings();
    m.put(key, value);
    write("settings", Json.write(m));
  }

  // ── Copies ──
  public synchronized String dump() {
    List<Draft> all = cases().drafts();
    Map<String, List<Object>> logs = new LinkedHashMap<>();
    for (Draft d : all) logs.put(d.id(), entries(d.id()));
    return Exchange.write(all, logs, get("workspace"), now());
  }
  public synchronized List<Backup> backups() {
    List<Backup> out = new ArrayList<>();
    for (String file : names("backup.")) {
      Matcher m = NAME.matcher(file.substring(7));
      if (!m.matches()) continue;
      int cases = -1;
      // Affichée comme illisible plutôt que cachée.
      try { cases = Exchange.read(read(file)).cases().size(); } catch (RuntimeException e) { cases = -1; }
      out.add(new Backup(m.group(), m.group(1), m.group(2) + "T" + m.group(3) + ":" + m.group(4) + ":" + m.group(5), cases));
    }
    out.sort((a, b) -> b.at().compareTo(a.at()));
    return out;
  }
  public synchronized void backup(String kind) {
    LocalDateTime at = LocalDateTime.ofInstant(clock.get(), ZoneId.systemDefault());
    DateTimeFormatter f = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HHmmss");
    while (names("backup.").contains("backup." + kind + "-" + f.format(at))) at = at.plusSeconds(1);
    String name = "backup." + kind + "-" + f.format(at), text = dump();
    write(name, text);
    if (!text.equals(read(name))) throw new IllegalStateException("copie incomplète");
    List<String> old = names("backup." + kind + "-");
    Collections.reverse(old);
    for (int i = KEEP.get(kind); i < old.size(); i++) drop(old.get(i));
  }
  /** Une fois par jour, s'il y a quelque chose à copier. */
  public synchronized void daily() {
    if (!names("case.").isEmpty() && names("backup.auto-" + today()).isEmpty()) backup("auto");
  }
  public synchronized String backupText(String name) {
    if (!NAME.matcher(name).matches()) throw new IllegalArgumentException("copie inconnue");
    String s = read("backup." + name);
    if (s == null) throw new IllegalStateException("copie absente");
    return s;
  }
  /** Écrit d'abord les dossiers de la copie, puis retire les autres : une coupure ne perd rien. */
  public synchronized void restore(String text) {
    Exchange.Content x = Exchange.read(text);
    backup("restore");
    Set<String> kept = new TreeSet<>();
    for (Draft d : x.cases()) {
      kept.add(d.id());
      write("case." + d.id(), Json.write(d.m));
      List<Object> log = x.history().get(d.id());
      write("history." + d.id(), Json.write(log == null ? List.of() : log));
    }
    if (Json.map(x.workspace()) != null) write("workspace", Json.write(x.workspace()));
    for (String p : new String[] {"case.", "history."}) for (String n : names(p)) if (!kept.contains(n.substring(p.length()))) drop(n);
  }

  // ── Registre ──
  public synchronized List<Object> notes() {
    List<Object> out = new ArrayList<>(), all = Json.list(get("feedback"));
    if (all != null) for (Object o : all) if (Feedback.valid(o)) out.add(o);
    return out;
  }
  public synchronized List<Object> notes(UnaryOperator<List<Object>> change) {
    List<Object> next = change.apply(notes());
    write("feedback", Json.write(next));
    return next;
  }
  public List<Object> crash(Throwable e, String area) { return notes((n) -> Feedback.crash(n, e, area, today(), version)); }
}
