package android.widget;

import android.content.Context;
import android.graphics.drawable.Drawable;
import android.view.View;
import android.view.ViewGroup;

public abstract class AbsListView extends ViewGroup {
  public interface OnScrollListener { void onScrollStateChanged(AbsListView v, int s); void onScroll(AbsListView v, int first, int seen, int total); }
  public ListAdapter adapter;
  public int first;
  protected OnScrollListener on;
  public AbsListView(Context c) { super(c); }
  public static class LayoutParams extends ViewGroup.LayoutParams { public LayoutParams(int w, int h) { super(w, h); } }
  @Override protected ViewGroup.LayoutParams standard() { return new LayoutParams(-1, -2); }
  @Override protected ViewGroup.LayoutParams convert(ViewGroup.LayoutParams p) { return new LayoutParams(p.width, p.height); }
  public void setOnScrollListener(OnScrollListener l) { on = l; }
  public void setSelector(int id) {}
}
