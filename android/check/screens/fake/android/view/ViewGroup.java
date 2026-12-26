package android.view;

import android.content.Context;
import java.awt.Graphics2D;
import java.util.ArrayList;
import java.util.List;

public abstract class ViewGroup extends View implements ViewParent {
  public static class LayoutParams { public int width, height; public LayoutParams(int w, int h) { width = w; height = h; } }
  public static class MarginLayoutParams extends LayoutParams {
    public int leftMargin, topMargin, rightMargin, bottomMargin;
    public MarginLayoutParams(int w, int h) { super(w, h); }
    public void setMargins(int l, int t, int r, int b) { leftMargin = l; topMargin = t; rightMargin = r; bottomMargin = b; }
  }
  public final List<View> kids = new ArrayList<>();
  public ViewGroup(Context c) { super(c); }
  protected abstract LayoutParams standard();
  protected abstract LayoutParams convert(LayoutParams p);
  public void addView(View v) { addView(v, v.params == null ? standard() : v.params); }
  public void addView(View v, LayoutParams p) {
    if (v == null) throw new IllegalArgumentException("Cannot add a null child view to a ViewGroup");
    if (v.parent != null) throw new IllegalStateException("The specified child already has a parent.");
    v.params = convert(p);
    v.parent = this;
    kids.add(v);
  }
  public void removeAllViews() { for (View v : kids) { v.clearFocus(); v.parent = null; } kids.clear(); }
  public void removeView(View v) { if (kids.remove(v)) { v.clearFocus(); v.parent = null; } }
  public int getChildCount() { return kids.size(); }
  public View getChildAt(int i) { return i < 0 || i >= kids.size() ? null : kids.get(i); }
  public void setClipToPadding(boolean on) {}
  @Override public View findFocus() { if (focused) return this; for (View v : kids) { View f = v.findFocus(); if (f != null) return f; } return null; }
  @Override protected View tagged(Object t) { if (t.equals(tag)) return this; for (View v : kids) { View f = v.tagged(t); if (f != null) return f; } return null; }
  @Override protected void children(Graphics2D g) {
    java.awt.Shape clip = g.getClip();
    g.clipRect(0, 0, getWidth(), getHeight());
    g.translate(-scrollX, -scrollY);
    for (View v : kids) v.draw(g);
    g.translate(scrollX, scrollY);
    g.setClip(clip);
  }
  protected static int child(int spec, int used, int want) {
    int size = Math.max(0, MeasureSpec.getSize(spec) - used), mode = MeasureSpec.getMode(spec);
    if (want >= 0) return MeasureSpec.makeMeasureSpec(want, MeasureSpec.EXACTLY);
    if (mode == MeasureSpec.UNSPECIFIED) return MeasureSpec.makeMeasureSpec(size, MeasureSpec.UNSPECIFIED);
    return MeasureSpec.makeMeasureSpec(size, want == -1 && mode == MeasureSpec.EXACTLY ? MeasureSpec.EXACTLY : MeasureSpec.AT_MOST);
  }
}
