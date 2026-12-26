package tn.iustacausa.core;

/** Texte bilingue : toute chaîne montrée à l'utilisateur existe dans les deux langues. */
public record Text2(String ar, String fr) {
  public static Text2 t(String ar, String fr) { return new Text2(ar, fr); }
  public String in(String lang) { return "fr".equals(lang) ? fr : ar; }
  static Text2 from(Object o) {
    if (!(o instanceof java.util.Map<?, ?> m) || !(m.get("ar") instanceof String a) || !(m.get("fr") instanceof String f) || a.isEmpty() || f.isEmpty()) return null;
    return new Text2(a, f);
  }
}
