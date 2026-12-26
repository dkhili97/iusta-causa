package android.content.res;

import java.util.Locale;

public final class Configuration {
  public static int night = 16;
  public int uiMode = night;
  public float fontScale = Float.parseFloat(System.getProperty("font", "1"));
  public Locale locale = Locale.getDefault();
  public Configuration() {}
  public Configuration(Configuration c) { uiMode = c.uiMode; locale = c.locale; }
  public void setLocale(Locale l) { locale = l; }
  public void setLayoutDirection(Locale l) {}
}
