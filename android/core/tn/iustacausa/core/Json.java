package tn.iustacausa.core;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** JSON en objets simples : Map ordonnée, List, String, Boolean, Long ou Double, null. */
public final class Json {
  private final String s;
  private int i;
  private int depth;
  private Json(String s) { this.s = s; }

  public static Object parse(String text) {
    Json j = new Json(text);
    Object v = j.value();
    j.space();
    if (j.i != text.length()) throw j.bad();
    return v;
  }

  @SuppressWarnings("unchecked")
  public static Map<String, Object> map(Object o) { return o instanceof Map<?, ?> ? (Map<String, Object>) o : null; }
  @SuppressWarnings("unchecked")
  public static List<Object> list(Object o) { return o instanceof List<?> ? (List<Object>) o : null; }
  public static String str(Map<String, Object> m, String k) { return m != null && m.get(k) instanceof String x ? x : null; }
  public static Boolean bool(Map<String, Object> m, String k) { return m != null && m.get(k) instanceof Boolean x ? x : null; }
  public static Long num(Map<String, Object> m, String k) { return m != null && m.get(k) instanceof Long x ? x : null; }

  private IllegalArgumentException bad() { return new IllegalArgumentException("JSON invalide, position " + i); }
  private void space() { while (i < s.length() && " \t\r\n".indexOf(s.charAt(i)) >= 0) i++; }
  private char peek() { if (i >= s.length()) throw bad(); return s.charAt(i); }
  private boolean take(char c) { space(); if (i < s.length() && s.charAt(i) == c) { i++; return true; } return false; }
  private void need(char c) { if (!take(c)) throw bad(); }

  private Object value() {
    space();
    if (++depth > 200) throw bad();
    try {
      char c = peek();
      if (c == '{') {
        i++;
        Map<String, Object> m = new LinkedHashMap<>();
        if (take('}')) return m;
        do { space(); String k = string(); need(':'); m.put(k, value()); } while (take(','));
        need('}');
        return m;
      }
      if (c == '[') {
        i++;
        List<Object> l = new ArrayList<>();
        if (take(']')) return l;
        do l.add(value()); while (take(','));
        need(']');
        return l;
      }
      if (c == '"') return string();
      if (word("true")) return true;
      if (word("false")) return false;
      if (word("null")) return null;
      return number();
    } finally {
      depth--;
    }
  }

  private boolean word(String w) { if (!s.startsWith(w, i)) return false; i += w.length(); return true; }

  private Object number() {
    int from = i;
    while (i < s.length() && "+-.eE0123456789".indexOf(s.charAt(i)) >= 0) i++;
    String n = s.substring(from, i);
    if (!n.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?")) throw bad();
    if (n.length() < 17 && n.matches("-?[0-9]+") && !n.equals("-0")) return Long.parseLong(n);
    double d = Double.parseDouble(n);
    return d == Math.rint(d) && Math.abs(d) < 9e15 ? (Object) (long) d : (Object) d;
  }

  private String string() {
    if (peek() != '"') throw bad();
    i++;
    StringBuilder b = new StringBuilder();
    while (true) {
      char c = peek();
      i++;
      if (c == '"') return b.toString();
      if (c < 0x20) throw bad();
      if (c != '\\') { b.append(c); continue; }
      char e = peek();
      i++;
      switch (e) {
        case '"', '\\', '/' -> b.append(e);
        case 'b' -> b.append('\b');
        case 'f' -> b.append('\f');
        case 'n' -> b.append('\n');
        case 'r' -> b.append('\r');
        case 't' -> b.append('\t');
        case 'u' -> {
          if (i + 4 > s.length() || !s.substring(i, i + 4).matches("[0-9a-fA-F]{4}")) throw bad();
          b.append((char) Integer.parseInt(s.substring(i, i + 4), 16));
          i += 4;
        }
        default -> throw bad();
      }
    }
  }

  public static String write(Object o) { StringBuilder b = new StringBuilder(); write(b, o); return b.toString(); }

  private static void write(StringBuilder b, Object o) {
    if (o == null) b.append("null");
    else if (o instanceof String x) quote(b, x);
    else if (o instanceof Double d) { if (d.isNaN() || d.isInfinite()) b.append("null"); else b.append(d == Math.rint(d) && Math.abs(d) < 9e15 ? String.valueOf(d.longValue()) : d.toString()); }
    else if (o instanceof Number || o instanceof Boolean) b.append(o);
    else if (o instanceof Map<?, ?> m) {
      b.append('{');
      boolean first = true;
      for (Map.Entry<?, ?> e : m.entrySet()) {
        if (!first) b.append(',');
        first = false;
        quote(b, String.valueOf(e.getKey()));
        b.append(':');
        write(b, e.getValue());
      }
      b.append('}');
    } else if (o instanceof Collection<?> l) {
      b.append('[');
      boolean first = true;
      for (Object x : l) { if (!first) b.append(','); first = false; write(b, x); }
      b.append(']');
    } else throw new IllegalArgumentException("type non enregistrable : " + o.getClass());
  }

  private static void quote(StringBuilder b, String x) {
    b.append('"');
    for (int k = 0; k < x.length(); k++) {
      char c = x.charAt(k);
      switch (c) {
        case '"' -> b.append("\\\"");
        case '\\' -> b.append("\\\\");
        case '\n' -> b.append("\\n");
        case '\r' -> b.append("\\r");
        case '\t' -> b.append("\\t");
        default -> { if (c < 0x20) b.append("\\u00").append(Character.forDigit(c >> 4, 16)).append(Character.forDigit(c & 15, 16)); else b.append(c); }
      }
    }
    b.append('"');
  }

  /** Copie complète : une modification de l'une ne touche pas l'autre. */
  public static Object copy(Object o) {
    if (o instanceof Map<?, ?> m) { Map<String, Object> out = new LinkedHashMap<>(); for (Map.Entry<?, ?> e : m.entrySet()) out.put((String) e.getKey(), copy(e.getValue())); return out; }
    if (o instanceof List<?> l) { List<Object> out = new ArrayList<>(); for (Object x : l) out.add(copy(x)); return out; }
    return o;
  }
}
