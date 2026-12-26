package android.graphics.drawable;

import java.awt.BasicStroke;
import java.awt.Graphics2D;
import java.awt.geom.AffineTransform;
import java.awt.geom.Arc2D;
import java.awt.geom.Path2D;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Element;

/** Icône lue dans les ressources de l'application. */
public class Vector extends Drawable implements Animatable {
  private record Part(Path2D path, float stroke, boolean fill) {}
  private static final Pattern TOKEN = Pattern.compile("[a-zA-Z]|-?(?:[0-9]*\\.[0-9]+|[0-9]+)(?:e-?[0-9]+)?");
  private static final java.util.Map<File, Vector> READ = new java.util.HashMap<>();
  private List<Part> parts = new ArrayList<>();
  private float size = 24;
  private boolean mirrored;
  public Vector(File f) {
    w = h = Math.round(24 * android.content.res.Resources.DENSITY);
    Vector old = READ.putIfAbsent(f, this);
    if (old != null) { parts = old.parts; size = old.size; mirrored = old.mirrored; return; }
    try {
      var doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(f);
      Element v = (Element) doc.getElementsByTagName("vector").item(0);
      size = Float.parseFloat(v.getAttribute("android:viewportWidth"));
      mirrored = v.getAttribute("android:autoMirrored").equals("true");
      var all = doc.getElementsByTagName("path");
      for (int i = 0; i < all.getLength(); i++) { Element e = (Element) all.item(i); String s = e.getAttribute("android:strokeWidth"); parts.add(new Part(path(e.getAttribute("android:pathData")), s.isEmpty() ? 0 : Float.parseFloat(s), e.hasAttribute("android:fillColor"))); }
    } catch (Exception e) { throw new IllegalStateException("icône illisible " + f, e); }
  }
  private static Path2D path(String d) {
    List<String> t = new ArrayList<>();
    Matcher m = TOKEN.matcher(d);
    // Les deux drapeaux d'un arc peuvent être collés : « a2 2 0 012 2 ».
    char c = 0;
    int n = 0;
    while (m.find()) {
      String s = m.group();
      if (Character.isLetter(s.charAt(0))) { c = s.charAt(0); n = 0; t.add(s); continue; }
      while ((c == 'a' || c == 'A') && (n % 7 == 3 || n % 7 == 4) && s.length() > 1) { t.add(s.substring(0, 1)); s = s.substring(1); n++; }
      t.add(s);
      n++;
    }
    Path2D p = new Path2D.Double();
    double x = 0, y = 0, sx = 0, sy = 0;
    int i = 0;
    char k = 0;
    while (i < t.size()) {
      if (Character.isLetter(t.get(i).charAt(0))) k = t.get(i++).charAt(0);
      boolean r = Character.isLowerCase(k);
      double ox = r ? x : 0, oy = r ? y : 0;
      switch (Character.toLowerCase(k)) {
        case 'm' -> { x = ox + num(t, i); y = oy + num(t, i + 1); i += 2; p.moveTo(x, y); sx = x; sy = y; k = r ? 'l' : 'L'; }
        case 'l' -> { x = ox + num(t, i); y = oy + num(t, i + 1); i += 2; p.lineTo(x, y); }
        case 'h' -> { x = ox + num(t, i++); p.lineTo(x, y); }
        case 'v' -> { y = oy + num(t, i++); p.lineTo(x, y); }
        case 'c' -> { double a = ox + num(t, i), b = oy + num(t, i + 1), e = ox + num(t, i + 2), f = oy + num(t, i + 3); x = ox + num(t, i + 4); y = oy + num(t, i + 5); i += 6; p.curveTo(a, b, e, f, x, y); }
        case 'a' -> { double a = num(t, i), b = num(t, i + 1), nx = ox + num(t, i + 5), ny = oy + num(t, i + 6); arc(p, x, y, a, b, num(t, i + 2), num(t, i + 3) != 0, num(t, i + 4) != 0, nx, ny); x = nx; y = ny; i += 7; }
        case 'z' -> { p.closePath(); x = sx; y = sy; }
        default -> throw new IllegalArgumentException("tracé " + k);
      }
    }
    return p;
  }
  private static double num(List<String> t, int i) { return Double.parseDouble(t.get(i)); }
  private static void arc(Path2D p, double x0, double y0, double rx, double ry, double turn, boolean large, boolean sweep, double x, double y) {
    double dx = (x0 - x) / 2, dy = (y0 - y) / 2, a = Math.toRadians(turn % 360), c = Math.cos(a), s = Math.sin(a), x1 = c * dx + s * dy, y1 = -s * dx + c * dy;
    double l = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry);
    if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    double q = Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1)), k = (large == sweep ? -1 : 1) * Math.sqrt(q), cx1 = k * rx * y1 / ry, cy1 = -k * ry * x1 / rx;
    double start = Math.toDegrees(Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx)), end = Math.toDegrees(Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx)), extent = end - start;
    if (!sweep && extent > 0) extent -= 360; else if (sweep && extent < 0) extent += 360;
    Arc2D arc = new Arc2D.Double(-rx, -ry, 2 * rx, 2 * ry, -start, -extent, Arc2D.OPEN);
    AffineTransform at = AffineTransform.getTranslateInstance(c * cx1 - s * cy1 + (x0 + x) / 2, s * cx1 + c * cy1 + (y0 + y) / 2);
    at.rotate(a);
    p.append(at.createTransformedShape(arc), true);
  }
  @Override public void paint(Graphics2D g0, float x, float y, float w, float h) {
    Graphics2D g = (Graphics2D) g0.create();
    g.translate(x, y);
    g.scale(w / size, h / size);
    if (mirrored && rtl) { g.translate(size, 0); g.scale(-1, 1); }
    g.setColor(new java.awt.Color(tint, true));
    for (Part p : parts) { if (p.fill) g.fill(p.path); if (p.stroke > 0) { g.setStroke(new BasicStroke(p.stroke, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND)); g.draw(p.path); } }
    g.dispose();
  }
  @Override public void start() {}
  @Override public void stop() {}
  @Override public boolean isRunning() { return false; }
}
