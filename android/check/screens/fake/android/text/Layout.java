package android.text;

public abstract class Layout {
  public enum Alignment { ALIGN_NORMAL, ALIGN_OPPOSITE, ALIGN_CENTER }
  public static float getDesiredWidth(CharSequence s, TextPaint p) { return new StaticLayout(s, p.size, p.face != null && p.face.strong, 0, 100_000, false, Alignment.ALIGN_NORMAL).widest(); }
}
