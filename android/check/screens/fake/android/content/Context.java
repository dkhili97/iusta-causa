package android.content;

import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.drawable.Drawable;
import java.io.File;
import java.util.HashMap;
import java.util.Map;

public class Context {
  public static File files, cache;
  public static Context application;
  private static final ContentResolver RESOLVER = new ContentResolver();
  private static final Map<Integer, String> names = new HashMap<>();
  protected Resources resources = new Resources(new Configuration());
  public Context getApplicationContext() { return application; }
  public Context createConfigurationContext(Configuration c) { Context x = new Context(); x.resources = new Resources(c); return x; }
  public Resources getResources() { return resources; }
  public File getFilesDir() { return files; }
  public File getCacheDir() { cache.mkdirs(); return cache; }
  public String getPackageName() { return "tn.iustacausa.mobile"; }
  public AssetManager getAssets() { return new AssetManager(); }
  public ContentResolver getContentResolver() { return RESOLVER; }
  public Object getSystemService(String n) { return n.equals("input_method") ? new android.view.inputmethod.InputMethodManager() : null; }
  public final Drawable getDrawable(int id) {
    if (names.isEmpty()) try { for (var f : Class.forName("tn.iustacausa.mobile.R$drawable").getFields()) names.put(f.getInt(null), f.getName()); } catch (ReflectiveOperationException e) { throw new IllegalStateException(e); }
    return new android.graphics.drawable.Vector(new File(System.getProperty("res"), "drawable/" + names.get(id) + ".xml"));
  }
}
