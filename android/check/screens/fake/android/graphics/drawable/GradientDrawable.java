package android.graphics.drawable;

import java.awt.geom.Path2D;
import java.awt.geom.RoundRectangle2D;

public class GradientDrawable extends Drawable {
  private int fill, line, stroke;
  private float radius;
  private float[] radii;
  public void setColor(int c) { fill = c; }
  public void setCornerRadius(float r) { radius = r; }
  public void setCornerRadii(float[] r) { if (r.length != 8) throw new IllegalArgumentException(); radii = r; }
  public void setSize(int w, int h) { this.w = w; this.h = h; }
  public void setStroke(int w, int c) { stroke = w; line = c; }
  @Override public void paint(java.awt.Graphics2D g, float x, float y, float w, float h) {
    float r = radii == null ? radius : radii[0], s = stroke / 2f;
    r = Math.min(r, Math.min(w, h) / 2);
    java.awt.geom.Area shape = new java.awt.geom.Area(new RoundRectangle2D.Float(x + s, y + s, w - 2 * s, h - 2 * s, 2 * r, 2 * r));
    if (radii != null) shape.add(new java.awt.geom.Area(new java.awt.geom.Rectangle2D.Float(x, y + h / 2, w, h / 2)));
    g.setColor(new java.awt.Color(fill, true));
    g.fill(shape);
    if (stroke > 0) { g.setColor(new java.awt.Color(line, true)); g.setStroke(new java.awt.BasicStroke(stroke)); g.draw(shape); }
  }
}
