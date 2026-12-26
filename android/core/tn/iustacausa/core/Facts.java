package tn.iustacausa.core;

import static tn.iustacausa.core.Text2.t;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Ce que la liste, le tableau de bord et la fiche savent d'un dossier. Calculé une fois par version du dossier. */
public final class Facts {
  public record Risk(BigInteger min, BigInteger max) {}
  public record Next(String date, Text2 label, boolean overdue) {}
  public record Used(Rule rule, boolean inEstimate) {}
  /** `raw` : évaluation brute, même en erreur ; `ev` : évaluation exploitable, sinon `null`. */
  public record View(Questions.Converted converted, Engine.Evaluation raw, Engine.Evaluation ev, Risk risk, Next next, List<Court.Event> court, int breaches, int toCheck, int answered, int questions) {}
  private final String today;
  private final View view;
  private Facts(String today, View view) { this.today = today; this.view = view; }

  public static View of(Data data, Draft d, String today) {
    Facts hit = d.facts;
    if (hit != null && hit.today.equals(today)) return hit.view;
    Questions.Converted c = Questions.convert(data, d);
    Engine.Evaluation raw = c.file() == null ? null : Engine.evaluate(c.file(), today, data.book), ev = raw != null && raw.estimate().ok() ? raw : null;
    int breaches = 0, open = 0;
    if (ev != null) for (Audit.Result r : issues(ev.checks())) { open++; if (r.status().equals("breach")) breaches++; }
    List<Data.Question> visible = Questions.visible(data, d.answers());
    int answered = 0;
    for (Data.Question q : visible) if (d.answers().get(q.id()) != null) answered++;
    View v = new View(c, raw, ev, ev == null ? null : exposure(ev.estimate()), ev == null ? null : next(ev, today), Court.events(data, d), breaches, open - breaches, answered, visible.size());
    d.facts = new Facts(today, v);
    return v;
  }

  /** Scénarios conformes aux faits ; à défaut, tous ceux qui restent possibles. */
  public static List<Damages.Scenario> relevant(Damages.Estimate e) {
    List<Damages.Scenario> yes = new ArrayList<>(), possible = new ArrayList<>();
    for (Damages.Scenario s : e.scenarios()) { if (s.match().equals("yes")) yes.add(s); if (s.match().equals("possible")) possible.add(s); }
    return yes.isEmpty() ? possible : yes;
  }

  /** Fourchette globale du risque sur les scénarios pertinents, toutes lectures confondues. */
  public static Risk exposure(Damages.Estimate e) {
    BigInteger min = null, max = null;
    for (Damages.Scenario s : relevant(e)) for (Damages.Reading r : s.readings()) {
      min = min == null ? r.indicative().min() : min.min(r.indicative().min());
      max = max == null ? r.indicative().max() : max.max(r.indicative().max());
    }
    return min == null ? null : new Risk(min, max);
  }

  public static List<Audit.Result> issues(List<Audit.Result> checks) {
    List<Audit.Result> out = new ArrayList<>();
    for (Audit.Result c : checks) if (!c.status().equals("ok") && !c.status().equals("na")) out.add(c);
    return out;
  }

  private static Next next(Engine.Evaluation ev, String today) {
    Deadlines.Step best = null;
    if (ev.plan() != null) for (Deadlines.Step s : ev.plan().steps()) if (s.latest() != null && (best == null || s.latest().compareTo(best.latest()) < 0)) best = s;
    if (best != null) return new Next(best.latest(), best.title(), best.latest().compareTo(today) < 0);
    if (ev.claim() != null && ev.claim().state().equals("running")) return new Next(ev.claim().deadline(), t("آخر يوم لقيام العامل", "Dernier jour d'action du salarié"), false);
    return null;
  }

  /** Règles réellement mobilisées par le dossier, sans doublon : d'abord celles du calcul. */
  public static List<Used> used(Engine.Evaluation ev) {
    Map<String, Used> out = new LinkedHashMap<>();
    for (Damages.Scenario s : relevant(ev.estimate())) for (Damages.Reading r : s.readings()) for (Damages.Item i : r.items()) for (Rule x : i.rules()) out.put(x.id(), new Used(x, true));
    for (Audit.Result c : ev.checks()) if (c.rule() != null && !c.status().equals("na") && !out.containsKey(c.rule().id())) out.put(c.rule().id(), new Used(c.rule(), false));
    return new ArrayList<>(out.values());
  }
}
