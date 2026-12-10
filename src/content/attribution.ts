/**
 * Atribución obligatoria del SRD 5.2.1 en español (ESPECIFICACION §9.1). Debe
 * coincidir carácter por carácter con la especificación (hay un test que lo
 * comprueba) y no se puede abreviar ni añadir otra atribución a Wizards.
 */
export const SRD_URL = 'https://www.dndbeyond.com/srd';
export const CC_URL = 'https://creativecommons.org/licenses/by/4.0/legalcode';

export const SRD_ATTRIBUTION_PARTS = [
  'Esta obra incluye material procedente del documento de referencia del sistema 5.2.1 ("SRD 5.2.1") de Wizards of the Coast LLC, disponible en ',
  SRD_URL,
  '. La licencia sobre el SRD 5.2.1 se concede de acuerdo con la licencia internacional de atribución/reconocimiento 4.0 de Creative Commons, disponible en ',
  CC_URL,
  '.',
] as const;

export const SRD_ATTRIBUTION = SRD_ATTRIBUTION_PARTS.join('');
