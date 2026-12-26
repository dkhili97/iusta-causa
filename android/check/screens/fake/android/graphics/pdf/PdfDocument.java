package android.graphics.pdf;

import android.graphics.Canvas;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/** Chaque page devient une image. */
public class PdfDocument {
  public static List<BufferedImage> last = new ArrayList<>();
  private final List<BufferedImage> pages = new ArrayList<>();
  private boolean open;
  public static final class PageInfo {
    int w, h;
    public static final class Builder {
      private final PageInfo p = new PageInfo();
      public Builder(int w, int h, int n) { p.w = w; p.h = h; }
      public PageInfo create() { return p; }
    }
  }
  public static final class Page { Canvas c; public Canvas getCanvas() { return c; } }
  public Page startPage(PageInfo i) {
    if (open) throw new IllegalStateException("page déjà ouverte");
    open = true;
    BufferedImage b = new BufferedImage(i.w * 2, i.h * 2, BufferedImage.TYPE_INT_RGB);
    Graphics2D g = b.createGraphics();
    g.setColor(java.awt.Color.WHITE);
    g.fillRect(0, 0, b.getWidth(), b.getHeight());
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    g.scale(2, 2);
    pages.add(b);
    Page p = new Page();
    p.c = new Canvas(g);
    return p;
  }
  public void finishPage(Page p) { if (!open) throw new IllegalStateException("aucune page"); open = false; }
  public void writeTo(OutputStream o) throws IOException { if (open) throw new IllegalStateException("page non terminée"); last = pages; o.write(("PDF " + pages.size()).getBytes()); }
  public void close() {}
}
