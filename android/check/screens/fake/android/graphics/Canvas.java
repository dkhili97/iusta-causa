package android.graphics;

import java.awt.Graphics2D;
import java.awt.geom.RoundRectangle2D;
import java.util.ArrayDeque;
import java.util.Deque;

/** Dessine avec Java2D. */
public class Canvas {
  public Graphics2D g;
  private final Deque<Graphics2D> saved = new ArrayDeque<>();
  public Canvas(Graphics2D g) { this.g = g; }
  public int save() { saved.push(g); g = (Graphics2D) g.create(); return saved.size(); }
  public void restore() { if (saved.isEmpty()) throw new IllegalStateException("Underflow in restore"); g.dispose(); g = saved.pop(); }
  public void translate(float x, float y) { g.translate(x, y); }
  public boolean clipRect(float l, float t, float r, float b) { g.clip(new java.awt.geom.Rectangle2D.Float(l, t, r - l, b - t)); return true; }
  public boolean clipRect(int l, int t, int r, int b) { return clipRect((float) l, t, r, b); }
  private void shape(java.awt.Shape s, Paint p) { g.setColor(new java.awt.Color(p.color, true)); if (p.style == Paint.Style.STROKE) { g.setStroke(new java.awt.BasicStroke(Math.max(0.5f, p.stroke))); g.draw(s); } else g.fill(s); }
  public void drawRect(float l, float t, float r, float b, Paint p) { shape(new java.awt.geom.Rectangle2D.Float(l, t, r - l, b - t), p); }
  public void drawLine(float l, float t, float r, float b, Paint p) { shape(new java.awt.geom.Line2D.Float(l, t, r, b), p); }
  public void drawColor(int c) { g.setColor(new java.awt.Color(c, true)); g.fillRect(-10_000, -10_000, 20_000, 20_000); }
  public void drawRoundRect(RectF r, float x, float y, Paint p) { shape(new RoundRectangle2D.Float(r.left, r.top, r.right - r.left, r.bottom - r.top, 2 * x, 2 * y), p); }
}
