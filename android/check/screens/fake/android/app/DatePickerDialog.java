package android.app;

import android.content.Context;
import android.content.DialogInterface;
import android.widget.DatePicker;

public class DatePickerDialog extends Dialog {
  public interface OnDateSetListener { void onDateSet(DatePicker v, int y, int m, int d); }
  private final OnDateSetListener on;
  private final DatePicker picker;
  public final int y, m, d;
  public DialogInterface.OnClickListener clear;
  public DatePickerDialog(Context c, OnDateSetListener on, int y, int m, int d) { super(c, 0); picker = new DatePicker(c); this.on = on; this.y = y; this.m = m; this.d = d; if (m < 0 || m > 11) throw new IllegalArgumentException("mois"); }
  public DatePicker getDatePicker() { return picker; }
  public void setButton(int which, CharSequence t, DialogInterface.OnClickListener l) { clear = l; }
  public void choose(int y, int m, int d) { on.onDateSet(picker, y, m, d); dismiss(); }
}
