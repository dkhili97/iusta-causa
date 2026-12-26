package tn.iustacausa.mobile;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextDirectionHeuristic;
import android.text.TextDirectionHeuristics;
import android.text.TextPaint;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tn.iustacausa.core.Docs;

/** Document en PDF A4, dessiné par le téléphone lui-même. Le texte reste du texte : il se cherche et se copie. */
final class Pdf {
  private static final int W = 595, H = 842, SIDE = 62, TOP = 66, BOTTOM = 62, INNER = W - 2 * SIDE, PAD = 5;
  private static final Pattern LATIN = Pattern.compile("[A-Za-z0-9À-ÿ](?:[A-Za-z0-9À-ÿ\u202f\u00a0 ./:°'’_-]*[A-Za-z0-9À-ÿ])?");
  private final Docs.Doc doc;
  private final PdfDocument out = new PdfDocument();
  private PdfDocument.Page page;
  private Canvas c;
  private float y;
  private int number;
  Pdf(Docs.Doc doc) { this.doc = doc; }

  private static TextPaint paint(float size, boolean strong, int color) {
    TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    p.setTypeface(Ui.face(strong));
    p.setTextSize(size);
    p.setColor(color);
    return p;
  }
  /** Même règle que le fichier Word : nombres, dates et mots latins isolés dans un texte arabe. */
  private String clean(String s) {
    if (!doc.rtl()) return s;
    Matcher m = LATIN.matcher(s);
    StringBuilder b = new StringBuilder();
    int at = 0;
    while (m.find()) { b.append(s, at, m.start()).append(Ui.ltr(m.group())); at = m.end(); }
    return b.append(s.substring(at)).toString();
  }
  private StaticLayout lay(String text, TextPaint p, int width, Layout.Alignment align) {
    boolean url = text.startsWith("http://") || text.startsWith("https://");
    TextDirectionHeuristic way = doc.rtl() && !url ? TextDirectionHeuristics.RTL : TextDirectionHeuristics.LTR;
    String s = url ? text : clean(text);
    return StaticLayout.Builder.obtain(s, 0, s.length(), p, width).setAlignment(align).setTextDirection(way).setLineSpacing(0, 1.18f).setIncludePad(false).setBreakStrategy(Layout.BREAK_STRATEGY_HIGH_QUALITY).build();
  }
  private StaticLayout lay(String text, TextPaint p, int width) { return lay(text, p, width, Layout.Alignment.ALIGN_NORMAL); }

  private void next() {
    end();
    page = out.startPage(new PdfDocument.PageInfo.Builder(W, H, ++number).create());
    c = page.getCanvas();
    y = TOP;
    if (doc.draft()) draw(lay(Docs.draftMark(doc.lang()), paint(11, true, 0xffa4291c), INNER, Layout.Alignment.ALIGN_CENTER), SIDE, 30);
    draw(lay(Docs.stamp(doc) + " - " + number, paint(8.5f, false, 0xff666666), INNER, Layout.Alignment.ALIGN_CENTER), SIDE, H - 40);
  }
  private void end() { if (page != null) { out.finishPage(page); page = null; } }
  private void draw(StaticLayout l, float x, float at) { c.save(); c.translate(x, at); l.draw(c); c.restore(); }
  private float left() { return H - BOTTOM - y; }
  /** Coupe un long texte entre deux lignes, jamais au milieu d'une ligne. */
  private void flow(StaticLayout l, float x, float after) {
    int line = 0;
    while (line < l.getLineCount()) {
      int from = line, start = l.getLineTop(from);
      while (line < l.getLineCount() && l.getLineBottom(line) - start <= left()) line++;
      if (line == from) { if (y > TOP) { next(); continue; } line++; }
      c.save();
      c.translate(x, y - start);
      c.clipRect(-SIDE, start, W, l.getLineTop(line));
      l.draw(c);
      c.restore();
      y += l.getLineTop(line) - start;
      if (line < l.getLineCount()) next();
    }
    y += after;
  }
  private void keep(float need) { if (left() < need && y > TOP) next(); }

  /** Largeurs selon la longueur des textes, sans colonne trop étroite pour un mot. */
  private int[] widths(List<List<String>> rows, int n) {
    double[] weight = new double[n];
    double all = 0;
    for (int i = 0; i < n; i++) {
      double sum = 0, word = 0;
      for (List<String> r : rows) if (i < r.size()) { sum += Math.min(400, r.get(i).length()); for (String w : r.get(i).split(" ")) word = Math.max(word, Math.min(18, w.length())); }
      weight[i] = Math.max(word * 1.6, Math.sqrt(sum / Math.max(1, rows.size())) * 4) + 6;
      all += weight[i];
    }
    int[] out = new int[n];
    int used = 0;
    for (int i = 0; i < n; i++) { out[i] = i == n - 1 ? INNER - used : (int) Math.round(INNER * weight[i] / all); used += out[i]; }
    return out;
  }
  private void table(List<String> head, List<List<String>> rows, boolean border) {
    if (rows.isEmpty()) return;
    int n = Math.max(1, head.size());
    for (List<String> r : rows) n = Math.max(n, r.size());
    List<List<String>> all = new ArrayList<>(rows);
    if (!head.isEmpty()) all.add(0, head);
    int[] w = border ? widths(all, n) : new int[n];
    if (!border) for (int i = 0; i < n; i++) w[i] = INNER / n;
    for (int k = 0; k < rows.size(); k++) {
      // L'en-tête accompagne la première ligne et se répète en haut de chaque page.
      if (k == 0 && !head.isEmpty()) { keep(height(head, w, true) + Math.min(height(rows.get(0), w, false), 200)); line(head, w, true, border); }
      if (height(rows.get(k), w, false) > left() && y > TOP) { next(); if (!head.isEmpty()) line(head, w, true, border); }
      line(rows.get(k), w, false, border);
    }
    y += 12;
  }
  private StaticLayout cell(List<String> r, int i, int[] w, boolean strong) { return lay(i < r.size() ? r.get(i) : "", paint(9.5f, strong, 0xff14202e), Math.max(10, w[i] - 2 * PAD)); }
  private float height(List<String> r, int[] w, boolean strong) { float h = 0; for (int i = 0; i < w.length; i++) h = Math.max(h, cell(r, i, w, strong).getHeight()); return h + 2 * PAD; }
  private void line(List<String> r, int[] w, boolean strong, boolean border) {
    List<StaticLayout> cells = new ArrayList<>();
    for (int i = 0; i < w.length; i++) cells.add(cell(r, i, w, strong));
    int[] at = new int[w.length];
    boolean more = true;
    // Une ligne plus haute qu'une page continue sur la suivante.
    while (more) {
      more = false;
      float room = left() - 2 * PAD, h = 0;
      int[] to = new int[w.length];
      for (int i = 0; i < w.length; i++) {
        StaticLayout l = cells.get(i);
        int k = at[i];
        while (k < l.getLineCount() && l.getLineBottom(k) - l.getLineTop(at[i]) <= room) k++;
        if (k == at[i] && k < l.getLineCount() && y <= TOP) k++;
        to[i] = k;
        h = Math.max(h, l.getLineTop(k) - l.getLineTop(at[i]));
        more |= k < l.getLineCount();
      }
      if (more && h == 0) { next(); continue; }
      float x = doc.rtl() ? W - SIDE : SIDE;
      Paint edge = new Paint(Paint.ANTI_ALIAS_FLAG);
      for (int i = 0; i < w.length; i++) {
        float l = doc.rtl() ? x - w[i] : x;
        if (strong) { edge.setStyle(Paint.Style.FILL); edge.setColor(0xffeef1f5); c.drawRect(l, y, l + w[i], y + h + 2 * PAD, edge); }
        if (border) { edge.setStyle(Paint.Style.STROKE); edge.setStrokeWidth(0.5f); edge.setColor(0xff888888); c.drawRect(l, y, l + w[i], y + h + 2 * PAD, edge); }
        StaticLayout s = cells.get(i);
        int start = s.getLineTop(at[i]);
        c.save();
        c.translate(l + PAD, y + PAD - start);
        c.clipRect(0, start, w[i], s.getLineTop(to[i]));
        s.draw(c);
        c.restore();
        x = doc.rtl() ? x - w[i] : x + w[i];
      }
      y += h + 2 * PAD;
      at = to;
      if (more) next();
    }
  }

  /** Hauteur du début du bloc suivant : un titre ne reste jamais seul en bas de page. */
  private float opening(int i) {
    if (i >= doc.blocks().size()) return 0;
    Docs.Block b = doc.blocks().get(i);
    if (!b.kind().equals("table") || b.rows().isEmpty()) return 40;
    List<List<String>> all = new ArrayList<>(b.rows());
    int n = Math.max(1, b.head().size());
    for (List<String> r : b.rows()) n = Math.max(n, r.size());
    if (!b.head().isEmpty()) all.add(0, b.head());
    int[] w = widths(all, n);
    return (b.head().isEmpty() ? 0 : height(b.head(), w, true)) + Math.min(height(b.rows().get(0), w, false), 200);
  }

  byte[] bytes() {
    next();
    for (int i = 0; i < doc.blocks().size(); i++) { Docs.Block b = doc.blocks().get(i); switch (b.kind()) {
      case "title" -> flow(lay(b.text(), paint(17, true, 0xff000000), INNER, Layout.Alignment.ALIGN_CENTER), SIDE, 16);
      case "heading" -> { StaticLayout l = lay(b.text(), paint(13, true, 0xff000000), INNER); y += y > TOP ? 10 : 0; keep(l.getHeight() + 6 + opening(i + 1)); flow(l, SIDE, 6); }
      case "p" -> flow(lay(b.text(), paint(12, false, 0xff000000), INNER), SIDE, 8);
      case "note" -> flow(lay(b.text(), paint(9.5f, false, 0xff444444), INNER), SIDE, 7);
      case "list" -> { for (String s : b.items()) flow(lay("• " + s, paint(12, false, 0xff000000), INNER - 14), doc.rtl() ? SIDE : SIDE + 14, 3); y += 5; }
      case "sign" -> { y += 14; keep(90); table(List.of(), List.of(b.items()), false); }
      case "table" -> table(b.head(), b.rows(), true);
      default -> throw new IllegalArgumentException(b.kind());
    } }
    end();
    ByteArrayOutputStream to = new ByteArrayOutputStream();
    try { out.writeTo(to); } catch (IOException e) { throw new IllegalStateException(e); } finally { out.close(); }
    return to.toByteArray();
  }
}
