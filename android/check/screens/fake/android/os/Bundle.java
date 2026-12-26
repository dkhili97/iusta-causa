package android.os;

import java.util.HashMap;
import java.util.Map;

public final class Bundle {
  private final Map<String, String> m = new HashMap<>();
  public String getString(String k) { return m.get(k); }
  public void putString(String k, String v) { m.put(k, v); }
}
