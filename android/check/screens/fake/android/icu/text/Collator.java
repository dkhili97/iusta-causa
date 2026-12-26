package android.icu.text;

import java.util.Locale;

public abstract class Collator {
  public static final Collator getInstance(Locale l) { return new RuleBasedCollator(java.text.Collator.getInstance(l)); }
  public abstract int compare(String a, String b);
}
