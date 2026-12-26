package android.text;

public interface InputFilter { class LengthFilter implements InputFilter { public final int max; public LengthFilter(int n) { max = n; } } }
