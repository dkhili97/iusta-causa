package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Parcours guidé : de la première infraction à la fin du contrat. Le même parcours prépare un licenciement ou contrôle un licenciement prononcé. */
public final class Path {
  private Path() {}
  public record Point(String id, Text2 title, String status, String severity, Text2 detail, Text2 fix, Data.Law law) {}
  /** `state` : done, breach, check ou todo. */
  public record Step(String id, Text2 title, Text2 aim, Text2 who, List<Text2> todo, List<Data.Question> questions, List<String> templates, List<Data.Law> law, List<Point> points, String earliest, String latest, String state) {}
  public record Route(String mode, List<Step> steps, String current, List<Text2> conflicts, int done) {}
  /** `unproven` : points déclarés respectés dont la pièce n'est pas disponible ; `unofficial` : textes non officiels non acceptés. */
  public record Opinion(String verdict, Text2 title, Text2 summary, List<Point> breaches, List<Point> doubts, List<Point> respected, List<Text2> unproven, List<Data.Law> effects, int unofficial) {}

  private static final List<String> COUNCIL = List.of("suspend", "council", "summons", "defence", "session");
  private static final Text2 UNSET = t("معطى ناقص: يجب التثبت منه.", "Information manquante : à vérifier.");

  public static List<String> steps(Data data, Map<String, Object> a) {
    if (!(a.get("motive") instanceof String motive) || motive.equals("unknown")) return List.of("start");
    if (Boolean.TRUE.equals(a.get("inTrial"))) return List.of("start", "frame", "trial", "exit");
    Object response = "after".equals(a.get("stage")) ? null : a.get("response");
    List<String> out = new ArrayList<>(List.of("start", "facts", "frame"));
    switch (motive) {
      case "fault" -> {
        out.addAll(List.of("explain", "qualify"));
        if ("none".equals(response)) { out.add("close"); return out; }
        if ("first".equals(response)) { out.add("sanction"); return out; }
        out.addAll(COUNCIL);
        if ("second".equals(response)) { out.add("sanction"); return out; }
      }
      case "abandonment" -> { out.addAll(List.of("resume", "explain", "qualify")); out.addAll(COUNCIL); }
      case "economic" -> out.add("commission");
      default -> { }
    }
    if (Boolean.TRUE.equals(a.get("protectedRep"))) out.add("inspector");
    out.add("decision");
    Map<String, Object> later = new LinkedHashMap<>(a);
    later.put("stage", "after");
    for (Data.Question q : Questions.visible(data, later)) if (q.id().equals("noticeGiven")) out.add("notice");
    out.add("exit");
    return out;
  }

  /** Dossier contrôlable avant d'être chiffrable : seuls des champs sans effet sur les contrôles sont complétés. */
  private static CaseFile auditable(Data data, Draft d, String today) {
    if (d.known("motive") == null) return null;
    boolean noDate = d.is("stage", "after") && d.known("terminationDate") == null;
    Map<String, Object> fill = new LinkedHashMap<>(), line = new LinkedHashMap<>();
    line.put("label", "-");
    line.put("amount", "1");
    fill.put("stage", "before");
    fill.put("activity", "other");
    fill.put("category", "worker");
    fill.put("hireDate", "2000-01-01");
    fill.put("contractType", "CDI");
    fill.put("endDate", today);
    fill.put("wages", List.of(line));
    if (noDate) fill.put("terminationDate", today);
    Set<String> own = new HashSet<>(fill.keySet());
    d.answers().forEach((k, v) -> { if (!own.contains(k) || !"".equals(v) && !"unknown".equals(v) && !k.equals("wages")) fill.put(k, v); });
    CaseFile f = Questions.convert(data, d.with(fill)).file();
    if (f != null && noDate) f.event.remove("terminationDate");
    return f;
  }

  private static final class Points {
    final Data data;
    final Draft d;
    final CaseFile f;
    final String today;
    final List<Point> out = new ArrayList<>();
    Points(Data data, Draft d, CaseFile f, String today) { this.data = data; this.d = d; this.f = f; this.today = today; }
    Rule raw(String topic, String day) { return data.book.resolve(topic, d.agreement(), day, d.decisions()); }
    Data.Law law(String topic) { return Data.Law.of(raw(topic, f.endOr(today))); }
    void add(String id, Text2 title, String severity, Data.Law law, String status, Text2 detail, Text2 fix) { out.add(new Point(id, title, status, severity, detail, fix, law)); }

    List<Point> all() {
      Boolean proven = Json.bool(f.event, "causeProven"), grave = Json.bool(f.event, "graveFault");
      String motive = f.motive(), fact = f.fact();
      add("cause", t("سبب حقيقي وجدي ثابت", "Cause réelle et sérieuse établie"), "essential", law("decision.reasons"), proven == null ? "unknown" : proven ? "ok" : "breach",
        proven == null ? UNSET : proven ? t("صرحتم بوجود أدلة.", "Vous déclarez disposer de preuves.") : t("لا أدلة كافية على السبب.", "Preuves insuffisantes du motif."),
        t("اجمع الأدلة قبل مواصلة الإجراءات، أو احفظ الملف.", "Réunir les preuves avant de poursuivre, ou classer le dossier."));

      String activity = d.known("activity");
      Text2 warning = activity == null ? null : data.book.suggest(activity, f.employees(), d.agreement()).warning();
      add("agreement", t("الاتفاقية المختارة تناسب النشاط", "Convention cohérente avec l'activité"), "medium", null, activity == null ? "unknown" : warning != null ? "open" : "ok",
        activity == null ? UNSET : warning != null ? warning : t("الاختيار يوافق نشاط الوحدة.", "Le choix correspond à l'activité."), t("راجع اختيار الاتفاقية في العمود الجانبي.", "Revoir la convention choisie dans le volet latéral."));

      if (f.fixedTerm() && !Engine.deemedIndefinite(data.book, f, today)) add("cdd", t("قطع عقد محدد المدة قبل أجله", "Rupture d'un CDD avant son terme"), "medium", law("cdd.remaining"), "open",
        t("قطعه قبل أجله دون موجب يوجب دفع أجر المدة المتبقية. تثبّت من خطورة السبب.", "Une rupture injustifiée avant le terme impose de payer les salaires restants. Vérifier la gravité du motif."), t("قارن بانتظار نهاية العقد.", "Comparer avec l'attente du terme."));

      String absence = d.known("absence");
      if (!"none".equals(absence)) add("absence", t("المرض أو الولادة ليسا سبب الطرد", "Maladie ou maternité étrangère au motif"), "essential", law("absence.protected"), absence == null ? "unknown" : motive.equals("abandonment") ? "breach" : "open",
        absence == null ? UNSET : motive.equals("abandonment") ? t("غياب بسبب المرض أو الولادة لا يُعامل كترك للمركز.", "Une absence pour maladie ou maternité ne se traite pas comme un abandon de poste.")
          : t("لا يمكن أن يكون الغياب لهذا السبب مبررا للطرد. يجب أن يكون السبب مستقلا وثابتا.", "Cette absence ne peut motiver la rupture : le motif doit être distinct et établi."),
        t("اطلب الشهادة الطبية، واعرض الحالة على المحامي قبل المواصلة.", "Demander le certificat médical et consulter l'avocat avant de poursuivre."));

      if (motive.equals("fault") || motive.equals("abandonment")) disciplinary(grave, fact);
      if (Boolean.TRUE.equals(f.contract.get("inTrial"))) add("trial", t("الإنهاء خلال التجربة", "Rupture pendant l'essai"), "essential", law("trial.max"), "open",
        t("هذا النظام غير مبرمج بالكامل: يلزم رأي المحامي.", "Régime non entièrement programmé : l'avis de l'avocat est nécessaire."), t("وجّه الإعلام كتابيا قبل 15 يوما.", "Donner l'avis par écrit 15 jours avant."));
      if (d.is("stage", "after")) {
        Object given = d.answers().get("certificateGiven");
        boolean yes = Boolean.TRUE.equals(given), no = Boolean.FALSE.equals(given);
        add("certificate", t("تسليم شهادة العمل", "Certificat de travail remis"), "formal", data.article("A-27"), yes ? "ok" : no ? "breach" : "unknown",
          yes ? t("سُلمت.", "Remis.") : no ? t("لم تُسلم بعد.", "Pas encore remis.") : UNSET, t("سلّمها الآن بتاريخها الحقيقي.", "Le remettre maintenant, à sa vraie date."));
      }
      return out;
    }

    private void disciplinary(Boolean grave, String fact) {
      boolean other = "other".equals(d.known("faultKind"));
      add("gravity", t("درجة الخطأ محددة", "Gravité de la faute déterminée"), "medium", data.article("A-14Q"), grave == null ? "unknown" : !grave || other ? "open" : "ok",
        grave == null ? UNSET : grave && other ? t("الخطأ خارج أمثلة الفصل 14 رابعا: علّل فداحته بالظروف والضرر.", "Faute hors des exemples de l'article 14 quater : justifier sa gravité par les circonstances et le préjudice.")
          : grave ? t("خطأ فادح حسب تقديركم. القاضي يراجع هذا التقدير.", "Faute grave selon vous ; le juge contrôle cette appréciation.")
            : t("خطأ غير فادح: يبقى الإعلام المسبق والمكافأة مستحقين، ويجب أن يكون السبب حقيقيا وجديا.", "Faute non grave : préavis et gratification restent dus, et la cause doit être réelle et sérieuse."),
        t("قارن الخطأ بأمثلة القانون وبالضرر الحاصل.", "Comparer la faute aux exemples légaux et au préjudice subi."));

      boolean first = d.is("response", "first"), second = d.is("response", "second");
      Map<String, Object> same = null, made = null;
      if (fact != null) for (Map<String, Object> s : d.items("sanctions")) if (fact.equals(s.get("factDate"))) {
        if (same == null) same = s;
        if (made == null && Json.str(s, "date").compareTo(fact) >= 0) made = s;
      }
      if (same != null && !first && !second) {
        Data.Law once = law("sanction.once");
        add("once", t("عدم معاقبة الخطأ نفسه مرتين", "Pas de double sanction pour la même faute"), "essential", once, once != null ? "breach" : "open",
          t("سُجلت عقوبة سابقة لواقعة بالتاريخ نفسه.", "Une sanction est déjà enregistrée pour des faits de la même date."), t("لا تطرد من أجل خطأ عوقب عليه. الطرد يحتاج وقائع جديدة ثابتة.", "Ne pas licencier pour une faute déjà sanctionnée : il faut des faits nouveaux et établis."));
      }
      if (d.is("stage", "after") || !first && !second) return;
      Rule r = first ? raw("sanction.first", today) : null;
      String limit = r != null && fact != null && r.params().containsKey("notifyDays") ? Dates.addDays(fact, r.number("notifyDays")) : null, on = made == null ? null : Json.str(made, "date");
      boolean late = made != null && limit != null && on.compareTo(limit) > 0, expired = made == null && limit != null && today.compareTo(limit) > 0;
      add("recorded", t("تبليغ العقوبة وتسجيلها", "Sanction notifiée et enregistrée"), "medium", law(first ? "sanction.first" : "sanction.second"), late || expired ? "breach" : made != null ? "ok" : "unknown",
        late ? t("بُلغت في " + on + " بعد الأجل في " + limit + ".", "Notifiée le " + on + ", après l'échéance du " + limit + ".") : made != null ? t("سُجلت بتاريخ " + on + ".", "Enregistrée le " + on + ".")
          : expired ? t("انقضى أجل التبليغ في " + limit + ".", "Délai de notification expiré le " + limit + ".") : t("لم تُسجل بعد عقوبة لهذه الواقعة.", "Aucune sanction enregistrée pour ces faits."),
        t("أضف العقوبة إلى القائمة بتاريخ تبليغها الحقيقي.", "Ajouter la sanction à la liste, avec sa vraie date de notification."));
    }
  }

  public static Route build(Data data, Draft d, String today) {
    CaseFile f = auditable(data, d, today);
    if (f != null && Engine.deemedIndefinite(data.book, f, today)) f = f.withContract("CDI");
    Map<String, Point> points = new LinkedHashMap<>();
    if (f != null) {
      for (Audit.Result c : Audit.run(data.book, f, today)) if (!c.status().equals("na")) points.put(c.id(), new Point(c.id(), c.title(), c.status(), c.severity(), c.detail(), c.fix(), Data.Law.of(c.rule())));
      for (Point p : new Points(data, d, f, today).all()) points.put(p.id(), p);
    }
    boolean audit = d.is("stage", "after");
    Deadlines.Plan plan = f != null && !audit ? Deadlines.plan(data.book, f, today) : null;
    Map<String, Data.Question> visible = new LinkedHashMap<>();
    for (Data.Question q : Questions.visible(data, d.answers())) visible.put(q.id(), q);
    String end = d.known("terminationDate"), day = end == null ? today : end, fact = d.known("factDate");

    List<Step> steps = new ArrayList<>();
    for (String id : steps(data, d.answers())) {
      Data.StepDef def = data.steps.get(id);
      List<Data.Question> questions = new ArrayList<>();
      boolean open = false, doubt = false, breach = false;
      for (String q : def.questions()) if (visible.containsKey(q)) {
        Object v = d.answers().get(q);
        questions.add(visible.get(q));
        open |= v == null || "".equals(v);
        doubt |= "unknown".equals(v);
      }
      // Avant la décision, « non » à la question du départ veut dire que l'étape reste à faire.
      boolean waiting = !audit && (id.equals("decision") || id.equals("notice") || id.equals("exit"));
      List<Point> mine = new ArrayList<>();
      for (String c : def.checks()) {
        Point p = points.get(c);
        if (p == null) continue;
        mine.add(p);
        doubt |= p.status().equals("unknown") || p.status().equals("open");
        breach |= p.status().equals("breach");
        waiting |= id.equals("sanction") && c.equals("recorded") && p.status().equals("unknown");
      }
      List<String> topics = new ArrayList<>(def.topics());
      // Règle propre à l'ivresse, montrée seulement dans ce cas.
      if (id.equals("qualify") && "alcohol".equals(d.known("faultKind"))) topics.add("fault.alcohol");
      List<Data.Law> law = new ArrayList<>();
      for (String topic : topics) { Rule r = data.book.resolve(topic, d.agreement(), day, d.decisions()); if (r != null) law.add(Data.Law.of(r)); }
      for (String a : def.articles()) { Data.Law x = data.article(a); if (x != null) law.add(x); }
      String earliest = null, latest = null;
      if (plan != null) for (Deadlines.Step s : plan.steps()) if (s.id().equals(def.plan())) { earliest = s.earliest(); latest = s.latest(); break; }
      if (id.equals("sanction") && d.is("response", "first") && fact != null) {
        Rule r = data.book.resolve("sanction.first", d.agreement(), today, d.decisions()), p = data.book.resolve("sanction.prescription", d.agreement(), today, d.decisions());
        latest = r != null && r.params().containsKey("notifyDays") ? Dates.addDays(fact, r.number("notifyDays")) : p != null ? Dates.addMonths(fact, p.number("months")) : null;
      }
      steps.add(new Step(id, def.title(), def.aim(), def.who(), def.todo(), questions, def.templates(), law, mine, earliest, latest, breach ? "breach" : open || waiting ? "todo" : doubt ? "check" : "done"));
    }
    String current = null;
    int done = 0;
    for (Step s : steps) {
      if (current == null && (s.state().equals("todo") || !audit && s.state().equals("breach"))) current = s.id();
      if (s.state().equals("done") || s.state().equals("check")) done++;
    }
    return new Route(audit ? "audit" : "prepare", steps, current, plan == null ? List.of() : plan.conflicts(), done);
  }

  private static int rank(Point p) { return Arrays.asList("essential", "medium", "formal").indexOf(p.severity()); }

  public static Opinion opinion(Data data, Draft d, Route path, String today) {
    List<Point> points = new ArrayList<>(), breaches = new ArrayList<>(), doubts = new ArrayList<>(), respected = new ArrayList<>();
    for (Step s : path.steps()) points.addAll(s.points());
    points.sort((a, b) -> rank(a) - rank(b));
    boolean essential = false, unknown = false, medium = false, mediumOther = false;
    Set<String> is = new HashSet<>(), used = new HashSet<>();
    for (Point p : points) {
      if (p.law() != null && !p.law().status().equals("official") && !"accept".equals(RuleBook.decision(d.decisions(), p.law().id()))) used.add(p.law().id());
      switch (p.status()) {
        case "breach" -> { breaches.add(p); is.add(p.id()); essential |= rank(p) == 0; medium |= rank(p) == 1; mediumOther |= rank(p) == 1 && !p.id().equals("notice.observed"); }
        case "unknown", "open" -> { doubts.add(p); unknown |= rank(p) == 0 && p.status().equals("unknown"); }
        case "ok" -> respected.add(p);
        default -> { }
      }
    }
    List<Data.Evidence> proofs = Chances.evidence(data, d);
    List<Text2> unproven = new ArrayList<>();
    for (Point p : respected) {
      String wanted = Chances.PROOF_OF.get(p.id());
      boolean cause = p.id().equals("cause"), listed = false, held = false;
      for (Data.Evidence e : proofs) if (cause ? e.group().equals("cause") : e.id().equals(wanted)) { listed = true; held |= "have".equals(d.evidence(e.id())); }
      if (!held && (cause || listed)) unproven.add(p.title());
    }
    String verdict = essential ? "breach" : points.isEmpty() || unknown ? "incomplete" : medium || !doubts.isEmpty() || !unproven.isEmpty() ? "reserved" : "compliant";
    boolean audit = path.mode().equals("audit");
    Text2 title, summary;
    switch (verdict) {
      case "breach" -> {
        title = audit ? t("الطرد غير مطابق للإجراءات", "Licenciement non conforme") : t("لا تطرد الآن", "Ne licenciez pas maintenant");
        summary = audit ? t("شرط جوهري واحد على الأقل لم يُحترم أو لم يثبت. يمكن للمحكمة أن تعتبر الطرد تعسفيا.", "Au moins une condition essentielle n'est pas respectée ou pas établie. Le tribunal peut juger le licenciement abusif.")
          : t("شرط جوهري واحد على الأقل غير متوفر. عالجه قبل أي قرار.", "Au moins une condition essentielle manque. Régularisez-la avant toute décision.");
      }
      case "incomplete" -> {
        title = t("لا يمكن إبداء رأي بعد", "Avis impossible à ce stade");
        summary = t("معطيات جوهرية ناقصة. أجب عن الأسئلة المذكورة أسفله ثم عد إلى هنا.", "Des informations essentielles manquent. Complétez les points ci-dessous.");
      }
      case "reserved" -> {
        title = audit ? t("مطابق مع تحفظات", "Conforme avec réserves") : t("الشروط الجوهرية متوفرة مع تحفظات", "Conditions essentielles réunies, avec réserves");
        summary = audit ? t("لا خرق جوهري ظاهر، لكن نقاطا ثانوية أو أدلة ناقصة قد يستعملها الخصم.", "Aucun manquement essentiel apparent, mais des points secondaires ou des preuves absentes peuvent servir l'adversaire.")
          : t("عالج النقاط الباقية قبل إمضاء القرار.", "Réglez les points restants avant de signer.");
      }
      default -> {
        title = audit ? t("مطابق حسب المعطيات المدخلة", "Conforme selon les données saisies") : t("الملف جاهز للقرار", "Dossier prêt pour la décision");
        summary = audit ? t("كل نقاط الفحص محترمة ولها أدلة مسجلة.", "Tous les points contrôlés sont respectés et leurs preuves enregistrées.") : t("اعرضه على المحامي قبل الإمضاء.", "Soumettez-le à l'avocat avant de signer.");
      }
    }
    String end = d.known("terminationDate"), day = end == null ? today : end;
    // Le motif économique sans avis et l'abandon sans mise en demeure touchent la cause elle-même.
    boolean noCause = false;
    for (String id : new String[] {"cause", "economic.opinion", "abandonment.call", "absence", "once", "protected.opinion"}) noCause |= is.contains(id);
    List<String> topics = new ArrayList<>();
    if (noCause) topics.add("damages.abusive"); else if (essential || mediumOther) topics.add("damages.procedural");
    if (is.contains("council.held")) topics.add("council.omission");
    if (is.contains("notice.observed")) topics.add("notice.indemnity");
    List<Data.Law> effects = new ArrayList<>();
    for (String topic : topics) { Rule r = data.book.resolve(topic, d.agreement(), day, d.decisions()); if (r != null) effects.add(Data.Law.of(r)); }
    return new Opinion(verdict, title, summary, breaches, doubts, respected, unproven, effects, used.size());
  }
}
