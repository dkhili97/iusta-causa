package android.text.method;

public class DigitsKeyListener implements KeyListener {
  public String digits;
  public static DigitsKeyListener getInstance(String s) { DigitsKeyListener d = new DigitsKeyListener(); d.digits = s; return d; }
}
