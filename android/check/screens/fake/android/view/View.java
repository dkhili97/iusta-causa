package android.view;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import java.awt.AlphaComposite;
import java.awt.Graphics2D;
import java.util.ArrayList;
import java.util.List;

/** Mesure, place et dessine comme Android, pour ce que l'application emploie. */
public class View {
  public interface OnClickListener { void onClick(View v); }
  public interface OnLongClickListener { boolean onLongClick(View v); }
  public interface OnFocusChangeListener { void onFocusChange(View v, boolean has); }
  public interface OnApplyWindowInsetsListener { WindowInsets onApplyWindowInsets(View v, WindowInsets i); }
  public interface OnLayoutChangeListener { void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob); }
  public static class AccessibilityDelegate { public void onInitializeAccessibilityNodeInfo(View v, android.view.accessibility.AccessibilityNodeInfo i) {} }
  public static class MeasureSpec {
    public static final int UNSPECIFIED = 0, EXACTLY = 1 << 30, AT_MOST = 2 << 30;
    public static int getSize(int s) { return s & 0x3fffffff; }
    public static int getMode(int s) { return s & 0xc0000000; }
    public static int makeMeasureSpec(int size, int mode) { return Math.max(0, size) & 0x3fffffff | mode; }
  }
  private static int ids = 1;
  public final Context context;
  public int left, top, right, bottom, mw, mh, pl, pt, pr, pb, minW, minH, visibility, scrollX, scrollY, textDirection, layoutDirection = 2, important, id = -1;
  public float alpha = 1, tx, ty;
  public boolean enabled = true, selected, focused, role;
  public CharSequence description;
  public Object tag;
  public Drawable background;
  public ViewGroup parent;
  public ViewGroup.LayoutParams params;
  public OnClickListener click;
  public OnLongClickListener longClick;
  public OnFocusChangeListener focus;
  public OnApplyWindowInsetsListener insets;
  private final List<OnLayoutChangeListener> layouts = new ArrayList<>();
  private boolean padStart, rootRtl;
  public View(Context c) { if (c == null) throw new NullPointerException("contexte"); context = c; }

  public void direction(boolean rtl) { rootRtl = rtl; }
  public boolean rtl() { return layoutDirection == 1 || layoutDirection != 0 && (parent == null ? rootRtl : parent.rtl()); }
  public int textDirection() { return textDirection != 0 || parent == null ? textDirection : parent.textDirection(); }
  public void setLayoutDirection(int d) { layoutDirection = d; }
  public int getLayoutDirection() { return rtl() ? 1 : 0; }
  public int getVisibility() { return visibility; }
  public void setTextDirection(int d) { textDirection = d; }

  public final int getLeft() { return left; }
  public final int getTop() { return top; }
  public final int getWidth() { return right - left; }
  public final int getHeight() { return bottom - top; }
  public final int getScrollY() { return scrollY; }
  public int getPaddingTop() { return pt; }
  public int getPaddingLeft() { return pl; }
  public int getId() { return id; }
  public Object getTag() { return tag; }
  public final ViewParent getParent() { return parent; }
  public ViewGroup.LayoutParams getLayoutParams() { return params; }
  public CharSequence getContentDescription() { return description; }
  public Object token = null;
  public android.os.IBinder getWindowToken() { return null; }
  public ViewTreeObserver getViewTreeObserver() { return new ViewTreeObserver(); }
  public ViewPropertyAnimator animate() { return new ViewPropertyAnimator(this); }
  public static int generateViewId() { return ids++; }
  public void setId(int i) { id = i; }
  public void setTag(Object o) { tag = o; }
  public void setLayoutParams(ViewGroup.LayoutParams p) { if (p == null) throw new NullPointerException("Layout parameters cannot be null"); params = p; }
  public void setPadding(int l, int t, int r, int b) { pl = l; pt = t; pr = r; pb = b; padStart = false; }
  public void setPaddingRelative(int s, int t, int e, int b) { pl = s; pt = t; pr = e; pb = b; padStart = true; }
  public int padLeft() { return padStart && rtl() ? pr : pl; }
  public int padRight() { return padStart && rtl() ? pl : pr; }
  public void setBackground(Drawable d) { background = d; }
  public void setBackgroundColor(int c) { background = new android.graphics.drawable.ColorDrawable(c); }
  public void setAlpha(float a) { alpha = a; }
  public void setTranslationX(float x) { tx = x; }
  public void setTranslationY(float y) { ty = y; }
  public void setElevation(float e) {}
  public void setEnabled(boolean e) { enabled = e; }
  public void setSelected(boolean s) { selected = s; }
  public void setVisibility(int v) { visibility = v; }
  public void setMinimumHeight(int h) { minH = h; }
  public void setMinimumWidth(int w) { minW = w; }
  public void setContentDescription(CharSequence s) { description = s; }
  public void setTooltipText(CharSequence s) {}
  public void setImportantForAccessibility(int i) { important = i; }
  public void setAccessibilityDelegate(AccessibilityDelegate d) { role = true; }
  public void setAccessibilityHeading(boolean h) {}
  public void setAccessibilityPaneTitle(CharSequence s) {}
  public void setAccessibilityLiveRegion(int m) {}
  public void setStateListAnimator(android.animation.StateListAnimator a) {}
  public void setSystemUiVisibility(int f) {}
  public void setHorizontalScrollBarEnabled(boolean on) {}
  public void setOnClickListener(OnClickListener l) { click = l; }
  public void setOnLongClickListener(OnLongClickListener l) { longClick = l; }
  public void setOnFocusChangeListener(OnFocusChangeListener l) { focus = l; }
  public void setOnApplyWindowInsetsListener(OnApplyWindowInsetsListener l) { insets = l; }
  public void requestApplyInsets() {}
  public void addOnLayoutChangeListener(OnLayoutChangeListener l) { layouts.add(l); }
  public void removeOnLayoutChangeListener(OnLayoutChangeListener l) { layouts.remove(l); }
  public final boolean requestFocus() { if (this instanceof android.widget.EditText) { View r = this; while (r.parent != null) r = r.parent; View old = r.findFocus(); if (old != null && old != this) old.clearFocus(); focused = true; if (focus != null) focus.onFocusChange(this, true); return true; } return false; }
  public void clearFocus() { if (focused) { focused = false; if (focus != null) focus.onFocusChange(this, false); } }
  public View findFocus() { return focused ? this : null; }
  public final <T extends View> T findViewWithTag(Object t) { return cast(tagged(t)); }
  @SuppressWarnings("unchecked") private static <T> T cast(Object o) { return (T) o; }
  protected View tagged(Object t) { return t.equals(tag) ? this : null; }
  public void scrollTo(int x, int y) { scrollX = x; scrollY = y; }

  protected void onMeasure(int w, int h) { setMeasuredDimension(size(w, minW), size(h, minH)); }
  protected final void setMeasuredDimension(int w, int h) { mw = w; mh = h; }
  public static int size(int spec, int want) { return switch (MeasureSpec.getMode(spec)) { case MeasureSpec.EXACTLY -> MeasureSpec.getSize(spec); case MeasureSpec.AT_MOST -> Math.min(MeasureSpec.getSize(spec), want); default -> want; }; }
  public final void measure(int w, int h) { onMeasure(w, h); }
  public final void layout(int l, int t, int r, int b) {
    int ol = left, ot = top, or = right, ob = bottom;
    left = l; top = t; right = r; bottom = b;
    onLayout(true, l, t, r, b);
    for (OnLayoutChangeListener x : new ArrayList<>(layouts)) x.onLayoutChange(this, l, t, r, b, ol, ot, or, ob);
  }
  protected void onLayout(boolean changed, int l, int t, int r, int b) {}
  protected void onDraw(Canvas c) {}
  protected void children(Graphics2D g) {}
  public final void draw(Graphics2D g0) {
    if (visibility != 0 || alpha == 0) return;
    Graphics2D g = (Graphics2D) g0.create();
    g.translate(left + tx, top + ty);
    if (alpha < 1) g.setComposite(AlphaComposite.SrcOver.derive(alpha));
    if (background != null) background.paint(g, 0, 0, getWidth(), getHeight());
    onDraw(new Canvas(g));
    children(g);
    g.dispose();
  }
}
