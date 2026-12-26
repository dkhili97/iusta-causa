package tn.iustacausa.core;

import java.math.BigInteger;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Mise en forme des textes, montants et dates. Les classes de caractères sont explicites : Android et Java les lisent autrement. */
public final class Texts {
  static final String SPACE = "[\\t\\n\\u000b\\f\\r \\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]";
  private static final Pattern ISO = Pattern.compile("(?<![A-Za-z0-9_])([0-9]{4})-([0-9]{2})-([0-9]{2})(?![A-Za-z0-9_])");
  private static final Pattern SPACES = Pattern.compile(SPACE);
  private Texts() {}

  static boolean blank(char c) { return SPACES.matcher(String.valueOf(c)).matches(); }
  public static String trim(String s) {
    int a = 0, b = s.length();
    while (a < b && blank(s.charAt(a))) a++;
    while (b > a && blank(s.charAt(b - 1))) b--;
    return s.substring(a, b);
  }
  public static boolean empty(String s) { return s == null || s.isEmpty(); }
  public static String join(List<String> parts, String sep) {
    StringBuilder b = new StringBuilder();
    for (int i = 0; i < parts.size(); i++) { if (i > 0) b.append(sep); b.append(parts.get(i)); }
    return b.toString();
  }
  public static String amount(BigInteger x) {
    String s = Money.format(x);
    int dot = s.indexOf('.');
    StringBuilder b = new StringBuilder(s.substring(0, dot));
    for (int i = b.length() - 3; i > 0; i -= 3) b.insert(i, '\u202f');
    return b + s.substring(dot);
  }
  public static String date(String iso) {
    String[] p = iso.split("-", -1);
    StringBuilder b = new StringBuilder();
    for (int i = p.length - 1; i >= 0; i--) b.append(p[i]).append(i > 0 ? "/" : "");
    return b.toString();
  }
  /** Dates ISO présentes dans un texte du moteur, ramenées à la forme jour/mois/année. */
  public static String dates(String text) { return ISO.matcher(text).replaceAll("$3/$2/$1"); }
  public static String of(Text2 x, String lang) { return dates(x.in(lang)); }

  /** Chiffres arabes orientaux et espaces ramenés à la forme attendue par le moteur. */
  public static String number(String s) {
    StringBuilder b = new StringBuilder();
    for (char c : s.toCharArray()) { if (c >= '\u0660' && c <= '\u0669') b.append((char) (c - '\u0660' + '0')); else if (c == '\u066b') b.append('.'); else if (!blank(c)) b.append(c); }
    return b.toString();
  }

  public static String answer(Data.Question q, Object a, String lang) {
    boolean ar = "ar".equals(lang);
    if (a == null || "".equals(a)) return "";
    if ("unknown".equals(a)) return ar ? "لا أعرف" : "Inconnu";
    if (a instanceof Boolean b) return b ? (ar ? "نعم" : "Oui") : ar ? "لا" : "Non";
    if (a instanceof List<?> l) {
      StringBuilder b = new StringBuilder();
      for (Object o : l) {
        Map<String, Object> m = Json.map(o);
        String amount = Json.str(m, "amount"), label = Json.str(m, "label");
        if (empty(amount)) continue;
        if (b.length() > 0) b.append(ar ? "، " : ", ");
        b.append(empty(label) ? (ar ? "عنصر" : "Élément") : label).append(ar ? ": " : "\u00a0: ").append(amount);
      }
      return b.toString();
    }
    String s = String.valueOf(a);
    if (q.kind().equals("date")) return date(s);
    if (q.options() != null) for (Data.Option o : q.options()) if (o.value().equals(s)) return o.label().in(lang);
    return s;
  }

  static String replaceAll(Pattern p, String s, java.util.function.Function<Matcher, String> f) {
    Matcher m = p.matcher(s);
    StringBuffer b = new StringBuffer();
    while (m.find()) m.appendReplacement(b, Matcher.quoteReplacement(f.apply(m)));
    m.appendTail(b);
    return b.toString();
  }
}
