package android.os;

import java.util.ArrayList;
import java.util.List;

/** File d'attente de l'écran ; le temps est simulé. */
public class Handler {
  public record Task(Runnable run, long at, long order) {}
  private static final List<Task> tasks = new ArrayList<>();
  private static long now, count;
  public Handler(Looper l) {}
  public final boolean post(Runnable r) { return postDelayed(r, 0); }
  public final boolean postDelayed(Runnable r, long ms) { synchronized (tasks) { tasks.add(new Task(r, now + ms, count++)); } return true; }
  public final void removeCallbacks(Runnable r) { synchronized (tasks) { tasks.removeIf((t) -> t.run == r); } }
  /** Exécute la prochaine tâche prévue avant `limit` ms. */
  public static boolean step(long limit) {
    Task t = null;
    synchronized (tasks) { for (Task x : tasks) if (x.at <= limit && (t == null || x.at < t.at || x.at == t.at && x.order < t.order)) t = x; if (t == null) return false; tasks.remove(t); now = Math.max(now, t.at); }
    t.run.run();
    return true;
  }
  public static long now() { return now; }
}
