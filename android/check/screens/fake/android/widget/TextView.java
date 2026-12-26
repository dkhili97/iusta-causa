package android.widget;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.text.Layout;
import android.text.StaticLayout;
import android.view.View;

public class TextView extends View {
  public CharSequence text = "", hint = "";
  public float size = 14 * android.content.res.Resources.DENSITY;
  public int color = 0xff000000, hintColor, alignment, gap, gravity = 0x800033, minLines, label = -1;
  public Typeface face;
  public boolean single;
  private final Drawable[] around = new Drawable[4];
  public StaticLayout lines;
  private int minHeight, minWidth;
  public TextView(Context c) { super(c); }
  public android.text.TextPaint getPaint() { android.text.TextPaint p = new android.text.TextPaint(); p.size = size; p.face = face; return p; }
  public CharSequence getText() { return text; }
  public final void setText(CharSequence s) { text = s == null ? "" : s; changed(); }
  protected void changed() {}
  public void setTextSize(float s) { size = s * android.content.res.Resources.DENSITY * SCALE; }
  /** Taille de texte choisie dans les réglages du téléphone. */
  private static final float SCALE = Float.parseFloat(System.getProperty("font", "1"));
  public void setTypeface(Typeface f) { face = f; }
  public void setTextColor(int c) { color = c; }
  public void setTextAlignment(int a) { alignment = a; }
  public void setGravity(int g) { gravity = g; }
  public void setSingleLine(boolean on) { single = on; }
  public void setEllipsize(android.text.TextUtils.TruncateAt t) {}
  public void setLineSpacing(float a, float m) {}
  public void setMinHeight(int h) { minHeight = h; }
  public void setMinWidth(int w) { minWidth = w; }
  public void setMinLines(int n) { minLines = n; }
  public void setAllCaps(boolean on) {}
  public void setLabelFor(int id) { label = id; }
  public void setCompoundDrawablePadding(int p) { gap = p; }
  public void setCompoundDrawablesRelative(Drawable s, Drawable t, Drawable e, Drawable b) { around[0] = s; around[1] = t; around[2] = e; around[3] = b; }
  protected int button() { return 0; }
  private int side(int i) { return around[i] == null ? 0 : around[i].w + gap; }
  private boolean textRtl() {
    return switch (textDirection()) {
      case 3 -> false;
      case 4 -> true;
      case 5 -> context.getResources().getConfiguration().locale.getLanguage().equals("ar");
      default -> { for (int i = 0; i < text.length(); i++) { byte d = Character.getDirectionality(text.charAt(i)); if (d == Character.DIRECTIONALITY_LEFT_TO_RIGHT) yield false; if (d == Character.DIRECTIONALITY_RIGHT_TO_LEFT || d == Character.DIRECTIONALITY_RIGHT_TO_LEFT_ARABIC) yield true; } yield rtl(); }
    };
  }
  private StaticLayout make(int width) {
    boolean no = text.length() == 0;
    return new StaticLayout(no ? hint == null ? "" : hint : text, size, face != null && face.strong, no ? hintColor : color, width, textRtl(), alignment == 4 || (gravity & 7) == 1 ? Layout.Alignment.ALIGN_CENTER : Layout.Alignment.ALIGN_NORMAL);
  }
  @Override protected void onMeasure(int w, int h) {
    int px = padLeft() + padRight() + side(0) + side(2) + button(), room = MeasureSpec.getMode(w) == MeasureSpec.UNSPECIFIED ? 100_000 : Math.max(0, MeasureSpec.getSize(w) - px);
    StaticLayout l = make(single ? 100_000 : room);
    int width = size(w, Math.max(Math.max(minW, minWidth), (int) Math.ceil(l.widest()) + px)), height = Math.max(Math.max(minH, minHeight), Math.max(Math.max(l.getHeight(), Math.round(size * 1.35f * Math.max(1, minLines))), around[0] == null ? 0 : around[0].h) + pt + pb);
    lines = make(single ? Math.max(width - px, (int) l.widest() + 1) : width - px);
    setMeasuredDimension(width, size(h, height));
  }
  @Override protected void onDraw(Canvas c) {
    int start = rtl() ? padRight() : padLeft(), end = rtl() ? padLeft() : padRight(), inner = getHeight() - pt - pb;
    for (int i = 0; i < 4; i += 2) if (around[i] != null) { Drawable d = around[i]; boolean onLeft = i == 0 != rtl(); d.paint(c.g, onLeft ? (i == 0 ? start : end) : getWidth() - d.w - (i == 0 ? start : end), pt + (inner - d.h) / 2f, d.w, d.h); }
    float x = padLeft() + (rtl() ? side(2) : side(0) + button()), y = (gravity & 0x70) == 0x10 ? pt + (inner - lines.getHeight()) / 2f : pt;
    float over = single ? Math.max(0, lines.widest() - (getWidth() - padLeft() - padRight() - side(0) - side(2))) : 0;
    java.awt.Shape clip = c.g.getClip();
    if (over > 0) c.g.clipRect((int) x, 0, (int) (getWidth() - x - padRight()), getHeight());
    lines.paint(c.g, textRtl() ? x - over : x, y);
    c.g.setClip(clip);
  }
}
