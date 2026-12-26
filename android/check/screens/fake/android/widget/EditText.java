package android.widget;

import android.text.Editable;
import android.text.InputFilter;
import android.text.TextWatcher;
import android.text.method.KeyListener;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

public class EditText extends TextView {
  private final List<TextWatcher> on = new ArrayList<>();
  private int max = Integer.MAX_VALUE, cursor;
  public String digits;
  public int type;
  public EditText(android.content.Context c) { super(c); }
  public void addTextChangedListener(TextWatcher w) { on.add(w); }
  @Override protected void changed() {
    if (on == null) return;
    String s = text.toString();
    Editable e = (Editable) Proxy.newProxyInstance(EditText.class.getClassLoader(), new Class<?>[] {Editable.class}, (p, m, a) -> switch (m.getName()) { case "toString" -> s; case "length" -> s.length(); case "charAt" -> s.charAt((int) a[0]); case "subSequence" -> s.subSequence((int) a[0], (int) a[1]); default -> throw new UnsupportedOperationException(m.getName()); });
    for (TextWatcher w : new ArrayList<>(on)) { w.beforeTextChanged("", 0, 0, 0); w.onTextChanged(s, 0, 0, 0); w.afterTextChanged(e); }
  }
  /** Frappe de l'utilisateur, avec les limites du champ. */
  public void typed(String s) { if (digits != null) s = s.replaceAll("[^" + java.util.regex.Pattern.quote(digits) + "]", ""); if ((type & 0x20000) == 0) s = s.replace('\n', ' '); setText(s.length() > max ? s.substring(0, max) : s); }
  public void setFilters(InputFilter[] f) { for (InputFilter x : f) if (x instanceof InputFilter.LengthFilter l) max = l.max; }
  public void setHint(CharSequence h) { hint = h == null ? "" : h; }
  public void setHintTextColor(int c) { hintColor = c; }
  public void setImeOptions(int o) {}
  public void setInputType(int t) { type = t; }
  public void setRawInputType(int t) { type = t; }
  public void setKeyListener(KeyListener k) { digits = ((android.text.method.DigitsKeyListener) k).digits; }
  public int getSelectionStart() { return cursor; }
  public void setSelection(int i) { if (i < 0 || i > length()) throw new IndexOutOfBoundsException("setSelection " + i); cursor = i; }
  public int length() { return text.length(); }
}
