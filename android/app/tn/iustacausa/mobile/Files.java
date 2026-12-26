package tn.iustacausa.mobile;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import tn.iustacausa.core.Docs;

/** Fichiers qui sortent de l'application ou y entrent, toujours par un choix de l'utilisateur dans la fenêtre d'Android. */
final class Files {
  static final String WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document", PDF = "application/pdf", JSON = "application/json";
  private static final int SAVE = 1, PICK = 2, MAX = 64 * 1024 * 1024;
  /** Attente du choix : gardée hors de l'écran, qui peut être recréé entre-temps. */
  private static byte[] bytes;
  private static Consumer<String> saved;
  private static BiConsumer<String, String> picked;

  private final Main a;
  Files(Main a) { this.a = a; }

  /** Exporte un document. `done` reçoit le nom du fichier, après une écriture complète. */
  void export(Docs.Doc doc, String format, Consumer<String> done) {
    // Un document porte toujours sa vraie date de création.
    if (!doc.createdOn().equals(a.app.today())) throw new IllegalArgumentException("date de création refusée");
    String name = Docs.fileName(doc);
    // Un long rapport se compose hors de l'écran, qui reste fluide.
    a.app.io.execute(() -> {
      try {
        byte[] content = format.equals("pdf") ? new Pdf(doc).bytes() : Docs.word(doc);
        a.app.main.post(() -> { if (format.equals("share")) share(name + ".docx", WORD, content, done); else save(name + (format.equals("pdf") ? ".pdf" : ".docx"), format.equals("pdf") ? PDF : WORD, content, done); });
      } catch (RuntimeException e) {
        a.app.main.post(() -> failed(e));
      }
    });
  }

  @SuppressWarnings("deprecation")
  void save(String name, String type, byte[] content, Consumer<String> done) {
    bytes = content;
    saved = done;
    start(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
  }
  @SuppressWarnings("deprecation")
  void pick(BiConsumer<String, String> done) {
    picked = done;
    start(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK);
  }
  private void start(Intent i, int request) { try { a.startActivityForResult(i, request); } catch (ActivityNotFoundException e) { failed(e); } }
  private void failed(Exception e) { a.app.crash(e, a.place().area()); a.say(a.ui.t("docFailed"), null, null); }

  void share(String name, String type, byte[] content, Consumer<String> done) {
    a.app.io.execute(() -> {
      try {
        File dir = SharedFiles.folder(a);
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) if (!f.delete()) f.deleteOnExit();
        File f = new File(dir, name);
        try (OutputStream out = new FileOutputStream(f)) { out.write(content); }
        Uri uri = SharedFiles.uri(a, f);
        Intent send = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(name, uri));
        a.app.main.post(() -> { a.startActivity(Intent.createChooser(send, null)); done.accept(null); });
      } catch (IOException | RuntimeException e) {
        a.app.main.post(() -> failed(e));
      }
    });
  }

  void result(int request, Intent data) {
    Uri uri = data == null ? null : data.getData();
    App app = a.app;
    if (request == SAVE) {
      byte[] content = bytes;
      Consumer<String> done = saved;
      bytes = null;
      saved = null;
      if (uri == null || content == null) return;
      app.io.execute(() -> {
        try (OutputStream out = app.getContentResolver().openOutputStream(uri, "wt")) {
          if (out == null) throw new IOException("fichier refusé");
          out.write(content);
          out.flush();
        } catch (IOException | RuntimeException e) {
          app.main.post(() -> now().files.failed(e));
          return;
        }
        String name = name(uri);
        app.main.post(() -> { Main m = now(); m.say(m.ui.t("docDone") + m.ui.colon() + Ui.auto(name), null, null); if (done != null) done.accept(name); });
      });
    } else if (request == PICK) {
      BiConsumer<String, String> done = picked;
      picked = null;
      if (uri == null || done == null) return;
      app.io.execute(() -> {
        try (InputStream in = app.getContentResolver().openInputStream(uri)) {
          if (in == null) throw new IOException("fichier refusé");
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          byte[] b = new byte[65_536];
          for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > MAX) throw new IOException("fichier trop volumineux"); }
          String text = new String(out.toByteArray(), StandardCharsets.UTF_8), name = name(uri);
          app.main.post(() -> now().guard(() -> done.accept(name, text)));
        } catch (IOException | RuntimeException e) {
          app.main.post(() -> now().say(now().ui.t("backupFailed"), null, null));
        }
      });
    }
  }
  private Main now() { return a.app.screen == null ? a : a.app.screen; }
  private String name(Uri uri) {
    try (Cursor c = a.app.getContentResolver().query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
      if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
    } catch (RuntimeException e) {
      // Nom indisponible : le dernier morceau de l'adresse suffit.
    }
    return String.valueOf(uri.getLastPathSegment());
  }
}
