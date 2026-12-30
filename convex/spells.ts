import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation } from './_generated/server';
import type { MutationCtx } from './_generated/server';
import { fail, requireUser } from './lib/access';
import { buildSearchText } from './lib/text';
import { validateCustomSpell } from './lib/spells';

/**
 * Conjuros propios (ESPECIFICACION §9.2). Solo su autor puede editarlos o
 * borrarlos. §15 no fija un límite de conjuros propios: no se aplica ninguno.
 */
const spellArgs = {
  name: v.string(),
  // Opcional: la web publicada antes de §9.3 no lo envía.
  nameEn: v.optional(v.string()),
  level: v.number(),
  school: v.string(),
  time: v.string(),
  range: v.string(),
  components: v.string(),
  duration: v.string(),
  concentration: v.boolean(),
  resolution: v.string(),
  saveAbility: v.optional(v.string()),
  damage: v.optional(v.string()),
  damageType: v.optional(v.string()),
  scaling: v.optional(v.string()),
  description: v.string(),
  ritual: v.optional(v.boolean()),
  material: v.optional(v.string()),
};

export const createCustom = mutation({
  args: spellArgs,
  handler: async (ctx, args) => {
    const ownerId = await requireUser(ctx);
    const spell = validateCustomSpell(args);
    return await ctx.db.insert('spellsCustom', {
      ownerId,
      ...spell,
      searchText: buildSearchText(spell.nameEs, spell.nameEn),
    });
  },
});

async function ownSpell(ctx: MutationCtx, spellId: Id<'spellsCustom'>) {
  const userId = await requireUser(ctx);
  const spell = await ctx.db.get('spellsCustom', spellId);
  // Mismo mensaje para "no existe" y "no es tuyo": no revela ids ajenos.
  if (spell === null || spell.ownerId !== userId) return fail('Este conjuro no es tuyo.');
  return spell;
}

export const updateCustom = mutation({
  args: { spellId: v.id('spellsCustom'), ...spellArgs },
  handler: async (ctx, { spellId, ...args }) => {
    const current = await ownSpell(ctx, spellId);
    // Sin `nameEn` (cliente anterior) se conserva el que había; vacío lo borra.
    const spell = validateCustomSpell({ ...args, nameEn: args.nameEn ?? current.nameEn });
    // `replace` quita los campos opcionales que el formulario dejó vacíos.
    await ctx.db.replace('spellsCustom', spellId, {
      ownerId: current.ownerId,
      sharedCampaignId: current.sharedCampaignId,
      ...spell,
      searchText: buildSearchText(spell.nameEs, spell.nameEn),
    });
  },
});

export const deleteCustom = mutation({
  args: { spellId: v.id('spellsCustom') },
  handler: async (ctx, { spellId }) => {
    await ownSpell(ctx, spellId);
    // Los personajes que lo tenían preparado pierden el vínculo.
    const links = await ctx.db
      .query('characterSpells')
      .withIndex('by_custom_spell', (q) => q.eq('customSpellId', spellId))
      .collect();
    for (const link of links) await ctx.db.delete('characterSpells', link._id);
    await ctx.db.delete('spellsCustom', spellId);
  },
});
