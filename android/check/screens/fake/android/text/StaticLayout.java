package android.text;

import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.font.FontRenderContext;
import java.awt.font.GlyphVector;
import java.io.File;
import java.text.Bidi;
import java.text.BreakIterator;
import java.util.ArrayList;
import java.util.List;

/** Mise en lignes par Java2D, avec les polices de l'application. */
public class StaticLayout extends Layout {
  private static final Font[][] FONTS = new Font[4][2];
  private static final String[] PARTS = {"latin", "arabic", "latin-ext", "extra"};
  private static final FontRenderContext FRC = new FontRenderContext(null, true, true);
  private static final java.util.Map<String, Font> SIZED = new java.util.HashMap<>();
  static {
    try { for (int i = 0; i < 4; i++) for (int k = 0; k < 2; k++) FONTS[i][k] = Font.createFont(Font.TRUETYPE_FONT, new File(System.getProperty("assets"), "fonts/" + PARTS[i] + "-" + (k == 0 ? 400 : 600) + ".ttf")); }
    catch (Exception e) { throw new ExceptionInInitializerError(e); }
  }
  /** Caractères qu'aucune police de l'application ne sait dessiner. */
  public static final java.util.Set<String> missing = new java.util.TreeSet<>();
  private record Piece(GlyphVector g, float x, float w, int color) {}
  private record Line(List<Piece> pieces, float width, float base, int start, int end) {}
  private final List<Line> lines = new ArrayList<>();
  private final boolean rtl;
  private final int width;
  private final Layout.Alignment align;
  private float height, widest;
  private final CharSequence source;
  // Style de chaque caractère : police, taille, couleur.
  private final Font[] fonts;
  private final int[] inks;
  private final char[] chars;

  public StaticLayout(CharSequence s, float size, boolean strong, int color, int width, boolean rtl, Layout.Alignment align) {
    this.rtl = rtl;
    this.width = width;
    this.align = align;
    source = s;
    String all = s.toString();
    chars = all.toCharArray();
    fonts = new Font[chars.length];
    inks = new int[chars.length];
    for (int i = 0; i < chars.length; ) {
      int code = all.codePointAt(i), n = Character.charCount(code), weight = strong ? 1 : 0, ink = color;
      float z = size;
      if (s instanceof SpannableStringBuilder b) for (SpannableStringBuilder.Span x : b.spans) if (i >= x.start() && i < x.end()) {
        if (x.what() instanceof android.text.style.RelativeSizeSpan r) z *= r.part;
        else if (x.what() instanceof android.text.style.ForegroundColorSpan c) ink = c.color;
        else weight = 1;
      }
      int f = 0;
      while (f < 4 && !FONTS[f][weight].canDisplay(code)) f++;
      if (f == 4) { f = 0; if (Character.getType(code) != Character.FORMAT && code != 0x202f && code != '\n') missing.add(String.format("U+%04X", code)); }
      Font font = SIZED.computeIfAbsent(f + "/" + weight + "/" + z, (k) -> { String[] p = k.split("/"); return FONTS[Integer.parseInt(p[0])][Integer.parseInt(p[1])].deriveFont(Float.parseFloat(p[2])); });
      for (int k = 0; k < n; k++) { fonts[i + k] = font; inks[i + k] = ink; }
      i += n;
    }
    int at = 0;
    for (String part : all.split("\n", -1)) {
      int end = at + part.length();
      if (part.isEmpty()) height += size * 1.5f;
      BreakIterator words = BreakIterator.getLineInstance();
      words.setText(part);
      for (int from = at; from < end; ) {
        int to = from;
        // Les mots sont mesurés un à un : la largeur d'une ligne est la leur.
        float sum = 0;
        for (int b = words.following(from - at), a = from; b != BreakIterator.DONE; b = b >= part.length() ? BreakIterator.DONE : words.next()) {
          float w = word(a, at + b), bare = word(a, trimmed(a, at + b));
          if (sum + bare > width && to > from) break;
          sum += w;
          to = a = at + b;
          if (sum - w + bare > width) break;
        }
        Line best = line(from, to);
        while (best.width > width + 0.5f && to > from + 1 && word(from, trimmed(from, to)) != best.width) { int t = words.preceding(to - at) + at; if (t <= from) break; to = t; best = line(from, to); }
        // Mot plus long que la ligne : coupé au caractère, comme sous Android.
        if (best.width > width) { to = from + 1; best = line(from, to); while (to < end) { Line l = line(from, to + 1); if (l.width > width) break; best = l; to++; } }
        height += up(from, to);
        lines.add(new Line(best.pieces, best.width, height, from, to));
        height += down(from, to);
        widest = Math.max(widest, best.width);
        from = to;
      }
      at = end + 1;
    }
  }
  private static final java.util.Map<String, Float> WORDS = new java.util.HashMap<>();
  private int trimmed(int from, int to) { while (to > from + 1 && chars[to - 1] == ' ') to--; return to; }
  private float word(int from, int to) {
    if (from >= to) return 0;
    if (WORDS.size() > 60_000) WORDS.clear();
    StringBuilder k = new StringBuilder().append(rtl).append(chars, from, to - from);
    for (int i = from; i < to; i++) if (i == from || fonts[i] != fonts[i - 1]) k.append('|').append(i - from).append('/').append(System.identityHashCode(fonts[i]));
    return WORDS.computeIfAbsent(k.toString(), (x) -> { float w = 0; for (Piece p : pieces(from, to)) w += p.w; return w; });
  }
  private float up(int from, int to) { float u = 0; for (int i = from; i < to; i++) u = Math.max(u, fonts[i].getSize2D() * 1.05f); return u; }
  private float down(int from, int to) { float d = 0; for (int i = from; i < to; i++) d = Math.max(d, fonts[i].getSize2D() * 0.35f); return d; }
  /** Ordre visuel puis dessin de chaque suite de même sens et de même style. */
  private Line line(int from, int to) {
    to = trimmed(from, to);
    List<Piece> out = pieces(from, to);
    return new Line(out, out.isEmpty() ? 0 : out.get(out.size() - 1).x + out.get(out.size() - 1).w, 0, from, to);
  }
  private List<Piece> pieces(int from, int to) {
    Bidi bidi = new Bidi(chars, from, null, 0, to - from, rtl ? Bidi.DIRECTION_RIGHT_TO_LEFT : Bidi.DIRECTION_LEFT_TO_RIGHT);
    int n = bidi.getRunCount();
    byte[] levels = new byte[n];
    Integer[] order = new Integer[n];
    for (int i = 0; i < n; i++) { levels[i] = (byte) bidi.getRunLevel(i); order[i] = i; }
    Bidi.reorderVisually(levels, 0, order, 0, n);
    List<Piece> out = new ArrayList<>();
    float x = 0;
    for (int o : order) {
      boolean back = (bidi.getRunLevel(o) & 1) != 0;
      List<int[]> parts = new ArrayList<>();
      for (int i = from + bidi.getRunStart(o), z = from + bidi.getRunLimit(o); i < z; ) { int k = i; while (k < z && fonts[k] == fonts[i] && inks[k] == inks[i]) k++; parts.add(new int[] {i, k}); i = k; }
      if (back) java.util.Collections.reverse(parts);
      for (int[] p : parts) {
        GlyphVector g = fonts[p[0]].layoutGlyphVector(FRC, chars, p[0], p[1], back ? Font.LAYOUT_RIGHT_TO_LEFT : Font.LAYOUT_LEFT_TO_RIGHT);
        float w = (float) g.getGlyphPosition(g.getNumGlyphs()).getX();
        out.add(new Piece(g, x, w, inks[p[0]]));
        x += w;
      }
    }
    return out;
  }
  public float widest() { return widest; }
  public int getHeight() { return (int) Math.ceil(height); }
  public int getLineCount() { return lines.size(); }
  public int getLineTop(int i) { return i == 0 ? 0 : getLineBottom(i - 1); }
  public int getLineBottom(int i) { return i == lines.size() - 1 ? getHeight() : (int) (lines.get(i).base + down(lines.get(i).start, lines.get(i).end)); }
  /** Un mot coupé au milieu, faute de place. */
  public String broken() {
    for (int i = 0; i + 1 < lines.size(); i++) { int e = lines.get(i).end; if (e > 0 && e < source.length() && Character.isLetter(source.charAt(e - 1)) && Character.isLetter(source.charAt(e))) return source.toString(); }
    return null;
  }
  public void paint(Graphics2D g, float x, float y) {
    for (Line l : lines) {
      float dx = align == Layout.Alignment.ALIGN_CENTER ? (width - l.width) / 2 : rtl ? width - l.width : 0;
      for (Piece p : l.pieces) { g.setColor(new java.awt.Color(p.color, true)); g.drawGlyphVector(p.g, x + dx + p.x, y + l.base); }
    }
  }
  public void draw(android.graphics.Canvas c) { paint(c.g, 0, 0); }

  public static final class Builder {
    private CharSequence s;
    private TextPaint p;
    private int width;
    private boolean rtl;
    private Layout.Alignment align = Layout.Alignment.ALIGN_NORMAL;
    public static Builder obtain(CharSequence s, int start, int end, TextPaint p, int width) { Builder b = new Builder(); b.s = s.subSequence(start, end); b.p = p; b.width = width; if (width < 0) throw new IllegalArgumentException("largeur négative"); return b; }
    public Builder setAlignment(Layout.Alignment a) { align = a; return this; }
    public Builder setBreakStrategy(int s) { return this; }
    public Builder setIncludePad(boolean p) { return this; }
    public Builder setLineSpacing(float a, float m) { return this; }
    public Builder setTextDirection(TextDirectionHeuristic h) { rtl = h.isRtl("", 0, 0); return this; }
    public StaticLayout build() { return new StaticLayout(s, p.size, p.face != null && p.face.strong, p.color, width, rtl, align); }
  }
}
