import { ImbueInscription, ItemRevision, RulesetItem } from '../types';
import {
  ALCHEMY_RECIPES,
  COMBAT_CALLS,
  CRAFTING_MATERIALS,
  CUSTOM_IMBUE_INSCRIPTIONS,
  GAME_SIGNALS,
  HERBS_DATA,
  IMBUE_INSCRIPTIONS,
  MUNDANE_CRAFT_RECIPES,
} from '../data/larpData';
import {
  buildMaterialCode,
  buildMundaneCode,
  formatMaterialProposalContent,
  formatMundaneProposalContent,
} from './craftingMaterials';
import { buildImbueCode, formatImbueProposalContent } from './imbues';
import {
  GENERAL_DEFINITIONS,
  IMBUE_DEFINITIONS,
  SPELL_DEFINITIONS,
  SPELL_TYPES,
  SpellTypeEntry,
  buildGeneralDefinitionCode,
  buildImbueDefinitionCode,
  buildSpellDefinitionCode,
  buildSpellTypeCode,
} from '../data/spellTypes';
import { inferSpellDefinitionGroup } from '../data/spellDefinitionsSeed';
import {
  MOCK_SPELL_TECHNIQUES,
  SpellTechniqueEntry,
  buildSpellTechniqueCode,
  formatSpellTechniqueBaseline,
} from '../components/SpellsTechniquesSection';
import {
  MOCK_SKILLS,
  SKILL_DEFINITIONS,
  SkillEntry,
  buildSkillCode,
  buildSkillDefinitionCode,
  formatSkillBaseline,
} from '../data/skills';
import { SKILL_POINTS_SEED_ITEMS } from '../data/skillPoints';
import type { ContentBlockEntry } from '../data/contentPagesSeed';

export interface ProposalBaselineDomainData {
  skills?: SkillEntry[];
  spellDefinitions?: SpellTypeEntry[];
  spellTechniques?: SpellTechniqueEntry[];
  contentBlocks?: ContentBlockEntry[];
  imbues?: ImbueInscription[];
}

export interface DiffToken {
  type: 'same' | 'added' | 'removed';
  value: string;
}

export function computeWordDiff(
  before: string,
  after: string
): {
  tokens: DiffToken[];
  addedWords: number;
  removedWords: number;
} {
  if (before === after) {
    return {
      tokens: before ? [{ type: 'same', value: before }] : [],
      addedWords: 0,
      removedWords: 0,
    };
  }
  if (!before) {
    const addedWords = after.trim() ? after.trim().split(/\s+/).length : 0;
    return { tokens: [{ type: 'added', value: after }], addedWords, removedWords: 0 };
  }
  if (!after) {
    const removedWords = before.trim() ? before.trim().split(/\s+/).length : 0;
    return { tokens: [{ type: 'removed', value: before }], addedWords: 0, removedWords };
  }

  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);

  // Fallback for very long passages to keep UI instant
  if (a.length * b.length > 160000) {
    return {
      tokens: [
        { type: 'removed', value: before },
        { type: 'added', value: after },
      ],
      addedWords: after.trim().split(/\s+/).length,
      removedWords: before.trim().split(/\s+/).length,
    };
  }

  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const raw: DiffToken[] = [];
  let i = 0;
  let j = 0;
  let addedWords = 0;
  let removedWords = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'same', value: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      if (a[i].trim()) removedWords++;
      raw.push({ type: 'removed', value: a[i] });
      i++;
    } else {
      if (b[j].trim()) addedWords++;
      raw.push({ type: 'added', value: b[j] });
      j++;
    }
  }
  while (i < m) {
    if (a[i].trim()) removedWords++;
    raw.push({ type: 'removed', value: a[i] });
    i++;
  }
  while (j < n) {
    if (b[j].trim()) addedWords++;
    raw.push({ type: 'added', value: b[j] });
    j++;
  }

  // Merge adjacent tokens of the same type for clean rendering
  const tokens: DiffToken[] = [];
  for (const t of raw) {
    const prev = tokens[tokens.length - 1];
    if (prev && prev.type === t.type) {
      prev.value += t.value;
    } else {
      tokens.push({ ...t });
    }
  }

  return { tokens, addedWords, removedWords };
}

const HERB_SKILL_EN: Record<string, string> = {
  'Genezende Dranken': 'Healing Potions',
  'Kruiden Elixers': 'Herbal Elixirs',
  'Magische Elixers': 'Magical Elixirs',
  'Hallucinerende Elixers': 'Hallucinogenic Elixirs',
  Giffen: 'Poisons',
  'Meerdere vaardigheden': 'Multiple skills',
  'Meerdere boeken': 'Multiple skills',
};

export function isDeletionProposal(item: Pick<RulesetItem, 'code' | 'tags'>): boolean {
  return (
    item.code.toUpperCase().endsWith('-DEL') ||
    item.tags.some((t) => t.toLowerCase() === 'removal proposal')
  );
}

export function isDeletionRevision(
  rev: Pick<ItemRevision, 'itemCode' | 'changeType' | 'summary'>,
  linkedItem?: Pick<RulesetItem, 'code' | 'tags'> | null
): boolean {
  if (rev.changeType === 'Deleted') return true;
  if (rev.itemCode.toUpperCase().endsWith('-DEL')) return true;
  if (linkedItem && isDeletionProposal(linkedItem)) return true;
  return /^Proposed deletion of/i.test(rev.summary);
}

export function resolveProposalBaseline(
  item: RulesetItem,
  allItems: RulesetItem[] = [],
  revisions: ItemRevision[] = [],
  domainData?: ProposalBaselineDomainData
): { beforeNl: string; beforeEn: string } {
  const codeUpper = item.code.toUpperCase();
  const baseCode = codeUpper.endsWith('-DEL') ? codeUpper.slice(0, -4) : codeUpper;
  const isDel = isDeletionProposal(item);
  const skillsPool =
    domainData?.skills && domainData.skills.length > 0
      ? domainData.skills
      : MOCK_SKILLS;
  const allDefinitionsPool = domainData?.spellDefinitions ?? [];
  const spellTypesPool =
    allDefinitionsPool.length > 0
      ? allDefinitionsPool.filter(
          (d) =>
            (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) === 'spell_casting'
        )
      : SPELL_TYPES;
  const spellDefsPool =
    allDefinitionsPool.length > 0
      ? allDefinitionsPool.filter(
          (d) =>
            (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) === 'spell_definition'
        )
      : SPELL_DEFINITIONS;
  const skillDefsPool =
    allDefinitionsPool.length > 0
      ? allDefinitionsPool.filter(
          (d) =>
            (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) === 'skill_definition'
        )
      : SKILL_DEFINITIONS;
  const generalDefsPool =
    allDefinitionsPool.length > 0
      ? allDefinitionsPool.filter(
          (d) =>
            (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) === 'general_definition'
        )
      : GENERAL_DEFINITIONS;
  const imbueDefsPool =
    allDefinitionsPool.length > 0
      ? allDefinitionsPool.filter(
          (d) =>
            (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) === 'imbue_definition'
        )
      : IMBUE_DEFINITIONS;
  const imbuesPool =
    domainData?.imbues && domainData.imbues.length > 0
      ? domainData.imbues
      : [...IMBUE_INSCRIPTIONS, ...CUSTOM_IMBUE_INSCRIPTIONS];

  // 1. Check matching Combat Call
  if (baseCode.startsWith('VA-CALL-')) {
    const callSlug = baseCode.replace('VA-CALL-', '');
    const call =
      COMBAT_CALLS.find(
        (c) =>
          c.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) === callSlug ||
          item.tags.some((t) => t.toLowerCase() === c.name.toLowerCase())
      ) ?? null;
    if (call) {
      if (isDel || item.contentNl.startsWith('Type:')) {
        return {
          beforeNl: `Type: ${call.type}\nDamage/Duration: ${call.damageOrDuration}\n\n${call.descriptionNl}`,
          beforeEn: `Type: ${call.type}\nDamage/Duration: ${call.damageOrDurationEn}\n\n${call.descriptionEn}`,
        };
      }
      return {
        beforeNl: call.descriptionNl,
        beforeEn: call.descriptionEn,
      };
    }
  }

  // 2. Check matching Safety / Field Signal
  if (baseCode.startsWith('VA-SIG-')) {
    const sigSlug = baseCode.replace('VA-SIG-', '');
    const sig =
      GAME_SIGNALS.find(
        (s) =>
          s.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) === sigSlug ||
          item.tags.some((t) => t.toLowerCase() === s.name.toLowerCase())
      ) ?? null;
    if (sig) {
      if (isDel || item.contentNl.startsWith('Who can call:')) {
        return {
          beforeNl: `Who can call: ${sig.whoCanCall}\n\n${sig.descriptionNl}`,
          beforeEn: `Who can call: ${sig.whoCanCall}\n\n${sig.descriptionEn}`,
        };
      }
      return {
        beforeNl: sig.descriptionNl,
        beforeEn: sig.descriptionEn,
      };
    }
  }

  // 3. Check matching Herb (ignore VA-HERB-NEW- proposals)
  if (baseCode.startsWith('VA-HERB-') && !baseCode.startsWith('VA-HERB-NEW-')) {
    const herbSlug = baseCode.replace('VA-HERB-', '');
    const herb =
      HERBS_DATA.find(
        (h) =>
          h.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) === herbSlug ||
          item.tags.some((t) => t.toLowerCase() === h.name.toLowerCase())
      ) ?? null;
    if (herb) {
      if (isDel || item.contentNl.startsWith('Zeldzaamheid:')) {
        return {
          beforeNl: `Zeldzaamheid: ${herb.rarity}\nPrimaire vaardigheid: ${herb.primarySkill}\nInspiratie-ruil: ${
            herb.replacesInspirationAt ? `${herb.replacesInspirationAt}:1` : 'Niet ruilbaar'
          }\n\n${herb.loreNl}`,
          beforeEn: `Rarity: ${herb.rarity}\nPrimary skill: ${
            HERB_SKILL_EN[herb.primarySkill] ?? herb.primarySkill
          }\nInspiration swap: ${
            herb.replacesInspirationAt ? `${herb.replacesInspirationAt}:1` : 'Not swappable'
          }\n\n${herb.loreEn}`,
        };
      }
      return {
        beforeNl: herb.loreNl,
        beforeEn: herb.loreEn,
      };
    }
  }

  // 4. Check matching Alchemy Recipe (ignore VA-ALC-NEW- proposals)
  if (baseCode.startsWith('VA-ALC-') && !baseCode.startsWith('VA-ALC-NEW-')) {
    const recSlug = baseCode.replace('VA-ALC-', '');
    const rec =
      ALCHEMY_RECIPES.find(
        (r) =>
          r.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) === recSlug ||
          item.tags.some((t) => t.toLowerCase() === r.name.toLowerCase())
      ) ?? null;
    if (rec) {
      if (
        isDel ||
        item.contentNl.startsWith('Vaardigheid:') ||
        item.contentNl.startsWith('Boek:')
      ) {
        const linkedSkill = skillsPool.find((s) => s.id === rec.skillId);
        const skillLabelNl = linkedSkill ? linkedSkill.nameNl : `${rec.skill} ${rec.tier}`;
        const skillLabelEn = linkedSkill
          ? linkedSkill.nameEn.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
          : `${HERB_SKILL_EN[rec.skill] ?? rec.skill} ${rec.tier}`;
        return {
          beforeNl: `Vaardigheid: ${skillLabelNl}\nInspiratie: ${rec.inspiration}\nKruiden: ${
            rec.herbs.length > 0 ? rec.herbs.join(', ') : 'Geen'
          }\n\n${rec.effectNl}`,
          beforeEn: `Skill: ${skillLabelEn}\nInspiration: ${
            rec.inspiration
          }\nHerbs: ${rec.herbs.length > 0 ? rec.herbs.join(', ') : 'None'}\n\n${rec.effectEn}`,
        };
      }
      return {
        beforeNl: rec.effectNl,
        beforeEn: rec.effectEn,
      };
    }
  }

  // 5. Check matching Crafting Material (ignore VA-MAT-NEW- proposals)
  if (baseCode.startsWith('VA-MAT-') && !baseCode.startsWith('VA-MAT-NEW-')) {
    const mat =
      CRAFTING_MATERIALS.find(
        (m) =>
          buildMaterialCode(m.name) === baseCode ||
          item.tags.some((t) => t.toLowerCase() === m.name.toLowerCase())
      ) ?? null;
    if (mat) {
      const formatted = formatMaterialProposalContent({
        name: mat.name,
        nameEn: mat.name === 'Extra Creativiteit' ? 'Extra Creativity' : undefined,
        requiredSkill: mat.requiredSkill,
        inspirationCost: mat.inspirationCost,
        imbueCap: mat.imbueCap,
      });
      return {
        beforeNl: formatted.contentNl,
        beforeEn: formatted.contentEn,
      };
    }
  }

  // 6. Check matching Mundane Craft Recipe (ignore VA-MCR-NEW- proposals)
  if (baseCode.startsWith('VA-MCR-') && !baseCode.startsWith('VA-MCR-NEW-')) {
    const rec =
      MUNDANE_CRAFT_RECIPES.find(
        (r) =>
          buildMundaneCode(r.name, r.cost) === baseCode ||
          item.tags.some(
            (t) => t.toLowerCase() === `${r.name} (${r.cost})`.toLowerCase()
          )
      ) ?? null;
    if (rec) {
      const formatted = formatMundaneProposalContent({
        name: rec.name,
        requiredSkill: rec.requiredSkill,
        cost: rec.cost,
        effectNl: rec.effectNl,
        effectEn: rec.effectEn,
      });
      return {
        beforeNl: formatted.contentNl,
        beforeEn: formatted.contentEn,
      };
    }
  }

  // 7. Check matching Imbue Inscription (ignore VA-IMB-NEW- proposals)
  if (baseCode.startsWith('VA-IMB-') && !baseCode.startsWith('VA-IMB-NEW-')) {
    const imb =
      imbuesPool.find(
        (ins) =>
          buildImbueCode(ins.name) === baseCode ||
          buildImbueCode(ins.name, { isCustom: true }) === baseCode ||
          item.tags.some((t) => t.toLowerCase() === ins.name.toLowerCase())
      ) ?? null;
    if (imb) {
      const isCustom =
        imb.isCustom ?? CUSTOM_IMBUE_INSCRIPTIONS.some((c) => c.name === imb.name);
      const formatted = formatImbueProposalContent({
        name: imb.name,
        nameEn: imb.nameEn,
        type: imb.type,
        costText: imb.costText,
        effectNl: imb.effectNl,
        effectEn: imb.effectEn,
        requirementsNl: imb.requirementsNl,
        requirementsEn: imb.requirementsEn,
        isCustom,
      });
      return {
        beforeNl: formatted.contentNl,
        beforeEn: formatted.contentEn,
      };
    }
  }

  // 8. Check matching Spell Type / Spell Casting rule (ignore VA-SPT-NEW- proposals)
  if (baseCode.startsWith('VA-SPT-') && !baseCode.startsWith('VA-SPT-NEW-')) {
    const spellType =
      spellTypesPool.find(
        (st) =>
          buildSpellTypeCode(st.name) === baseCode ||
          item.tags.some((t) => t.toLowerCase() === st.name.toLowerCase())
      ) ?? null;
    if (spellType) {
      return {
        beforeNl: spellType.descriptionNl,
        beforeEn: spellType.descriptionEn,
      };
    }
  }

  // 9. Check matching Definition entry (ignore VA-DEF-NEW- proposals)
  if (baseCode.startsWith('VA-DEF-') && !baseCode.startsWith('VA-DEF-NEW-')) {
    const defEntry =
      spellDefsPool.find(
        (st) =>
          buildSpellDefinitionCode(st.name, false, st.ruleCategory) === baseCode
      ) ??
      spellDefsPool.find(
        (st) =>
          item.tags.some((t) => t.toLowerCase() === st.name.toLowerCase()) &&
          item.tags.some(
            (t) => t.toLowerCase() === st.ruleCategory.toLowerCase()
          )
      ) ??
      spellDefsPool.find((st) =>
        item.tags.some((t) => t.toLowerCase() === st.name.toLowerCase())
      ) ??
      null;
    if (defEntry) {
      return {
        beforeNl: defEntry.descriptionNl,
        beforeEn: defEntry.descriptionEn,
      };
    }
  }

  // 9b. Check matching Skill Definition entry (ignore VA-SKDEF-NEW- proposals)
  if (baseCode.startsWith('VA-SKDEF-') && !baseCode.startsWith('VA-SKDEF-NEW-')) {
    const skillDef =
      skillDefsPool.find(
        (st) =>
          buildSkillDefinitionCode(st.name, false, st.ruleCategory) === baseCode
      ) ??
      skillDefsPool.find((st) =>
        item.tags.some((t) => t.toLowerCase() === st.name.toLowerCase())
      ) ??
      null;
    if (skillDef) {
      return {
        beforeNl: skillDef.descriptionNl,
        beforeEn: skillDef.descriptionEn,
      };
    }
  }

  // 9c. Check matching General Definition entry (ignore VA-GENDEF-NEW- proposals)
  if (baseCode.startsWith('VA-GENDEF-') && !baseCode.startsWith('VA-GENDEF-NEW-')) {
    const generalDef =
      generalDefsPool.find(
        (st) =>
          buildGeneralDefinitionCode(st.name, false, st.ruleCategory) === baseCode
      ) ??
      generalDefsPool.find((st) =>
        item.tags.some((t) => t.toLowerCase() === st.name.toLowerCase())
      ) ??
      null;
    if (generalDef) {
      return {
        beforeNl: generalDef.descriptionNl,
        beforeEn: generalDef.descriptionEn,
      };
    }
  }

  // 9d. Check matching Imbue Definition entry (ignore VA-IMBDEF-NEW- proposals)
  if (baseCode.startsWith('VA-IMBDEF-') && !baseCode.startsWith('VA-IMBDEF-NEW-')) {
    const imbueDef =
      imbueDefsPool.find(
        (st) =>
          buildImbueDefinitionCode(st.name, false, st.ruleCategory) === baseCode
      ) ??
      imbueDefsPool.find((st) =>
        item.tags.some((t) => t.toLowerCase() === st.name.toLowerCase())
      ) ??
      null;
    if (imbueDef) {
      return {
        beforeNl: imbueDef.descriptionNl,
        beforeEn: imbueDef.descriptionEn,
      };
    }
  }

  // 10. Check matching Spell or Technique entry (ignore NEW draft proposals)
  if (
    (baseCode.startsWith('VA-SPL-') && !baseCode.startsWith('VA-SPL-NEW-')) ||
    (baseCode.startsWith('VA-TEC-') && !baseCode.startsWith('VA-TEC-NEW-'))
  ) {
    const spellTechsPool =
      domainData?.spellTechniques && domainData.spellTechniques.length > 0
        ? domainData.spellTechniques
        : MOCK_SPELL_TECHNIQUES;
    const entry =
      spellTechsPool.find(
        (st) => buildSpellTechniqueCode(st.nameNl, st.kind, false) === baseCode
      ) ??
      spellTechsPool.find((st) =>
        item.tags.some((t) => t.toLowerCase() === st.nameNl.toLowerCase())
      ) ??
      null;
    if (entry) {
      const formatted = formatSpellTechniqueBaseline(
        entry,
        skillsPool,
        spellDefsPool
      );
      return {
        beforeNl: formatted.nl,
        beforeEn: formatted.en,
      };
    }
  }

  // 11. Check matching Skill entry (ignore VA-SKILL-NEW- draft proposals)
  if (baseCode.startsWith('VA-SKILL-') && !baseCode.startsWith('VA-SKILL-NEW-')) {
    const skill =
      skillsPool.find((s) => buildSkillCode(s.nameNl, false) === baseCode) ??
      skillsPool.find((s) =>
        item.tags.some((t) => t.toLowerCase() === s.nameNl.toLowerCase())
      ) ??
      null;
    if (skill) {
      const formatted = formatSkillBaseline(skill);
      return {
        beforeNl: formatted.nl,
        beforeEn: formatted.en,
      };
    }
  }

  // 12. Check Content Page block Edit or Reorder proposals (e.g. Skill Points)
  const contentBlockFallbackItems: RulesetItem[] = (
    domainData?.contentBlocks ?? []
  ).map((b) => ({
    id: b.id,
    code: b.code,
    titleNl: b.titleNl,
    titleEn: b.titleEn,
    category: b.categorySlug,
    itemKind: 'content_block',
    sourceBook: b.sectionRef ?? b.pageSlug,
    version: b.version,
    status: b.status,
    contentNl: b.contentNl,
    contentEn: b.contentEn,
    tags: b.tags ?? [],
    updatedAt: b.updatedAt ?? '',
    updatedBy: b.updatedBy ?? 'Codex Canon',
    votesFor: 0,
    votesAgainst: 0,
    votesAbstain: 0,
    votedBy: {},
  }));
  const skillPointsPool = [
    ...allItems,
    ...contentBlockFallbackItems,
    ...SKILL_POINTS_SEED_ITEMS,
  ];

  if (baseCode.startsWith('VA-SKPT-EDIT-')) {
    const targetTag = item.tags.find((t) => t.startsWith('sp-target:'));
    const targetCode = targetTag ? targetTag.slice('sp-target:'.length).toUpperCase() : '';
    const originalBlock = targetCode
      ? skillPointsPool.find(
          (i) => i.id !== item.id && i.code.toUpperCase() === targetCode
        )
      : undefined;
    if (originalBlock) {
      return {
        beforeNl: originalBlock.contentNl,
        beforeEn: originalBlock.contentEn,
      };
    }
  }

  if (baseCode.startsWith('VA-SKPT-REORDER-')) {
    const beforeTag = item.tags.find((t) => t.startsWith('sp-before-order:'));
    const beforeCodes = beforeTag
      ? beforeTag.slice('sp-before-order:'.length).split('|').filter(Boolean)
      : [];
    if (beforeCodes.length > 0) {
      const byCode = new Map(skillPointsPool.map((i) => [i.code.toUpperCase(), i]));
      return {
        beforeNl: beforeCodes
          .map((code, idx) => `${idx + 1}. ${byCode.get(code.toUpperCase())?.contentNl ?? code}`)
          .join('\n\n'),
        beforeEn: beforeCodes
          .map((code, idx) => {
            const found = byCode.get(code.toUpperCase());
            return `${idx + 1}. ${found?.contentEn || found?.contentNl || code}`;
          })
          .join('\n\n'),
      };
    }
  }

  // 5. Check deletion proposal targeting an existing ruleset item
  if (codeUpper.endsWith('-DEL')) {
    const originalItem = skillPointsPool.find(
      (i) => i.id !== item.id && i.code.toUpperCase() === baseCode
    );
    if (originalItem) {
      return {
        beforeNl: originalItem.contentNl,
        beforeEn: originalItem.contentEn,
      };
    }
  }

  // 6. Check revision history on this item (Content Edit snapshot or Created beforeValue)
  const itemRevs = revisions.filter((r) => r.itemId === item.id);
  const earliestEdit = [...itemRevs].reverse().find((r) => r.changeType === 'Content Edit');
  if (earliestEdit) {
    return {
      beforeNl: earliestEdit.previousSnapshot?.contentNl ?? earliestEdit.beforeValue ?? '',
      beforeEn: earliestEdit.previousSnapshot?.contentEn ?? '',
    };
  }

  const createdRev = itemRevs.find((r) => r.changeType === 'Created');
  if (createdRev?.beforeValue) {
    return {
      beforeNl: createdRev.beforeValue,
      beforeEn: '',
    };
  }

  return { beforeNl: '', beforeEn: '' };
}
