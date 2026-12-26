package android.text;

import java.util.ArrayList;
import java.util.List;

public class SpannableStringBuilder implements CharSequence {
  public record Span(Object what, int start, int end) {}
  private final StringBuilder b;
  public final List<Span> spans = new ArrayList<>();
  public SpannableStringBuilder(CharSequence s) { b = new StringBuilder(s); }
  public SpannableStringBuilder append(CharSequence s) { b.append(s); return this; }
  public void setSpan(Object o, int start, int end, int flags) { if (start < 0 || end > b.length() || start > end) throw new IndexOutOfBoundsException(); spans.add(new Span(o, start, end)); }
  @Override public int length() { return b.length(); }
  @Override public char charAt(int i) { return b.charAt(i); }
  @Override public CharSequence subSequence(int a, int z) { return b.subSequence(a, z); }
  @Override public String toString() { return b.toString(); }
}
