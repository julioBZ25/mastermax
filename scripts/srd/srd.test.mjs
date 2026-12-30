// Pruebas de los analizadores con fragmentos reales del PDF (formato de volcado de lib/text.mjs)
// y comprobaciones puntuales sobre los JSON completos de data/srd. Los valores esperados salen del PDF.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseDump, joinLines, slug, normalize } from './lib/text.mjs';
import { parseSpells, inferMechanics, fixCaps, parseClassLists } from './parse-spells.mjs';
import { parseMonsters } from './parse-monsters.mjs';
import { matchItems } from './lib/match.mjs';
import { checkData, loadData, counts } from './check.mjs';
import { checkDistances } from './check-distances.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => parseDump(readFileSync(resolve(here, 'fixtures', name), 'utf8'));
const data = loadData();

describe('utilidades de texto', () => {
  it('une líneas quitando guiones de partición de palabra', () => {
    expect(joinLines(['salva‑', 'ción de Destreza', 'el con-', 'juro'])).toBe(
      'salvación de Destreza el conjuro',
    );
  });
  it('conserva un guion cuando la línea siguiente no continúa en minúscula', () => {
    expect(joinLines(['Anti-', 'Magia'])).toBe('Anti- Magia');
  });
  it('slug estable a partir del nombre inglés y búsqueda sin acentos', () => {
    expect(slug('Will-o’-Wisp')).toBe('will-o-wisp');
    expect(slug('Delayed Blast Fireball')).toBe('delayed-blast-fireball');
    expect(normalize('Bola de fuego — ÁÉÍ')).toBe('bola de fuego aei');
  });
  it('corrige las versalitas del PDF', () => {
    expect(fixCaps('Acid SplASh')).toBe('Acid Splash');
  });
});

describe('analizador de conjuros (fragmentos del PDF en español)', () => {
  const lines = [
    ...fixture('spell-bola-de-fuego.es.txt'),
    ...fixture('spell-acelerar.es.txt'),
    ...fixture('spell-boca-magica.es.txt'),
    ...fixture('spell-descarga-de-fuego.es.txt'),
  ];
  const spells = parseSpells(lines, 'es');
  const byName = (n) => spells.find((s) => s.nameEs === n);

  it('encuentra los cuatro conjuros', () => {
    expect(spells.map((s) => s.nameEs)).toEqual([
      'Bola de fuego',
      'Acelerar',
      'Boca mágica',
      'Descarga de fuego',
    ]);
  });
  it('Bola de fuego: nivel 3, evocación, salvación de Destreza, 8d6 de fuego, escalado', () => {
    const s = byName('Bola de fuego');
    expect(s).toMatchObject({
      level: 3,
      school: 'Evocación',
      castingTime: 'Acción',
      range: '45 m',
      duration: 'Instantáneo',
      concentration: false,
      ritual: false,
      classes: ['hechicero', 'mago'],
      resolution: 'save',
      saveAbility: 'dex',
      damage: '8d6',
      damageType: 'fuego',
    });
    expect(s.components).toMatchObject({
      v: true,
      s: true,
      m: true,
      material: 'una pelota de guano de murciélago y azufre',
    });
    expect(s.scaling).toMatch(
      /^Con un espacio de conjuro de nivel superior\. El daño aumenta en 1d6/,
    );
    expect(s.description).toContain('Todas las criaturas situadas en una esfera de 6 m de radio');
  });
  it('Acelerar: concentración', () => {
    const s = byName('Acelerar');
    expect(s.concentration).toBe(true);
    expect(s.duration).toBe('Concentración, hasta 1 minuto');
    expect(s.level).toBe(3);
  });
  it('Boca mágica: ritual de 1 minuto, material con coste', () => {
    const s = byName('Boca mágica');
    expect(s.ritual).toBe(true);
    expect(s.castingTime).toBe('1 minuto');
    expect(s.components.material).toMatch(/polvo de jade que valga al menos 10 po/);
    expect(s.resolution).toBe('none');
    expect(s.damage).toBeNull();
  });
  it('Descarga de fuego: truco con mejora de truco y ataque de conjuro', () => {
    const s = byName('Descarga de fuego');
    expect(s).toMatchObject({
      level: 0,
      school: 'Evocación',
      resolution: 'attack',
      damage: '1d10',
      damageType: 'fuego',
      saveAbility: null,
    });
    expect(s.scaling).toMatch(
      /^Mejora de truco\. El daño aumenta en 1d10 cuando alcanzas los niveles 5 \(2d10\), 11 \(3d10\) y 17 \(4d10\)/,
    );
  });
});

describe('inferencia de mecánicas', () => {
  it('lo dudoso se deja en null', () => {
    const r = inferMechanics(
      'Haz un ataque de conjuro. El objetivo hace una tirada de salvación de Sabiduría.',
      'es',
    );
    expect(r.resolution).toBeNull();
    const two = inferMechanics(
      'Sufre 2d6 de daño de fuego y 3d8 de daño de frío si falla una tirada de salvación de Destreza.',
      'es',
    );
    expect(two).toMatchObject({
      resolution: 'save',
      saveAbility: 'dex',
      damage: null,
      damageType: null,
    });
  });
  it('normaliza los dados con bonificador', () => {
    expect(inferMechanics('Cada dardo inflige 1d4 + 1 de daño de fuerza.', 'es')).toMatchObject({
      resolution: 'auto',
      damage: '1d4+1',
      damageType: 'fuerza',
    });
  });
});

describe('listas de conjuros por clase', () => {
  it('une los nombres partidos en dos líneas', () => {
    const lines = parseDump(
      [
        '9.5s i0 c0| {}Conjuros de mago de nivel 7',
        '9.5s i3.6 c0| {I}Bola de fuego de explosión{} Evocación C',
        '9.5s i3.6 c0| {I}retardada',
        '9.5s i3.6 c0| {I}Dedo de la muerte{} Nigromancia —',
      ].join('\n'),
    );
    const rows = parseClassLists(lines, 'es');
    expect(rows.map((r) => r.name)).toEqual([
      'Bola de fuego de explosión retardada',
      'Dedo de la muerte',
    ]);
    expect(rows[0]).toMatchObject({ classKey: 'mago', level: 7, special: 'C' });
  });
});

describe('analizador de monstruos (fragmentos del PDF en español)', () => {
  const parse = (file) => parseMonsters(fixture(file), 'es');

  it('Guerrero goblin: perfil completo', () => {
    const { monsters, problems } = parse('monster-guerrero-goblin.es.txt');
    expect(problems).toEqual([]);
    expect(monsters).toHaveLength(1);
    const m = monsters[0];
    expect(m).toMatchObject({
      name: 'Guerrero goblin',
      type: 'Feérico',
      size: 'Pequeño',
      tags: 'trasgo',
      alignment: 'caótico neutral',
      ac: 15,
      hp: 10,
      hpFormula: '3d6',
      speed: '9 m',
      cr: '1/4',
      xp: 50,
      initiative: 2,
    });
    expect(m.abilities).toEqual({ str: 8, dex: 15, con: 10, int: 10, wis: 8, cha: 8 });
    expect(m.saves).toEqual({});
    expect(m.skills).toBe('Sigilo +6');
    expect(m.actions.map((a) => a.name)).toEqual(['Cimitarra', 'Arco corto']);
    expect(m.actions[0]).toMatchObject({
      attackType: 'melee',
      bonus: 4,
      damage: '1d6+2',
      damageType: 'cortante',
    });
    expect(m.actions[1]).toMatchObject({
      attackType: 'ranged',
      bonus: 4,
      damage: '1d6+2',
      damageType: 'perforante',
    });
    expect(m.bonusActions.map((a) => a.name)).toEqual(['Huida veloz']);
  });

  it('Aboleth: salvaciones, rasgos, acciones legendarias y su introducción', () => {
    const { monsters } = parse('monster-aboleth.es.txt');
    expect(monsters).toHaveLength(1);
    const m = monsters[0];
    expect(m).toMatchObject({
      name: 'Aboleth',
      type: 'Aberración',
      size: 'Grande',
      alignment: 'legal malvada',
      ac: 17,
      hp: 150,
      hpFormula: '20d10+40',
      cr: '10',
      xp: 5900,
    });
    expect(m.abilities.str).toBe(21);
    expect(m.saves).toEqual({ dex: 3, con: 6, int: 8, wis: 6 });
    expect(m.traits.map((t) => t.name)).toContain(
      'Resistencia legendaria (3/día o 4/día en la guarida)',
    );
    expect(m.legendaryActions.map((a) => a.name)).toEqual(['Drenaje psíquico', 'Latigazo']);
    expect(m.legendaryIntro).toMatch(/^Usos de acciones legendarias: 3 \(4 en la guarida\)/);
    expect(m.actions.find((a) => a.name === 'Tentáculo')).toMatchObject({
      bonus: 9,
      damage: '2d6+5',
      damageType: 'contundente',
    });
  });
});

describe('emparejado ES-EN', () => {
  it('empareja por firma y exige un margen; lo ambiguo queda sin resolver', () => {
    const es = [
      { k: 'a', v: 1 },
      { k: 'b', v: 5 },
      { k: 'c', v: 5 },
    ];
    const en = [
      { k: 'X', v: 1 },
      { k: 'Y', v: 5 },
      { k: 'Z', v: 5 },
    ];
    const score = (a, b) => (a.v === b.v ? 10 : -100);
    const r = matchItems(es, en, score, { keyEs: (x) => x.k, keyEn: (x) => x.k });
    expect(r.pairs.map((p) => `${p.es.k}${p.en.k}`)).toEqual(['aX']);
    expect(r.unresolved.map((u) => u.es).sort()).toEqual(['b', 'c']);
    const withOverride = matchItems(es, en, score, {
      keyEs: (x) => x.k,
      keyEn: (x) => x.k,
      overrides: { b: 'Y', c: 'Z' },
    });
    expect(withOverride.unresolved).toEqual([]);
    expect(withOverride.pairs.filter((p) => p.how === 'override')).toHaveLength(2);
  });
});

describe('datos completos de data/srd (valores tomados del PDF)', () => {
  const spell = (k) => data.spells.find((s) => s.srdKey === k);
  const monster = (k) => data.monsters.find((m) => m.srdKey === k);

  it('pasa la comprobación de completitud y los recuentos son los del PDF', () => {
    expect(checkData(data)).toEqual([]);
    expect(counts(data)).toEqual({ conditions: 15, spells: 339, monsters: 235, animals: 95 });
  });
  it('Bola de fuego (Fireball)', () => {
    expect(spell('fireball')).toMatchObject({
      nameEs: 'Bola de fuego',
      nameEn: 'Fireball',
      level: 3,
      school: 'Evocación',
      range: '45 m',
      resolution: 'save',
      saveAbility: 'dex',
      damage: '8d6',
      damageType: 'fuego',
      concentration: false,
    });
  });
  it('truco con mejora (Descarga de fuego / Fire Bolt)', () => {
    expect(spell('fire-bolt')).toMatchObject({
      nameEs: 'Descarga de fuego',
      level: 0,
      resolution: 'attack',
      damage: '1d10',
    });
    expect(spell('fire-bolt').scaling).toContain('Mejora de truco');
  });
  it('concentración (Acelerar / Haste) y ritual (Boca mágica / Magic Mouth)', () => {
    expect(spell('haste')).toMatchObject({ nameEs: 'Acelerar', concentration: true, level: 3 });
    expect(spell('magic-mouth')).toMatchObject({
      nameEs: 'Boca mágica',
      ritual: true,
      castingTime: '1 minuto',
    });
  });
  it('Bola de fuego de explosión retardada (nivel 7, concentración)', () => {
    expect(spell('delayed-blast-fireball')).toMatchObject({
      level: 7,
      concentration: true,
      nameEs: 'Bola de fuego de explosión retardada',
    });
  });
  it('ogro, goblin y monstruo legendario', () => {
    expect(monster('ogre')).toMatchObject({
      nameEs: 'Ogro',
      cr: '2',
      ac: 11,
      hp: 68,
      hpFormula: '8d10+24',
      xp: 450,
      category: 'monster',
    });
    expect(monster('ogre').abilities.str).toBe(19);
    expect(monster('goblin-warrior')).toMatchObject({
      nameEs: 'Guerrero goblin',
      cr: '1/4',
      ac: 15,
      hp: 10,
    });
    expect(monster('goblin-boss')).toMatchObject({
      nameEs: 'Jefe goblin',
      ac: 17,
      hp: 21,
      cr: '1',
    });
    expect(monster('goblin-boss').reactions.map((r) => r.name)).toEqual(['Redirigir ataque']);
    expect(monster('aboleth').legendaryActions).toHaveLength(2);
    expect(monster('ancient-red-dragon').legendaryActions.length).toBeGreaterThan(0);
  });
  it('PX con separador de miles (valores del PDF)', () => {
    expect(monster('ancient-copper-dragon')).toMatchObject({
      nameEs: 'Dragón de cobre anciano',
      cr: '21',
      xp: 33000,
      xpLair: 41000,
    });
    expect(monster('adult-black-dragon')).toMatchObject({ cr: '14', xp: 11500, xpLair: 13000 });
    expect(monster('adult-red-dragon')).toMatchObject({ cr: '17', xp: 18000, xpLair: 20000 });
    expect(monster('aboleth')).toMatchObject({ xp: 5900, xpLair: 7200 });
  });
  it('acepta espacio, NBSP, espacio fino y punto como separador de miles', () => {
    for (const sep of [' ', '\u00a0', '\u202f', '\u2009']) {
      const txt = readFileSync(resolve(here, 'fixtures', 'monster-aboleth.es.txt'), 'utf8').replace(
        '5900 PX o 7200',
        `5${sep}900 PX o 7${sep}200`,
      );
      const { monsters } = parseMonsters(parseDump(txt), 'es');
      expect(monsters[0]).toMatchObject({ xp: 5900, xpLair: 7200 });
    }
  });
  it('los animales del apéndice llevan category "animal"', () => {
    expect(monster('wolf')).toMatchObject({ nameEs: 'Lobo', category: 'animal' });
  });
  it('estados: Cansancio tiene niveles', () => {
    const c = data.conditions.find((x) => x.srdKey === 'exhaustion');
    expect(c).toMatchObject({ nameEs: 'Cansancio', hasLevels: true });
    expect(data.conditions.filter((x) => x.hasLevels)).toHaveLength(1);
  });
});

describe('textos en inglés (data/srd/*.en.json)', () => {
  const en = (what, k) => data.english[what].find((x) => x.srdKey === k).text;

  it('hay texto para todos los elementos', () => {
    expect(data.english.spells).toHaveLength(339);
    expect(data.english.monsters).toHaveLength(330);
    expect(data.english.conditions).toHaveLength(15);
  });
  it('conjuro: literal, en pies, con la mejora aparte', () => {
    expect(en('spells', 'fireball')).toMatchObject({ time: 'Action', range: '150 feet' });
    expect(en('spells', 'fireball').scaling).toMatch(/^Using a Higher-Level Spell Slot\./);
    expect(en('spells', 'barkskin').components).toBe('V, S, M (a handful of bark)');
  });
  it('tablas: una fila por línea y sin cabecera repetida', () => {
    const lines = en('spells', 'prismatic-spray').description.split('\n');
    expect(lines.filter((l) => l === '1d8 Ray')).toHaveLength(1);
    expect(lines.filter((l) => /^[1-8] \p{Lu}/u.test(l))).toHaveLength(8);
    expect(en('spells', 'teleport').description).toContain('\nViewed once or described 01–43');
  });
  it('rasgos y acciones en el orden del español', () => {
    const names = (k, s) => en('monsters', k)[s].map((f) => f.name);
    expect(names('aboleth', 'legendaryActions')).toEqual(['Psychic Drain', 'Lash']);
    expect(names('flesh-golem', 'traits').slice(0, 2)).toEqual([
      'Lightning Absorption',
      'Aversion to Fire',
    ]);
    expect(names('wereboar', 'actions')).toEqual([
      'Multiattack',
      'Tusk (Boar or Hybrid Form Only)',
      'Gore (Boar or Hybrid Form Only)',
      'Javelin (Humanoid or Hybrid Form Only)',
    ]);
  });
  it('las listas de daño siguen el orden español', () => {
    const m = data.monsters.find((x) => x.immune.length > 1);
    expect(en('monsters', m.srdKey).immune).toHaveLength(m.immune.length);
    expect(en('monsters', 'swarm-of-rats')).toMatchObject({
      type: 'Swarm',
      tags: 'of Tiny Beasts',
    });
  });
  it('la comprobación detecta español colado y cifras cambiadas', () => {
    const broken = structuredClone(data.english);
    broken.spells[0].text.description += ' Daño de fuego 9d9.';
    const errors = checkData({ ...data, english: broken });
    expect(errors.join('\n')).toMatch(/parece español/);
    expect(errors.join('\n')).toMatch(/dados/);
  });
});

describe('fallos corregidos en los datos españoles', () => {
  it('el tipo de daño es la palabra tras "de daño de", y la mejora partida en dos líneas', () => {
    const rend = data.monsters.find((m) => m.srdKey === 'adult-gold-dragon').actions[1];
    expect(rend.extraDamage).toEqual([{ damage: '1d8', damageType: 'fuego' }]);
    expect(data.spells.find((s) => s.srdKey === 'hunters-mark').scaling).toMatch(
      /^Con un espacio de conjuro de nivel superior\./,
    );
  });
  it('la comprobación rechaza un tipo de daño fuera de la lista', () => {
    const broken = structuredClone(data);
    broken.monsters.find((m) => m.srdKey === 'adult-gold-dragon').actions[1].damageType = 'de';
    expect(checkData(broken).join('\n')).toMatch(/tipo de daño "de"/);
  });
});

describe('distancias en pies (§9.4)', () => {
  it('coinciden con las del SRD en inglés en los 339 conjuros, 330 monstruos y 15 estados', () => {
    expect([data.spells.length, data.monsters.length, data.conditions.length]).toEqual([
      339, 330, 15,
    ]);
    expect(checkDistances(data, data.english)).toEqual([]);
  });
});
