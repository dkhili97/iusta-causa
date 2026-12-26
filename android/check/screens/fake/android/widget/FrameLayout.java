package android.widget;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;

public class FrameLayout extends ViewGroup {
  public static class LayoutParams extends ViewGroup.MarginLayoutParams {
    public int gravity = -1;
    public LayoutParams(int w, int h) { super(w, h); }
    public LayoutParams(int w, int h, int g) { super(w, h); gravity = g; }
  }
  public FrameLayout(Context c) { super(c); }
  @Override protected ViewGroup.LayoutParams standard() { return new LayoutParams(-1, -1); }
  @Override protected ViewGroup.LayoutParams convert(ViewGroup.LayoutParams p) {
    if (p instanceof LayoutParams) return p;
    LayoutParams x = new LayoutParams(p.width, p.height);
    if (p instanceof MarginLayoutParams m) x.setMargins(m.leftMargin, m.topMargin, m.rightMargin, m.bottomMargin);
    return x;
  }
  protected int widthFor(int spec, int used, LayoutParams p) { return child(spec, used, p.width); }
  protected int heightFor(int spec, int used, LayoutParams p) { return child(spec, used, p.height); }
  @Override protected void onMeasure(int w, int h) {
    int mw = 0, mh = 0, px = padLeft() + padRight(), py = pt + pb;
    for (View v : kids) if (v.visibility != 8) {
      LayoutParams p = (LayoutParams) v.params;
      int x = p.leftMargin + p.rightMargin, y = p.topMargin + p.bottomMargin;
      v.measure(widthFor(w, px + x, p), heightFor(h, py + y, p));
      mw = Math.max(mw, v.mw + x);
      mh = Math.max(mh, v.mh + y);
    }
    setMeasuredDimension(size(w, Math.max(minW, mw + px)), size(h, Math.max(minH, mh + py)));
  }
  @Override protected void onLayout(boolean c, int l, int t, int r, int b) {
    int w = r - l, h = b - t;
    for (View v : kids) if (v.visibility != 8) {
      LayoutParams p = (LayoutParams) v.params;
      int g = p.gravity < 0 ? 0x800033 : p.gravity, hg = g & 7, vg = g & 0x70;
      boolean end = (g & 0x800000) != 0 ? hg == 5 != rtl() : hg == 5;
      int x = hg == 1 ? padLeft() + (w - padLeft() - padRight() - v.mw) / 2 : end ? w - padRight() - p.rightMargin - v.mw : padLeft() + p.leftMargin;
      int y = vg == 0x10 ? pt + (h - pt - pb - v.mh) / 2 : vg == 0x50 ? h - pb - p.bottomMargin - v.mh : pt + p.topMargin;
      v.layout(x, y, x + v.mw, y + v.mh);
    }
  }
}
