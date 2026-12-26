package android.graphics.drawable;

import android.content.res.ColorStateList;

public class RippleDrawable extends Drawable {
  private final Drawable content;
  public RippleDrawable(ColorStateList c, Drawable content, Drawable mask) { this.content = content; }
  @Override public void paint(java.awt.Graphics2D g, float x, float y, float w, float h) { content.paint(g, x, y, w, h); }
}
