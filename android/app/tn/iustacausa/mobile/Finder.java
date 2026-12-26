package tn.iustacausa.mobile;

import android.view.Gravity;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import tn.iustacausa.core.Draft;
import tn.iustacausa.core.Texts;
import tn.iustacausa.mobile.App.Place;

/** Recherche rapide : dossiers, écrans et actions. */
final class Finder {
  private record Command(String label, String icon, Runnable run) {}
  private final Main a;
  private final Ui ui;
  Finder(Main a) { this.a = a; ui = a.ui; }
  private List<Command> all() {
    List<Command> out = new ArrayList<>();
    Place p = a.place();
    if (p.caseId != null) for (String[] x : Main.TABS) out.add(new Command(ui.t(x[1]), x[0], () -> a.tab(p.caseId, x[0], null)));
    for (String[] x : Main.PAGES) out.add(new Command(ui.t(x[1]), x[2], () -> a.go(x[0])));
    out.add(new Command(ui.t("newFile"), "plus", a::newFile));
    out.add(new Command(ui.t("suggest"), "feedback", () -> new Pages(a).suggest()));
    for (Draft d : a.app.drafts) out.add(new Command(Texts.empty(d.title()) ? ui.t("untitled") : d.title(), "files", () -> a.open(d.id())));
    return out;
  }
  void open() {
    List<Command> all = all();
    ui.sheet(ui.t("find"), (body, sheet) -> {
      LinearLayout list = ui.col(0);
      java.util.function.Consumer<String> fill = (query) -> {
        String q = Texts.trim(query).toLowerCase(Locale.ROOT);
        list.removeAllViews();
        int n = 0;
        for (Command c : all) if (c.label().toLowerCase(Locale.ROOT).contains(q) && n++ < 12) {
          TextView x = ui.own(ui.p(c.label()));
          x.setCompoundDrawablesRelative(ui.drawable(c.icon(), 20, ui.accent), null, null, null);
          x.setCompoundDrawablePadding(ui.px(12));
          x.setGravity(Gravity.CENTER_VERTICAL);
          x.setMinHeight(ui.px(50));
          x.setPadding(ui.px(8), 0, ui.px(8), 0);
          x.setBackground(ui.touch(0, 0, 10));
          x.setOnClickListener((v) -> { sheet.close(); c.run().run(); });
          ui.role(x);
          list.addView(x);
        }
        if (n == 0) list.addView(ui.muted(ui.t("findNone")));
      };
      EditText search = ui.input("find", "", ui.t("findPlaceholder"), Ui.TEXT, 100, fill);
      Ui.add(body, search, list);
      fill.accept("");
      search.requestFocus();
    });
  }
}
