package android.util;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public final class Log {
  public static final List<Throwable> errors = Collections.synchronizedList(new ArrayList<>());
  public static int e(String t, String m, Throwable e) { errors.add(new RuntimeException(m, e)); return 0; }
  public static int w(String t, Throwable e) { errors.add(e); return 0; }
  public static int w(String t, String m) { errors.add(new RuntimeException(m)); return 0; }
}
