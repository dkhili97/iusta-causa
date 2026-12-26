package tn.iustacausa.core;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.CRC32;

/** Documents : modèle neutre, remplissage des modèles et fichier Word. */
public final class Docs {
  private Docs() {}
  /** `kind` : title, heading, p, note, list, table ou sign. */
  public record Block(String kind, String text, List<String> items, List<String> head, List<List<String>> rows) {
    static Block text(String kind, String text) { return new Block(kind, text, null, null, null); }
    static Block items(String kind, List<String> items) { return new Block(kind, null, items, null, null); }
    static Block table(List<String> head, List<List<String>> rows) { return new Block("table", null, null, head, rows); }
  }
  /** `createdOn` : date réelle de création, jamais choisie par l'utilisateur. */
  public record Doc(String title, String lang, String createdOn, boolean draft, List<Block> blocks) {
    public boolean rtl() { return "ar".equals(lang); }
  }
  public record Mention(Data.Field field, boolean ok) {}

  public static String draftMark(String lang) { return "ar".equals(lang) ? "مسودة - غير صالحة للاستعمال" : "BROUILLON - ne pas utiliser"; }
  public static String stamp(Doc d) { return (d.rtl() ? "أُنشئت هذه الوثيقة في " : "Document créé le ") + Texts.date(d.createdOn()); }
  public static String fileName(Doc d) {
    String s = Texts.trim(d.title().replaceAll("[\\\\/:*?\"<>|\\u0000-\\u001f]", " "));
    return (s.length() > 80 ? s.substring(0, 80) : s) + " " + d.createdOn() + (d.draft() ? d.rtl() ? " مسودة" : " brouillon" : "");
  }

  /** Valeurs de départ : identité du dossier et réponses déjà données. Rien n'est inventé. */
  public static Map<String, Object> start(Data.Template tpl, Draft d, String lang) {
    Map<String, Object> out = new LinkedHashMap<>();
    for (Data.Field x : tpl.fields()) {
      Object a = Texts.empty(x.from()) ? d.part("identity").get(x.id()) : d.answers().get(x.from());
      if (a instanceof String s && !s.isEmpty() && !s.equals("unknown")) out.put(x.id(), s);
    }
    if (tpl.id().equals("dismissal") && d.is("councilHeld", true) && d.answers().get("councilDate") instanceof String s && !s.equals("unknown")) {
      out.put("steps", "ar".equals(lang) ? "انعقد مجلس التأديب بتاريخ " + Texts.date(s) + "." : "Le conseil de discipline s'est réuni le " + Texts.date(s) + ".");
    }
    return out;
  }
  public static Map<String, Object> create(String id, Data.Template tpl, Draft d, String lang, String today) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", id);
    m.put("template", tpl.id());
    m.put("lang", lang);
    m.put("values", start(tpl, d, lang));
    m.put("createdAt", today);
    return m;
  }

  /** Une mention est présente si le champ est rempli et si son repère figure encore dans le texte. */
  public static List<Mention> mentions(Data.Template tpl, Map<String, Object> values, String text, String lang) {
    String body = text != null ? text : tpl.body().in(lang);
    List<Mention> out = new ArrayList<>();
    for (Data.Field x : tpl.fields()) if (x.must()) out.add(new Mention(x, values.get(x.id()) instanceof String s && !Texts.trim(s).isEmpty() && body.contains("{" + x.id() + "}")));
    return out;
  }

  private static final Pattern MARK = Pattern.compile("\\{([A-Za-z0-9_]+)\\}");
  public static Doc render(Data.Template tpl, Map<String, Object> values, String lang, String today, boolean draft, String text) {
    Set<String> dates = new HashSet<>();
    for (Data.Field x : tpl.fields()) if (x.kind().equals("date")) dates.add(x.id());
    List<Block> blocks = new ArrayList<>();
    for (String raw : (text != null ? text : tpl.body().in(lang)).split("\n", -1)) {
      // {today} est toujours la date réelle : une valeur saisie sous ce nom est ignorée.
      String filled = Texts.replaceAll(MARK, raw, (m) -> {
        if (m.group(1).equals("today")) return Texts.date(today);
        String v = values.get(m.group(1)) instanceof String s ? Texts.trim(s) : "";
        return v.isEmpty() ? "……………" : dates.contains(m.group(1)) ? Texts.date(v) : v;
      });
      for (String line : filled.split("\n", -1)) {
        String s = Texts.trim(line);
        if (s.isEmpty()) continue;
        if (s.startsWith("## ")) blocks.add(Block.text("heading", s.substring(3)));
        else if (s.startsWith("# ")) blocks.add(Block.text("title", s.substring(2)));
        else if (s.startsWith("||")) {
          List<String> items = new ArrayList<>();
          for (String x : s.split("\\|\\|", -1)) if (!Texts.trim(x).isEmpty()) items.add(Texts.trim(x));
          blocks.add(Block.items("sign", items));
        } else if (s.startsWith("- ")) {
          Block last = blocks.isEmpty() ? null : blocks.get(blocks.size() - 1);
          if (last != null && last.kind().equals("list")) last.items().add(s.substring(2));
          else blocks.add(Block.items("list", new ArrayList<>(List.of(s.substring(2)))));
        } else blocks.add(Block.text("p", s));
      }
    }
    return new Doc(tpl.title().in(lang), lang, today, draft, blocks);
  }

  // ── Fichier Word : une archive ZIP non compressée contenant du WordprocessingML ──
  private static String xml(String s) {
    StringBuilder b = new StringBuilder();
    for (char c : s.toCharArray()) switch (c) {
      case '&' -> b.append("&amp;");
      case '<' -> b.append("&lt;");
      case '>' -> b.append("&gt;");
      case '"' -> b.append("&#34;");
      case '\'' -> b.append("&#39;");
      // Caractères de contrôle interdits en XML.
      default -> { if (c >= 0x20 && c < 0xfffe || c == '\t' || c == '\n' || c == '\r') b.append(c); }
    }
    return b.toString();
  }
  private static void put(ByteArrayOutputStream out, long v, int bytes) { for (int i = 0; i < bytes; i++) out.write((int) (v >> (8 * i)) & 0xff); }
  private static byte[] zip(String[][] files) {
    ByteArrayOutputStream out = new ByteArrayOutputStream(), index = new ByteArrayOutputStream();
    for (String[] f : files) {
      byte[] name = f[0].getBytes(StandardCharsets.UTF_8), data = f[1].getBytes(StandardCharsets.UTF_8);
      CRC32 crc = new CRC32();
      crc.update(data);
      // Date DOS neutre (1er janvier 1980) : la date réelle figure dans le document.
      ByteArrayOutputStream common = new ByteArrayOutputStream();
      put(common, 20, 2); put(common, 0x0800, 2); put(common, 0, 4); put(common, 0x21, 2); put(common, crc.getValue(), 4); put(common, data.length, 4); put(common, data.length, 4); put(common, name.length, 2); put(common, 0, 2);
      byte[] c = common.toByteArray();
      put(index, 0x02014b50, 4); put(index, 20, 2); index.write(c, 0, c.length); put(index, 0, 10); put(index, out.size(), 4); index.write(name, 0, name.length);
      put(out, 0x04034b50, 4); out.write(c, 0, c.length); out.write(name, 0, name.length); out.write(data, 0, data.length);
    }
    int at = out.size();
    byte[] i = index.toByteArray();
    out.write(i, 0, i.length);
    put(out, 0x06054b50, 4); put(out, 0, 4); put(out, files.length, 2); put(out, files.length, 2); put(out, i.length, 4); put(out, at, 4); put(out, 0, 2);
    return out.toByteArray();
  }

  private static final String NS = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"", HEAD = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
  /** Nombres, dates et mots latins : segments lus de gauche à droite au sein d'un paragraphe arabe. */
  private static final Pattern LTR = Pattern.compile("[A-Za-z0-9À-ÿ](?:[A-Za-z0-9À-ÿ\u202f ./:°'’_-]*[A-Za-z0-9À-ÿ])?");
  private static final String SMALL = "<w:color w:val=\"666666\"/><w:sz w:val=\"17\"/><w:szCs w:val=\"17\"/>", CELL = "<w:sz w:val=\"20\"/><w:szCs w:val=\"20\"/>";

  private static String run(String s, boolean right, String props) { return s.isEmpty() ? "" : "<w:r><w:rPr>" + props + (right ? "<w:rtl/>" : "") + "</w:rPr><w:t xml:space=\"preserve\">" + xml(s) + "</w:t></w:r>"; }
  private static String runs(String text, boolean rtl, String props) {
    if (!rtl) return run(text, false, props);
    StringBuilder b = new StringBuilder();
    Matcher m = LTR.matcher(text);
    int at = 0;
    while (m.find()) { b.append(run(text.substring(at, m.start()), true, props)).append(run(m.group(), false, props)); at = m.end(); }
    return b.append(run(text.substring(at), true, props)).toString();
  }
  // L'ordre des éléments de pPr est imposé par le schéma : style, bordures, bidi, espacement, retrait, alignement.
  private static String p(boolean rtl, String text, String style, boolean next, String after, String props) {
    // Une adresse se lit de gauche à droite, même dans un document arabe.
    boolean right = rtl && !text.startsWith("http://") && !text.startsWith("https://");
    return "<w:p><w:pPr>" + (style.isEmpty() ? "" : "<w:pStyle w:val=\"" + style + "\"/>") + (next ? "<w:keepNext/>" : "") + (right ? "<w:bidi/>" : "") + after + "</w:pPr>" + runs(text, right, props) + "</w:p>";
  }
  private static String row(boolean rtl, List<String> cells, boolean bold, int n, int width, boolean border) {
    StringBuilder b = new StringBuilder("<w:tr><w:trPr><w:cantSplit/>" + (bold ? "<w:tblHeader/>" : "") + "</w:trPr>");
    for (int i = 0; i < n; i++) b.append("<w:tc><w:tcPr><w:tcW w:w=\"").append(width).append("\" w:type=\"dxa\"/>")
      .append(border ? "" : "<w:tcBorders><w:top w:val=\"nil\"/><w:left w:val=\"nil\"/><w:bottom w:val=\"nil\"/><w:right w:val=\"nil\"/></w:tcBorders>").append(bold ? "<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"EEF1F5\"/>" : "")
      .append("</w:tcPr>").append(p(rtl, i < cells.size() ? cells.get(i) : "", "", bold, "<w:spacing w:before=\"40\" w:after=\"40\"/>", bold ? "<w:b/><w:bCs/>" + CELL : border ? CELL : "")).append("</w:tc>");
    return b + "</w:tr>";
  }
  private static String table(boolean rtl, List<String> head, List<List<String>> rows, boolean border) {
    int n = Math.max(head.size(), 1);
    for (List<String> r : rows) n = Math.max(n, r.size());
    int width = 9354 / n;
    StringBuilder b = new StringBuilder("<w:tbl><w:tblPr>" + (rtl ? "<w:bidiVisual/>" : "") + "<w:tblW w:w=\"" + width * n + "\" w:type=\"dxa\"/>");
    if (border) {
      b.append("<w:tblBorders>");
      for (String s : new String[] {"top", "left", "bottom", "right", "insideH", "insideV"}) b.append("<w:").append(s).append(" w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"888888\"/>");
      b.append("</w:tblBorders>");
    }
    b.append("<w:tblLayout w:type=\"fixed\"/><w:tblCellMar><w:left w:w=\"100\" w:type=\"dxa\"/><w:right w:w=\"100\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr><w:tblGrid>");
    for (int i = 0; i < n; i++) b.append("<w:gridCol w:w=\"").append(width).append("\"/>");
    b.append("</w:tblGrid>");
    if (!head.isEmpty()) b.append(row(rtl, head, true, n, width, border));
    for (List<String> r : rows) b.append(row(rtl, r, false, n, width, border));
    return b + "</w:tbl>" + gap(rtl);
  }
  private static String gap(boolean rtl) { return "<w:p><w:pPr>" + (rtl ? "<w:bidi/>" : "") + "</w:pPr></w:p>"; }

  public static byte[] word(Doc d) {
    boolean rtl = d.rtl();
    StringBuilder body = new StringBuilder();
    for (Block b : d.blocks()) switch (b.kind()) {
      case "title" -> body.append(p(rtl, b.text(), "Title", false, "", ""));
      case "heading" -> body.append(p(rtl, b.text(), "Heading1", false, "", ""));
      case "p" -> body.append(p(rtl, b.text(), "", false, "", ""));
      case "note" -> body.append(p(rtl, b.text(), "", false, "", "<w:color w:val=\"444444\"/><w:sz w:val=\"19\"/><w:szCs w:val=\"19\"/>"));
      case "list" -> { for (String x : b.items()) body.append(p(rtl, "• " + x, "", false, "<w:spacing w:after=\"60\"/><w:ind w:start=\"284\" w:hanging=\"200\"/>", "")); }
      case "sign" -> body.append(gap(rtl)).append(table(rtl, List.of(), List.of(b.items()), false));
      case "table" -> { if (!b.rows().isEmpty()) body.append(table(rtl, b.head(), b.rows(), true)); }
      default -> throw new IllegalArgumentException(b.kind());
    }
    String mark = d.draft() ? p(rtl, draftMark(d.lang()), "", false, "<w:jc w:val=\"center\"/>", "<w:b/><w:bCs/><w:color w:val=\"A4291C\"/>") : gap(rtl), r = "<w:r><w:rPr>" + SMALL + "</w:rPr>";
    String page = r + "<w:fldChar w:fldCharType=\"begin\"/></w:r>" + r + "<w:instrText xml:space=\"preserve\"> PAGE </w:instrText></w:r>" + r + "<w:fldChar w:fldCharType=\"separate\"/></w:r>" + r + "<w:t>1</w:t></w:r>" + r + "<w:fldChar w:fldCharType=\"end\"/></w:r>";
    String footer = "<w:p><w:pPr>" + (rtl ? "<w:bidi/>" : "") + "<w:jc w:val=\"center\"/></w:pPr>" + runs(stamp(d) + " - ", rtl, SMALL) + page + "</w:p>";
    String styles = "<w:styles " + NS + "><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii=\"Arial\" w:hAnsi=\"Arial\" w:cs=\"Arial\"/><w:sz w:val=\"24\"/><w:szCs w:val=\"24\"/><w:lang w:val=\"fr-FR\" w:bidi=\"ar-TN\"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after=\"140\" w:line=\"320\" w:lineRule=\"auto\"/></w:pPr></w:pPrDefault></w:docDefaults>\n"
      + "<w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style>\n"
      + "<w:style w:type=\"paragraph\" w:styleId=\"Title\"><w:name w:val=\"Title\"/><w:basedOn w:val=\"Normal\"/><w:pPr><w:spacing w:after=\"320\"/><w:jc w:val=\"center\"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val=\"34\"/><w:szCs w:val=\"34\"/></w:rPr></w:style>\n"
      + "<w:style w:type=\"paragraph\" w:styleId=\"Heading1\"><w:name w:val=\"heading 1\"/><w:basedOn w:val=\"Normal\"/><w:pPr><w:keepNext/><w:spacing w:before=\"280\" w:after=\"100\"/><w:outlineLvl w:val=\"0\"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val=\"26\"/><w:szCs w:val=\"26\"/></w:rPr></w:style></w:styles>";
    String type = "application/vnd.openxmlformats-officedocument.wordprocessingml", rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", rels = "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">";
    String document = "<w:document " + NS + "><w:body>" + body + "<w:sectPr><w:headerReference w:type=\"default\" r:id=\"rId2\"/><w:footerReference w:type=\"default\" r:id=\"rId3\"/><w:pgSz w:w=\"11906\" w:h=\"16838\"/><w:pgMar w:top=\"1276\" w:right=\"1276\" w:bottom=\"1134\" w:left=\"1276\" w:header=\"567\" w:footer=\"567\" w:gutter=\"0\"/>" + (rtl ? "<w:bidi/>" : "") + "</w:sectPr></w:body></w:document>";
    return zip(new String[][] {
      {"[Content_Types].xml", HEAD + "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"" + type + ".document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"" + type + ".styles+xml\"/><Override PartName=\"/word/header1.xml\" ContentType=\"" + type + ".header+xml\"/><Override PartName=\"/word/footer1.xml\" ContentType=\"" + type + ".footer+xml\"/></Types>"},
      {"_rels/.rels", HEAD + rels + "<Relationship Id=\"rId1\" Type=\"" + rel + "/officeDocument\" Target=\"word/document.xml\"/></Relationships>"},
      {"word/_rels/document.xml.rels", HEAD + rels + "<Relationship Id=\"rId1\" Type=\"" + rel + "/styles\" Target=\"styles.xml\"/><Relationship Id=\"rId2\" Type=\"" + rel + "/header\" Target=\"header1.xml\"/><Relationship Id=\"rId3\" Type=\"" + rel + "/footer\" Target=\"footer1.xml\"/></Relationships>"},
      {"word/document.xml", HEAD + document}, {"word/styles.xml", HEAD + styles}, {"word/header1.xml", HEAD + "<w:hdr " + NS + ">" + mark + "</w:hdr>"}, {"word/footer1.xml", HEAD + "<w:ftr " + NS + ">" + footer + "</w:ftr>"}});
  }
}
