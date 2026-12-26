package android.app;

import android.content.Context;
import android.content.DialogInterface;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.Window;
import java.util.ArrayList;
import java.util.List;

public class Dialog implements DialogInterface {
  /** Fenêtres ouvertes, la dernière au premier plan. */
  public static final List<Dialog> open = new ArrayList<>();
  public View content;
  private final Context c;
  private final Window window = new Window();
  private OnDismissListener dismissed;
  private OnCancelListener cancelled;
  public Dialog(Context c, int theme) { this.c = c; }
  public void setContentView(View v) { content = v; v.direction(c.getResources().getConfiguration().locale.getLanguage().equals("ar")); }
  public Window getWindow() { return window; }
  public void setOnDismissListener(OnDismissListener l) { dismissed = l; }
  public void setOnCancelListener(OnCancelListener l) { cancelled = l; }
  public void show() { if (c instanceof Activity a && a.isDestroyed()) throw new IllegalStateException("BadTokenException"); if (!open.contains(this)) open.add(this); }
  @Override public void dismiss() { if (open.remove(this) && dismissed != null) new Handler(Looper.getMainLooper()).post(() -> dismissed.onDismiss(this)); }
  @Override public void cancel() { if (cancelled != null) new Handler(Looper.getMainLooper()).post(() -> cancelled.onCancel(this)); dismiss(); }
}
