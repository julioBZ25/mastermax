/**
 * Textos del SRD 5.2.1 oficial en inglés (ESPECIFICACION §9.3), sin traducir ni convertir.
 * Se guardan en la tabla `srdTextsEn` y solo se leen al abrir un elemento.
 */
export type SrdTextKind = 'spell' | 'monster' | 'condition';

export type SpellTextEn = {
  time: string;
  range: string;
  components: string;
  duration: string;
  description: string;
  scaling: string | null;
};

export type FeatureEn = { name: string; text: string };

/** Listas en el mismo orden que las españolas. `null`: sin inglés (o editado en una copia). */
export type MonsterTextEn = {
  type: string | null;
  size: string | null;
  alignment: string | null;
  tags: string | null;
  acNote: string | null;
  speed: string | null;
  skills: string | null;
  gear: string | null;
  senses: string | null;
  languages: string | null;
  resist: string[] | null;
  vuln: string[] | null;
  immune: string[] | null;
  condImmune: string[] | null;
  legendaryIntro: string | null;
  traits: (FeatureEn | null)[];
  actions: (FeatureEn | null)[];
  bonusActions: (FeatureEn | null)[];
  reactions: (FeatureEn | null)[];
  legendaryActions: (FeatureEn | null)[];
};

export type ConditionTextEn = { description: string };
