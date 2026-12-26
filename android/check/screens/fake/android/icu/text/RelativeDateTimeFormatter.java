package android.icu.text;

import android.icu.util.ULocale;

public final class RelativeDateTimeFormatter {
  public enum AbsoluteUnit { DAY }
  public enum RelativeUnit { DAYS }
  public enum Direction { LAST, NEXT, THIS }
  private final boolean ar;
  private RelativeDateTimeFormatter(boolean ar) { this.ar = ar; }
  public static RelativeDateTimeFormatter getInstance(ULocale l) { return new RelativeDateTimeFormatter(l.name.startsWith("ar")); }
  public String format(Direction d, AbsoluteUnit u) { return switch (d) { case LAST -> ar ? "أمس" : "hier"; case NEXT -> ar ? "غدًا" : "demain"; case THIS -> ar ? "اليوم" : "aujourd’hui"; }; }
  public String format(double n, Direction d, RelativeUnit u) { return d == Direction.NEXT ? (ar ? "خلال " + (long) n + " يومًا" : "dans " + (long) n + " jours") : ar ? "قبل " + (long) n + " يومًا" : "il y a " + (long) n + " jours"; }
}
