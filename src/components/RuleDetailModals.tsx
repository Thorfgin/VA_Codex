import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Megaphone,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { SkillEntry } from '../data/skills';
import { SPELL_DEFINITIONS, SpellTypeEntry } from '../data/spellTypes';
import {
  AlchemyRecipe,
  CraftingMaterial,
  MundaneCraftRecipe,
  RulesetItem,
} from '../types';
import {
  findLinkedMaterialsForRecipe,
  getCraftSkillEn,
  parseCraftBook,
  parseCraftInsp,
  parseCraftMaterials,
  parseCraftTier,
} from '../utils/craftingMaterials';
import type { SpellTechniqueEntry } from './SpellsTechniquesSection';

export function formatSkillEnLabel(skill: Pick<SkillEntry, 'nameEn'>): string {
  return skill.nameEn
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getAbilityTypeLabel(entry: SpellTechniqueEntry): {
  nl: string;
  en: string;
} {
  if (entry.kind === 'spells') {
    return entry.tier === 'basic'
      ? { nl: 'Basisspreuk', en: 'Basic Spell' }
      : { nl: 'Extra spreuk', en: 'Extra Spell' };
  }
  return entry.tier === 'basic'
    ? { nl: 'Basistechniek', en: 'Basic Technique' }
    : { nl: 'Extra techniek', en: 'Extra Technique' };
}

export function getSpellTypeOptions(
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): SpellTypeEntry[] {
  return spellDefinitions.filter((d) => d.ruleCategory === 'Spell Type');
}

export function getSpellRangeOptions(
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): SpellTypeEntry[] {
  return spellDefinitions.filter((d) => d.ruleCategory === 'Spell Range');
}

export function getSpellDurationOptions(
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): SpellTypeEntry[] {
  return spellDefinitions.filter((d) => d.ruleCategory === 'Spell Duration');
}

export function findSpellType(
  name: string,
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): SpellTypeEntry | null {
  const lower = name.trim().toLowerCase();
  return (
    getSpellTypeOptions(spellDefinitions).find(
      (st) =>
        st.name.toLowerCase() === lower ||
        (st.nameEn && st.nameEn.toLowerCase() === lower)
    ) ?? null
  );
}

export function findRangeDefinition(
  entry: SpellTechniqueEntry,
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): SpellTypeEntry | null {
  const options = getSpellRangeOptions(spellDefinitions);
  if (entry.rangeDefId) {
    const byId = options.find((d) => d.id === entry.rangeDefId);
    if (byId) return byId;
  }
  const lowerNl = entry.rangeNl.trim().toLowerCase();
  const lowerEn = entry.rangeEn.trim().toLowerCase();
  return (
    options.find(
      (d) =>
        d.name.toLowerCase() === lowerNl ||
        (d.nameEn && d.nameEn.toLowerCase() === lowerEn)
    ) ??
    options.find(
      (d) =>
        lowerNl.includes(d.name.toLowerCase()) ||
        (d.nameEn && lowerEn.includes(d.nameEn.toLowerCase()))
    ) ??
    null
  );
}

export function findDurationDefinition(
  entry: SpellTechniqueEntry,
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): SpellTypeEntry | null {
  const options = getSpellDurationOptions(spellDefinitions);
  if (entry.durationDefId) {
    const byId = options.find((d) => d.id === entry.durationDefId);
    if (byId) return byId;
  }
  const lowerNl = entry.durationNl.trim().toLowerCase();
  const lowerEn = entry.durationEn.trim().toLowerCase();
  const exact = options.find(
    (d) =>
      d.name.toLowerCase() === lowerNl ||
      (d.nameEn && d.nameEn.toLowerCase() === lowerEn)
  );
  if (exact) return exact;
  if (lowerNl.includes('direct') || lowerEn.includes('instant')) {
    return options.find((d) => d.id === 'def-spell-duration-direct') ?? null;
  }
  if (lowerNl.includes('concentrat') || lowerEn.includes('concentrat')) {
    return (
      options.find((d) => d.id === 'def-spell-duration-concentratie') ?? null
    );
  }
  if (
    /(second|minuut|minuten|minute|uur|uren|hour|zonsop|zonsonder|sunrise|sunset|slag|strike|vaste duur|tot gebruik)/.test(
      `${lowerNl} ${lowerEn}`
    )
  ) {
    return (
      options.find((d) => d.id === 'def-spell-duration-fixed-or-use') ?? null
    );
  }
  return null;
}

export interface DefinitionModalState {
  entry: SpellTypeEntry;
  sourceLabel: string;
}

interface SkillDetailModalProps {
  skill: SkillEntry;
  linkedAbilities: SpellTechniqueEntry[];
  linkedRecipes?: AlchemyRecipe[];
  linkedMaterials?: CraftingMaterial[];
  linkedMundaneRecipes?: MundaneCraftRecipe[];
  isSecondary?: boolean;
  parentAbilityId?: string;
  parentRecipeId?: string;
  parentMaterialName?: string;
  parentMundaneRecipeId?: string;
  onClose: () => void;
  onSelectAbility?: (ability: SpellTechniqueEntry) => void;
  canSelectAbility?: (ability: SpellTechniqueEntry) => boolean;
  onSelectRecipe?: (recipe: AlchemyRecipe) => void;
  canSelectRecipe?: (recipe: AlchemyRecipe) => boolean;
  onSelectMaterial?: (material: CraftingMaterial) => void;
  canSelectMaterial?: (material: CraftingMaterial) => boolean;
  onSelectMundaneRecipe?: (recipe: MundaneCraftRecipe) => void;
  canSelectMundaneRecipe?: (recipe: MundaneCraftRecipe) => boolean;
  isCommittee?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  activeProposal?: RulesetItem | null;
  onOpenProposal?: (ruleId: string) => void;
}

export const SkillDetailModal: React.FC<SkillDetailModalProps> = ({
  skill,
  linkedAbilities,
  linkedRecipes = [],
  linkedMaterials = [],
  linkedMundaneRecipes = [],
  isSecondary = false,
  parentAbilityId,
  parentRecipeId,
  parentMaterialName,
  parentMundaneRecipeId,
  onClose,
  onSelectAbility,
  canSelectAbility,
  onSelectRecipe,
  canSelectRecipe,
  onSelectMaterial,
  canSelectMaterial,
  onSelectMundaneRecipe,
  canSelectMundaneRecipe,
  isCommittee = false,
  onEdit,
  onDelete,
  activeProposal,
  onOpenProposal,
}) => {
  const categoryLabel =
    skill.category === 'basic' ? 'Basic Skills' : 'Extra Skills';

  return (
    <div
      className={`fixed inset-0 ${
        isSecondary ? 'z-[55]' : 'z-50'
      } flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          isSecondary
            ? 'linked-skill-detail-modal-title'
            : 'skill-detail-modal-title'
        }
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
          <div className="min-w-0 space-y-0.5">
            {isSecondary && (
              <button
                type="button"
                onClick={onClose}
                className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#800020] hover:underline"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back to previous</span>
              </button>
            )}
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
              Skills · {categoryLabel}
              {skill.skillLevel ? ` · Level ${skill.skillLevel}` : ' · No Level'}
            </p>
            <h3
              id={
                isSecondary
                  ? 'linked-skill-detail-modal-title'
                  : 'skill-detail-modal-title'
              }
              className="font-serif text-2xl font-semibold text-[#1C1917]"
            >
              {skill.nameNl}{' '}
              <span className="font-mono text-base font-normal text-[#800020]">
                ({skill.costPoints})
              </span>
            </h3>
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
              ({skill.nameEn})
            </p>
          </div>
          <div className="flex shrink-0 items-start gap-3">
            <div className="text-right">
              <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                {skill.costPoints}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6560]">
                {skill.costPoints === 1 ? 'punt' : 'punten'}
              </p>
              <p className="font-mono text-[9px] italic text-[#8C847B]">
                {skill.costPoints === 1 ? 'point' : 'points'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close skill details"
              className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-36 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Categorie
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Category
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium text-[#1C1917]">
                {skill.skillCategoryNl}
              </p>
              {skill.skillCategoryEn &&
                skill.skillCategoryEn !== skill.skillCategoryNl && (
                  <p className="text-xs italic text-[#6B6560]">
                    {skill.skillCategoryEn}
                  </p>
                )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-36 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Vereisten
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Requirements
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium text-[#1C1917]">
                {skill.requirementsNl}
              </p>
              {skill.requirementsEn && (
                <p className="text-xs italic text-[#6B6560]">
                  {skill.requirementsEn}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-36 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Omschrijving
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Description
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm leading-relaxed text-[#444444]">
                {skill.descriptionNl}
              </p>
              {skill.descriptionEn && (
                <p className="text-xs italic leading-relaxed text-[#6B6560]">
                  {skill.descriptionEn}
                </p>
              )}
            </div>
          </div>

          {linkedAbilities.length > 0 && (
            <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-36 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#6B6560]">
                  Spreuken / Technieken
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Spells / Techniques
                </span>
              </div>
              <ul className="min-w-0 flex-1 divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                {linkedAbilities.map((ability) => {
                  const typeLabel = getAbilityTypeLabel(ability);
                  const isParent = isSecondary && ability.id === parentAbilityId;
                  const isClickable =
                    isParent ||
                    (Boolean(onSelectAbility) &&
                      (canSelectAbility ? canSelectAbility(ability) : true));

                  const rowInner = (
                    <>
                      <div className="min-w-0 text-left">
                        <p
                          className={`text-sm font-medium ${
                            isClickable
                              ? 'text-[#800020] group-hover:underline'
                              : 'text-[#1C1917]'
                          }`}
                        >
                          {ability.nameNl}{' '}
                          <span className="font-mono text-xs font-normal text-[#800020] tabular-nums">
                            (Lvl {ability.level} · {ability.manaCost} mana)
                          </span>
                        </p>
                        {ability.nameEn && (
                          <p className="text-xs italic text-[#6B6560]">
                            {formatSkillEnLabel({ nameEn: ability.nameEn })}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2 sm:text-right">
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#6B6560]">
                            {isParent ? 'Currently open' : typeLabel.nl}
                          </p>
                          <p className="font-mono text-[9px] italic text-[#8C847B]">
                            {isParent ? 'Return to entry' : typeLabel.en}
                          </p>
                        </div>
                        {isClickable &&
                          (isParent ? (
                            <ArrowLeft className="h-3.5 w-3.5 text-[#800020]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                          ))}
                      </div>
                    </>
                  );

                  return (
                    <li key={ability.id}>
                      {isClickable ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (isParent) {
                              onClose();
                            } else {
                              onSelectAbility?.(ability);
                            }
                          }}
                          className="group flex w-full flex-col justify-between gap-1 px-3.5 py-2.5 text-left transition-colors hover:bg-white sm:flex-row sm:items-center sm:gap-4"
                        >
                          {rowInner}
                        </button>
                      ) : (
                        <div className="flex flex-col justify-between gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                          {rowInner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {linkedRecipes.length > 0 && (
            <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-36 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#6B6560]">
                  Recepten
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Concoction Recipes
                </span>
              </div>
              <ul className="min-w-0 flex-1 divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                {linkedRecipes.map((recipe) => {
                  const isParent = isSecondary && recipe.id === parentRecipeId;
                  const isClickable =
                    isParent ||
                    (Boolean(onSelectRecipe) &&
                      (canSelectRecipe ? canSelectRecipe(recipe) : true));

                  const rowInner = (
                    <>
                      <div className="min-w-0 text-left">
                        <p
                          className={`text-sm font-medium ${
                            isClickable
                              ? 'text-[#800020] group-hover:underline'
                              : 'text-[#1C1917]'
                          }`}
                        >
                          {recipe.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#800020] tabular-nums">
                            (Tier {recipe.tier} · {recipe.inspiration} Insp)
                          </span>
                        </p>
                        <p className="text-xs italic text-[#6B6560]">
                          {recipe.herbs.length > 0
                            ? recipe.herbs.join(', ')
                            : 'Geen kruiden / No herbs'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 sm:text-right">
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#6B6560]">
                            {isParent ? 'Currently open' : 'Alchemie-recept'}
                          </p>
                          <p className="font-mono text-[9px] italic text-[#8C847B]">
                            {isParent ? 'Return to recipe' : 'Concoction Recipe'}
                          </p>
                        </div>
                        {isClickable &&
                          (isParent ? (
                            <ArrowLeft className="h-3.5 w-3.5 text-[#800020]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                          ))}
                      </div>
                    </>
                  );

                  return (
                    <li key={recipe.id}>
                      {isClickable ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (isParent) {
                              onClose();
                            } else {
                              onSelectRecipe?.(recipe);
                            }
                          }}
                          className="group flex w-full flex-col justify-between gap-1 px-3.5 py-2.5 text-left transition-colors hover:bg-white sm:flex-row sm:items-center sm:gap-4"
                        >
                          {rowInner}
                        </button>
                      ) : (
                        <div className="flex flex-col justify-between gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                          {rowInner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {linkedMaterials.length > 0 && (
            <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-36 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#6B6560]">
                  Materialen
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Crafting Materials
                </span>
              </div>
              <ul className="min-w-0 flex-1 divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                {linkedMaterials.map((mat) => {
                  const isParent = isSecondary && mat.name === parentMaterialName;
                  const isClickable =
                    isParent ||
                    (Boolean(onSelectMaterial) &&
                      (canSelectMaterial ? canSelectMaterial(mat) : true));

                  const rowInner = (
                    <>
                      <div className="min-w-0 text-left">
                        <p
                          className={`text-sm font-medium ${
                            isClickable
                              ? 'text-[#800020] group-hover:underline'
                              : 'text-[#1C1917]'
                          }`}
                        >
                          {mat.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#800020] tabular-nums">
                            ({mat.inspirationCost} Insp · +{mat.imbueCap} Cap)
                          </span>
                        </p>
                        <p className="text-xs italic text-[#6B6560]">
                          {mat.requiredSkill}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 sm:text-right">
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#6B6560]">
                            {isParent ? 'Currently open' : 'Grondstof'}
                          </p>
                          <p className="font-mono text-[9px] italic text-[#8C847B]">
                            {isParent ? 'Return to material' : 'Crafting Material'}
                          </p>
                        </div>
                        {isClickable &&
                          (isParent ? (
                            <ArrowLeft className="h-3.5 w-3.5 text-[#800020]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                          ))}
                      </div>
                    </>
                  );

                  return (
                    <li key={mat.name}>
                      {isClickable ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (isParent) {
                              onClose();
                            } else {
                              onSelectMaterial?.(mat);
                            }
                          }}
                          className="group flex w-full flex-col justify-between gap-1 px-3.5 py-2.5 text-left transition-colors hover:bg-white sm:flex-row sm:items-center sm:gap-4"
                        >
                          {rowInner}
                        </button>
                      ) : (
                        <div className="flex flex-col justify-between gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                          {rowInner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {linkedMundaneRecipes.length > 0 && (
            <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-36 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#6B6560]">
                  Ambachtsrecepten
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Mundane Item Crafting
                </span>
              </div>
              <ul className="min-w-0 flex-1 divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                {linkedMundaneRecipes.map((rec) => {
                  const isParent = isSecondary && rec.id === parentMundaneRecipeId;
                  const isClickable =
                    isParent ||
                    (Boolean(onSelectMundaneRecipe) &&
                      (canSelectMundaneRecipe
                        ? canSelectMundaneRecipe(rec)
                        : true));

                  const rowInner = (
                    <>
                      <div className="min-w-0 text-left">
                        <p
                          className={`text-sm font-medium ${
                            isClickable
                              ? 'text-[#800020] group-hover:underline'
                              : 'text-[#1C1917]'
                          }`}
                        >
                          {rec.name}{' '}
                          <span className="font-mono text-xs font-normal text-[#800020] tabular-nums">
                            ({rec.cost})
                          </span>
                        </p>
                        <p className="line-clamp-1 text-xs italic text-[#6B6560]">
                          {rec.effectNl}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 sm:text-right">
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#6B6560]">
                            {isParent ? 'Currently open' : 'Voorwerp'}
                          </p>
                          <p className="font-mono text-[9px] italic text-[#8C847B]">
                            {isParent ? 'Return to recipe' : 'Mundane Recipe'}
                          </p>
                        </div>
                        {isClickable &&
                          (isParent ? (
                            <ArrowLeft className="h-3.5 w-3.5 text-[#800020]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                          ))}
                      </div>
                    </>
                  );

                  return (
                    <li key={rec.id}>
                      {isClickable ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (isParent) {
                              onClose();
                            } else {
                              onSelectMundaneRecipe?.(rec);
                            }
                          }}
                          className="group flex w-full flex-col justify-between gap-1 px-3.5 py-2.5 text-left transition-colors hover:bg-white sm:flex-row sm:items-center sm:gap-4"
                        >
                          {rowInner}
                        </button>
                      ) : (
                        <div className="flex flex-col justify-between gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
                          {rowInner}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isSecondary && isCommittee && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
            )}
            {!isSecondary && isCommittee && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
            {!isSecondary && activeProposal && onOpenProposal && (
              <button
                type="button"
                onClick={() => onOpenProposal(activeProposal.id)}
                className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
              >
                <span>
                  Proposal (
                  {activeProposal.status === 'Draft' ? 'Draft' : 'In Review'})
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
          >
            {isSecondary ? 'Back' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface SpellTechniqueDetailModalProps {
  entry: SpellTechniqueEntry;
  matchedSkill: SkillEntry | null;
  spellDefinitions?: SpellTypeEntry[];
  isSecondary?: boolean;
  parentSkillId?: string;
  onClose: () => void;
  onSelectSkill?: (skill: SkillEntry) => void;
  onSelectDefinition?: (def: DefinitionModalState) => void;
  isCommittee?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  activeProposal?: RulesetItem | null;
  onOpenProposal?: (ruleId: string) => void;
}

export const SpellTechniqueDetailModal: React.FC<
  SpellTechniqueDetailModalProps
> = ({
  entry,
  matchedSkill,
  spellDefinitions = SPELL_DEFINITIONS,
  isSecondary = false,
  parentSkillId,
  onClose,
  onSelectSkill,
  onSelectDefinition,
  isCommittee = false,
  onEdit,
  onDelete,
  activeProposal,
  onOpenProposal,
}) => {
  const [internalDefinition, setInternalDefinition] =
    useState<DefinitionModalState | null>(null);

  useEffect(() => {
    if (!internalDefinition) return;
    const handleCaptureKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        setInternalDefinition(null);
      }
    };
    window.addEventListener('keydown', handleCaptureKeyDown, true);
    return () =>
      window.removeEventListener('keydown', handleCaptureKeyDown, true);
  }, [internalDefinition]);

  const openDefinition = (def: DefinitionModalState) => {
    if (onSelectDefinition) {
      onSelectDefinition(def);
    } else {
      setInternalDefinition(def);
    }
  };

  const matchedRange = findRangeDefinition(entry, spellDefinitions);
  const matchedDuration = findDurationDefinition(entry, spellDefinitions);
  const typeLabel = getAbilityTypeLabel(entry);
  const sectionTitle =
    entry.kind === 'spells'
      ? entry.tier === 'basic'
        ? 'Basic Spells'
        : 'Extra Spells'
      : entry.tier === 'basic'
      ? 'Basic Techniques'
      : 'Extra Techniques';

  const isParentSkill =
    isSecondary && Boolean(matchedSkill && matchedSkill.id === parentSkillId);
  const canClickSkill =
    Boolean(matchedSkill) && (isParentSkill || (!isSecondary && Boolean(onSelectSkill)));

  return (
    <>
      <div
        className={`fixed inset-0 ${
          isSecondary ? 'z-[55]' : 'z-50'
        } flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]`}
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={
            isSecondary
              ? 'linked-spell-detail-modal-title'
              : 'spell-detail-modal-title'
          }
          className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
            <div className="min-w-0 space-y-0.5">
              {isSecondary && (
                <button
                  type="button"
                  onClick={onClose}
                  className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#800020] hover:underline"
                >
                  <ArrowLeft className="h-3 w-3" />
                  <span>Back to previous</span>
                </button>
              )}
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                Spells &amp; Techniques · {sectionTitle}
              </p>
              <h3
                id={
                  isSecondary
                    ? 'linked-spell-detail-modal-title'
                    : 'spell-detail-modal-title'
                }
                className="font-serif text-2xl font-semibold text-[#1C1917]"
              >
                {entry.nameNl}{' '}
                <span className="font-mono text-base font-normal text-[#800020]">
                  (Lvl {entry.level})
                </span>
              </h3>
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
                ({entry.nameEn})
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-3">
              <div className="text-right">
                <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                  Lvl {entry.level} · {entry.manaCost}
                </p>
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6560]">
                  mana / kosten
                </p>
                <p className="font-mono text-[9px] italic text-[#8C847B]">
                  {entry.level === 4
                    ? 'Level D variable cost'
                    : entry.manaCost === entry.level
                    ? 'standard mana cost'
                    : 'custom mana cost'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close entry details"
                className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="space-y-4 overflow-y-auto px-6 py-5">
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-32 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                  Vaardigheid
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Skill
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                {matchedSkill && canClickSkill ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (isParentSkill) {
                        onClose();
                      } else {
                        onSelectSkill?.(matchedSkill);
                      }
                    }}
                    className="group inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-1.5 text-left transition-colors hover:border-[#800020]/40 hover:bg-white"
                    title={
                      isParentSkill
                        ? `Return to ${matchedSkill.nameNl}`
                        : `View skill ${matchedSkill.nameNl}`
                    }
                  >
                    <div>
                      <p className="text-sm font-medium text-[#800020] group-hover:underline">
                        {matchedSkill.nameNl}
                      </p>
                      {matchedSkill.nameEn && (
                        <p className="text-xs italic text-[#6B6560]">
                          {formatSkillEnLabel(matchedSkill)}
                        </p>
                      )}
                    </div>
                    {isParentSkill ? (
                      <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-[#800020]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                    )}
                  </button>
                ) : (
                  <>
                    <p className="text-sm font-medium text-[#1C1917]">
                      {matchedSkill ? matchedSkill.nameNl : entry.skillId}
                    </p>
                    {matchedSkill?.nameEn && (
                      <p className="text-xs italic text-[#6B6560]">
                        {formatSkillEnLabel(matchedSkill)}
                      </p>
                    )}
                  </>
                )}
                <p className="pt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C847B]">
                  {typeLabel.nl} · {typeLabel.en}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-32 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                  Incantatie
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Incantation
                </span>
              </div>
              <p className="min-w-0 flex-1 font-serif text-lg italic leading-snug text-[#1C1917]">
                {entry.incantationPart1},{' '}
                <span className="text-[#444444]">{entry.incantationPart2}</span>
              </p>
            </div>

            <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="w-32 shrink-0">
                <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                  Omschrijving
                </span>
                <span className="block font-mono text-[10px] italic text-[#8C847B]">
                  Description
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-sm leading-relaxed text-[#444444]">
                  {entry.descriptionNl}
                </p>
                {entry.descriptionEn && (
                  <p className="text-xs italic leading-relaxed text-[#6B6560]">
                    {entry.descriptionEn}
                  </p>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-sm border border-[#EBE6DF] bg-[#EBE6DF] sm:grid-cols-3">
              <div className="bg-[#FAF9F7] px-4 py-3">
                <dt>
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]">
                    Type
                  </span>
                  <span className="block font-mono text-[9px] italic text-[#8C847B]">
                    Type
                  </span>
                </dt>
                <dd className="mt-1.5 flex flex-col items-start gap-1">
                  {entry.spellTypes.map((typeName) => {
                    const matched = findSpellType(typeName, spellDefinitions);
                    if (!matched) {
                      return (
                        <span
                          key={typeName}
                          className="text-xs font-medium text-[#1C1917]"
                        >
                          {typeName}
                        </span>
                      );
                    }
                    return (
                      <button
                        key={typeName}
                        type="button"
                        onClick={() =>
                          openDefinition({
                            entry: matched,
                            sourceLabel: `Definitions · ${matched.ruleCategory}`,
                          })
                        }
                        className="text-left"
                      >
                        <span className="block text-xs font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 hover:decoration-[#800020]">
                          {matched.name}
                        </span>
                        {matched.nameEn && matched.nameEn !== matched.name && (
                          <span className="block text-[11px] italic text-[#6B6560]">
                            {matched.nameEn}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </dd>
              </div>

              <div className="bg-[#FAF9F7] px-4 py-3">
                <dt>
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]">
                    Afstand
                  </span>
                  <span className="block font-mono text-[9px] italic text-[#8C847B]">
                    Range
                  </span>
                </dt>
                <dd className="mt-1.5">
                  {matchedRange ? (
                    <button
                      type="button"
                      onClick={() =>
                        openDefinition({
                          entry: matchedRange,
                          sourceLabel: `Definitions · ${matchedRange.ruleCategory}`,
                        })
                      }
                      className="text-left"
                    >
                      <span className="block text-xs font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 hover:decoration-[#800020]">
                        {entry.rangeNl}
                      </span>
                      <span className="block text-[11px] italic text-[#6B6560]">
                        {entry.rangeEn}
                      </span>
                    </button>
                  ) : (
                    <div>
                      <span className="block text-xs font-medium text-[#1C1917]">
                        {entry.rangeNl}
                      </span>
                      <span className="block text-[11px] italic text-[#6B6560]">
                        {entry.rangeEn}
                      </span>
                    </div>
                  )}
                </dd>
              </div>

              <div className="bg-[#FAF9F7] px-4 py-3">
                <dt>
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]">
                    Duur
                  </span>
                  <span className="block font-mono text-[9px] italic text-[#8C847B]">
                    Duration
                  </span>
                </dt>
                <dd className="mt-1.5">
                  {matchedDuration ? (
                    <button
                      type="button"
                      onClick={() =>
                        openDefinition({
                          entry: matchedDuration,
                          sourceLabel: `Definitions · ${matchedDuration.ruleCategory}`,
                        })
                      }
                      className="text-left"
                    >
                      <span className="block text-xs font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 hover:decoration-[#800020]">
                        {entry.durationNl}
                      </span>
                      <span className="block text-[11px] italic text-[#6B6560]">
                        {entry.durationEn}
                      </span>
                    </button>
                  ) : (
                    <div>
                      <span className="block text-xs font-medium text-[#1C1917]">
                        {entry.durationNl}
                      </span>
                      <span className="block text-[11px] italic text-[#6B6560]">
                        {entry.durationEn}
                      </span>
                    </div>
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {!isSecondary && isCommittee && onEdit && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
              )}
              {!isSecondary && isCommittee && onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              )}
              {!isSecondary && activeProposal && onOpenProposal && (
                <button
                  type="button"
                  onClick={() => onOpenProposal(activeProposal.id)}
                  className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                >
                  <span>
                    Proposal (
                    {activeProposal.status === 'Draft' ? 'Draft' : 'In Review'})
                  </span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
            >
              {isSecondary ? 'Back' : 'Close'}
            </button>
          </div>
        </div>
      </div>

      {/* Standalone Definition Sub-Modal when used outside SpellsTechniquesSection */}
      {internalDefinition && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setInternalDefinition(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="linked-spell-definition-modal-title"
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                  {internalDefinition.sourceLabel}
                </p>
                <h3
                  id="linked-spell-definition-modal-title"
                  className="font-serif text-2xl font-semibold text-[#1C1917]"
                >
                  {internalDefinition.entry.name}
                </h3>
                {internalDefinition.entry.nameEn &&
                  internalDefinition.entry.nameEn !==
                    internalDefinition.entry.name && (
                    <p className="font-mono text-xs italic text-[#6B6560]">
                      {internalDefinition.entry.nameEn}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setInternalDefinition(null)}
                aria-label="Close definition details"
                className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 overflow-y-auto px-6 py-5">
              <p className="whitespace-pre-line text-sm leading-relaxed text-[#444444]">
                {internalDefinition.entry.descriptionNl}
              </p>
              {internalDefinition.entry.descriptionEn && (
                <p className="whitespace-pre-line border-t border-[#EBE6DF] pt-3 text-xs italic leading-relaxed text-[#6B6560]">
                  {internalDefinition.entry.descriptionEn}
                </p>
              )}
            </div>
            <div className="flex justify-end border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
              <button
                type="button"
                onClick={() => setInternalDefinition(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface RecipeDetailModalProps {
  recipe: AlchemyRecipe;
  matchedSkill: SkillEntry | null;
  isSecondary?: boolean;
  parentSkillId?: string;
  onClose: () => void;
  onSelectSkill?: (skill: SkillEntry) => void;
  isCommittee?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  activeProposal?: RulesetItem | null;
  onOpenProposal?: (ruleId: string) => void;
}

export const RecipeDetailModal: React.FC<RecipeDetailModalProps> = ({
  recipe,
  matchedSkill,
  isSecondary = false,
  parentSkillId,
  onClose,
  onSelectSkill,
  isCommittee = false,
  onEdit,
  onDelete,
  activeProposal,
  onOpenProposal,
}) => {
  const isParentSkill =
    isSecondary && Boolean(matchedSkill && matchedSkill.id === parentSkillId);
  const canClickSkill =
    Boolean(matchedSkill) &&
    (isParentSkill || (!isSecondary && Boolean(onSelectSkill)));

  return (
    <div
      className={`fixed inset-0 ${
        isSecondary ? 'z-[55]' : 'z-50'
      } flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          isSecondary
            ? 'linked-recipe-detail-modal-title'
            : 'recipe-detail-modal-title'
        }
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
          <div className="min-w-0 space-y-0.5">
            {isSecondary && (
              <button
                type="button"
                onClick={onClose}
                className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#800020] hover:underline"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back to previous</span>
              </button>
            )}
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
              Alchemy &amp; Herbs · Concoction Recipes
            </p>
            <h3
              id={
                isSecondary
                  ? 'linked-recipe-detail-modal-title'
                  : 'recipe-detail-modal-title'
              }
              className="font-serif text-2xl font-semibold text-[#1C1917]"
            >
              {recipe.name}{' '}
              <span className="font-mono text-base font-normal text-[#800020]">
                (Tier {recipe.tier})
              </span>
            </h3>
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
              {matchedSkill ? matchedSkill.nameNl : recipe.skill}
            </p>
          </div>
          <div className="flex shrink-0 items-start gap-3">
            <div className="text-right">
              <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                {recipe.inspiration}
              </p>
              <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6560]">
                inspiratie
              </p>
              <p className="font-mono text-[9px] italic text-[#8C847B]">
                inspiration
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recipe details"
              className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Vaardigheid
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Skill
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              {matchedSkill && canClickSkill ? (
                <button
                  type="button"
                  onClick={() => {
                    if (isParentSkill) {
                      onClose();
                    } else {
                      onSelectSkill?.(matchedSkill);
                    }
                  }}
                  className="group inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-1.5 text-left transition-colors hover:border-[#800020]/40 hover:bg-white"
                  title={
                    isParentSkill
                      ? `Return to ${matchedSkill.nameNl}`
                      : `View skill ${matchedSkill.nameNl}`
                  }
                >
                  <div>
                    <p className="text-sm font-medium text-[#800020] group-hover:underline">
                      {matchedSkill.nameNl}
                    </p>
                    {matchedSkill.nameEn && (
                      <p className="text-xs italic text-[#6B6560]">
                        {formatSkillEnLabel(matchedSkill)}
                      </p>
                    )}
                  </div>
                  {isParentSkill ? (
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-[#800020]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                  )}
                </button>
              ) : (
                <>
                  <p className="text-sm font-medium text-[#1C1917]">
                    {matchedSkill ? matchedSkill.nameNl : recipe.skill}
                  </p>
                  {matchedSkill?.nameEn && (
                    <p className="text-xs italic text-[#6B6560]">
                      {formatSkillEnLabel(matchedSkill)}
                    </p>
                  )}
                </>
              )}
              <p className="pt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C847B]">
                Tier {recipe.tier} · {matchedSkill?.category === 'extra' ? 'Extra Skill' : 'Basic Skill'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Kruiden
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Herbs
              </span>
            </div>
            <div className="min-w-0 flex-1">
              {recipe.herbs.length > 0 ? (
                <p className="text-sm font-medium text-[#1C1917]">
                  {recipe.herbs.join(', ')}
                </p>
              ) : (
                <p className="text-sm italic text-[#6B6560]">
                  Geen kruiden vereist / No herbs required
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Effect
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Effect
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm leading-relaxed text-[#444444]">
                {recipe.effectNl}
              </p>
              {recipe.effectEn && (
                <p className="text-xs italic leading-relaxed text-[#6B6560]">
                  {recipe.effectEn}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isSecondary && isCommittee && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
            )}
            {!isSecondary && isCommittee && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
            {!isSecondary && activeProposal && onOpenProposal && (
              <button
                type="button"
                onClick={() => onOpenProposal(activeProposal.id)}
                className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
              >
                <span>
                  Proposal (
                  {activeProposal.status === 'Draft' ? 'Draft' : 'In Review'})
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
          >
            {isSecondary ? 'Back' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface MaterialDetailModalProps {
  material: CraftingMaterial;
  matchedSkill: SkillEntry | null;
  recipes: MundaneCraftRecipe[];
  proposedRecipes?: RulesetItem[];
  isSecondary?: boolean;
  parentSkillId?: string;
  onClose: () => void;
  onSelectSkill?: (skill: SkillEntry) => void;
  onSelectRecipe?: (recipe: MundaneCraftRecipe) => void;
  isCommittee?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  activeProposal?: RulesetItem | null;
  onOpenProposal?: (ruleId: string) => void;
}

export const MaterialDetailModal: React.FC<MaterialDetailModalProps> = ({
  material,
  matchedSkill,
  recipes,
  proposedRecipes = [],
  isSecondary = false,
  parentSkillId,
  onClose,
  onSelectSkill,
  onSelectRecipe,
  isCommittee = false,
  onEdit,
  onDelete,
  activeProposal,
  onOpenProposal,
}) => {
  const isParentSkill =
    isSecondary && Boolean(matchedSkill && matchedSkill.id === parentSkillId);
  const canClickSkill =
    Boolean(matchedSkill) &&
    (isParentSkill || (!isSecondary && Boolean(onSelectSkill)));
  const book = parseCraftBook(material.requiredSkill);
  const tier = parseCraftTier(material.requiredSkill);
  const nameEn =
    material.name === 'Extra Creativiteit' ? 'Extra Creativity' : null;

  return (
    <div
      className={`fixed inset-0 ${
        isSecondary ? 'z-[55]' : 'z-50'
      } flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          isSecondary ? 'linked-material-modal-title' : 'material-modal-title'
        }
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
          <div className="space-y-1">
            {isSecondary && (
              <button
                type="button"
                onClick={onClose}
                className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#800020] hover:underline"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back to previous</span>
              </button>
            )}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {material.rarity && (
                <span
                  className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${
                    material.rarity === 'Common'
                      ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]'
                      : material.rarity === 'Scarce'
                      ? 'border-[#D97706]/30 bg-[#D97706]/5 text-[#B45309]'
                      : 'border-[#800020]/30 bg-[#800020]/5 text-[#800020]'
                  }`}
                >
                  {material.rarity}
                </span>
              )}
              <span className="text-[#6B6560]">
                {book}
                {tier !== '—' && (
                  <>
                    {' · '}
                    <span className="font-mono">{tier}</span>
                  </>
                )}
              </span>
              <span className="text-[#EBE6DF]">·</span>
              <span className="font-mono font-semibold text-[#800020] tabular-nums">
                +{material.imbueCap} Cap / unit
              </span>
            </div>
            <h2
              id={
                isSecondary
                  ? 'linked-material-modal-title'
                  : 'material-modal-title'
              }
              className="font-serif text-2xl font-bold text-[#1C1917]"
            >
              {material.name}
            </h2>
            {nameEn && (
              <p className="text-xs italic text-[#6B6560]">{nameEn}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Linked Skill */}
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Primaire vaardigheid
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Primary Skill
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              {matchedSkill && canClickSkill ? (
                <button
                  type="button"
                  onClick={() => {
                    if (isParentSkill) {
                      onClose();
                    } else {
                      onSelectSkill?.(matchedSkill);
                    }
                  }}
                  className="group inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-1.5 text-left transition-colors hover:border-[#800020]/40 hover:bg-white"
                  title={
                    isParentSkill
                      ? `Return to ${matchedSkill.nameNl}`
                      : `View skill ${matchedSkill.nameNl}`
                  }
                >
                  <div>
                    <p className="text-sm font-medium text-[#800020] group-hover:underline">
                      {matchedSkill.nameNl}
                    </p>
                    {matchedSkill.nameEn && (
                      <p className="text-xs italic text-[#6B6560]">
                        {formatSkillEnLabel(matchedSkill)}
                      </p>
                    )}
                  </div>
                  {isParentSkill ? (
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-[#800020]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                  )}
                </button>
              ) : (
                <>
                  <p className="text-sm font-medium text-[#1C1917]">
                    {matchedSkill ? matchedSkill.nameNl : material.requiredSkill}
                  </p>
                  <p className="text-xs italic text-[#6B6560]">
                    {matchedSkill
                      ? formatSkillEnLabel(matchedSkill)
                      : getCraftSkillEn(material.requiredSkill)}
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Metadata Grid */}
          <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-3">
            <div>
              <p className="font-mono text-[10px] uppercase text-[#6B6560]">
                Primary Skill
              </p>
              <p className="mt-0.5 font-medium text-[#1C1917]">
                {material.requiredSkill}
              </p>
              <p className="text-[11px] italic text-[#6B6560]">
                {getCraftSkillEn(material.requiredSkill)}
              </p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase text-[#6B6560]">
                Insp / unit
              </p>
              <p className="mt-0.5 font-mono text-[#444444] tabular-nums">
                {material.inspirationCost}
              </p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase text-[#6B6560]">
                Imbue Cap / unit
              </p>
              <p className="mt-0.5 font-mono text-[#800020] tabular-nums">
                +{material.imbueCap}
              </p>
            </div>
          </div>

          {/* Known Recipes */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
              Known Recipes for {material.name} ({recipes.length})
            </p>

            {recipes.length === 0 ? (
              <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-6 text-center text-xs text-[#6B6560]">
                No mundane crafting recipes are listed for this material.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <th className="py-2 pl-3.5 pr-2 font-semibold">Name</th>
                      <th className="px-2.5 py-2 font-semibold">
                        Skill (NL / EN)
                      </th>
                      <th className="px-2.5 py-2 font-semibold">Insp.</th>
                      <th className="px-2.5 py-2 font-semibold">Materials</th>
                      <th className="py-2 pl-2.5 pr-3.5 font-semibold">
                        Effect (NL / EN)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {recipes.map((rec) => (
                      <tr
                        key={rec.id}
                        onClick={
                          !isSecondary && onSelectRecipe
                            ? () => onSelectRecipe(rec)
                            : undefined
                        }
                        className={
                          !isSecondary && onSelectRecipe
                            ? 'group cursor-pointer transition-colors hover:bg-[#FAF9F7]'
                            : undefined
                        }
                      >
                        <td className="whitespace-nowrap py-2.5 pl-3.5 pr-2 font-semibold text-[#1C1917] group-hover:text-[#800020]">
                          {rec.name}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5">
                          <p className="font-medium text-[#1C1917]">
                            {rec.requiredSkill}
                          </p>
                          <p className="mt-0.5 italic text-[#6B6560]">
                            {getCraftSkillEn(rec.requiredSkill)}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[#800020] tabular-nums">
                          {parseCraftInsp(rec.cost)}
                        </td>
                        <td className="px-2.5 py-2.5 text-[#444444]">
                          {parseCraftMaterials(rec.cost)}
                        </td>
                        <td className="py-2.5 pl-2.5 pr-3.5 leading-relaxed">
                          <p className="whitespace-pre-line text-[#444444]">
                            {rec.effectNl}
                          </p>
                          <p className="mt-0.5 whitespace-pre-line italic text-[#6B6560]">
                            {rec.effectEn}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!isSecondary && proposedRecipes.length > 0 && (
            <div className="space-y-2 border-t border-[#EBE6DF] pt-4">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                Proposed Mundane Recipes Linking {material.name} (
                {proposedRecipes.length})
              </p>
              <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                {proposedRecipes.map((prop) => (
                  <div
                    key={prop.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-[#800020]">
                          {prop.code}
                        </span>
                        <span className="font-medium text-[#1C1917]">
                          {prop.titleNl}
                        </span>
                        <span className="rounded-sm border border-[#EBE6DF] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#6B6560]">
                          {prop.status}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[#6B6560]">
                        {prop.sourceBook}
                      </p>
                    </div>
                    {onOpenProposal && (
                      <button
                        type="button"
                        onClick={() => onOpenProposal(prop.id)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                      >
                        <Megaphone className="h-3 w-3" />
                        <span>Proposal</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isSecondary && isCommittee && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                title="Propose rule change"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
            )}
            {!isSecondary && isCommittee && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                title="Propose deletion"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
            {!isSecondary && activeProposal && onOpenProposal && (
              <button
                type="button"
                onClick={() => onOpenProposal(activeProposal.id)}
                className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
              >
                <span>
                  Proposal (
                  {activeProposal.status === 'Draft' ? 'Draft' : 'In Review'})
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
          >
            {isSecondary ? 'Back' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface MundaneRecipeDetailModalProps {
  recipe: MundaneCraftRecipe;
  matchedSkill: SkillEntry | null;
  isSecondary?: boolean;
  parentSkillId?: string;
  onClose: () => void;
  onSelectSkill?: (skill: SkillEntry) => void;
  isCommittee?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  activeProposal?: RulesetItem | null;
  onOpenProposal?: (ruleId: string) => void;
}

export const MundaneRecipeDetailModal: React.FC<
  MundaneRecipeDetailModalProps
> = ({
  recipe,
  matchedSkill,
  isSecondary = false,
  parentSkillId,
  onClose,
  onSelectSkill,
  isCommittee = false,
  onEdit,
  onDelete,
  activeProposal,
  onOpenProposal,
}) => {
  const isParentSkill =
    isSecondary && Boolean(matchedSkill && matchedSkill.id === parentSkillId);
  const canClickSkill =
    Boolean(matchedSkill) &&
    (isParentSkill || (!isSecondary && Boolean(onSelectSkill)));
  const tier = parseCraftTier(recipe.requiredSkill);
  const inspLabel = parseCraftInsp(recipe.cost);
  const materialsLabel = parseCraftMaterials(recipe.cost);
  const linkedMaterials = findLinkedMaterialsForRecipe(
    recipe.cost,
    recipe.requiredSkill
  );

  return (
    <div
      className={`fixed inset-0 ${
        isSecondary ? 'z-[55]' : 'z-50'
      } flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]`}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          isSecondary
            ? 'linked-mundane-detail-modal-title'
            : 'mundane-detail-modal-title'
        }
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
          <div className="min-w-0 space-y-0.5">
            {isSecondary && (
              <button
                type="button"
                onClick={onClose}
                className="mb-1 inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#800020] hover:underline"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Back to previous</span>
              </button>
            )}
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
              Crafting · Mundane Item Crafting
            </p>
            <h3
              id={
                isSecondary
                  ? 'linked-mundane-detail-modal-title'
                  : 'mundane-detail-modal-title'
              }
              className="font-serif text-2xl font-semibold text-[#1C1917]"
            >
              {recipe.name}{' '}
              {tier !== '—' && (
                <span className="font-mono text-base font-normal text-[#800020]">
                  (Tier {tier})
                </span>
              )}
            </h3>
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
              {matchedSkill ? matchedSkill.nameNl : recipe.requiredSkill}
            </p>
          </div>
          <div className="flex shrink-0 items-start gap-3">
            {inspLabel !== '—' && (
              <div className="text-right">
                <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                  {inspLabel}
                </p>
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6560]">
                  inspiratie
                </p>
                <p className="font-mono text-[9px] italic text-[#8C847B]">
                  inspiration
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close mundane recipe details"
              className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Vaardigheid
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Skill
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              {matchedSkill && canClickSkill ? (
                <button
                  type="button"
                  onClick={() => {
                    if (isParentSkill) {
                      onClose();
                    } else {
                      onSelectSkill?.(matchedSkill);
                    }
                  }}
                  className="group inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-1.5 text-left transition-colors hover:border-[#800020]/40 hover:bg-white"
                  title={
                    isParentSkill
                      ? `Return to ${matchedSkill.nameNl}`
                      : `View skill ${matchedSkill.nameNl}`
                  }
                >
                  <div>
                    <p className="text-sm font-medium text-[#800020] group-hover:underline">
                      {matchedSkill.nameNl}
                    </p>
                    {matchedSkill.nameEn && (
                      <p className="text-xs italic text-[#6B6560]">
                        {formatSkillEnLabel(matchedSkill)}
                      </p>
                    )}
                  </div>
                  {isParentSkill ? (
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-[#800020]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                  )}
                </button>
              ) : (
                <>
                  <p className="text-sm font-medium text-[#1C1917]">
                    {matchedSkill ? matchedSkill.nameNl : recipe.requiredSkill}
                  </p>
                  <p className="text-xs italic text-[#6B6560]">
                    {matchedSkill
                      ? formatSkillEnLabel(matchedSkill)
                      : getCraftSkillEn(recipe.requiredSkill)}
                  </p>
                </>
              )}
              {tier !== '—' && (
                <p className="pt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C847B]">
                  Tier {tier} ·{' '}
                  {matchedSkill?.category === 'extra'
                    ? 'Extra Skill'
                    : 'Basic Skill'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Materialen &amp; Kosten
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Materials &amp; Cost
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="text-sm font-medium text-[#1C1917]">
                {materialsLabel !== '—' ? materialsLabel : recipe.cost}
              </p>
              {linkedMaterials.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {linkedMaterials.map(({ material, matchType }) => (
                    <span
                      key={material.name}
                      className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 text-[11px] text-[#444444]"
                    >
                      <span className="font-medium text-[#1C1917]">
                        {material.name}
                      </span>
                      <span className="font-mono text-[10px] text-[#6B6560]">
                        ({matchType === 'cost' ? 'In cost' : 'Skill & Tier'})
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="w-32 shrink-0">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                Effect
              </span>
              <span className="block font-mono text-[10px] italic text-[#8C847B]">
                Effect
              </span>
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="whitespace-pre-line text-sm leading-relaxed text-[#444444]">
                {recipe.effectNl}
              </p>
              {recipe.effectEn && (
                <p className="whitespace-pre-line text-xs italic leading-relaxed text-[#6B6560]">
                  {recipe.effectEn}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {!isSecondary && isCommittee && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
            )}
            {!isSecondary && isCommittee && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            )}
            {!isSecondary && activeProposal && onOpenProposal && (
              <button
                type="button"
                onClick={() => onOpenProposal(activeProposal.id)}
                className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
              >
                <span>
                  Proposal (
                  {activeProposal.status === 'Draft' ? 'Draft' : 'In Review'})
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
          >
            {isSecondary ? 'Back' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
