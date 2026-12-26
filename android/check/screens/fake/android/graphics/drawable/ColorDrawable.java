package android.graphics.drawable;

public class ColorDrawable extends Drawable {
  private final int color;
  public ColorDrawable(int c) { color = c; }
  @Override public void paint(java.awt.Graphics2D g, float x, float y, float w, float h) { g.setColor(new java.awt.Color(color, true)); g.fill(new java.awt.geom.Rectangle2D.Float(x, y, w, h)); }
}
