package android.view;

import java.util.ArrayList;
import java.util.List;

public final class ViewTreeObserver {
  public interface OnPreDrawListener { boolean onPreDraw(); }
  public static final List<OnPreDrawListener> pending = new ArrayList<>();
  public void addOnPreDrawListener(OnPreDrawListener l) { pending.add(l); }
  public void removeOnPreDrawListener(OnPreDrawListener l) { pending.remove(l); }
  public static void run() { for (OnPreDrawListener l : new ArrayList<>(pending)) l.onPreDraw(); }
}
