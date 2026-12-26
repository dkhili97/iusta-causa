package tn.iustacausa.core;

import java.math.BigInteger;
import java.util.regex.Pattern;

/** Montants en millimes. Aucun nombre flottant n'intervient dans un calcul. */
public final class Money {
  private static final Pattern FORMAT = Pattern.compile("[0-9]+(\\.[0-9]{1,3})?");
  private static final BigInteger MILLE = BigInteger.valueOf(1000);
  public static final BigInteger ZERO = BigInteger.ZERO;
  private Money() {}

  /** « 1000.500 » → 1000500. Toute écriture ambiguë (virgule, signe) est refusée. */
  public static BigInteger parse(String text) {
    if (text == null || !FORMAT.matcher(text).matches()) throw new IllegalArgumentException("montant invalide : « " + text + " »");
    int dot = text.indexOf('.');
    String dinars = dot < 0 ? text : text.substring(0, dot), millimes = dot < 0 ? "" : text.substring(dot + 1);
    return new BigInteger(dinars).multiply(MILLE).add(new BigInteger((millimes + "000").substring(0, 3)));
  }

  public static String format(BigInteger x) {
    BigInteger[] q = x.divideAndRemainder(MILLE);
    String m = "00" + q[1];
    return q[0] + "." + m.substring(m.length() - 3);
  }

  /** a × n ÷ d, arrondi au millime le plus proche. Une seule division, donc un seul arrondi. */
  public static BigInteger mulDiv(BigInteger a, BigInteger n, BigInteger d) {
    if (d.signum() <= 0 || a.signum() < 0 || n.signum() < 0) throw new IllegalArgumentException("opération invalide");
    return a.multiply(n).shiftLeft(1).add(d).divide(d.shiftLeft(1));
  }
  static BigInteger big(long n) { return BigInteger.valueOf(n); }
}
