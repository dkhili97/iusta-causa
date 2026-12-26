package android.widget;

import android.graphics.drawable.Drawable;

public class ImageView extends android.view.View {
  public enum ScaleType { MATRIX, FIT_XY, FIT_START, FIT_CENTER, FIT_END, CENTER, CENTER_CROP, CENTER_INSIDE }
  private Drawable d;
  private ScaleType scale = ScaleType.FIT_CENTER;
  public ImageView(android.content.Context c) { super(c); }
  public void setImageDrawable(Drawable d) { this.d = d; }
  public Drawable getDrawable() { return d; }
  public void setScaleType(ScaleType s) { scale = s; }
  @Override protected void onMeasure(int w, int h) { setMeasuredDimension(size(w, Math.max(minW, d == null ? 0 : d.w)), size(h, Math.max(minH, d == null ? 0 : d.h))); }
  @Override protected void onDraw(android.graphics.Canvas c) {
    if (d == null) return;
    float s = scale == ScaleType.CENTER ? 24 * android.content.res.Resources.DENSITY : Math.min(getWidth(), getHeight());
    d.paint(c.g, (getWidth() - s) / 2, (getHeight() - s) / 2, s, s);
  }
}
