import java.io.IOException;
import java.lang.classfile.ClassFile;
import java.lang.classfile.CodeElement;
import java.lang.classfile.instruction.FieldInstruction;
import java.lang.classfile.instruction.InvokeInstruction;
import java.lang.classfile.instruction.LineNumber;
import java.lang.classfile.instruction.NewObjectInstruction;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Signale tout appel absent d'Android 8 (API 26), la plus ancienne version acceptée.
 *   java android/check/Api.java api-versions.xml dossier-de-classes [--list]
 * Une méthode qui lit `SDK_INT` avant l'appel est tenue pour gardée ; elle est affichée pour relecture.
 */
public final class Api {
  record Type(int since, List<String> parents, Map<String, Integer> members) {}
  /** Réécrit par d8 pour les anciennes versions. */
  static final Pattern DESUGARED = Pattern.compile("java/lang/(Record|runtime/.*|invoke/StringConcatFactory|MatchException)|java/util/(List|Set|Map)\\.(of|copyOf|entry|ofEntries)\\(.*|java/util/Objects\\.(requireNonNullElse|checkIndex).*");
  static final Map<String, Type> types = new HashMap<>();
  static int since(String owner, String member, int depth) {
    Type t = types.get(owner);
    if (t == null || depth > 12) return -1;
    if (member == null) return t.since;
    Integer own = t.members.get(member);
    if (own != null) return Math.max(own, t.since);
    int best = -1;
    for (String p : t.parents) { int n = since(p, member, depth + 1); if (n >= 0 && (best < 0 || n < best)) best = n; }
    return best;
  }
  public static void main(String[] a) throws IOException {
    Type now = null;
    Pattern tag = Pattern.compile("<(class|method|field|extends|implements) name=\"([^\"]+)\"(?:[^>]*? since=\"([0-9]+)[^\"]*\")?");
    for (String l : Files.readAllLines(Path.of(a[0]))) {
      Matcher m = tag.matcher(l);
      if (!m.find()) continue;
      String name = m.group(2).replace("&lt;", "<").replace("&gt;", ">");
      int since = m.group(3) == null ? 1 : Integer.parseInt(m.group(3));
      switch (m.group(1)) {
        case "class" -> types.put(name, now = new Type(since, new ArrayList<>(), new HashMap<>()));
        case "extends", "implements" -> now.parents.add(name);
        default -> now.members.put(name.contains(")") ? name.substring(0, name.indexOf(')') + 1) : name, since);
      }
    }
    Map<String, String> bad = new TreeMap<>(), kept = new TreeMap<>(), all = new TreeMap<>();
    try (var files = Files.walk(Path.of(a[1]))) {
      for (Path f : files.filter((x) -> x.toString().endsWith(".class")).toList()) {
        var c = ClassFile.of().parse(f);
        for (var m : c.methods()) {
          if (m.code().isEmpty()) continue;
          boolean guarded = false;
          int line = 0;
          for (CodeElement e : m.code().get()) {
            String owner = null, member = null;
            if (e instanceof LineNumber n) line = n.line();
            else if (e instanceof FieldInstruction x) { owner = x.owner().asInternalName(); member = x.name().stringValue(); if (member.equals("SDK_INT")) guarded = true; }
            else if (e instanceof InvokeInstruction x) { owner = x.owner().asInternalName(); String d = x.type().stringValue(); member = x.name().stringValue() + d.substring(0, d.indexOf(')') + 1); }
            else if (e instanceof NewObjectInstruction x) owner = x.className().asInternalName();
            if (owner == null || !owner.matches("(android|java|javax|org)/.*")) continue;
            String full = member == null ? owner : owner + "." + member;
            all.merge(full, "", (p, q) -> p);
            if (DESUGARED.matcher(owner).matches() || DESUGARED.matcher(full).matches()) continue;
            int since = since(owner, member, 0);
            if (since > 26 || since < 0 && types.containsKey(owner)) (guarded && since > 0 ? kept : bad).merge(full + " (API " + since + ")", c.thisClass().name().stringValue().replaceAll(".*/", "") + ":" + line, (p, q) -> p + " " + q);
          }
        }
      }
    }
    if (a.length > 2) { all.keySet().forEach(System.out::println); return; }
    kept.forEach((k, v) -> System.out.println("gardé   " + k + "  " + v));
    bad.forEach((k, v) -> System.out.println("REFUSÉ  " + k + "  " + v));
    System.out.println(bad.isEmpty() ? "API 26 : aucun appel trop récent" : bad.size() + " appel(s) trop récent(s)");
    if (!bad.isEmpty()) System.exit(1);
  }
}
