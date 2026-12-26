package android.app;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import java.util.ArrayList;
import java.util.List;

public class Activity extends Context {
  public static final List<Intent> started = new ArrayList<>();
  public static int request;
  public boolean finished, destroyed, recreate;
  public View content;
  private final Window window = new Window();
  protected void attachBaseContext(Context c) { resources = c.getResources(); }
  protected void onCreate(Bundle b) {}
  protected void onStart() {}
  protected void onStop() {}
  protected void onDestroy() { destroyed = true; }
  protected void onSaveInstanceState(Bundle b) {}
  protected void onActivityResult(int r, int c, Intent i) {}
  public void onBackPressed() { finished = true; }
  public void setTheme(int id) {}
  public Window getWindow() { return window; }
  public void setContentView(View v) { content = v; v.direction(resources.getConfiguration().locale.getLanguage().equals("ar")); }
  public View getCurrentFocus() { return content == null ? null : content.findFocus(); }
  public void recreate() { recreate = true; }
  public boolean isDestroyed() { return destroyed; }
  public void startActivity(Intent i) { started.add(i); }
  public void startActivityForResult(Intent i, int r) { started.add(i); request = r; }
}
