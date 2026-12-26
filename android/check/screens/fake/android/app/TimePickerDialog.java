package android.app;

import android.content.Context;
import android.widget.TimePicker;

public class TimePickerDialog extends Dialog {
  public interface OnTimeSetListener { void onTimeSet(TimePicker v, int h, int m); }
  private final OnTimeSetListener on;
  public TimePickerDialog(Context c, OnTimeSetListener on, int h, int m, boolean full) { super(c, 0); this.on = on; }
  public void choose(int h, int m) { on.onTimeSet(null, h, m); dismiss(); }
}
