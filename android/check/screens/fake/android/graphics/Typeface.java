package android.graphics;

import android.graphics.fonts.FontFamily;
import android.graphics.fonts.FontStyle;

public class Typeface {
  public final boolean strong;
  private Typeface(boolean strong) { this.strong = strong; }
  public static Typeface create(String family, int style) { return new Typeface(family.contains("medium") || (style & 1) != 0); }
  public static final class CustomFallbackBuilder {
    private boolean strong;
    public CustomFallbackBuilder(FontFamily f) {}
    public CustomFallbackBuilder addCustomFallback(FontFamily f) { return this; }
    public CustomFallbackBuilder setStyle(FontStyle s) { strong = s.weight > 500; return this; }
    public CustomFallbackBuilder setSystemFallback(String s) { return this; }
    public Typeface build() { return new Typeface(strong); }
  }
}
