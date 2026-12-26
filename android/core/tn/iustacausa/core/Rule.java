package tn.iustacausa.core;

import java.util.Map;

public record Rule(String id, String pack, String topic, Text2 article, String source, String status, String validFrom, String validTo, Map<String, Object> params, Text2 text) {
  public boolean official() { return "official".equals(status); }
  public long number(String key) {
    if (params.get(key) instanceof Long v && v >= 0) return v;
    throw new IllegalStateException(id + " : paramètre « " + key + " » invalide");
  }
}
