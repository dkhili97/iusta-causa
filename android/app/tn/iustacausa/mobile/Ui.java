package tn.iustacausa.mobile;

import android.app.DatePickerDialog;
import android.app.Dialog;
import android.app.TimePickerDialog;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.drawable.Animatable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.graphics.fonts.Font;
import android.graphics.fonts.FontFamily;
import android.graphics.fonts.FontStyle;
import android.net.Uri;
import android.os.Build;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.Layout;
import android.text.Spannable;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextWatcher;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.text.style.TypefaceSpan;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.IOException;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tn.iustacausa.core.Data;
import tn.iustacausa.core.Dates;
import tn.iustacausa.core.Facts;
import tn.iustacausa.core.Text2;
import tn.iustacausa.core.Texts;

/** Éléments d'interface : couleurs, textes, boutons, champs et feuilles du bas. Aucune règle métier ici. */
final class Ui {
  record Choice(String id, String label, String color) { Choice(String id, String label) { this(id, label, null); } }
  interface Fill { void on(LinearLayout body, Sheet sheet); }
  static final int PLAIN = 0, OUTLINE = 1, PRIMARY = 2, DANGER = 3;
  private static Typeface regular, bold;

  final Main a;
  final Data data;
  final String lang;
  final boolean ar, dark, equivalents;
  final float dp;
  final int bg, surface, ink, ink2, line, accent, onAccent, soft, track, bad, badSoft, warn, ok, side = 0xff0d2440, sideInk = 0xffe9f0f8, sideInk2 = 0xffa9bdd4;

  Ui(Main a, Data data, String lang, boolean dark, boolean equivalents) {
    this.a = a;
    this.data = data;
    this.lang = lang;
    this.dark = dark;
    this.equivalents = equivalents;
    ar = lang.equals("ar");
    dp = a.getResources().getDisplayMetrics().density;
    bg = c("f2f5f9", "0e151d"); surface = c("ffffff", "17202b"); ink = c("14202e", "e8eef5"); ink2 = c("536172", "a5b3c3"); line = c("d6dee8", "2c3a4a");
    accent = c("175ba8", "86b7f2"); onAccent = c("ffffff", "0b1f38"); soft = c("e3edf9", "1d3049"); track = c("dfe6ef", "293646");
    bad = c("a4291c", "f29b8a"); badSoft = c("fbe9e6", "3a211d"); warn = c("7d4f00", "e6b65e"); ok = c("17663f", "7ccf9f");
    fonts(a);
  }
  private int c(String light, String night) { return Color.parseColor("#" + (dark ? night : light)); }
  int hue(String color) {
    return switch (color == null ? "none" : color) {
      case "gray" -> c("6b7a8c", "8b9aac");
      case "blue" -> c("2a72c8", "5b9be8");
      case "green" -> c("23895a", "4bb583");
      case "ochre" -> c("c07a12", "d99b3a");
      case "red" -> c("c4402f", "e2705f");
      case "teal" -> c("14868c", "3fb0b5");
      default -> c("9aa7b5", "66768a");
    };
  }
  static int blend(int over, int under, float part) {
    return Color.rgb(Math.round(Color.red(over) * part + Color.red(under) * (1 - part)), Math.round(Color.green(over) * part + Color.green(under) * (1 - part)), Math.round(Color.blue(over) * part + Color.blue(under) * (1 - part)));
  }

  /** Même police que sous Windows ; celle du téléphone avant Android 10, qui ne sait pas en réunir plusieurs. */
  private static void fonts(Main a) {
    if (regular != null) return;
    regular = Typeface.create("sans-serif", Typeface.NORMAL);
    bold = Typeface.create("sans-serif-medium", Typeface.NORMAL);
    try {
      regular = family(a, 400);
      bold = family(a, 600);
    } catch (IOException e) {
      // Police absente : celle du téléphone suffit.
    }
  }
  private static Typeface family(Main a, int weight) throws IOException {
    if (Build.VERSION.SDK_INT < 29) throw new IOException("police du téléphone");
    Typeface.CustomFallbackBuilder b = null;
    for (String part : new String[] {"latin", "arabic", "latin-ext", "extra"}) {
      FontFamily f = new FontFamily.Builder(new Font.Builder(a.getAssets(), "fonts/" + part + "-" + weight + ".ttf").setWeight(weight).build()).build();
      if (b == null) b = new Typeface.CustomFallbackBuilder(f); else b.addCustomFallback(f);
    }
    return b.setStyle(new FontStyle(weight, FontStyle.FONT_SLANT_UPRIGHT)).setSystemFallback("sans-serif").build();
  }
  static Typeface face(boolean strong) { return strong ? bold : regular; }

  int px(float d) { return Math.round(d * dp); }
  String t(String key) { return data.ui(key, lang); }
  String v(Text2 x) { return x.in(lang); }
  String colon() { return ar ? ": " : "\u00a0: "; }

  // ── Textes ──
  /** Nombres, dates et formules se lisent de gauche à droite, même dans une phrase arabe. */
  static String ltr(String s) { return "\u2066" + s + "\u2069"; }
  static String auto(String s) { return "\u2068" + s + "\u2069"; }
  static String date(String iso) { return ltr(Texts.date(iso)); }
  static String money(BigInteger x) { return ltr(Texts.amount(x)); }
  String span(BigInteger min, BigInteger max) { return min.equals(max) ? money(min) : (ar ? "من " : "de ") + money(min) + (ar ? " إلى " : " à ") + money(max); }
  private static final Pattern FORMULA = Pattern.compile("[0-9]{4}-[0-9]{2}-[0-9]{2}|\\(?[0-9][0-9.]*\\)?(?:[ \\u00a0]*[×÷=→+][ \\u00a0]*\\(?[0-9][0-9.]*\\)?)+");
  static String rich(String s) {
    Matcher m = FORMULA.matcher(s);
    StringBuilder b = new StringBuilder();
    int at = 0;
    while (m.find()) { b.append(s, at, m.start()).append(m.group().matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") ? date(m.group()) : ltr(m.group())); at = m.end(); }
    return b.append(s.substring(at)).toString();
  }
  /** Langue choisie, puis équivalent dans l'autre langue, plus discret. */
  CharSequence both(Text2 x) {
    String main = v(x), other = x.in(ar ? "fr" : "ar");
    if (!equivalents || other.equals(main)) return main;
    SpannableStringBuilder b = new SpannableStringBuilder(main).append("\n");
    int at = b.length();
    b.append(auto(other));
    b.setSpan(new RelativeSizeSpan(0.84f), at, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    b.setSpan(new ForegroundColorSpan(ink2), at, b.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    return b;
  }
  /** Début en gras, suite normale. */
  CharSequence lead(String strong, String rest) {
    SpannableStringBuilder b = new SpannableStringBuilder(strong);
    if (Build.VERSION.SDK_INT >= 28) b.setSpan(new TypefaceSpan(bold), 0, strong.length(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
    else b.setSpan(new StyleSpan(Typeface.BOLD), 0, strong.length(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
    return b.append(rest);
  }
  TextView text(CharSequence s, float size, boolean strong, int color) {
    TextView x = new TextView(a);
    style(x, size, strong, color);
    x.setText(s);
    return x;
  }
  void style(TextView x, float size, boolean strong, int color) {
    x.setTextSize(size);
    x.setTypeface(face(strong));
    x.setTextColor(color);
    x.setTextAlignment(View.TEXT_ALIGNMENT_VIEW_START);
    x.setTextDirection(View.TEXT_DIRECTION_LOCALE);
    if (Build.VERSION.SDK_INT < 29) x.setLineSpacing(0, 1.12f);
  }
  private TextView heading(CharSequence s, float size) {
    TextView x = text(s, size, true, ink);
    if (Build.VERSION.SDK_INT >= 28) x.setAccessibilityHeading(true);
    return x;
  }
  TextView h1(CharSequence s) { return heading(s, 25); }
  TextView h2(CharSequence s) { return heading(s, 19); }
  TextView h3(CharSequence s) { return heading(s, 16.5f); }
  TextView p(CharSequence s) { return text(s, 16, false, ink); }
  TextView muted(CharSequence s) { return text(s, 15, false, ink2); }
  TextView small(CharSequence s) { return text(s, 13.5f, false, ink2); }
  TextView small(CharSequence s, int color) { return text(s, 13.5f, false, color); }
  TextView tint(TextView x, int color) { x.setTextColor(color); return x; }
  /** Texte de l'utilisateur : son sens de lecture suit sa langue. */
  TextView own(TextView x) { x.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG); return x; }
  /** Encadré : `bad` pour une alerte. */
  View notice(CharSequence s, boolean alert) {
    TextView x = text(s, 14.5f, false, alert ? bad : ink);
    x.setBackground(box(alert ? badSoft : soft, 0, 12));
    x.setPadding(px(14), px(10), px(14), px(10));
    return x;
  }

  // ── Disposition ──
  GradientDrawable box(int fill, int stroke, float radius) {
    GradientDrawable g = new GradientDrawable();
    g.setColor(fill);
    g.setCornerRadius(px(radius));
    if (stroke != 0) g.setStroke(Math.max(1, px(1)), stroke);
    return g;
  }
  Drawable touch(int fill, int stroke, float radius) {
    return new RippleDrawable(ColorStateList.valueOf((ink2 & 0xffffff) | 0x33000000), box(fill, stroke, radius), box(0xffffffff, 0, radius)) {
      /** Sur les anciens Android, ce fond annonce des marges nulles qui effacent celles de la vue. */
      @Override public boolean getPadding(Rect r) { r.setEmpty(); return false; }
    };
  }
  /** Ligne espacée par des marges : de droite à gauche, Android 8 place mal les séparateurs et coupe le premier élément. */
  private static final class Row extends LinearLayout {
    private final int gap;
    Row(Main a, int gap) { super(a); this.gap = gap; }
    @Override protected void onMeasure(int w, int h) {
      boolean rtl = getLayoutDirection() == LAYOUT_DIRECTION_RTL, first = true;
      for (int i = 0; i < getChildCount(); i++) {
        View v = getChildAt(i);
        if (v.getVisibility() == GONE) continue;
        LayoutParams p = (LayoutParams) v.getLayoutParams();
        p.leftMargin = first || rtl ? 0 : gap;
        p.rightMargin = first || !rtl ? 0 : gap;
        first = false;
      }
      super.onMeasure(w, h);
    }
  }
  private LinearLayout stack(int direction, float gap, View... views) {
    LinearLayout x = direction == LinearLayout.HORIZONTAL && gap > 0 ? new Row(a, px(gap)) : new LinearLayout(a);
    x.setOrientation(direction);
    if (direction == LinearLayout.VERTICAL) {
      GradientDrawable g = new GradientDrawable();
      g.setColor(0);
      g.setSize(px(gap), px(gap));
      x.setDividerDrawable(g);
      x.setShowDividers(LinearLayout.SHOW_DIVIDER_MIDDLE);
    }
    x.setClipToPadding(false);
    for (View v : views) if (v != null) x.addView(v, v.getLayoutParams() == null ? new LinearLayout.LayoutParams(direction == LinearLayout.VERTICAL ? -1 : -2, -2) : v.getLayoutParams());
    return x;
  }
  LinearLayout col(float gap, View... views) { return stack(LinearLayout.VERTICAL, gap, views); }
  LinearLayout row(float gap, View... views) { LinearLayout x = stack(LinearLayout.HORIZONTAL, gap, views); x.setGravity(Gravity.CENTER_VERTICAL); return x; }
  /** Prend la place restante de sa ligne. */
  <T extends View> T grow(T v) { v.setLayoutParams(new LinearLayout.LayoutParams(0, -2, 1)); return v; }
  LinearLayout card(View... views) {
    LinearLayout x = col(10, views);
    x.setBackground(box(surface, line, 16));
    x.setPadding(px(16), px(14), px(16), px(16));
    return x;
  }
  View rule() { View x = new View(a); x.setBackgroundColor(line); x.setLayoutParams(new LinearLayout.LayoutParams(-1, Math.max(1, px(1)))); return x; }
  /** Ligne qui défile de côté : vues, étapes, onglets. */
  HorizontalScrollView strip(LinearLayout content) {
    HorizontalScrollView s = new HorizontalScrollView(a);
    s.setHorizontalScrollBarEnabled(false);
    s.setClipToPadding(false);
    s.addView(content);
    return s;
  }
  /** Boutons les uns sous les autres, pleine largeur : une seule main suffit. */
  LinearLayout actions(View... views) { return col(8, views); }

  // ── Icônes ──
  Drawable drawable(String name, int size, int color) {
    int id;
    try { id = R.drawable.class.getField("ic_" + name).getInt(null); } catch (ReflectiveOperationException e) { throw new IllegalArgumentException("icône absente: " + name, e); }
    Drawable d = a.getDrawable(id).mutate();
    d.setTint(color);
    d.setBounds(0, 0, px(size), px(size));
    d.setLayoutDirection(ar ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
    return d;
  }
  ImageView icon(String name, int size, int color) {
    ImageView x = new ImageView(a);
    x.setImageDrawable(drawable(name, size, color));
    x.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    x.setLayoutParams(new LinearLayout.LayoutParams(px(size), px(size)));
    return x;
  }
  /** Icône dans un disque de couleur. */
  FrameLayout disc(View inside, int fill, int size) {
    FrameLayout f = new FrameLayout(a);
    f.setBackground(box(fill, 0, size / 2f));
    int own = inside instanceof ImageView ? inside.getLayoutParams().width : -2;
    f.addView(inside, new FrameLayout.LayoutParams(own, own, Gravity.CENTER));
    f.setLayoutParams(new LinearLayout.LayoutParams(px(size), px(size)));
    return f;
  }
  static void play(Drawable d) { if (d instanceof Animatable x) x.start(); }

  // ── Boutons ──
  /** L'icône reste contre le texte : Android la colle sinon au bord d'un bouton large. */
  private static final class Pressable extends Button {
    int icon, side, edge;
    Pressable(Main a) { super(a); }
    @Override protected void onMeasure(int w, int h) {
      if (icon > 0 && MeasureSpec.getMode(w) == MeasureSpec.EXACTLY) {
        int free = MeasureSpec.getSize(w) - icon - (int) Math.ceil(Layout.getDesiredWidth(getText(), getPaint())), pad = Math.max(side, free / 2 - 1);
        if (getPaddingLeft() != pad) setPadding(pad, edge, pad, edge);
      }
      super.onMeasure(w, h);
    }
  }
  Button button(CharSequence label, String icon, int kind, Runnable run) {
    Pressable b = new Pressable(a);
    int color = kind == PRIMARY ? onAccent : kind == DANGER ? surface : kind == PLAIN ? accent : ink;
    style(b, 15.5f, true, color);
    b.setText(label);
    b.setAllCaps(false);
    b.setStateListAnimator(null);
    b.setMinHeight(px(48));
    b.setMinimumHeight(px(48));
    b.setMinWidth(0);
    b.setMinimumWidth(0);
    b.setPadding(px(16), px(8), px(16), px(8));
    b.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
    b.setGravity(Gravity.CENTER);
    b.setBackground(touch(kind == PRIMARY ? accent : kind == DANGER ? bad : kind == PLAIN ? 0 : surface, kind == OUTLINE ? line : 0, 12));
    Drawable d = icon == null ? null : drawable(icon, 20, color);
    if (d != null) {
      boolean end = icon.equals("next");
      b.setCompoundDrawablesRelative(end ? null : d, null, end ? d : null, null);
      b.setCompoundDrawablePadding(px(8));
      b.icon = px(28);
      b.side = px(16);
      b.edge = px(8);
    }
    b.setOnClickListener((v) -> { play(d); run.run(); });
    return b;
  }
  Button enabled(Button b, boolean on) { b.setEnabled(on); b.setAlpha(on ? 1 : 0.45f); return b; }
  /** Texte souligné qui mène ailleurs. */
  TextView link(CharSequence label, Runnable run) {
    TextView x = text(label, 15.5f, true, accent);
    x.setMinHeight(px(44));
    x.setGravity(Gravity.CENTER_VERTICAL);
    x.setBackground(touch(0, 0, 8));
    x.setOnClickListener((v) -> run.run());
    role(x);
    return x;
  }
  /** Annonce la vue comme un bouton aux lecteurs d'écran. */
  void role(View v) {
    v.setAccessibilityDelegate(new View.AccessibilityDelegate() {
      @Override public void onInitializeAccessibilityNodeInfo(View host, android.view.accessibility.AccessibilityNodeInfo info) { super.onInitializeAccessibilityNodeInfo(host, info); info.setClassName(Button.class.getName()); }
    });
  }
  ImageView square(String icon, String label, int color, Runnable run) {
    ImageView x = icon(icon, 22, color);
    x.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
    x.setContentDescription(label);
    x.setTooltipText(label);
    x.setScaleType(ImageView.ScaleType.CENTER);
    x.setBackground(touch(0, 0, 24));
    x.setLayoutParams(new LinearLayout.LayoutParams(px(48), px(48)));
    x.setOnClickListener((v) -> { play(x.getDrawable()); run.run(); });
    role(x);
    return x;
  }
  /** Grande ligne tactile : icône, titre, explication. */
  LinearLayout choice(String icon, CharSequence title, CharSequence note, Runnable run) {
    ImageView i = icon(icon, 24, accent);
    LinearLayout x = row(14, disc(i, soft, 44), grow(col(2, h3(title), note == null ? null : small(note))));
    x.setPadding(px(14), px(12), px(14), px(12));
    x.setMinimumHeight(px(64));
    x.setBackground(touch(surface, line, 16));
    x.setOnClickListener((v) -> { play(i.getDrawable()); run.run(); });
    role(x);
    return x;
  }
  TextView chip(String label, String color) {
    TextView x = text(label, 13.5f, false, ink);
    x.setBackground(box(blend(hue(color), surface, 0.18f), 0, 7));
    x.setPadding(px(8), px(2), px(8), px(2));
    return x;
  }
  /** Pastille à toucher : vue, filtre, étape. */
  TextView pill(CharSequence label, String icon, boolean on, Runnable run) {
    TextView x = text(label, 14.5f, on, on ? accent : ink);
    if (icon != null) { x.setCompoundDrawablesRelative(drawable(icon, 18, on ? accent : ink2), null, null, null); x.setCompoundDrawablePadding(px(6)); }
    x.setGravity(Gravity.CENTER_VERTICAL);
    x.setMinHeight(px(44));
    x.setPadding(px(14), px(6), px(14), px(6));
    x.setBackground(touch(on ? soft : surface, on ? accent : line, 22));
    x.setSelected(on);
    x.setOnClickListener((v) -> run.run());
    role(x);
    return x;
  }

  // ── Champs ──
  private EditText edit(String key, String value, String hint, int type, int max, Consumer<String> on) {
    EditText x = new EditText(a);
    style(x, 16, false, ink);
    own(x);
    x.setTag(key);
    x.setHint(hint);
    x.setHintTextColor(ink2);
    x.setInputType(type);
    x.setTypeface(face(false));
    x.setFilters(new InputFilter[] {new InputFilter.LengthFilter(max)});
    x.setBackground(box(surface, line, 12));
    x.setPadding(px(14), px(12), px(14), px(12));
    x.setMinHeight(px(48));
    x.setText(value);
    if ((type & InputType.TYPE_TEXT_FLAG_MULTI_LINE) == 0) x.setImeOptions(EditorInfo.IME_ACTION_NEXT);
    x.setOnFocusChangeListener((v, has) -> x.setBackground(box(surface, has ? accent : line, 12)));
    x.addTextChangedListener(new TextWatcher() {
      @Override public void beforeTextChanged(CharSequence s, int i, int n, int m) {}
      @Override public void onTextChanged(CharSequence s, int i, int n, int m) {}
      @Override public void afterTextChanged(Editable s) { on.accept(s.toString()); }
    });
    return x;
  }
  static final int TEXT = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, LONG = TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE, NUMBER = InputType.TYPE_CLASS_PHONE;
  /** `NUMBER` : clavier de chiffres qui offre aussi le point, la virgule et les chiffres arabes. */
  EditText input(String key, String value, String hint, int type, int max, Consumer<String> on) {
    EditText x = edit(key, value, hint, type, max, on);
    if (type == NUMBER) { x.setTextDirection(View.TEXT_DIRECTION_LTR); x.setKeyListener(android.text.method.DigitsKeyListener.getInstance("0123456789٠١٢٣٤٥٦٧٨٩.,٫ -")); x.setRawInputType(InputType.TYPE_CLASS_PHONE); }
    if (type == LONG) { x.setGravity(Gravity.TOP | Gravity.START); x.setMinLines(3); }
    return x;
  }
  /** Intitulé au-dessus de son champ. */
  LinearLayout field(CharSequence label, View control) {
    TextView x = text(label, 14.5f, false, ink2);
    if (control instanceof EditText) { control.setId(View.generateViewId()); x.setLabelFor(control.getId()); }
    return col(5, x, control);
  }
  private TextView picker(CharSequence shown, String icon, boolean empty, String label, Runnable run) {
    TextView x = text(shown, 16, false, empty ? ink2 : ink);
    x.setGravity(Gravity.CENTER_VERTICAL);
    x.setMinHeight(px(48));
    x.setPadding(px(14), px(10), px(12), px(10));
    x.setBackground(touch(surface, line, 12));
    x.setCompoundDrawablesRelative(null, null, drawable(icon, 20, ink2), null);
    x.setCompoundDrawablePadding(px(8));
    x.setContentDescription(label + ", " + shown);
    x.setOnClickListener((v) -> run.run());
    role(x);
    return x;
  }
  View select(String label, List<Choice> options, String value, Consumer<String> on) {
    Choice now = null;
    for (Choice c : options) if (c.id().equals(value)) now = c;
    TextView x = picker(now == null ? "—" : now.label(), "down", now == null, label, () -> choose(label, options, value, on));
    if (now != null && now.color() != null) x.setBackground(touch(blend(hue(now.color()), surface, 0.16f), 0, 12));
    return x;
  }
  void choose(String title, List<Choice> options, String value, Consumer<String> on) {
    sheet(title, (body, sheet) -> {
      for (Choice c : options) {
        boolean now = c.id().equals(value);
        TextView x = text(c.label(), 16.5f, now, now ? accent : ink);
        x.setMinHeight(px(52));
        x.setGravity(Gravity.CENTER_VERTICAL);
        x.setPadding(px(12), px(8), px(12), px(8));
        x.setBackground(touch(0, 0, 10));
        GradientDrawable dot = box(c.color() == null ? 0 : hue(c.color()), 0, 6);
        dot.setBounds(0, 0, px(12), px(12));
        x.setCompoundDrawablesRelative(c.color() == null ? null : dot, null, now ? drawable("check", 20, accent) : null, null);
        x.setCompoundDrawablePadding(px(10));
        x.setSelected(now);
        x.setOnClickListener((v) -> { sheet.close(); on.accept(c.id()); });
        role(x);
        body.addView(x);
      }
    });
  }
  /** Date au calendrier du téléphone ; `null` efface. */
  View day(String label, String value, String min, String max, Consumer<String> on) {
    boolean empty = Texts.empty(value) || !Dates.isDate(value);
    return picker(empty ? t("dateNone") : date(value), "calendar", empty, label, () -> {
      String at = empty ? App.of(a).today() : value;
      int[] p = Arrays.stream(at.split("-")).mapToInt(Integer::parseInt).toArray();
      DatePickerDialog d = new DatePickerDialog(a, (v, y, m, n) -> on.accept(iso(y, m + 1, n)), p[0], p[1] - 1, p[2]);
      d.getDatePicker().setMinDate(millis(min));
      d.getDatePicker().setMaxDate(millis(max));
      if (!empty) d.setButton(Dialog.BUTTON_NEUTRAL, t("dateClear"), (x, n) -> on.accept(null));
      d.show();
    });
  }
  View day(String label, String value, Consumer<String> on) { return day(label, value, "1940-01-01", "2100-12-31", on); }
  static String iso(int y, int m, int d) { return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d", y, m, d); }
  private static long millis(String iso) { return Dates.of(iso).atTime(12, 0).atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli(); }
  View time(String label, String value, Consumer<String> on) {
    boolean empty = Texts.empty(value);
    return picker(empty ? t("dateNone") : ltr(value), "time", empty, label, () -> {
      TimePickerDialog d = new TimePickerDialog(a, (v, h, m) -> on.accept(String.format(java.util.Locale.ROOT, "%02d:%02d", h, m)), empty ? 9 : Integer.parseInt(value.substring(0, 2)), empty ? 0 : Integer.parseInt(value.substring(3, 5)), true);
      d.show();
    });
  }
  CheckBox check(CharSequence label, boolean on, Consumer<Boolean> change) {
    CheckBox x = new CheckBox(a);
    style(x, 15.5f, false, ink);
    x.setText(label);
    x.setButtonTintList(ColorStateList.valueOf(on ? accent : ink2));
    x.setMinHeight(px(48));
    x.setPaddingRelative(px(6), 0, 0, 0);
    x.setChecked(on);
    x.setOnCheckedChangeListener((v, y) -> change.accept(y));
    return x;
  }
  /** Vrai si ces textes tiennent côte à côte, à parts égales, sur ce téléphone et avec sa taille de texte. */
  boolean fits(List<String> labels, float size, float padding, float gap) {
    var m = a.getResources().getDisplayMetrics();
    // Marges de la page et de la carte, des deux côtés.
    float part = (m.widthPixels - px(68) - px(gap) * (labels.size() - 1)) / (float) labels.size() - px(padding);
    TextView probe = text("", size, true, ink);
    for (String s : labels) if (Layout.getDesiredWidth(s, probe.getPaint()) > part) return false;
    return true;
  }
  /** Deux boutons côte à côte s'ils tiennent, sinon l'un sous l'autre. */
  LinearLayout pair(Button x, Button y) {
    boolean flat = fits(Arrays.asList(x.getText().toString(), y.getText().toString()), 15.5f, 62, 8);
    return flat ? row(8, grow(x), grow(y)) : col(8, x, y);
  }
  /** Choix unique. Réponses courtes sur une ligne, sinon l'une sous l'autre. */
  LinearLayout segmented(List<Choice> options, String value, Consumer<String> on) {
    List<String> labels = new ArrayList<>();
    for (Choice c : options) labels.add(c.label());
    boolean flat = options.size() <= 3 && fits(labels, 15.5f, 24, 6);
    LinearLayout box = flat ? row(6) : col(6);
    for (Choice c : options) {
      boolean now = c.id().equals(value);
      RadioButton x = new RadioButton(a);
      style(x, 15.5f, now, now ? accent : ink);
      x.setText(c.label());
      x.setButtonDrawable(new ColorDrawable(0));
      x.setChecked(now);
      x.setMinHeight(px(48));
      x.setPadding(px(12), px(8), px(12), px(8));
      x.setBackground(touch(now ? soft : surface, now ? accent : line, 12));
      if (flat) { x.setTextAlignment(View.TEXT_ALIGNMENT_CENTER); x.setGravity(Gravity.CENTER); }
      else if (now) { x.setCompoundDrawablesRelative(null, null, drawable("check", 20, accent), null); }
      x.setOnClickListener((v) -> on.accept(c.id()));
      box.addView(x, flat ? new LinearLayout.LayoutParams(0, -1, 1) : new LinearLayout.LayoutParams(-1, -2));
    }
    return box;
  }

  // ── Mesures dessinées ──
  View range(BigInteger min, BigInteger likely, BigInteger max, BigInteger scale, boolean faded, String mid) {
    double s = Math.max(1, scale.doubleValue());
    RangeView x = new RangeView(this, (float) (min.doubleValue() / s), likely == null ? -1 : (float) (likely.doubleValue() / s), (float) (max.doubleValue() / s), faded);
    x.setContentDescription(t("min") + " " + Texts.amount(min) + ", " + (likely == null ? "" : t(mid) + " " + Texts.amount(likely) + ", ") + t("max") + " " + Texts.amount(max));
    return x;
  }
  View band(double low, double high) { View x = new RangeView(this, (float) low / 100, -1, (float) high / 100, false); x.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO); return x; }
  View progress(int done, int total) { View x = new RangeView(this, 0, -1, total == 0 ? 0 : (float) done / total, false); x.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO); return x; }
  static String part(int done, int total) { return ltr(done + "/" + total); }
  String risk(Facts.Risk r) { return span(r.min(), r.max()) + " " + t("dinar"); }

  LinearLayout empty(String icon, String title, String text, View action) {
    ImageView i = icon(icon, 44, ink2);
    LinearLayout x = col(10, disc(i, soft, 88), h2(title), text == null ? null : muted(text), action);
    x.setGravity(Gravity.CENTER_HORIZONTAL);
    for (int k = 0; k < x.getChildCount(); k++) {
      if (x.getChildAt(k) instanceof FrameLayout f) f.setLayoutParams(new LinearLayout.LayoutParams(px(88), px(88)));
      if (x.getChildAt(k) instanceof TextView y && !(y instanceof Button)) y.setTextAlignment(View.TEXT_ALIGNMENT_CENTER);
    }
    x.setPadding(px(24), px(32), px(24), px(32));
    return x;
  }
  void open(String url) {
    try { a.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (android.content.ActivityNotFoundException e) { a.say(url, null, null); }
  }

  // ── Feuille du bas ──
  final class Sheet {
    final Dialog dialog = new Dialog(a, R.style.Sheet);
    final LinearLayout body = col(8);
    private final Fill fill;
    private final ScrollView scroll = new ScrollView(a);
    Sheet(String title, Fill fill) {
      this.fill = fill;
      View grip = new View(a);
      grip.setBackground(box(line, 0, 2));
      LinearLayout top = row(8, grow(h2(title)), square("close", t("close"), ink2, this::close)), all = col(4, grip, top);
      LinearLayout.LayoutParams g = new LinearLayout.LayoutParams(px(40), px(4));
      g.gravity = Gravity.CENTER_HORIZONTAL;
      grip.setLayoutParams(g);
      body.setPadding(0, 0, 0, px(12));
      scroll.addView(body);
      all.addView(scroll, new LinearLayout.LayoutParams(-1, -2, 1));
      GradientDrawable back = box(surface, 0, 0);
      float r = px(22);
      back.setCornerRadii(new float[] {r, r, r, r, 0, 0, 0, 0});
      all.setBackground(back);
      all.setPadding(px(18), px(10), px(18), px(8));
      all.setOnApplyWindowInsetsListener((v, i) -> { v.setPadding(px(18), px(10), px(18), px(8) + i.getSystemWindowInsetBottom()); return i; });
      all.setLayoutDirection(ar ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
      all.setTextDirection(View.TEXT_DIRECTION_LOCALE);
      dialog.setContentView(all);
      Window w = dialog.getWindow();
      w.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
      w.setGravity(Gravity.BOTTOM);
      w.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
      dialog.setOnDismissListener((d) -> a.sheets.remove(this));
      refill();
      a.sheets.add(this);
      dialog.show();
    }
    /** Reconstruit le contenu sans perdre l'endroit lu. */
    void refill() {
      int y = scroll.getScrollY();
      body.removeAllViews();
      a.guard(() -> fill.on(body, this));
      a.restore(scroll, y);
    }
    void close() { dialog.dismiss(); }
  }
  Sheet sheet(String title, Fill fill) { return new Sheet(title, fill); }
  void confirm(String title, String text, String action, Runnable run) { confirm(title, text, action, "remove", run); }
  void confirm(String title, String text, String action, String icon, Runnable run) {
    sheet(title, (body, sheet) -> { body.addView(p(text)); body.addView(actions(button(action, icon, DANGER, () -> { sheet.close(); run.run(); }), button(t("cancel"), null, OUTLINE, sheet::close))); });
  }
  static List<Choice> list(Choice... x) { return new ArrayList<>(Arrays.asList(x)); }
  static void add(ViewGroup box, View... views) { for (View v : views) if (v != null) box.addView(v, v.getLayoutParams() == null ? new LinearLayout.LayoutParams(-1, -2) : v.getLayoutParams()); }
}
