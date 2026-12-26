import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Feedback;
import tn.iustacausa.core.Json;
import tn.iustacausa.core.Store;

/** Enregistrement, coupures, copies et restauration : java -cp classes StoreTest cases.jsonl */
public final class StoreTest {
  static Instant now = Instant.parse("2026-12-27T10:00:00Z");
  static int checks;
  static void ok(boolean x, String what) { checks++; if (!x) throw new AssertionError(what); }
  static void refused(Runnable r, String what) { try { r.run(); } catch (RuntimeException e) { checks++; return; } throw new AssertionError("accepté : " + what); }
  static List<String> files(File d) { List<String> l = new ArrayList<>(List.of(d.list())); java.util.Collections.sort(l); return l; }
  public static void main(String[] a) throws Exception {
    File dir = Files.createTempDirectory("store").toFile();
    Store s = new Store(dir, "9.9.9", () -> now);
    List<Draft> made = new ArrayList<>();
    List<String> texts = new ArrayList<>();
    try (var lines = Files.lines(Path.of(a[0]))) { for (var i = lines.iterator(); i.hasNext() && (made.size() < 40 || texts.size() < 35); ) { String l = i.next(); if (l.startsWith("{\"kind\":\"facts\"") && made.size() < 40) made.add(new Draft(Json.map(Json.map(Json.parse(l)).get("input")))); else if (l.startsWith("{\"kind\":\"exchange\"")) texts.add(Json.str(Json.map(Json.map(Json.parse(l)).get("input")), "text")); } }
    made.removeIf((d) -> !d.id().matches("[0-9a-f-]{36}"));
    for (Draft d : made) s.save(d);
    int distinct = (int) made.stream().map(Draft::id).distinct().count();
    ok(s.cases().drafts().size() == distinct, "tous relus");
    for (Draft d : s.cases().drafts()) ok(made.stream().anyMatch((x) -> Json.write(x.m).equals(Json.write(d.m))), "identique");

    // Historique et modification.
    Draft first = s.cases().drafts().get(0), changed = first.edit();
    int before = s.history(first.id()).size();
    changed.m.put("title", "Titre neuf");
    changed.m.put("updatedAt", s.now());
    s.save(changed);
    ok(s.history(first.id()).size() == before + 1, "modification notée");

    // Coupure pendant l'écriture : fichier `.new` ignoré, `.bak` d'une ancienne version repris.
    Path file = new File(dir, "case." + first.id()).toPath();
    Files.writeString(new File(dir, "case." + first.id() + ".new").toPath(), "{\"id\":");
    ok(s.cases().drafts().size() == distinct && s.cases().unreadable() == 0, "écriture inachevée ignorée");
    Files.move(file, new File(dir, "case." + first.id() + ".bak").toPath());
    ok(s.cases().drafts().stream().anyMatch((d) -> d.title().equals("Titre neuf")), "copie .bak reprise");
    // Fichier abîmé : compté, jamais effacé.
    byte[] good = Files.readAllBytes(file);
    Files.write(file, "abîmé".getBytes(StandardCharsets.UTF_8));
    ok(s.cases().unreadable() == 1 && s.cases().drafts().size() == distinct - 1 && Files.exists(file), "fichier abîmé gardé");
    Files.write(file, good);

    // Copies : une par jour, 14 gardées ; celles de l'utilisateur restent toutes.
    String dump = s.dump();
    for (int i = 0; i < 20; i++) { s.daily(); s.daily(); if (i % 4 == 0) s.backup("manual"); now = now.plusSeconds(86_400); }
    ok(s.backups().stream().filter((b) -> b.kind().equals("auto")).count() == 14, "14 copies quotidiennes");
    ok(s.backups().stream().filter((b) -> b.kind().equals("manual")).count() == 5, "copies manuelles gardées");
    ok(s.backups().stream().allMatch((b) -> b.cases() == distinct), "copies lisibles");
    s.backup("manual"); s.backup("manual");
    ok(s.backups().stream().filter((b) -> b.kind().equals("manual")).count() == 7, "même seconde sans écrasement");

    // Restauration : contenu exact, copie de l'état précédent, refus sans dégât.
    s.remove(first.id());
    ok(s.cases().drafts().size() == distinct - 1 && s.history(first.id()).isEmpty(), "suppression");
    s.restore(dump);
    ok(Json.write(Json.map(Json.parse(s.dump())).get("cases")).equals(Json.write(Json.map(Json.parse(dump)).get("cases"))), "restauration exacte");
    ok(s.backups().stream().anyMatch((b) -> b.kind().equals("restore") && b.cases() == distinct - 1), "copie avant restauration");
    List<String> names = files(dir);
    for (String bad : new String[] {"", "{}", "[]", "abc", dump.substring(0, dump.length() / 2), dump.replace("\"version\":1", "\"version\":99")}) refused(() -> s.restore(bad), "copie invalide");
    ok(files(dir).equals(names), "refus sans effet");
    // Fichiers d'échange venus de la version Windows.
    int read = 0;
    for (String t : texts) try { s.restore(t); read++; ok(s.cases().unreadable() == 0, "échange lisible"); } catch (RuntimeException e) { /* Les fichiers volontairement faux sont refusés, comme sous Windows. */ }
    ok(read > 5, "échanges Windows restaurés : " + read);

    refused(() -> s.remove("../../x"), "chemin"); refused(() -> s.backupText("../settings"), "chemin"); refused(() -> s.setting("autre", "x"), "réglage");
    s.setting("lang", "fr"); s.setting("theme", "dark");
    ok(new Store(dir, "9.9.9", () -> now).settings().equals(Map.of("lang", "fr", "theme", "dark")), "réglages relus");
    s.crash(new IllegalStateException("x"), "files"); s.crash(new IllegalStateException("x"), "files");
    ok(s.notes().size() == 1 && Feedback.valid(s.notes().get(0)), "défaut noté une fois");
    System.out.println("stockage : " + checks + " contrôles, " + distinct + " dossiers, " + read + " échanges restaurés");
  }
}
