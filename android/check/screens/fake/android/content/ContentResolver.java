package android.content;

import android.net.Uri;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class ContentResolver {
  public static ByteArrayOutputStream out;
  public static byte[] in;
  public final OutputStream openOutputStream(Uri u, String mode) { return out = new ByteArrayOutputStream(); }
  public final InputStream openInputStream(Uri u) { return new ByteArrayInputStream(in); }
  public final android.database.Cursor query(Uri u, String[] c, String s, String[] a, String o) { return null; }
}
