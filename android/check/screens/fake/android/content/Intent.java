package android.content;

import android.net.Uri;
import java.util.HashMap;
import java.util.Map;

public class Intent {
  public final String action;
  public final Map<String, Object> extras = new HashMap<>();
  private Uri data;
  public Intent(String a) { action = a; }
  public Intent(String a, Uri u) { action = a; data = u; }
  public Intent addCategory(String c) { return this; }
  public Intent addFlags(int f) { return this; }
  public Intent setType(String t) { return this; }
  public Intent putExtra(String k, String v) { extras.put(k, v); return this; }
  public Intent putExtra(String k, android.os.Parcelable v) { extras.put(k, v); return this; }
  public void setClipData(ClipData c) {}
  public Uri getData() { return data; }
  public static Intent createChooser(Intent i, CharSequence t) { return i; }
}
