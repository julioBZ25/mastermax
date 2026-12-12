import { describe, expect, test } from 'vitest';
import { damageText } from './damage';

describe('damageText', () => {
  test('adjetivo o "de" según el tipo', () => {
    expect(damageText('contundente')).toBe(' contundente');
    expect(damageText('Perforante')).toBe(' perforante');
    expect(damageText('cortante')).toBe(' cortante');
    expect(damageText('necrótico')).toBe(' necrótico');
    expect(damageText('radiante')).toBe(' radiante');
    expect(damageText('psíquico')).toBe(' psíquico');
    for (const t of ['ácido', 'fuego', 'frío', 'rayo', 'trueno', 'veneno', 'fuerza'])
      expect(damageText(t)).toBe(` de ${t}`);
    expect(damageText(undefined)).toBe('');
    expect(damageText('  ')).toBe('');
  });
});
