package android.icu.text;

public final class RuleBasedCollator extends Collator {
  private final java.text.Collator c;
  RuleBasedCollator(java.text.Collator c) { this.c = c; }
  public RuleBasedCollator cloneAsThawed() { return this; }
  public void setNumericCollation(boolean on) {}
  @Override public int compare(String a, String b) { return c.compare(a, b); }
}
