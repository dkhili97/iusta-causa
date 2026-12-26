package android.view;

import android.animation.TimeInterpolator;

public class ViewPropertyAnimator {
  private final View v;
  ViewPropertyAnimator(View v) { this.v = v; }
  public ViewPropertyAnimator alpha(float a) { v.alpha = a; return this; }
  public ViewPropertyAnimator translationX(float x) { v.tx = x; return this; }
  public ViewPropertyAnimator translationY(float y) { v.ty = y; return this; }
  public ViewPropertyAnimator setDuration(long d) { return this; }
  public ViewPropertyAnimator setInterpolator(TimeInterpolator i) { return this; }
  public void start() {}
}
