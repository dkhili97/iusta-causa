package android.graphics.drawable;

import java.awt.Graphics2D;

public class Drawable {
  public int w, h, tint;
  public boolean rtl;
  public Drawable mutate() { return this; }
  public void setBounds(int l, int t, int r, int b) { w = r - l; h = b - t; }
  public void setTint(int c) { tint = c; }
  public boolean setLayoutDirection(int d) { rtl = d == 1; return true; }
  public void paint(Graphics2D g, float x, float y, float w, float h) {}
}
