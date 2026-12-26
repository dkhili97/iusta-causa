package android.widget;

import android.content.Context;

public class HorizontalScrollView extends FrameLayout {
  private boolean placed;
  public HorizontalScrollView(Context c) { super(c); }
  public void setFillViewport(boolean on) {}
  @Override protected int widthFor(int spec, int used, LayoutParams p) { return MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED); }
  private int extra() { return kids.isEmpty() ? 0 : Math.max(0, kids.get(0).getWidth() - getWidth()); }
  @Override public void scrollTo(int x, int y) { super.scrollTo(Math.max(0, Math.min(x, extra())), 0); }
  @Override protected void onLayout(boolean c, int l, int t, int r, int b) {
    super.onLayout(c, l, t, r, b);
    if (!kids.isEmpty() && kids.get(0).getWidth() > getWidth()) { var v = kids.get(0); v.layout(0, v.top, v.mw, v.bottom); }
    if (!placed && rtl()) scrollTo(extra(), 0);
    placed = true;
  }
}
