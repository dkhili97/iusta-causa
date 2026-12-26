package tn.iustacausa.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.util.AtomicFile;
import android.util.Base64;
import android.view.Gravity;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Enveloppe Android : affiche les écrans embarqués et garde les dossiers dans les fichiers privés de l'application. */
public final class MainActivity extends Activity {
  private static final String HOST = "iusta-causa.invalid";
  private static final int SAVE = 1, PICK = 2;
  /** Les menus (popover) demandent 114 ; 120 est la plus ancienne version retenue. */
  private static final int OLDEST_WEBVIEW = 120;
  private static final int MAX_PICK = 50_000_000;
  private static final Map<String, String> TYPES = new HashMap<>();
  static {
    TYPES.put("html", "text/html"); TYPES.put("js", "text/javascript"); TYPES.put("css", "text/css"); TYPES.put("woff2", "font/woff2");
    TYPES.put("woff", "font/woff"); TYPES.put("svg", "image/svg+xml"); TYPES.put("png", "image/png"); TYPES.put("json", "application/json");
  }

  private FrameLayout root;
  private WebView web, printer;
  private String waiting;
  /** Vrai dès que la page a affiché son premier écran complet. */
  private volatile boolean shown;
  private final Set<String> links = new HashSet<>();

  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    root = new FrameLayout(this);
    setContentView(root);
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      root.setOnApplyWindowInsetsListener((v, in) -> {
        Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        v.setPadding(b.left, b.top, b.right, b.bottom);
        return WindowInsets.CONSUMED;
      });
    }
    // Les fichiers déjà partagés ne restent pas dans le cache.
    File[] sent = SharedFiles.folder(this).listFiles();
    if (state == null && sent != null) for (File f : sent) f.delete();
    if (webViewVersion() < OLDEST_WEBVIEW) { outdated(); return; }
    keepSplash();
    try {
      JSONObject sources = new JSONObject(asset("sources.json"));
      for (Iterator<String> i = sources.keys(); i.hasNext();) links.add(Uri.parse(sources.getJSONObject(i.next()).getString("url")).toString());
      links.add(new JSONObject(asset("app.json")).getString("releases"));
    } catch (IOException | JSONException e) {
      throw new IllegalStateException(e);
    }
    open();
  }

  /** Garde l'écran de démarrage jusqu'au premier affichage, quatre secondes au plus. */
  private void keepSplash() {
    long start = SystemClock.uptimeMillis();
    root.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
      @Override public boolean onPreDraw() {
        if (!shown && SystemClock.uptimeMillis() - start < 4000) return false;
        root.getViewTreeObserver().removeOnPreDrawListener(this);
        return true;
      }
    });
    root.postDelayed(root::invalidate, 4050);
  }

  private int webViewVersion() {
    PackageInfo p = WebView.getCurrentWebViewPackage();
    try {
      return p == null ? 0 : Integer.parseInt(p.versionName.split("\\.")[0]);
    } catch (NumberFormatException e) {
      return OLDEST_WEBVIEW;
    }
  }

  private void outdated() {
    TextView x = new TextView(this);
    x.setTextSize(18);
    x.setTextColor(0xffffffff);
    x.setGravity(Gravity.CENTER);
    x.setPadding(60, 60, 60, 60);
    x.setText("حدّث «Android System WebView» و«Chrome» من متجر Play، ثم أعد فتح التطبيقة.\n\nMettez à jour « Android System WebView » et « Chrome » depuis le Play Store, puis rouvrez l'application.");
    root.addView(x);
  }

  private void open() {
    WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
    web = new WebView(this);
    web.setBackgroundColor(0xfff2f5f9);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setGeolocationEnabled(false);
    web.setWebViewClient(new Client());
    web.addJavascriptInterface(new Bridge(), "phone");
    root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    web.loadUrl("https://" + HOST + "/index.html");
  }

  /** Ne sert que les fichiers embarqués ; toute autre adresse est refusée. */
  private final class Client extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      String path = u.getPath() == null ? "" : u.getPath();
      if (HOST.equals(u.getHost()) && !path.contains("..")) {
        String type = TYPES.get(path.substring(path.lastIndexOf('.') + 1));
        try {
          if (type != null) {
            WebResourceResponse x = new WebResourceResponse(type, type.startsWith("font") || type.startsWith("image") ? null : "utf-8", getAssets().open("www" + path));
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            h.put("X-Content-Type-Options", "nosniff");
            x.setResponseHeaders(h);
            return x;
          }
        } catch (IOException e) {
          // Réponse 404 ci-dessous.
        }
      }
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      String url = r.getUrl().toString();
      if (r.isForMainFrame() && url.startsWith("https://" + HOST + "/")) return false;
      if (links.contains(url)) {
        try {
          startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()));
        } catch (ActivityNotFoundException e) {
          // Aucun navigateur sur ce téléphone.
        }
      }
      return true;
    }

    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
      recreate();
      return true;
    }
  }

  /** Seules opérations offertes à la page. Les noms de fichier sont contrôlés. */
  private final class Bridge {
    private File file(String name) {
      if (name == null || !name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,119}") || name.contains("..")) throw new IllegalArgumentException("nom refusé");
      return new File(folder(), name);
    }

    @JavascriptInterface public String info() {
      try {
        return asset("app.json");
      } catch (IOException e) {
        throw new IllegalStateException(e);
      }
    }

    @JavascriptInterface public void ready() {
      runOnUiThread(() -> { shown = true; root.invalidate(); });
    }

    @JavascriptInterface public String list(String prefix) {
      return new JSONArray(names(prefix)).toString();
    }

    @JavascriptInterface public String readAll(String prefix) {
      try {
        JSONObject out = new JSONObject();
        for (String n : names(prefix)) out.put(n, read(n));
        return out.toString();
      } catch (JSONException e) {
        throw new IllegalStateException(e);
      }
    }

    private Set<String> names(String prefix) {
      Set<String> seen = new HashSet<>();
      String[] all = folder().list();
      // Après une coupure, AtomicFile garde l'original sous `.bak` ; un `.new` seul n'a jamais été validé.
      if (all != null) for (String raw : all) {
        if (raw.startsWith(prefix) && !raw.endsWith(".new")) seen.add(raw.replaceAll("\\.bak$", ""));
      }
      return seen;
    }

    @JavascriptInterface public String read(String name) {
      try {
        return new String(new AtomicFile(file(name)).readFully(), StandardCharsets.UTF_8);
      } catch (IOException e) {
        return null;
      }
    }

    @JavascriptInterface public boolean write(String name, String text) {
      AtomicFile f = new AtomicFile(file(name));
      FileOutputStream out = null;
      try {
        out = f.startWrite();
        out.write(text.getBytes(StandardCharsets.UTF_8));
        f.finishWrite(out);
        return true;
      } catch (IOException e) {
        if (out != null) f.failWrite(out);
        return false;
      }
    }

    @JavascriptInterface public boolean remove(String name) {
      new AtomicFile(file(name)).delete();
      return true;
    }

    @JavascriptInterface public void save(String call, String name, String mime, String base64) {
      byte[] data = Base64.decode(base64, Base64.DEFAULT);
      runOnUiThread(() -> {
        try (FileOutputStream out = new FileOutputStream(outgoing())) {
          out.write(data);
        } catch (IOException e) {
          reply(call, "!");
          return;
        }
        launch(call, SAVE, new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name));
      });
    }

    @JavascriptInterface public void pick(String call) {
      runOnUiThread(() -> launch(call, PICK, new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")));
    }

    /** Ouvre le choix d'application d'Android. L'application choisie ne peut lire que ce fichier. */
    @JavascriptInterface public void share(String call, String name, String mime, String base64) {
      byte[] data = Base64.decode(base64, Base64.DEFAULT);
      runOnUiThread(() -> {
        File f = new File(SharedFiles.folder(MainActivity.this), name.replaceAll("[/\\\\]", " "));
        try (FileOutputStream out = new FileOutputStream(f)) {
          out.write(data);
        } catch (IOException e) {
          reply(call, "!");
          return;
        }
        Uri uri = SharedFiles.uri(MainActivity.this, f);
        Intent send = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(name, uri));
        startActivity(Intent.createChooser(send, null));
        reply(call, null);
      });
    }

    @JavascriptInterface public void print(String call, String name, String html) {
      runOnUiThread(() -> {
        // Gardée en champ : Android lit la page pendant l'impression.
        printer = new WebView(MainActivity.this);
        printer.getSettings().setAllowFileAccess(false);
        printer.setWebViewClient(new WebViewClient() {
          @Override public void onPageFinished(WebView v, String url) {
            PrintAttributes a = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).setMinMargins(new PrintAttributes.Margins(700, 700, 700, 700)).build();
            getSystemService(PrintManager.class).print(name, v.createPrintDocumentAdapter(name), a);
            // Le choix final appartient à la fenêtre d'Android : rien n'est annoncé comme enregistré.
            reply(call, null);
          }
        });
        printer.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
      });
    }
  }

  private File folder() {
    File d = new File(getFilesDir(), "dossiers");
    if (!d.isDirectory() && !d.mkdirs()) throw new IllegalStateException("dossier inaccessible");
    return d;
  }

  private File outgoing() {
    return new File(getCacheDir(), "sortie.tmp");
  }

  private void launch(String call, int code, Intent i) {
    if (waiting != null) reply(waiting, null);
    waiting = call;
    try {
      startActivityForResult(i, code);
    } catch (ActivityNotFoundException e) {
      waiting = null;
      reply(call, "!");
    }
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    String call = waiting;
    waiting = null;
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    try {
      if (uri == null) reply(call, null);
      else if (code == SAVE) {
        try (InputStream in = new java.io.FileInputStream(outgoing()); OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
          copy(in, out, Integer.MAX_VALUE);
        }
        reply(call, name(uri));
      } else if (code == PICK) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = getContentResolver().openInputStream(uri)) {
          copy(in, out, MAX_PICK);
        }
        reply(call, new JSONObject().put("name", name(uri)).put("text", new String(out.toByteArray(), StandardCharsets.UTF_8)).toString());
      }
    } catch (IOException | JSONException | SecurityException e) {
      reply(call, "!");
    } finally {
      // Ne pas laisser de document du dossier dans le cache.
      outgoing().delete();
    }
  }

  private static void copy(InputStream in, OutputStream out, int max) throws IOException {
    if (in == null || out == null) throw new IOException("fichier inaccessible");
    byte[] b = new byte[65536];
    long total = 0;
    for (int n; (n = in.read(b)) > 0;) {
      total += n;
      if (total > max) throw new IOException("fichier trop grand");
      out.write(b, 0, n);
    }
  }

  private String name(Uri uri) {
    try (Cursor c = getContentResolver().query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
      if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
    }
    return "";
  }

  private void reply(String call, String value) {
    if (web == null || call == null) return;
    web.evaluateJavascript("window.phoneReply&&window.phoneReply(" + JSONObject.quote(call) + "," + (value == null ? "null" : JSONObject.quote(value)) + ")", null);
  }

  private String asset(String name) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    try (InputStream in = getAssets().open(name)) {
      copy(in, out, MAX_PICK);
    }
    return new String(out.toByteArray(), StandardCharsets.UTF_8);
  }

  /** La page décide : fermer une fenêtre, revenir en arrière, ou laisser Android quitter. */
  @Override public void onBackPressed() {
    if (web == null) { super.onBackPressed(); return; }
    web.evaluateJavascript("Boolean(window.phoneBack&&window.phoneBack())", (r) -> { if (!"true".equals(r)) moveTaskToBack(true); });
  }

  @Override protected void onPause() {
    super.onPause();
    // Écrire tout de suite la dernière saisie : Android peut fermer l'application sans prévenir.
    if (web != null) web.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
  }

  @Override protected void onDestroy() {
    if (web != null) web.destroy();
    super.onDestroy();
  }
}
