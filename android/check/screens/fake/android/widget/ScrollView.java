package android.widget;

import android.content.Context;

public class ScrollView extends FrameLayout {
  public ScrollView(Context c) { super(c); }
  @Override protected int heightFor(int spec, int used, LayoutParams p) { return MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED); }
  public final void smoothScrollTo(int x, int y) { scrollTo(x, y); }
  @Override public void scrollTo(int x, int y) { super.scrollTo(0, kids.isEmpty() ? 0 : Math.max(0, Math.min(y, kids.get(0).getHeight() + pt + pb - getHeight()))); }
  @Override protected void onLayout(boolean c, int l, int t, int r, int b) { super.onLayout(c, l, t, r, b); scrollTo(0, scrollY); }
}
