package android.graphics;

public class Color {
  public static int red(int c) { return c >> 16 & 255; }
  public static int green(int c) { return c >> 8 & 255; }
  public static int blue(int c) { return c & 255; }
  public static int rgb(int r, int g, int b) { return 0xff000000 | r << 16 | g << 8 | b; }
  public static int parseColor(String s) { if (!s.matches("#[0-9a-f]{6}")) throw new IllegalArgumentException(s); return 0xff000000 | Integer.parseInt(s.substring(1), 16); }
}
