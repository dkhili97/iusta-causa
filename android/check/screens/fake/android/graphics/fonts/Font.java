package android.graphics.fonts;

import android.content.res.AssetManager;
import java.io.IOException;

public final class Font {
  public static final class Builder {
    private final AssetManager m;
    private final String path;
    public Builder(AssetManager m, String path) { this.m = m; this.path = path; }
    public Builder setWeight(int w) { return this; }
    public Font build() throws IOException { m.open(path).close(); return new Font(); }
  }
}
