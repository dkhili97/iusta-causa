package android.widget;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.view.View;

public class ListView extends AbsListView {
  public ListView(Context c) { super(c); }
  public void setAdapter(ListAdapter a) { adapter = a; removeAllViews(); }
  public void setDivider(Drawable d) {}
  public void setSelectionFromTop(int i, int y) { first = Math.max(0, i); }
  @Override protected void onMeasure(int w, int h) { setMeasuredDimension(size(w, MeasureSpec.getSize(w)), size(h, MeasureSpec.getSize(h))); }
  @Override protected void onLayout(boolean c, int l, int t, int r, int b) {
    removeAllViews();
    int y = pt;
    for (int i = first; adapter != null && i < adapter.getCount() && y < b - t; i++) {
      View v = adapter.getView(i, null, this);
      addView(v, standard());
      v.measure(MeasureSpec.makeMeasureSpec(r - l - pl - pr, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED));
      v.layout(pl, y, pl + v.mw, y + v.mh);
      y += v.mh;
    }
    if (on != null) on.onScroll(this, first, kids.size(), adapter == null ? 0 : adapter.getCount());
  }
}
