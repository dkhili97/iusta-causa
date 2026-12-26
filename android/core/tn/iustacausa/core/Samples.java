package tn.iustacausa.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/** Dossiers entièrement fictifs, pour essayer l'application. */
public final class Samples {
  private Samples() {}
  private static Map<String, Object> obj(Object... kv) { Map<String, Object> m = new LinkedHashMap<>(); for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]); return m; }

  public static List<Draft> make(String lang, String today, String now, Supplier<String> id) {
    boolean ar = lang.equals("ar");
    Map<String, Object> common = obj("motive", "fault", "activity", "processing", "employees", "120", "hasCouncil", true, "category", "worker", "protectedRep", false, "absence", "none", "contractType", "CDI", "inTrial", false);
    Map<String, Object> one = new LinkedHashMap<>(common), two = new LinkedHashMap<>(common);
    one.putAll(obj("stage", "before", "hireDate", "2019-03-01", "wages", wages(ar, "950"), "causeProven", true, "graveFault", true, "explanationsGiven", true, "explanationsWritten", true, "suspended", true, "suspensionDate", Dates.addDays(today, -1)));
    two.putAll(obj("stage", "after", "hireDate", "2015-06-15", "wages", wages(ar, "1200"), "average12", "1250", "terminationDate", Dates.addDays(today, -60), "causeProven", true, "graveFault", false, "councilHeld", false, "exemption", "none", "noticeGiven", false, "reasonsStated", true, "decisionWritten", true));
    return List.of(
      draft(id, now, ar ? "مثال 1: إيقاف قبل المجلس" : "Exemple 1 : suspension avant conseil", "active", "high", one, obj("text", ar ? "جمع شهادات الحاضرين" : "Recueillir les témoignages", "due", Dates.addDays(today, 1), "done", false)),
      draft(id, now, ar ? "مثال 2: طرد دون مجلس تأديب" : "Exemple 2 : licenciement sans conseil", "court", "high", two, obj("text", ar ? "إرسال الملف إلى المحامي" : "Transmettre le dossier à l'avocat", "due", Dates.addDays(today, 5), "done", false)),
      draft(id, now, ar ? "مثال 3: ترك مركز، ملف ناقص" : "Exemple 3 : abandon de poste, incomplet", "new", "normal", obj("stage", "before", "motive", "abandonment", "activity", "wholesale", "employees", "35"), null));
  }
  private static List<Object> wages(boolean ar, String amount) { return new ArrayList<>(List.of(obj("label", ar ? "الأجر الأساسي" : "Salaire de base", "amount", amount))); }
  private static Draft draft(Supplier<String> id, String now, String title, String status, String priority, Map<String, Object> answers, Map<String, Object> task) {
    Map<String, Object> first = task == null ? null : obj("id", id.get());
    Draft d = Draft.create(id.get(), now);
    d.m.put("title", title);
    d.m.put("answers", answers);
    d.m.put("sample", true);
    d.m.put("props", obj(Listing.STATUS, status, "p_priority", priority));
    List<Object> tasks = d.needList("tasks");
    if (first != null) { first.putAll(task); tasks.add(first); }
    return d;
  }
}
