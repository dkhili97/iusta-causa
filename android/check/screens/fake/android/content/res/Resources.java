package android.content.res;

public class Resources {
  public static final float DENSITY = 2.625f;
  /** Largeur et hauteur de l'écran simulé, en points. */
  public static int WIDTH = Integer.getInteger("width", 1080), HEIGHT = Integer.getInteger("height", 2280);
  private final Configuration c;
  public Resources(Configuration c) { this.c = c; }
  public Configuration getConfiguration() { return c; }
  public android.util.DisplayMetrics getDisplayMetrics() { return new android.util.DisplayMetrics(); }
}
