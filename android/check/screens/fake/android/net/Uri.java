package android.net;

import java.util.List;

public class Uri {
  private final String s;
  private Uri(String s) { this.s = s; }
  public static Uri parse(String s) { return new Uri(s); }
  public String getLastPathSegment() { return s.substring(s.lastIndexOf('/') + 1); }
  public List<String> getPathSegments() { return List.of(getLastPathSegment()); }
  @Override public String toString() { return s; }
  public static final class Builder {
    private String s = "";
    public Builder scheme(String x) { s = x + "://"; return this; }
    public Builder authority(String x) { s += x; return this; }
    public Builder appendPath(String x) { s += "/" + java.net.URLEncoder.encode(x, java.nio.charset.StandardCharsets.UTF_8); return this; }
    public Uri build() { return new Uri(s); }
  }
}
