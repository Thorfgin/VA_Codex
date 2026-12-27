import { ALCHEMY_RECIPES } from './larpData.js';
import type { AlchemyRecipe } from '../types.js';
import { buildHerbItemId } from './herbsSeed.js';

export const ALCHEMY_RECIPES_VERSION = 'V06';
export const ALCHEMY_RECIPES_SECTION_REF = 'Alchemy Recipes Reference V06';

export const ALCHEMY_SKILL_NAMES: AlchemyRecipe['skill'][] = [
  'Genezende Dranken',
  'Kruiden Elixers',
  'Magische Elixers',
  'Hallucinerende Elixers',
  'Giffen',
];

export interface RecipeHerbIngredient {
  herbName: string;
  quantity: number;
  herbId: string | null;
}

export function buildAlchemyRecipeCode(id: string): string {
  // Structured IDs like "alc-hd-a1" become unique "VA-ALC-HD-A1" (no collisions & distinct from rules VA-ALC-01/02)
  const clean = id.trim().toUpperCase().replace(/^ALC-/, '');
  return `VA-ALC-${clean}`;
}

export function parseHerbRequirementList(herbs: string[]): RecipeHerbIngredient[] {
  const merged = new Map<string, RecipeHerbIngredient>();
  for (const raw of herbs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d+)\s+(.+)$/);
    const quantity = Math.max(1, match ? Number(match[1]) || 1 : 1);
    const herbName = (match ? match[2] : trimmed).trim();
    if (!herbName) continue;
    const key = herbName.toLowerCase();
    const existing = merged.get(key);
    if (existing) {
      existing.quantity += quantity;
    } else {
      merged.set(key, {
        herbName,
        quantity,
        herbId: buildHerbItemId(herbName),
      });
    }
  }
  return Array.from(merged.values());
}

export function formatHerbRequirementList(
  ingredients: Array<{ herbName: string; quantity: number }>
): string[] {
  return ingredients.map((ing) => `${ing.quantity} ${ing.herbName}`);
}

export interface StandaloneAlchemyRecipeSeed {
  id: string;
  code: string;
  name: string;
  skillId: string;
  skillName: AlchemyRecipe['skill'];
  tier: AlchemyRecipe['tier'];
  inspiration: number;
  ingredients: RecipeHerbIngredient[];
  effectNl: string;
  effectEn: string;
  categorySlug: string;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  tags: string[];
}

export function buildAlchemyRecipeSeeds(): StandaloneAlchemyRecipeSeed[] {
  return ALCHEMY_RECIPES.map((rec, idx) => ({
    id: rec.id,
    code: buildAlchemyRecipeCode(rec.id),
    name: rec.name,
    skillId: rec.skillId,
    skillName: rec.skill,
    tier: rec.tier,
    inspiration: rec.inspiration,
    ingredients: parseHerbRequirementList(rec.herbs),
    effectNl: rec.effectNl,
    effectEn: rec.effectEn,
    categorySlug: 'Alchemie',
    version: ALCHEMY_RECIPES_VERSION,
    sectionRef: ALCHEMY_RECIPES_SECTION_REF,
    status: 'Published',
    sortOrder: idx + 1,
    tags: [rec.name, 'Alchemy Recipes', rec.skill, `Tier ${rec.tier}`, 'Alchemie'],
  }));
}
