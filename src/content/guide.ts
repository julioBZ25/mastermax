import type { TermsLang } from '../store/settings';

/**
 * Textos del modo guía (ESPECIFICACION §9.5). Redacción propia, según las reglas del SRD 5.2.1.
 * Cortos y sin dar por sabido ningún otro término.
 */
export const GLOSSARY_KEYS = [
  'turn',
  'action',
  'bonusAction',
  'reaction',
  'opportunityAttack',
  'movement',
  'initiative',
  'ac',
  'hp',
  'tempHp',
  'attackBonus',
  'damageDice',
  'critical',
  'advantage',
  'modifier',
  'proficiency',
  'expertise',
  'skillCheck',
  'savingThrow',
  'dc',
  'cantrip',
  'spellSlot',
  'concentration',
  'deathSave',
] as const;
export type GlossaryKey = (typeof GLOSSARY_KEYS)[number];

type Entry = { term: string; text: string; example?: string };
type Option = { name: string; text: string };

type Guide = {
  glossary: Record<GlossaryKey, Entry>;
  /** Acciones que cualquiera puede hacer, de la más usada a la menos. */
  actions: Option[];
};

const es: Guide = {
  glossary: {
    turn: {
      term: 'Turno y ronda',
      text: 'En tu turno te mueves y haces una acción, en el orden que quieras. Cuando todos han tenido su turno, termina la ronda y empieza otra. Una ronda son unos 6 segundos en la historia.',
    },
    action: {
      term: 'Acción',
      text: 'Lo principal que haces en tu turno. Tienes una: atacar, lanzar un conjuro, ayudar a alguien…',
    },
    bonusAction: {
      term: 'Acción adicional',
      text: 'Algo rápido, además de tu acción. Solo la tienes si un rasgo, un conjuro o un arma te la da. Como mucho, una por turno.',
      example: 'El conjuro Palabra de curación se lanza con una acción adicional.',
    },
    reaction: {
      term: 'Reacción',
      text: 'Una respuesta instantánea a algo que ocurre, incluso en el turno de otro. Tienes una, y vuelve al empezar tu turno.',
      example: 'Un ataque de oportunidad o el conjuro Escudo.',
    },
    opportunityAttack: {
      term: 'Ataque de oportunidad',
      text: 'Si un enemigo que ves sale de tu alcance por su cuenta, puedes usar tu reacción para hacerle un ataque cuerpo a cuerpo. A ti te puede pasar lo mismo al alejarte.',
      example: 'Con la acción Destrabarse te alejas sin provocarlo.',
    },
    movement: {
      term: 'Movimiento',
      text: 'Lo que puedes recorrer en tu turno: tu velocidad. Puedes repartirlo antes y después de tu acción.',
      example: 'Con 30 pies de velocidad avanzas 6 casillas de 5 pies.',
    },
    initiative: {
      term: 'Iniciativa',
      text: 'Decide el orden de los turnos. Al empezar el combate cada uno tira un d20 y suma su iniciativa: el resultado más alto va primero.',
    },
    ac: {
      term: 'CA (clase de armadura)',
      text: 'Lo difícil que es acertarte. Un ataque te da si su resultado iguala o supera tu CA.',
      example: 'Con CA 15, un 15 te da y un 14 no.',
    },
    hp: {
      term: 'PV (puntos de vida)',
      text: 'Tu aguante. El daño los baja y la curación los sube, sin pasar de tu máximo. A 0 caes inconsciente.',
    },
    tempHp: {
      term: 'PV temporales',
      text: 'Un escudo de vida extra: el daño los gasta primero. No se suman entre sí: si recibes otros, te quedas con la cantidad mayor.',
    },
    attackBonus: {
      term: 'Bono de ataque',
      text: 'Lo que sumas al d20 cuando atacas. Suele ser el modificador de Fuerza o Destreza más tu bono por competencia.',
      example: 'Sacas 12 con bono +5: tu ataque es 17.',
    },
    damageDice: {
      term: 'Dados de daño',
      text: 'Lo que tiras cuando aciertas. El primer número es cuántos dados, el segundo es de cuántas caras, y al final se suma lo que indique.',
      example: '1d8+3: tiras un dado de 8 caras y sumas 3.',
    },
    critical: {
      term: 'Crítico y pifia',
      text: 'Al atacar, un 20 en el dado siempre acierta y tiras el doble de dados de daño. Un 1 siempre falla. Solo cuenta el número del dado, sin sumar nada.',
    },
    advantage: {
      term: 'Ventaja y desventaja',
      text: 'Con ventaja tiras dos d20 y te quedas con el mayor. Con desventaja, con el menor. Si tienes las dos cosas, se anulan y tiras uno.',
    },
    modifier: {
      term: 'Características y modificador',
      text: 'Las seis características dicen en qué destacas: Fuerza, Destreza, Constitución, Inteligencia, Sabiduría y Carisma. De cada una sale un modificador, que es lo que sumas a las tiradas.',
      example: 'Con 10 u 11 sumas 0. Con 16 sumas +3.',
    },
    proficiency: {
      term: 'Competencia',
      text: 'Lo que tu personaje sabe hacer bien. Al tirar algo en lo que eres competente, sumas tu bono por competencia, que crece con el nivel.',
      example: 'De nivel 1 a 4 el bono es +2.',
    },
    expertise: {
      term: 'Pericia',
      text: 'Un grado más que la competencia: sumas el doble de tu bono por competencia. Solo la dan algunos rasgos, como los del pícaro o el bardo.',
      example: 'Con bono +2, una habilidad con Pericia suma +4.',
    },
    skillCheck: {
      term: 'Prueba de habilidad',
      text: 'Se tira al intentar algo que puede salir mal: trepar, convencer, buscar huellas. Tiras un d20, sumas la habilidad y el Master te dice si lo logras.',
    },
    savingThrow: {
      term: 'Salvación',
      text: 'Una tirada para resistir algo que te hacen: un conjuro, un veneno, una trampa. Tiras un d20 y sumas la característica que te pidan.',
    },
    dc: {
      term: 'CD (clase de dificultad)',
      text: 'El número que hay que alcanzar en una prueba o una salvación. La CD de tus conjuros es la que deben igualar tus enemigos para resistirlos.',
    },
    cantrip: {
      term: 'Truco',
      text: 'Un conjuro sencillo que lanzas las veces que quieras, sin gastar espacios.',
    },
    spellSlot: {
      term: 'Espacios de conjuro',
      text: 'La energía de tus conjuros. Lanzar uno gasta un espacio de su nivel o de uno mayor. En un turno solo puedes gastar uno. Casi todas las clases los recuperan con un descanso largo.',
    },
    concentration: {
      term: 'Concentración',
      text: 'Algunos conjuros duran mientras te concentras en ellos, y solo puedes con uno a la vez. Si recibes daño, haces una salvación de Constitución para no perderlo.',
    },
    deathSave: {
      term: 'Salvación contra muerte',
      text: 'Con 0 PV, al empezar tu turno tiras un d20 sin sumar nada. Con 10 o más es un éxito; con menos, un fallo. Con tres éxitos te estabilizas; con tres fallos, mueres. Si te curan, despiertas.',
    },
  },
  actions: [
    { name: 'Atacar', text: 'Golpea o dispara. Toca un arma en Acciones.' },
    {
      name: 'Lanzar un conjuro',
      text: 'Elígelo en Hechizos. Mira su tiempo: puede no ser una acción.',
    },
    {
      name: 'Esquivar',
      text: 'Hasta tu próximo turno, quien te ataque y puedas ver tira con desventaja.',
    },
    { name: 'Destrabarse', text: 'Te mueves sin provocar ataques de oportunidad este turno.' },
    { name: 'Correr', text: 'Te mueves otra vez tu velocidad.' },
    {
      name: 'Ayudar',
      text: 'Das ventaja a la próxima tirada de alguien, o le prestas primeros auxilios.',
    },
    { name: 'Esconderse', text: 'Haces una prueba de Sigilo para que no te vean.' },
    {
      name: 'Preparar una acción',
      text: 'Dices qué harás y cuándo. Al ocurrir, lo haces con tu reacción.',
    },
    { name: 'Utilizar un objeto', text: 'Usas algo que pide atención, como un mecanismo.' },
    { name: 'Otra cosa', text: 'Buscar, recordar, convencer… Cuéntaselo al Master.' },
  ],
};

const en: Guide = {
  glossary: {
    turn: {
      term: 'Turn and round',
      text: 'On your turn you move and take one action, in any order. When everyone has had a turn, the round ends and a new one begins. A round is about 6 seconds in the story.',
    },
    action: {
      term: 'Action',
      text: 'The main thing you do on your turn. You get one: attack, cast a spell, help someone…',
    },
    bonusAction: {
      term: 'Bonus Action',
      text: 'Something quick on top of your action. You only have one if a feature, spell, or weapon gives it to you. At most one per turn.',
      example: 'The Healing Word spell is cast with a Bonus Action.',
    },
    reaction: {
      term: 'Reaction',
      text: 'An instant response to something that happens, even on someone else’s turn. You have one, and it comes back at the start of your turn.',
      example: 'An Opportunity Attack or the Shield spell.',
    },
    opportunityAttack: {
      term: 'Opportunity Attack',
      text: 'If an enemy you can see leaves your reach on its own, you can use your Reaction to make one melee attack against it. The same can happen to you when you walk away.',
      example: 'The Disengage action lets you leave without provoking one.',
    },
    movement: {
      term: 'Movement',
      text: 'How far you can go on your turn: your Speed. You can split it before and after your action.',
      example: 'With a Speed of 30 feet you move 6 squares of 5 feet.',
    },
    initiative: {
      term: 'Initiative',
      text: 'It sets the order of turns. When combat starts, everyone rolls a d20 and adds their Initiative: the highest result goes first.',
    },
    ac: {
      term: 'AC (Armor Class)',
      text: 'How hard you are to hit. An attack hits you if its total equals or beats your AC.',
      example: 'With AC 15, a 15 hits you and a 14 misses.',
    },
    hp: {
      term: 'HP (Hit Points)',
      text: 'Your staying power. Damage lowers them and healing raises them, up to your maximum. At 0 you fall Unconscious.',
    },
    tempHp: {
      term: 'Temporary HP',
      text: 'A buffer of extra health: damage uses it up first. It doesn’t add together: if you get more, you keep the higher amount.',
    },
    attackBonus: {
      term: 'Attack bonus',
      text: 'What you add to the d20 when you attack. Usually your Strength or Dexterity modifier plus your Proficiency Bonus.',
      example: 'You roll 12 with a +5 bonus: your attack is 17.',
    },
    damageDice: {
      term: 'Damage dice',
      text: 'What you roll when you hit. The first number is how many dice, the second is how many sides they have, and then you add the rest.',
      example: '1d8+3: roll one 8-sided die and add 3.',
    },
    critical: {
      term: 'Critical Hit and natural 1',
      text: 'When you attack, a 20 on the die always hits, and you roll twice the damage dice. A 1 always misses. Only the number on the die counts, before adding anything.',
    },
    advantage: {
      term: 'Advantage and Disadvantage',
      text: 'With Advantage you roll two d20s and keep the higher. With Disadvantage, the lower. If you have both, they cancel out and you roll one.',
    },
    modifier: {
      term: 'Abilities and modifier',
      text: 'The six abilities say what you are good at: Strength, Dexterity, Constitution, Intelligence, Wisdom, and Charisma. Each one gives a modifier, which is what you add to rolls.',
      example: 'With 10 or 11 you add 0. With 16 you add +3.',
    },
    proficiency: {
      term: 'Proficiency',
      text: 'What your character does well. When you roll for something you are proficient in, you add your Proficiency Bonus, which grows with your level.',
      example: 'From level 1 to 4 the bonus is +2.',
    },
    expertise: {
      term: 'Expertise',
      text: 'One step above proficiency: you add twice your Proficiency Bonus. Only some features give it, such as those of the Rogue or the Bard.',
      example: 'With a +2 bonus, a skill with Expertise adds +4.',
    },
    skillCheck: {
      term: 'Skill check',
      text: 'You roll it when you try something that could go wrong: climbing, persuading, finding tracks. Roll a d20, add the skill, and the Master tells you if you succeed.',
    },
    savingThrow: {
      term: 'Saving Throw',
      text: 'A roll to resist something done to you: a spell, a poison, a trap. Roll a d20 and add the ability you are asked for.',
    },
    dc: {
      term: 'DC (Difficulty Class)',
      text: 'The number to reach on a check or a Saving Throw. Your spell DC is what your enemies must equal to resist your spells.',
    },
    cantrip: {
      term: 'Cantrip',
      text: 'A simple spell you can cast as often as you like, without using spell slots.',
    },
    spellSlot: {
      term: 'Spell slots',
      text: 'The fuel for your spells. Casting one uses a slot of its level or higher. You can use only one per turn. Most classes get them back with a Long Rest.',
    },
    concentration: {
      term: 'Concentration',
      text: 'Some spells last while you concentrate on them, and you can only hold one at a time. If you take damage, you make a Constitution Saving Throw to keep it.',
    },
    deathSave: {
      term: 'Death Saving Throw',
      text: 'At 0 HP, at the start of your turn you roll a d20 and add nothing. 10 or higher is a success; lower is a failure. Three successes and you are Stable; three failures and you die. If someone heals you, you wake up.',
    },
  },
  actions: [
    { name: 'Attack', text: 'Strike or shoot. Tap a weapon in Actions.' },
    { name: 'Cast a spell', text: 'Pick it in Spells. Check its time: it may not be an action.' },
    {
      name: 'Dodge',
      text: 'Until your next turn, attackers you can see roll with Disadvantage against you.',
    },
    { name: 'Disengage', text: 'You move without provoking Opportunity Attacks this turn.' },
    { name: 'Dash', text: 'You move your Speed again.' },
    { name: 'Help', text: 'You give Advantage to someone’s next roll, or give first aid.' },
    { name: 'Hide', text: 'You make a Stealth check so that no one sees you.' },
    {
      name: 'Ready an action',
      text: 'You say what you will do and when. When it happens, you do it with your Reaction.',
    },
    {
      name: 'Use an object',
      text: 'You use something that needs your attention, such as a mechanism.',
    },
    { name: 'Something else', text: 'Search, recall, persuade… Tell the Master.' },
  ],
};

export const GUIDE: Record<TermsLang, Guide> = { es, en };
