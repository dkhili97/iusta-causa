package android.widget;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.view.View;
import android.view.ViewGroup;

public class LinearLayout extends ViewGroup {
  public static class LayoutParams extends ViewGroup.MarginLayoutParams {
    public int gravity = -1;
    public float weight;
    public LayoutParams(int w, int h) { super(w, h); }
    public LayoutParams(int w, int h, float k) { super(w, h); weight = k; }
  }
  private boolean vertical;
  private int gravity = 0x800033, dividers;
  private Drawable divider;
  public LinearLayout(Context c) { super(c); }
  public void setOrientation(int o) { vertical = o == 1; }
  public void setGravity(int g) { gravity = g; }
  public void setDividerDrawable(Drawable d) { divider = d; }
  public void setShowDividers(int n) { dividers = n; }
  @Override protected ViewGroup.LayoutParams standard() { return new LayoutParams(vertical ? -1 : -2, -2); }
  @Override protected ViewGroup.LayoutParams convert(ViewGroup.LayoutParams p) {
    if (p instanceof LayoutParams) return p;
    LayoutParams x = new LayoutParams(p.width, p.height);
    if (p instanceof MarginLayoutParams m) x.setMargins(m.leftMargin, m.topMargin, m.rightMargin, m.bottomMargin);
    return x;
  }
  private int gap() { return divider == null || dividers == 0 ? 0 : vertical ? divider.h : divider.w; }
  private int visible() { int n = 0; for (View v : kids) if (v.visibility != 8) n++; return n; }
  @Override protected void onMeasure(int w, int h) {
    int px = padLeft() + padRight(), py = pt + pb, main = vertical ? h : w, used = (vertical ? py : px) + gap() * Math.max(0, visible() - 1), cross = 0;
    float weights = 0;
    boolean exact = MeasureSpec.getMode(main) == MeasureSpec.EXACTLY;
    for (View v : kids) if (v.visibility != 8) {
      LayoutParams p = (LayoutParams) v.params;
      int x = p.leftMargin + p.rightMargin, y = p.topMargin + p.bottomMargin;
      weights += p.weight;
      boolean later = p.weight > 0 && (vertical ? p.height : p.width) == 0 && exact;
      if (!later) {
        if (vertical) v.measure(child(w, px + x, p.width), child(h, used + y, p.height == 0 ? -2 : p.height)); else v.measure(child(w, used + x, p.width == 0 ? -2 : p.width), child(h, py + y, p.height));
        used += vertical ? v.mh : v.mw;
      }
      used += vertical ? y : x;
    }
    int left = MeasureSpec.getMode(main) == MeasureSpec.UNSPECIFIED ? 0 : exact ? MeasureSpec.getSize(main) - used : Math.min(0, MeasureSpec.getSize(main) - used);
    if (weights > 0 && left != 0) for (View v : kids) if (v.visibility != 8) {
      LayoutParams p = (LayoutParams) v.params;
      if (p.weight <= 0) continue;
      int share = Math.round(left * p.weight / weights), x = p.leftMargin + p.rightMargin, y = p.topMargin + p.bottomMargin, base = (vertical ? p.height : p.width) == 0 && exact ? 0 : vertical ? v.mh : v.mw;
      int size = MeasureSpec.makeMeasureSpec(Math.max(0, base + share), MeasureSpec.EXACTLY);
      left -= share; weights -= p.weight; used += Math.max(0, base + share) - base;
      if (vertical) v.measure(child(w, px + x, p.width), size); else v.measure(size, child(h, py + y, p.height));
    }
    for (View v : kids) if (v.visibility != 8) { LayoutParams p = (LayoutParams) v.params; cross = Math.max(cross, vertical ? v.mw + p.leftMargin + p.rightMargin : v.mh + p.topMargin + p.bottomMargin); }
    setMeasuredDimension(size(w, Math.max(minW, vertical ? cross + px : used)), size(h, Math.max(minH, vertical ? used : cross + py)));
    // Les enfants de même hauteur ou largeur que leur ligne prennent la taille finale.
    for (View v : kids) if (v.visibility != 8) {
      LayoutParams p = (LayoutParams) v.params;
      if (vertical && p.width == -1 && MeasureSpec.getMode(w) != MeasureSpec.EXACTLY) v.measure(MeasureSpec.makeMeasureSpec(mw - px - p.leftMargin - p.rightMargin, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(v.mh, MeasureSpec.EXACTLY));
      if (!vertical && p.height == -1 && MeasureSpec.getMode(h) != MeasureSpec.EXACTLY) v.measure(MeasureSpec.makeMeasureSpec(v.mw, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(mh - py - p.topMargin - p.bottomMargin, MeasureSpec.EXACTLY));
    }
  }
  @Override protected void onLayout(boolean c, int l, int t, int r, int b) {
    int w = r - l, h = b - t, total = gap() * Math.max(0, visible() - 1);
    for (View v : kids) if (v.visibility != 8) { LayoutParams p = (LayoutParams) v.params; total += vertical ? v.mh + p.topMargin + p.bottomMargin : v.mw + p.leftMargin + p.rightMargin; }
    int hg = gravity & 7, vg = gravity & 0x70;
    if (vertical) {
      int y = vg == 0x10 ? pt + (h - pt - pb - total) / 2 : vg == 0x50 ? h - pb - total : pt;
      for (View v : kids) if (v.visibility != 8) {
        LayoutParams p = (LayoutParams) v.params;
        int g = p.gravity >= 0 ? p.gravity & 7 : hg;
        int x = g == 1 ? padLeft() + (w - padLeft() - padRight() - v.mw) / 2 : rtl() ? w - padRight() - p.rightMargin - v.mw : padLeft() + p.leftMargin;
        y += p.topMargin;
        v.layout(x, y, x + v.mw, y + v.mh);
        y += v.mh + p.bottomMargin + gap();
      }
    } else {
      int free = Math.max(0, w - padLeft() - padRight() - total) / (hg == 1 ? 2 : 1), x = hg == 1 ? padLeft() + free : rtl() ? w - padRight() : padLeft();
      if (hg == 1 && rtl()) x = w - padRight() - free;
      for (View v : kids) if (v.visibility != 8) {
        LayoutParams p = (LayoutParams) v.params;
        int g = p.gravity >= 0 ? p.gravity & 0x70 : vg, y = g == 0x10 ? pt + (h - pt - pb - v.mh) / 2 : g == 0x50 ? h - pb - v.mh : pt + p.topMargin;
        if (rtl()) { x -= p.rightMargin + v.mw; v.layout(x, y, x + v.mw, y + v.mh); x -= p.leftMargin + gap(); }
        else { x += p.leftMargin; v.layout(x, y, x + v.mw, y + v.mh); x += v.mw + p.rightMargin + gap(); }
      }
    }
  }
}
