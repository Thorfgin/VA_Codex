import { RuleCategory, RuleStatus } from '../types.js';
import { SKILL_POINTS_SEED_ITEMS } from './skillPoints.js';
import { IMBUES_HOWTO_SEED_ITEMS } from './imbuesHowto.js';

export type ContentBlockType = 'header' | 'paragraph' | 'callout' | 'note' | 'list';

export interface ContentPageEntry {
  slug: string;
  categorySlug: RuleCategory;
  titleNl: string;
  titleEn: string;
  subtitleNl: string;
  subtitleEn: string;
  codePrefix: string;
  sortOrder: number;
}

export interface ContentBlockEntry {
  id: string;
  pageSlug: string;
  code: string;
  blockType: ContentBlockType;
  titleNl: string;
  titleEn: string;
  contentNl: string;
  contentEn: string;
  categorySlug: RuleCategory;
  version: string;
  sectionRef?: string;
  status: RuleStatus;
  sortOrder: number;
  insertAfterCode?: string | null;
  tags?: string[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface StandaloneContentBlockSeed {
  id: string;
  pageSlug: string;
  code: string;
  blockType: ContentBlockType;
  titleNl: string;
  titleEn: string;
  contentNl: string;
  contentEn: string;
  categorySlug: RuleCategory;
  version: string;
  sectionRef: string;
  status: 'Published';
  sortOrder: number;
  insertAfterCode: string | null;
  tags: string[];
}

export const INITIAL_CONTENT_PAGES: ContentPageEntry[] = [
  {
    slug: 'skills-points',
    categorySlug: 'Vaardigheden',
    titleNl: 'Vaardigheidspunten',
    titleEn: 'Skill Points',
    subtitleNl:
      'Uitleg over het verdienen, opsparen en uitgeven van ervaringspunten (XP) en het leren van extra vaardigheden.',
    subtitleEn:
      'How players earn, save, and spend experience points (XP) on basic and extra skills.',
    codePrefix: 'VA-SKPT',
    sortOrder: 1,
  },
  {
    slug: 'imbues-howto',
    categorySlug: 'Ambacht & Imbues',
    titleNl: 'Imbues — Hoe werkt het?',
    titleEn: 'Imbues — How to...',
    subtitleNl:
      'Algemene uitleg, processtappen en loresheet-informatie voor het maken en gebruiken van imbues.',
    subtitleEn:
      'Explanatory guide, process rules, and loresheet context for creating and using imbues.',
    codePrefix: 'VA-IMB-DOC',
    sortOrder: 2,
  },
];

export function isContentBlockCode(code: string): boolean {
  const upper = code.trim().toUpperCase();
  if (
    upper.endsWith('-DEL') ||
    upper.includes('-EDIT-') ||
    upper.includes('-REORDER-')
  ) {
    return false;
  }
  return (
    upper.startsWith('VA-SKPT-HDR-') ||
    upper.startsWith('VA-SKPT-PAR-') ||
    upper.startsWith('VA-IMB-DOC-') ||
    upper.startsWith('VA-BLK-') ||
    upper.startsWith('VA-DOC-')
  );
}

export function inferContentBlockPageSlug(
  code?: string,
  tags?: string[],
  sourceBook?: string
): string {
  const pageTag = (tags ?? []).find((t) => t.startsWith('page:'));
  if (pageTag) {
    const slug = pageTag.slice('page:'.length).trim().toLowerCase();
    if (slug) return slug;
  }
  const upper = (code ?? '').trim().toUpperCase();
  if (upper.startsWith('VA-SKPT-')) return 'skills-points';
  if (upper.startsWith('VA-IMB-DOC-')) return 'imbues-howto';
  const book = (sourceBook ?? '').toLowerCase();
  if (book.includes('imbue')) return 'imbues-howto';
  if (book.includes('skill points')) return 'skills-points';
  return 'skills-points';
}

export function inferContentBlockType(
  code?: string,
  tags?: string[]
): ContentBlockType {
  const upper = (code ?? '').trim().toUpperCase();
  if (upper.includes('-HDR-') || upper.includes('-HEADER-')) return 'header';
  if (upper.includes('-CALLOUT-')) return 'callout';
  if (upper.includes('-NOTE-')) return 'note';
  if (upper.includes('-LIST-')) return 'list';
  const lowered = (tags ?? []).map((t) => t.trim().toLowerCase());
  if (lowered.includes('header')) return 'header';
  if (lowered.includes('callout')) return 'callout';
  if (lowered.includes('note')) return 'note';
  if (lowered.includes('list')) return 'list';
  return 'paragraph';
}

export function buildContentBlockSeeds(): StandaloneContentBlockSeed[] {
  const allSeeds = [...SKILL_POINTS_SEED_ITEMS, ...IMBUES_HOWTO_SEED_ITEMS];
  return allSeeds.map((item, idx) => {
    const blockType = inferContentBlockType(item.code, item.tags);
    const cleanedTags = item.tags.filter(
      (t) =>
        !t.startsWith('sp-seq:') &&
        !t.startsWith('sp-after:') &&
        !t.startsWith('sp-target:')
    );
    const pageSlug = inferContentBlockPageSlug(item.code, item.tags, item.sourceBook);
    return {
      id: item.id,
      pageSlug,
      code: item.code,
      blockType,
      titleNl: item.titleNl,
      titleEn: item.titleEn,
      contentNl: item.contentNl,
      contentEn: item.contentEn,
      categorySlug: item.category,
      version: item.version,
      sectionRef: item.sourceBook,
      status: 'Published',
      sortOrder: idx + 1,
      insertAfterCode: null,
      tags: cleanedTags,
    };
  });
}

export function buildDefaultContentBlockEntries(): ContentBlockEntry[] {
  return buildContentBlockSeeds().map((seed) => ({
    id: seed.id,
    pageSlug: seed.pageSlug,
    code: seed.code,
    blockType: seed.blockType,
    titleNl: seed.titleNl,
    titleEn: seed.titleEn,
    contentNl: seed.contentNl,
    contentEn: seed.contentEn,
    categorySlug: seed.categorySlug,
    version: seed.version,
    sectionRef: seed.sectionRef,
    status: seed.status,
    sortOrder: seed.sortOrder,
    insertAfterCode: seed.insertAfterCode,
    tags: seed.tags,
  }));
}
