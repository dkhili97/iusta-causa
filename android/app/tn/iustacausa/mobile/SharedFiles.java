package tn.iustacausa.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Donne en lecture seule le document que l'utilisateur partage, et rien d'autre. */
public final class SharedFiles extends ContentProvider {
  static File folder(Context c) {
    File d = new File(c.getCacheDir(), "partage");
    d.mkdirs();
    return d;
  }

  static Uri uri(Context c, File f) {
    return new Uri.Builder().scheme("content").authority(c.getPackageName() + ".partage").appendPath(f.getName()).build();
  }

  private File file(Uri uri) throws FileNotFoundException {
    try {
      File dir = folder(getContext()).getCanonicalFile(), f = new File(dir, String.valueOf(uri.getLastPathSegment())).getCanonicalFile();
      if (!dir.equals(f.getParentFile()) || !f.isFile()) throw new FileNotFoundException();
      return f;
    } catch (IOException e) {
      throw new FileNotFoundException();
    }
  }

  @Override public boolean onCreate() { return true; }

  @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    if (!"r".equals(mode)) throw new FileNotFoundException("lecture seule");
    return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
  }

  @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
    String[] cols = projection == null ? new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
    MatrixCursor out = new MatrixCursor(cols, 1);
    try {
      File f = file(uri);
      MatrixCursor.RowBuilder row = out.newRow();
      for (String c : cols) row.add(OpenableColumns.DISPLAY_NAME.equals(c) ? f.getName() : OpenableColumns.SIZE.equals(c) ? (Object) f.length() : null);
    } catch (FileNotFoundException e) {
      // Fichier déjà effacé : aucune ligne.
    }
    return out;
  }

  @Override public String getType(Uri uri) {
    return String.valueOf(uri.getLastPathSegment()).endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/octet-stream";
  }

  @Override public Uri insert(Uri uri, ContentValues v) { throw new UnsupportedOperationException(); }
  @Override public int delete(Uri uri, String s, String[] a) { throw new UnsupportedOperationException(); }
  @Override public int update(Uri uri, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
