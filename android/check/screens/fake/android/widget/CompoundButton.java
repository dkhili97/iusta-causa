package android.widget;

import android.content.res.ColorStateList;
import android.graphics.drawable.Drawable;

public abstract class CompoundButton extends Button {
  public interface OnCheckedChangeListener { void onCheckedChanged(CompoundButton b, boolean on); }
  public boolean checked;
  protected Drawable mark = new Drawable();
  protected int tint = 0xff888888;
  private OnCheckedChangeListener on;
  public CompoundButton(android.content.Context c) { super(c); gravity = 0x800013; }
  public void setChecked(boolean x) { if (x == checked) return; checked = x; if (on != null) on.onCheckedChanged(this, x); }
  public boolean isChecked() { return checked; }
  public void toggle() { setChecked(!checked); }
  public void setOnCheckedChangeListener(OnCheckedChangeListener l) { on = l; }
  public void setButtonDrawable(Drawable d) { mark = d instanceof android.graphics.drawable.ColorDrawable ? null : d; }
  public void setButtonTintList(ColorStateList c) { tint = c.color; }
  public boolean listens() { return on != null || click != null; }
  private int dp(float n) { return Math.round(n * android.content.res.Resources.DENSITY); }
  @Override protected int button() { return mark == null ? 0 : dp(32); }
  @Override protected void onDraw(android.graphics.Canvas c) {
    super.onDraw(c);
    if (mark == null) return;
    c.g.setColor(new java.awt.Color(tint, true));
    c.g.setStroke(new java.awt.BasicStroke(dp(2)));
    int s = dp(17), x = rtl() ? getWidth() - dp(7) - s : dp(7), y = (getHeight() - s) / 2;
    if (checked) { c.g.fillRoundRect(x, y, s, s, dp(3), dp(3)); c.g.setColor(java.awt.Color.WHITE); c.g.drawPolyline(new int[] {x + s / 4, x + s * 9 / 20, x + s * 4 / 5}, new int[] {y + s / 2, y + s * 7 / 10, y + s * 3 / 10}, 3); } else c.g.drawRoundRect(x, y, s, s, dp(3), dp(3));
  }
}
