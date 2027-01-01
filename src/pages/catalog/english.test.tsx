import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatusContext } from '../../auth/status';
import { CATALOG_PHRASES } from '../../content/phrases/catalog';
import { routes } from '../../routes';
import { useSettingsStore } from '../../store/settings';
import { mutationMocks, queryArgs, queryResults, resetConvexMock } from '../../test/convexMock';

/**
 * §9.3: con "Inglés" las pantallas del juego (catálogo, bestiario, encuentros) salen
 * enteras en inglés; las de la app siguen en español salvo los datos del juego.
 */
vi.mock('convex/react', async () => {
  const m = await import('../../test/convexMock');
  return { useQuery: m.useQueryMock, useMutation: m.useMutationMock };
});
vi.mock('../../convex', () => ({ hasBackend: true }));
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }));

async function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AuthStatusContext.Provider value={{ isLoading: false, isAuthenticated: true }}>
      <RouterProvider router={router} />
    </AuthStatusContext.Provider>,
  );
  await screen.findByRole('main');
  return router;
}

const word = (list: string, flags: string) =>
  new RegExp(`(?<![\\p{L}])(${list})(?![\\p{L}])`, flags);
const SPANISH = word(
  'concentración|trucos?|nivel|escuela|alcance|componentes|duración|tiempo de lanzamiento|daño|salvación|salvaciones|salv|sabiduría|destreza|fuerza|constitución|inteligencia|carisma|velocidad|iniciativa|rasgos?|acción|acciones|reacción|reacciones|sentidos|idiomas|equipo|resistencias|vulnerabilidades|inmunidades|habilidades|características|humanoide|feérico|pequeño|mediano|tamaño|alineamiento|evocación|fuego|ronda|elfo|enano|instantáneo|toque|clase|inicio|catálogo|bestiario|ver|editar|duplicar|borrar|borrando|cancelar|añadir|quitar|mostrar|guardar|guardando|cambiar|cerrar|oculto|cargando|volver|sin|conjuros?|monstruos?|estados?|combatientes?|combate|encuentros?|nombre|descripción|introducción|propi[oa]s?|buscar|cantidad',
  'iu',
);
const SPANISH_ACRONYM = word('PV|CA|VD|CD|PX|FUE|DES|SAB|CAR', 'u');

/** Las frases fijas en español que en inglés son otras: ninguna puede asomar. */
const ES_ONLY = Object.entries(CATALOG_PHRASES.es)
  .filter(
    ([k, v]) =>
      typeof v === 'string' && v !== CATALOG_PHRASES.en[k as keyof typeof CATALOG_PHRASES.en],
  )
  .map(([, v]) => v as string);

/**
 * Todo el texto visible, etiquetas, ayudas y valores de los campos. `allowed`: lo
 * escrito a mano y el segundo nombre, las únicas excepciones.
 */
function sweep(...allowed: string[]) {
  const attrs = [...document.body.querySelectorAll('[aria-label], [placeholder]')].map(
    (e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('placeholder') ?? ''}`,
  );
  const leaves = [...document.body.querySelectorAll('*')].flatMap((e) =>
    [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? ''),
  );
  const values = [...document.body.querySelectorAll('input, textarea')].map(
    (e) => (e as HTMLInputElement).value,
  );
  const parts = [...leaves, ...attrs, ...values].map((part) =>
    allowed.reduce((out, a) => out.split(a).join(''), part),
  );
  for (const part of parts) expect(ES_ONLY).not.toContain(part.trim());
  const text = parts.join(' | ');
  // Red de seguridad: en inglés no hay tildes, eñes ni signos de apertura.
  expect(text).not.toMatch(/[áéíóúñ¿¡«»]/i);
  expect(text).not.toMatch(SPANISH);
  expect(text).not.toMatch(SPANISH_ACRONYM);
}

/** Principal y subtítulo de un `DualName`. */
function dual(primary: string, secondary: string) {
  const small = screen.getAllByText(secondary, { selector: 'small' })[0]!;
  expect(small.parentElement!.firstElementChild).toHaveTextContent(primary);
}

const token = { kind: 'pool', key: 'goblin', color: 'rojo' };

const spell = {
  id: 's1',
  source: 'srd',
  mine: false,
  nameEs: 'Bola de fuego',
  nameEn: 'Fireball',
  level: 3,
  school: 'Evocación',
  time: 'Acción',
  range: '45 m',
  components: 'V, S, M (una bolita de guano)',
  duration: 'Instantáneo',
  concentration: true,
  ritual: false,
  classes: ['Mago'],
  resolution: 'save',
  saveAbility: 'dex',
  damage: '8d6',
  damageType: 'fuego',
  scaling: null,
  description: 'Una explosión de fuego.',
};
const spellText = {
  time: 'Action',
  range: '150 feet',
  components: 'V, S, M (a ball of bat guano)',
  duration: 'Instantaneous',
  description: 'A bright streak flashes.',
  scaling: null,
};

const monster = {
  id: 'm1',
  source: 'srd',
  mine: false,
  basedOnSrd: false,
  nameEs: 'Guerrero goblin',
  nameEn: 'Goblin Warrior',
  renamed: false,
  category: 'monster',
  size: 'Pequeño',
  type: 'Feérico',
  tags: 'trasgo',
  alignment: 'caótico neutral',
  ac: 15,
  acNote: null,
  initiative: 2,
  hp: 10,
  hpFormula: '3d6',
  speed: '9 m',
  abilities: { str: 8, dex: 15, con: 10, int: 10, wis: 8, cha: 8 },
  saves: { dex: 4 },
  skills: 'Sigilo +6',
  resist: ['fuego'],
  vuln: ['frío'],
  immune: ['veneno'],
  condImmune: ['Cegado'],
  gear: 'cimitarra',
  senses: 'visión en la oscuridad 18 m',
  languages: 'común',
  cr: '1/4',
  xp: 50,
  xpLair: 75,
  traits: [{ name: 'Huida ágil', description: 'Huye.' }],
  actions: [{ name: 'Cimitarra', description: 'Corta.' }],
  bonusActions: [{ name: 'Escabullirse', description: 'Se va.' }],
  reactions: [{ name: 'Esquiva', description: 'Esquiva.' }],
  legendaryActions: [{ name: 'Golpe', description: 'Golpea.' }],
  legendaryIntro: 'Usos legendarios.',
  token,
};
const f = (name: string) => [{ name, text: `${name} text.` }];
const monsterText = {
  type: 'Fey',
  size: 'Small',
  alignment: 'Chaotic Neutral',
  tags: 'Goblinoid',
  acNote: null,
  speed: '30 ft.',
  skills: 'Stealth +6',
  gear: 'Scimitar',
  senses: 'Darkvision 60 ft.',
  languages: 'Common',
  resist: ['Fire'],
  vuln: ['Cold'],
  immune: ['Poison'],
  condImmune: ['Blinded'],
  legendaryIntro: 'Legendary uses.',
  traits: f('Nimble Escape'),
  actions: f('Scimitar'),
  bonusActions: f('Disengage'),
  reactions: f('Parry'),
  legendaryActions: f('Strike'),
};

const condition = {
  id: 'k1',
  srdKey: 'exhaustion',
  nameEs: 'Agotamiento',
  nameEn: 'Exhaustion',
  description: 'Texto en español.',
  hasLevels: true,
};

const combatant = (over: Record<string, unknown> = {}) => ({
  _id: 'c1',
  kind: 'monster',
  name: 'Guerrero goblin A',
  nameEn: 'Goblin Warrior A',
  hp: 10,
  ac: 15,
  acRevealed: false,
  hidden: false,
  monsterId: 'm1',
  hpFormula: '3d6',
  token,
  ...over,
});
const encounter = (over: Record<string, unknown> = {}) => ({
  encounter: { _id: 'e1', name: 'Emboscada', status: 'prepared', round: 0, ...over },
  campaign: { _id: 'k1', name: 'La Mina' },
  openSession: { _id: 's1' },
  max: 25,
  combatants: [combatant()],
});
const listItem = {
  id: 'm1',
  source: 'own',
  name: 'Guerrero goblin',
  nameEn: 'Goblin Warrior',
  renamed: false,
  type: 'Feérico',
  size: 'Pequeño',
  cr: '1/4',
  ac: 15,
  hp: 10,
  basedOnSrd: true,
  inBestiary: false,
  copies: 0,
  token,
};
const character = {
  _id: 'p1',
  name: 'Thorek',
  species: 'Enano',
  classes: [{ name: 'Guerrero', level: 3 }],
  level: 3,
  status: 'complete',
  ownerName: 'Ana',
  isMine: false,
  token,
};

beforeEach(() => {
  resetConvexMock();
  useSettingsStore.setState({ terms: 'en' });
  queryResults.set('profiles:me', { userId: 'u1', displayName: 'Ana', email: 'a@b.c' });
  queryResults.set('catalog:listSpells', {
    total: 1,
    items: [{ ...spell, ritual: true, level: 0 }],
  });
  queryResults.set('catalog:listMonsters', {
    total: 1,
    types: ['Feérico'],
    items: [{ ...listItem, source: 'srd', nameEs: 'Guerrero goblin', category: 'monster' }],
  });
  queryResults.set('catalog:listConditions', [condition]);
  queryResults.set('catalog:getSpell', spell);
  queryResults.set('catalog:spellTextEn', spellText);
  queryResults.set('catalog:getMonster', monster);
  queryResults.set('catalog:monsterTextEn', monsterText);
  queryResults.set('catalog:getCondition', condition);
  queryResults.set('catalog:conditionTextEn', { description: 'While exhausted.' });
  queryResults.set('bestiary:list', {
    total: 1,
    max: 200,
    types: ['Feérico'],
    items: [listItem],
  });
  queryResults.set('bestiary:srdList', { total: 1, types: ['Feérico'], items: [listItem] });
  queryResults.set('bestiary:picker', { total: 1, srdTotal: 330, items: [listItem] });
  queryResults.set('encounters:get', encounter());
  queryResults.set('characters:listMine', [character]);
  queryResults.set('campaigns:listMine', []);
  // Sin descanso abierto ni resultado pendiente.
  queryResults.set('rests:current', { role: 'player', open: null, last: null });
});
afterEach(() => useSettingsStore.setState({ terms: 'es' }));

describe('catálogo en inglés', () => {
  it('lista de conjuros: subtítulo y filtros enteros en inglés', async () => {
    await renderAt('/catalogo');
    expect(screen.getByText('Cantrip · Evocation · Concentration · Ritual')).toBeInTheDocument();
    expect(screen.getByLabelText('Level')).toBeInTheDocument();
    expect(screen.getByLabelText('School')).toBeInTheDocument();
    dual('Fireball', 'Bola de fuego');
    sweep('Bola de fuego');
  });

  it('lista de monstruos: tipo, tamaño y VD', async () => {
    await renderAt('/catalogo?pestana=monstruos');
    expect(screen.getByText('Small Fey · CR 1/4')).toBeInTheDocument();
    expect(screen.getByLabelText('CR from')).toBeInTheDocument();
    dual('Goblin Warrior', 'Guerrero goblin');
    sweep('Guerrero goblin');
  });

  it('lista de estados: el otro nombre va en su propia línea', async () => {
    await renderAt('/catalogo?pestana=estados');
    expect(screen.getByText('Agotamiento')).toBeInTheDocument();
    expect(screen.getByText('Has levels')).toBeInTheDocument();
  });

  it('detalle de conjuro con el texto oficial', async () => {
    await renderAt('/catalogo/conjuros/srd/s1');
    expect(queryArgs.get('catalog:spellTextEn')).toEqual({ id: 's1' });
    expect(screen.getByRole('heading', { level: 1, name: 'Fireball' })).toBeInTheDocument();
    for (const text of ['150 feet', 'A bright streak flashes.', 'Dexterity Saving Throw'])
      expect(screen.getByText(text)).toBeInTheDocument();
    sweep('Bola de fuego');
  });

  it('detalle de monstruo con el texto oficial', async () => {
    await renderAt('/catalogo/monstruos/m1');
    expect(queryArgs.get('catalog:monsterTextEn')).toEqual({ id: 'm1' });
    expect(screen.getByText('Small Fey (Goblinoid), Chaotic Neutral')).toBeInTheDocument();
    expect(screen.getByText('Nimble Escape text.')).toBeInTheDocument();
    expect(screen.getByText('50 XP (75 in lair)')).toBeInTheDocument();
    sweep('Guerrero goblin');
  });

  it('detalle de estado', async () => {
    await renderAt('/catalogo/estados/k1');
    expect(queryArgs.get('catalog:conditionTextEn')).toEqual({ srdKey: 'exhaustion' });
    expect(screen.getByText('While exhausted.')).toBeInTheDocument();
  });

  it.each([
    ['/catalogo/conjuros/srd/s1', 'catalog:spellTextEn'],
    ['/catalogo/monstruos/m1', 'catalog:monsterTextEn'],
    ['/catalogo/estados/k1', 'catalog:conditionTextEn'],
  ])('%s: mientras carga el inglés no asoma el español', async (path, query) => {
    queryResults.delete(query);
    await renderAt(path);
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('sin texto en inglés (null) se muestra lo guardado', async () => {
    queryResults.set('catalog:spellTextEn', null);
    await renderAt('/catalogo/conjuros/srd/s1');
    expect(screen.getByText('Una explosión de fuego.')).toBeInTheDocument();
    expect(screen.getByText('Instantaneous')).toBeInTheDocument();
  });

  it('formulario de conjuro: etiquetas y errores en inglés; se guarda en español', async () => {
    const user = userEvent.setup();
    await renderAt('/catalogo/conjuros/nuevo');
    sweep(); // los valores iniciales también salen en inglés
    await user.type(screen.getByLabelText('Name'), 'Lanza');
    await user.type(screen.getByLabelText('Range'), '9 m');
    await user.type(screen.getByLabelText('Damage Dice'), '2d');
    await user.click(screen.getByRole('button', { name: 'Save spell' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Damage Dice must look like 2d6');
    await user.type(screen.getByLabelText('Damage Dice'), '6');
    await user.selectOptions(screen.getByLabelText('Damage Type'), 'fire');
    expect(screen.getByLabelText('Casting Time')).toHaveValue('Action');
    expect(screen.getByLabelText('Duration')).toHaveValue('Instantaneous');
    await user.clear(screen.getByLabelText('Duration'));
    await user.type(screen.getByLabelText('Duration'), 'Concentration, up to 10 minutes');
    await user.click(screen.getByRole('button', { name: 'Save spell' }));
    expect(mutationMocks.get('spells:createCustom')).toHaveBeenCalledWith(
      expect.objectContaining({
        school: 'Evocación',
        time: 'Acción',
        duration: 'Concentración, hasta 10 minutos',
        damageType: 'fuego',
      }),
    );
  });
});

describe('bestiario y encuentros en inglés', () => {
  it('bestiario y panel del SRD', async () => {
    await renderAt('/bestiario');
    await userEvent.click(screen.getByRole('button', { name: 'Add from SRD' }));
    expect(screen.getByText('Fey · Small')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'CR 17 or higher' })).toBeInTheDocument();
    dual('Goblin Warrior', 'Guerrero goblin');
    sweep('Guerrero goblin');
  });

  it('borrar: los diálogos van enteros en inglés', async () => {
    await renderAt('/bestiario');
    await userEvent.click(screen.getByRole('button', { name: 'Delete Goblin Warrior' }));
    expect(screen.getByRole('dialog', { name: 'Delete “Goblin Warrior”' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete monster' })).toBeInTheDocument();
    sweep('Guerrero goblin');
  });

  it('editor de monstruo nuevo: etiquetas, ayudas y errores enteros en inglés', async () => {
    const user = userEvent.setup();
    await renderAt('/bestiario/nuevo');
    for (const label of ['Size', 'Type', 'Alignment', 'Speed', 'Wisdom Saving Throw', 'Senses'])
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Action' }));
    expect(screen.getByRole('group', { name: 'Actions 1' })).toBeInTheDocument();
    sweep('9 m'); // el valor inicial de velocidad es el guardado
    await user.clear(screen.getByLabelText('Armor Class (AC)'));
    await user.click(screen.getByRole('button', { name: 'Create monster' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/^AC: enter a whole number\.$/);
  });

  it('encuentro: principal en inglés, debajo se edita el nombre guardado', async () => {
    await renderAt('/campanas/k1/encuentros/e1');
    expect(screen.getByRole('group', { name: 'Goblin Warrior' })).toBeInTheDocument();
    expect(screen.getByText('Goblin Warrior A')).toBeInTheDocument();
    expect(screen.getByText('Saved name (Spanish)')).toBeInTheDocument();
    expect(screen.getByLabelText('Name of Guerrero goblin A')).toHaveValue('Guerrero goblin A');
    for (const name of [
      'Roll HP: Goblin Warrior A',
      'Roll HP for all: Goblin Warrior',
      'AC revealed: Goblin Warrior A',
    ])
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.getByText('Reveal AC')).toBeInTheDocument();
    sweep('Guerrero goblin A', 'Guerrero goblin', 'Emboscada'); // nombres escritos o segundos
  });

  it('encuentro en español: el campo manda y el inglés va debajo', async () => {
    useSettingsStore.setState({ terms: 'es' });
    await renderAt('/campanas/k1/encuentros/e1');
    expect(screen.getByRole('group', { name: 'Guerrero goblin' })).toBeInTheDocument();
    dual('Guerrero goblin', 'Goblin Warrior');
    expect(screen.getByText('Goblin Warrior A')).toBeInTheDocument();
    expect(screen.queryByText('Saved name (Spanish)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tirar PV de Guerrero goblin A' })).toBeVisible();
    expect(screen.getByText('Revelar CA')).toBeInTheDocument();
  });

  it('un combatiente renombrado (sin nameEn) solo tiene su campo', async () => {
    queryResults.set('encounters:get', {
      ...encounter(),
      combatants: [combatant({ name: 'El jefe', nameEn: null })],
    });
    await renderAt('/campanas/k1/encuentros/e1');
    expect(screen.queryByText('Goblin Warrior A')).not.toBeInTheDocument();
    expect(screen.queryByText('Saved name (Spanish)')).not.toBeInTheDocument();
  });

  it.each([
    [{ status: 'active', round: 0 }, 'The fight is in the Initiative phase.'],
    [{ status: 'active', round: 3 }, 'The fight is in Round 3.'],
    [
      { status: 'finished', round: 2 },
      'The fight ended in Round 2. Characters keep the HP they finished with.',
    ],
  ])('encuentro %j', async (over, text) => {
    queryResults.set('encounters:get', encounter(over));
    await renderAt('/campanas/k1/encuentros/e1');
    expect(screen.getByText(text)).toBeInTheDocument();
    sweep('Emboscada');
  });

  it.each([
    ['/campanas/k1/encuentros/e1', 'encounters:get'],
    ['/catalogo', 'catalog:listSpells'],
    ['/catalogo/conjuros/srd/s1', 'catalog:getSpell'],
    ['/bestiario', 'bestiary:list'],
    ['/bestiario/m1/editar', 'bestiary:get'],
  ])('%s cargando y vacío', async (path, query) => {
    queryResults.delete(query);
    await renderAt(path);
    sweep();
  });

  it.each([
    ['/campanas/k1/encuentros/e1', 'encounters:get'],
    ['/catalogo/conjuros/srd/s1', 'catalog:getSpell'],
    ['/catalogo/monstruos/m1', 'catalog:getMonster'],
    ['/catalogo/estados/k1', 'catalog:getCondition'],
    ['/bestiario/m1/editar', 'bestiary:get'],
  ])('%s no encontrado', async (path, query) => {
    queryResults.set(query, null);
    await renderAt(path);
    sweep();
  });

  it('un fallo sin mensaje al guardar sale en inglés', async () => {
    mutationMocks.set(
      'monsters:create',
      vi.fn(async () => {
        throw new Error('');
      }),
    );
    await renderAt('/bestiario/nuevo');
    await userEvent.type(screen.getByLabelText('Name'), 'Bicho');
    await userEvent.click(screen.getByRole('button', { name: 'Create monster' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    sweep();
  });

  it('borrar un encuentro: diálogo entero en inglés', async () => {
    await renderAt('/campanas/k1/encuentros/e1');
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    sweep('Guerrero goblin A', 'Guerrero goblin', 'Emboscada');
  });

  it('elegir token en el editor', async () => {
    await renderAt('/bestiario/nuevo');
    await userEvent.click(screen.getByRole('button', { name: 'Change token' }));
    sweep();
  });
});

describe('tipo y tamaño escritos en inglés se guardan en español', () => {
  const draft = async (type: string) => {
    const user = userEvent.setup();
    await renderAt('/bestiario/nuevo');
    await user.type(screen.getByLabelText('Name'), 'Bicho');
    await user.type(screen.getByLabelText('Type'), type);
    await user.selectOptions(screen.getByLabelText('Size'), 'Small');
    await user.click(screen.getByRole('button', { name: 'Create monster' }));
    return mutationMocks.get('monsters:create');
  };

  it.each([
    ['Beast', 'Bestia'],
    ['undead', 'Muerto viviente'],
    ['Cosa rara', 'Cosa rara'],
  ])('%s -> %s', async (typed, stored) => {
    expect(await draft(typed)).toHaveBeenCalledWith(
      expect.objectContaining({ type: stored, size: 'Pequeño' }),
    );
  });

  it('al editar se ve en inglés y se vuelve a guardar en español', async () => {
    queryResults.set('bestiary:get', { ...monster, name: 'Bicho', mine: true });
    await renderAt('/bestiario/m1/editar');
    expect(screen.getByLabelText('Type')).toHaveValue('Fey');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(mutationMocks.get('monsters:update')).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'Feérico' }),
    );
  });
});

describe('pantallas de la app: en español salvo los datos del juego', () => {
  it.each(['master', 'player'])('campaña como %s', async (role) => {
    queryResults.set('campaigns:get', {
      _id: 'k1',
      name: 'La Mina',
      role,
      showMonsterAc: false,
      imageUrl: null,
      inviteCode: 'ABCD2345',
      maxPlayers: 6,
      members: [],
      openSession: null,
      characters: [character],
    });
    queryResults.set('bestiary:count', { total: 1, max: 200 });
    queryResults.set('encounters:listForCampaign', [
      { _id: 'e1', name: 'Emboscada', status: 'active', monsterCount: 1, hiddenCount: 0 },
    ]);
    await renderAt('/campanas/k1');
    expect(screen.getAllByText(/Dwarf · Fighter · Level 3 · by Ana/).length).toBe(1);
    if (role === 'master') {
      expect(screen.getByRole('switch', { name: /Show monster AC/ })).toBeInTheDocument();
      expect(
        screen.getByText('By default, monster AC is hidden from players.'),
      ).toBeInTheDocument();
      for (const text of ['Ajustes de la campaña', 'Nombre', '1 monstruo · 0 ocultos'])
        expect(screen.getAllByText(text).length).toBeGreaterThan(0);
      expect(screen.getByRole('link', { name: 'Ir al combate: Emboscada' })).toBeInTheDocument();
    }
  });

  it('lobby del jugador', async () => {
    queryResults.set('sessions:get', {
      _id: 's1',
      campaignId: 'k1',
      campaignName: 'La Mina',
      role: 'player',
      status: 'open',
      code: null,
      masterName: 'Marta',
      masterLastSeen: null,
      viewerInSession: true,
      players: [],
    });
    await renderAt('/sesion/s1');
    expect(await screen.findByText('Esperando al Master…')).toBeInTheDocument();
  });

  it('inicio', async () => {
    await renderAt('/');
    expect(screen.getByText('Dwarf · Fighter · Level 3')).toBeInTheDocument();
  });

  it('unirse', async () => {
    queryResults.set('sessions:previewByCode', {
      sessionId: 's1',
      campaignName: 'La Mina',
      role: 'player',
      full: false,
      linkedCharacterIds: [],
      takenCharacterIds: [],
      myCharacterId: null,
    });
    await renderAt('/unirse?codigo=ABC234');
    const list = screen.getByRole('button', { name: /Thorek/ });
    expect(within(list).getByText('Dwarf · Fighter · Level 3')).toBeInTheDocument();
  });
});
