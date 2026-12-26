package android.text;

public class TextDirectionHeuristics {
  public static final TextDirectionHeuristic LTR = (s, a, n) -> false, RTL = (s, a, n) -> true;
}
