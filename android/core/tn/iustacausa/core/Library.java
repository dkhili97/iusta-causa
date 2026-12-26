package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** Bibliothèque : règles, articles, arrêts, termes et points ouverts, cherchables dans les deux langues. */
public final class Library {
  private Library() {}
  public record Entry(String id, String kind, Text2 title, Text2 text, String status, String source, String pack, String read, String words) {}
  private static final Pattern MARKS = Pattern.compile("[\\u0300-\\u036f\\u064b-\\u065f\\u0670\\u0640]"), OTHER = Pattern.compile("[^\\p{L}\\p{N}]+");

  /** Minuscules, sans accents ni signes de vocalisation, lettres arabes proches confondues. */
  static String fold(String s) {
    String x = MARKS.matcher(Normalizer.normalize(s.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)).replaceAll("").replaceAll("[أإآٱ]", "ا").replace('ى', 'ي').replace('ة', 'ه').replace('ؤ', 'و').replace('ئ', 'ي');
    return Texts.trim(OTHER.matcher(x).replaceAll(" "));
  }
  private static Entry entry(String id, String kind, Text2 title, Text2 text, String status, String source, String pack, String read) {
    return new Entry(id, kind, title, text, status, source, pack, read, fold(id + " " + title.ar() + " " + title.fr() + " " + text.ar() + " " + text.fr()));
  }
  public static List<Entry> build(Data data) {
    List<Entry> out = new ArrayList<>();
    for (Rule r : data.book.rules) if (!r.pack().equals("jurisprudence")) out.add(entry(r.id(), "rule", r.article(), r.text(), r.status(), r.source(), r.pack(), null));
    for (Data.Law a : data.articles) out.add(entry(a.id(), "rule", a.article(), a.text(), a.status(), a.source(), "code", null));
    for (Data.Case c : data.cases) out.add(entry("C-" + c.id(), "case", t("قرار تعقيبي عدد " + c.number() + " بتاريخ " + Texts.date(c.date()), "Cass. n° " + c.number() + ", " + Texts.date(c.date())), c.text(), c.status(), c.source(), null, c.read()));
    for (Data.Term g : data.glossary.values()) out.add(entry("T-" + g.id(), "term", g.name(), g.def(), g.status(), g.source(), null, null));
    for (Data.Section o : data.open) out.add(entry(o.id(), "open", t("نقطة مفتوحة " + o.id(), "Point ouvert " + o.id()), o.title(), null, null, null, null));
    return out;
  }
  /** Tous les mots doivent être présents, dans l'une ou l'autre langue ; les titres passent d'abord. */
  public static List<Entry> search(List<Entry> entries, String query, String kind, String status) {
    List<Entry> first = new ArrayList<>(), rest = new ArrayList<>();
    String[] words = fold(query).split(" ");
    for (Entry e : entries) {
      if (!kind.equals("all") && !e.kind().equals(kind) || !status.equals("all") && !status.equals(e.status())) continue;
      String title = fold(e.id() + " " + e.title().ar() + " " + e.title().fr());
      boolean hit = true, top = true;
      for (String w : words) { hit &= e.words().contains(w); top &= title.contains(w); }
      if (hit) (top ? first : rest).add(e);
    }
    first.addAll(rest);
    return first;
  }
}
