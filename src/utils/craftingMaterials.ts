import { CraftingMaterial, RulesetItem } from '../types';
import { CRAFTING_MATERIALS, MUNDANE_CRAFT_RECIPES } from '../data/larpData';

export const UNIVERSAL_CRAFT_SKILL = 'Elke crafting vaardigheid';

export const CRAFT_SKILL_OPTIONS = [
  'Meestersmid',
  'Houtbewerker',
  'Kleermaker',
  'Boekbinder',
  'Leerbewerker',
  'Juwelier',
  'Steenzetter',
] as const;

export const CRAFT_BOOK_EN_MAP: Record<string, string> = {
  Meestersmid: 'Master Smith',
  Houtbewerker: 'Woodworker',
  Kleermaker: 'Tailor',
  Boekbinder: 'Bookbinder',
  Leerbewerker: 'Leatherworker',
  Juwelier: 'Jeweler',
  Steenzetter: 'Gemsetter',
  'Elke crafting vaardigheid': 'Any crafting skill',
};

export function parseCraftBook(requiredSkill: string): string {
  const match = requiredSkill.match(/^([A-Za-zÀ-ÿ\s]+?)\s+[ABC](?:\s*\/\s*[ABC])*$/);
  return match ? match[1].trim() : requiredSkill;
}

export function parseCraftTier(requiredSkill: string): string {
  const match = requiredSkill.match(/\b([ABC](?:\s*\/\s*[ABC])*)$/);
  return match ? match[1].replace(/\s+/g, '') : '—';
}

export function getCraftSkillEn(requiredSkill: string): string {
  const book = parseCraftBook(requiredSkill);
  const tier = parseCraftTier(requiredSkill);
  const bookEn = CRAFT_BOOK_EN_MAP[book] ?? book;
  return tier !== '—' ? `${bookEn} ${tier}` : bookEn;
}

export function parseCraftInsp(cost: string): string {
  const pureInspMatch = cost.match(/^(\d+(?:\*[a-z])?)\s*insp(?:\s*(\([^)]+\)))?$/i);
  if (pureInspMatch) {
    return pureInspMatch[2] ? `${pureInspMatch[1]} ${pureInspMatch[2]}` : pureInspMatch[1];
  }
  const redMatch = cost.match(/reduceerbaar met\s+(\d+(?:\/\d+)*)\s*insp/i);
  if (redMatch) return `-${redMatch[1]}`;
  return '—';
}

export function parseCraftMaterials(cost: string): string {
  if (/^\d+(?:\*[a-z])?\s*insp(?:\s*\([^)]+\))?$/i.test(cost.trim())) {
    return '—';
  }
  return cost.replace(/\s*\(reduceerbaar met [^)]+\)/i, '').trim();
}

export function recipeUsesMaterial(cost: string, materialName: string): boolean {
  let cleaned = cost.toLowerCase();
  const target = materialName.toLowerCase();
  for (const other of CRAFTING_MATERIALS) {
    const otherLower = other.name.toLowerCase();
    if (otherLower !== target && otherLower.includes(target)) {
      const otherEscaped = otherLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${otherEscaped}s?\\b`, 'g'), '');
    }
  }
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}s?\\b`).test(cleaned);
}

export interface LinkedMaterialMatch {
  material: CraftingMaterial;
  matchType: 'cost' | 'skill';
}

export function findLinkedMaterialsForRecipe(
  cost: string,
  requiredSkill: string
): LinkedMaterialMatch[] {
  const matches: LinkedMaterialMatch[] = [];
  const seen = new Set<string>();
  const normalizedSkill = requiredSkill.trim().toLowerCase();

  for (const mat of CRAFTING_MATERIALS) {
    if (recipeUsesMaterial(cost, mat.name)) {
      seen.add(mat.name);
      matches.push({ material: mat, matchType: 'cost' });
    }
  }

  for (const mat of CRAFTING_MATERIALS) {
    if (!seen.has(mat.name) && mat.requiredSkill.toLowerCase() === normalizedSkill) {
      seen.add(mat.name);
      matches.push({ material: mat, matchType: 'skill' });
    }
  }

  return matches;
}

export function isMundaneItemProposal(item: RulesetItem): boolean {
  const codeUpper = item.code.toUpperCase();
  return (
    codeUpper.startsWith('VA-MCR-') ||
    item.tags.some((t) => t.toLowerCase() === 'mundane item crafting')
  );
}

export function findLinkedMaterialsForRuleItem(item: RulesetItem): CraftingMaterial[] {
  if (!isMundaneItemProposal(item)) return [];

  const matched = new Map<string, CraftingMaterial>();
  const addMat = (mat: CraftingMaterial) => {
    if (!matched.has(mat.name)) matched.set(mat.name, mat);
  };

  // Extract structured lines if present
  const costMatch = item.contentNl.match(/^Kosten:\s*(.+)$/im);
  const skillMatch = item.contentNl.match(/^Vaardigheid:\s*(.+)$/im);
  const linkedLineMatch = item.contentNl.match(/^Gekoppelde materialen:\s*(.+)$/im);

  if (costMatch || skillMatch) {
    const linked = findLinkedMaterialsForRecipe(
      costMatch?.[1]?.trim() ?? '',
      skillMatch?.[1]?.trim() ?? ''
    );
    for (const entry of linked) {
      addMat(entry.material);
    }
  }

  if (linkedLineMatch) {
    const line = linkedLineMatch[1];
    for (const mat of CRAFTING_MATERIALS) {
      if (recipeUsesMaterial(line, mat.name)) {
        addMat(mat);
      }
    }
  }

  for (const mat of CRAFTING_MATERIALS) {
    if (item.tags.some((t) => t.toLowerCase() === mat.name.toLowerCase())) {
      addMat(mat);
    }
  }

  return Array.from(matched.values());
}

export interface AffectedMundaneRecipe {
  key: string;
  name: string;
  code: string;
  requiredSkill: string;
  cost: string;
  source: 'canon' | 'proposal';
  proposalId?: string;
  proposalStatus?: string;
}

export function isMaterialProposal(item: Pick<RulesetItem, 'code' | 'tags'>): boolean {
  const codeUpper = item.code.toUpperCase();
  return (
    codeUpper.startsWith('VA-MAT-') ||
    item.tags.some((t) => t.toLowerCase() === 'crafting materials')
  );
}

export function resolveMaterialNameFromProposal(item: RulesetItem): string | null {
  if (!isMaterialProposal(item)) return null;

  const lineMatch = item.contentNl.match(/^Materiaal:\s*(.+)$/im);
  if (lineMatch?.[1]?.trim()) {
    return lineMatch[1].trim();
  }

  const codeUpper = item.code.toUpperCase();
  const baseCode = codeUpper.endsWith('-DEL') ? codeUpper.slice(0, -4) : codeUpper;
  if (!baseCode.startsWith('VA-MAT-NEW-')) {
    const matByCode = CRAFTING_MATERIALS.find(
      (m) => buildMaterialCode(m.name, false) === baseCode
    );
    if (matByCode) return matByCode.name;
  }

  const matByTag = CRAFTING_MATERIALS.find((m) =>
    item.tags.some((t) => t.toLowerCase() === m.name.toLowerCase())
  );
  return matByTag?.name ?? null;
}

export function findAffectedMundaneRecipesForMaterial(
  materialName: string,
  ruleItems: RulesetItem[] = []
): AffectedMundaneRecipe[] {
  const trimmedName = materialName.trim();
  if (!trimmedName) return [];

  const results: AffectedMundaneRecipe[] = [];
  const seenKeys = new Set<string>();

  for (const rec of MUNDANE_CRAFT_RECIPES) {
    if (recipeUsesMaterial(rec.cost, trimmedName)) {
      const code = buildMundaneCode(rec.name, rec.cost, false);
      const key = `canon:${code}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          key,
          name: rec.name,
          code,
          requiredSkill: rec.requiredSkill,
          cost: rec.cost,
          source: 'canon',
        });
      }
    }
  }

  for (const item of ruleItems) {
    if (!isMundaneItemProposal(item)) continue;
    const isRemoval =
      item.code.toUpperCase().endsWith('-DEL') ||
      item.tags.some((t) => t.toLowerCase() === 'removal proposal');
    if (isRemoval) continue;

    const costLine = item.contentNl.match(/^Kosten:\s*(.+)$/im)?.[1]?.trim() ?? '';
    const skillLine = item.contentNl.match(/^Vaardigheid:\s*(.+)$/im)?.[1]?.trim() ?? '';
    const linkedLine = item.contentNl.match(/^Gekoppelde materialen:\s*(.+)$/im)?.[1]?.trim() ?? '';

    const usedInCost = costLine ? recipeUsesMaterial(costLine, trimmedName) : false;
    const usedInLinked = linkedLine ? recipeUsesMaterial(linkedLine, trimmedName) : false;
    const usedInTag = item.tags.some((t) => t.toLowerCase() === trimmedName.toLowerCase());

    if (usedInCost || usedInLinked || usedInTag) {
      const key = `proposal:${item.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        results.push({
          key,
          name: item.titleNl,
          code: item.code,
          requiredSkill: skillLine || item.sourceBook,
          cost: costLine || 'See proposal',
          source: 'proposal',
          proposalId: item.id,
          proposalStatus: item.status,
        });
      }
    }
  }

  return results;
}

export function findAffectedMundaneItemsForMaterialProposal(
  item: RulesetItem,
  allItems: RulesetItem[] = []
): AffectedMundaneRecipe[] {
  const materialName = resolveMaterialNameFromProposal(item);
  if (!materialName) return [];

  const fromLookup = findAffectedMundaneRecipesForMaterial(
    materialName,
    allItems.filter((candidate) => candidate.id !== item.id)
  );
  const seenKeys = new Set(fromLookup.map((entry) => entry.key));

  // Also capture any explicitly linked canon recipes referenced via tag or content
  for (const rec of MUNDANE_CRAFT_RECIPES) {
    const code = buildMundaneCode(rec.name, rec.cost, false);
    const key = `canon:${code}`;
    if (seenKeys.has(key)) continue;
    const referencedInTags = item.tags.some(
      (t) =>
        t.toLowerCase() === rec.name.toLowerCase() ||
        t.toUpperCase() === code
    );
    if (referencedInTags) {
      seenKeys.add(key);
      fromLookup.push({
        key,
        name: rec.name,
        code,
        requiredSkill: rec.requiredSkill,
        cost: rec.cost,
        source: 'canon',
      });
    }
  }

  return fromLookup;
}

export function buildMaterialCode(name: string, isNew = false): string {
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'CUSTOM';
  return isNew ? `VA-MAT-NEW-${slug}` : `VA-MAT-${slug}`;
}

export function buildMundaneCode(name: string, cost: string, isNew = false): string {
  const nameSlug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'ITEM';
  const costSlug = cost.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'BASE';
  return isNew ? `VA-MCR-NEW-${nameSlug}` : `VA-MCR-${nameSlug}-${costSlug}`;
}

export function formatMaterialProposalContent(params: {
  name: string;
  nameEn?: string;
  rarity?: 'Common' | 'Scarce' | 'Rare' | null;
  requiredSkill: string;
  inspirationCost: number;
  imbueCap: number;
  notesNl?: string;
  notesEn?: string;
}): { contentNl: string; contentEn: string } {
  const { name, nameEn, rarity, requiredSkill, inspirationCost, imbueCap, notesNl, notesEn } = params;
  const rarityLineNl = rarity ? `\nZeldzaamheid / Rarity: ${rarity}` : '';
  const rarityLineEn = rarity ? `\nRarity: ${rarity}` : '';
  const baseNl = `Materiaal: ${name}${rarityLineNl}\nVaardigheid: ${requiredSkill}\nInspiratie / eenheid: ${inspirationCost}\nImbue Cap / eenheid: +${imbueCap}`;
  const baseEn = `Material: ${nameEn?.trim() || name}${rarityLineEn}\nRequired skill: ${getCraftSkillEn(
    requiredSkill
  )}\nInspiration / unit: ${inspirationCost}\nImbue Cap / unit: +${imbueCap}`;

  return {
    contentNl: notesNl?.trim() ? `${baseNl}\n\n${notesNl.trim()}` : baseNl,
    contentEn: notesEn?.trim() ? `${baseEn}\n\n${notesEn.trim()}` : baseEn,
  };
}

export function formatMundaneProposalContent(params: {
  name: string;
  requiredSkill: string;
  cost: string;
  effectNl: string;
  effectEn: string;
  linkedMaterials?: LinkedMaterialMatch[];
}): { contentNl: string; contentEn: string } {
  const { name, requiredSkill, cost, effectNl, effectEn } = params;
  const linked = params.linkedMaterials ?? findLinkedMaterialsForRecipe(cost, requiredSkill);
  const linkedNl =
    linked.length > 0
      ? linked
          .map(
            ({ material, matchType }) =>
              `${material.name} (${material.requiredSkill}, ${
                matchType === 'cost' ? 'direct in kosten' : 'via vaardigheid'
              })`
          )
          .join('; ')
      : 'Geen bestaand materiaal gekoppeld';
  const linkedEn =
    linked.length > 0
      ? linked
          .map(
            ({ material, matchType }) =>
              `${material.name} (${getCraftSkillEn(material.requiredSkill)}, ${
                matchType === 'cost' ? 'direct in cost' : 'via skill'
              })`
          )
          .join('; ')
      : 'No existing material linked';

  return {
    contentNl: `Voorwerp: ${name}\nVaardigheid: ${requiredSkill}\nKosten: ${cost}\nGekoppelde materialen: ${linkedNl}\n\n${effectNl}`,
    contentEn: `Item: ${name}\nRequired skill: ${getCraftSkillEn(
      requiredSkill
    )}\nCost: ${cost}\nLinked materials: ${linkedEn}\n\n${effectEn}`,
  };
}
