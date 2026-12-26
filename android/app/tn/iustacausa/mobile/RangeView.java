package tn.iustacausa.mobile;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

/** Fourchette sur une échelle partant de zéro, lue dans le sens de la langue. Les valeurs sont toujours écrites à côté. */
final class RangeView extends View {
  private final Ui ui;
  private final float from, mark, to;
  private final boolean faded;
  private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final RectF r = new RectF();
  RangeView(Ui ui, float from, float mark, float to, boolean faded) {
    super(ui.a);
    this.ui = ui;
    this.from = from;
    this.mark = mark;
    this.to = to;
    this.faded = faded;
  }
  @Override protected void onMeasure(int w, int h) { setMeasuredDimension(MeasureSpec.getSize(w), ui.px(mark < 0 ? 10 : 20)); }
  private void bar(Canvas c, float a, float b, float height, int color) {
    float w = getWidth(), mid = getHeight() / 2f, x = a * w, y = Math.max(b * w, x + height);
    if (y > w) { x -= y - w; y = w; }
    paint.setColor(color);
    if (ui.ar) r.set(w - y, mid - height / 2, w - x, mid + height / 2); else r.set(x, mid - height / 2, y, mid + height / 2);
    c.drawRoundRect(r, height / 2, height / 2, paint);
  }
  @Override protected void onDraw(Canvas c) {
    float thin = ui.px(8);
    bar(c, 0, 1, thin, ui.track);
    if (to > 0) bar(c, from, to, thin, faded ? ui.hue("none") : ui.accent);
    if (mark >= 0) {
      float w = getWidth(), x = ui.ar ? w - mark * w : mark * w, half = ui.dp * 1.5f;
      x = Math.min(w - half, Math.max(half, x));
      paint.setColor(ui.ink);
      r.set(x - half, 0, x + half, getHeight());
      c.drawRoundRect(r, half, half, paint);
    }
  }
}
