import { CRAFTING_MATERIALS, MUNDANE_CRAFT_RECIPES } from './larpData.js';
import { buildCraftingMaterialItemId } from './craftingMaterialsSeed.js';

export const CRAFTING_RECIPES_VERSION = 'V06';
export const CRAFTING_RECIPES_SECTION_REF = 'Crafting Recipes Reference V06';

export interface RecipeMaterialRequirement {
  materialName: string;
  quantity: number;
  quantityExpr: string | null;
  materialId: string | null;
}

export function buildCraftingRecipeCode(id: string): string {
  const numMatch = id.trim().match(/^mcr-(\d+)$/i);
  if (numMatch) {
    return `VA-MCR-${String(Number(numMatch[1])).padStart(2, '0')}`;
  }
  const clean = id.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12) || 'ITEM';
  return `VA-MCR-${clean}`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts normalized crafting_materials links from a recipe cost string such as:
 *   "1 Metal + 5 koper", "2*x Velvet", "4 Copper ingots", "5 gelijke Flawless Gems (reduceerbaar met 8 insp)".
 * Longer names are checked and masked first so "Griffinskin Vellum" never matches "Vellum",
 * "Dragonscale" never matches "Scale", and "Flawless Gem" never matches "Gem".
 */
export function parseCostMaterialRequirements(
  cost: string,
  knownMaterialNames?: string[]
): RecipeMaterialRequirement[] {
  const names = (knownMaterialNames?.length ? knownMaterialNames : CRAFTING_MATERIALS.map((m) => m.name))
    .slice()
    .sort((a, b) => b.length - a.length);

  let remaining = cost.trim();
  if (!remaining || /^\d+(?:\*[a-z])?\s*insp(?:\s*\([^)]+\))?$/i.test(remaining)) {
    return [];
  }

  // Drop parenthetical inspiration-reduction notes before matching material names
  remaining = remaining.replace(/\s*\(reduceerbaar met [^)]+\)/gi, ' ');

  const results: RecipeMaterialRequirement[] = [];
  for (const name of names) {
    const escaped = escapeRegex(name);
    const matPattern = new RegExp(
      `(?:(\\d+\\*[a-z]|\\d+)\\s+(?:gelijke\\s+)?)?\\b(${escaped}s?)\\b`,
      'i'
    );
    const match = remaining.match(matPattern);
    if (!match) continue;

    const rawQty = match[1]?.trim() ?? '';
    let quantity = 1;
    let quantityExpr: string | null = null;
    if (rawQty) {
      if (rawQty.includes('*')) {
        quantityExpr = rawQty;
        const lead = Number(rawQty.split('*')[0]);
        quantity = Number.isFinite(lead) && lead >= 1 ? Math.floor(lead) : 1;
      } else {
        const parsed = Number(rawQty);
        quantity = Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
      }
    }

    results.push({
      materialName: name,
      quantity,
      quantityExpr,
      materialId: buildCraftingMaterialItemId(name),
    });

    // Mask out matched segment so shorter substrings (e.g. Vellum/Scale/Gem) don't double-match
    remaining = remaining.replace(new RegExp(`\\b${escaped}s?\\b`, 'gi'), ' ');
  }

  return results;
}

export interface StandaloneCraftingRecipeSeed {
  id: string;
  code: string;
  name: string;
  requiredSkill: string;
  skillId: string;
  cost: string;
  materials: RecipeMaterialRequirement[];
  effectNl: string;
  effectEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildCraftingRecipeSeeds(): StandaloneCraftingRecipeSeed[] {
  return MUNDANE_CRAFT_RECIPES.map((rec, idx) => {
    const materials = parseCostMaterialRequirements(rec.cost);
    const tags = Array.from(
      new Set([
        rec.name,
        'Mundane Item Crafting',
        'Crafting Recipes',
        rec.requiredSkill,
        'Ambacht & Imbues',
        ...materials.map((m) => m.materialName),
      ])
    );
    return {
      id: rec.id,
      code: buildCraftingRecipeCode(rec.id),
      name: rec.name,
      requiredSkill: rec.requiredSkill,
      skillId: rec.skillId,
      cost: rec.cost,
      materials,
      effectNl: rec.effectNl,
      effectEn: rec.effectEn,
      categorySlug: 'Ambacht & Imbues',
      version: CRAFTING_RECIPES_VERSION,
      sectionRef: CRAFTING_RECIPES_SECTION_REF,
      status: 'Published',
      sortOrder: idx + 1,
      tags,
    };
  });
}
