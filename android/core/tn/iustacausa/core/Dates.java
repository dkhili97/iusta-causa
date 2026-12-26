package tn.iustacausa.core;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/** Dates civiles « AAAA-MM-JJ », sans heure ni fuseau. L'ordre alphabétique est l'ordre chronologique. */
public final class Dates {
  private Dates() {}

  private static LocalDate parse(String s) {
    if (s == null || s.length() != 10) return null;
    for (int i = 0; i < 10; i++) {
      char c = s.charAt(i);
      if (i == 4 || i == 7 ? c != '-' : c < '0' || c > '9') return null;
    }
    try {
      return LocalDate.of(Integer.parseInt(s.substring(0, 4)), Integer.parseInt(s.substring(5, 7)), Integer.parseInt(s.substring(8)));
    } catch (DateTimeException e) {
      return null;
    }
  }

  public static boolean isDate(String s) { return parse(s) != null; }

  public static LocalDate of(String s) {
    LocalDate d = parse(s);
    if (d == null) throw new IllegalArgumentException("date invalide : « " + s + " »");
    return d;
  }

  public static String addDays(String s, long n) { return of(s).plusDays(n).toString(); }
  public static long diffDays(String from, String to) { return ChronoUnit.DAYS.between(of(from), of(to)); }
  /** Même quantième, ramené au dernier jour du mois s'il n'existe pas. */
  public static String addMonths(String s, long n) { return of(s).plusMonths(n).toString(); }

  /** Nombre de mois entiers écoulés. */
  public static long fullMonths(String from, String to) {
    LocalDate a = of(from), b = of(to);
    long m = (b.getYear() - a.getYear()) * 12L + b.getMonthValue() - a.getMonthValue();
    return addMonths(from, m).compareTo(to) <= 0 ? m : m - 1;
  }

  /** 0 = dimanche … 6 = samedi. */
  public static int weekday(String s) { return of(s).getDayOfWeek().getValue() % 7; }
}
