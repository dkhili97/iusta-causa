package android.graphics;

public class Paint {
  public enum Style { FILL, STROKE, FILL_AND_STROKE }
  public int color = 0xff000000;
  public float stroke, size = 12;
  public Style style = Style.FILL;
  public Typeface face;
  public Paint() {}
  public Paint(int flags) {}
  public void setColor(int c) { color = c; }
  public void setStrokeWidth(float w) { stroke = w; }
  public void setStyle(Style s) { style = s; }
  public void setTextSize(float s) { size = s; }
  public Typeface setTypeface(Typeface f) { return face = f; }
}
