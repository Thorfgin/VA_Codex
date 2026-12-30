import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Columns2,
  GripVertical,
  Heading2,
  Pencil,
  Pilcrow,
  Plus,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import { RoleDefinition, RuleCategory, RulesetItem, User, hasPermission } from '../types';
import {
  ContentBlockEntry,
  ContentPageEntry,
  INITIAL_CONTENT_PAGES,
  buildDefaultContentBlockEntries,
  inferContentBlockPageSlug,
} from '../data/contentPagesSeed';
import {
  renderFormattedParagraph,
  stripParagraphMarkup,
} from '../utils/paragraphMarkup';
import {
  DutchFlagIcon,
  ParagraphMarkupFields,
  UkFlagIcon,
} from './ParagraphMarkupFields';

export type SkillPointBlockType = 'header' | 'paragraph';

export interface SkillPointBlock {
  item: RulesetItem;
  code: string;
  blockType: SkillPointBlockType;
  isPendingNew: boolean;
  seq: number;
  insertAfter: string;
  titleNl: string;
  titleEn: string;
  contentNl: string;
  contentEn: string;
  activeEditProposal: RulesetItem | null;
  activeDeleteProposal: RulesetItem | null;
}

interface SkillPointsSectionProps {
  pageSlug?: string;
  currentUser: User | null;
  roleDefinitions?: RoleDefinition[];
  inspectableItems: RulesetItem[];
  contentPages?: ContentPageEntry[];
  contentBlocks?: ContentBlockEntry[];
  onCreateItem: (draft: {
    code: string;
    titleNl: string;
    titleEn: string;
    category: RuleCategory;
    sourceBook: string;
    version: string;
    contentNl: string;
    contentEn: string;
    tags: string[];
  }) => string | Promise<string>;
  onOpenProposal: (ruleId: string) => void;
}

type BlockModalState =
  | { mode: 'new-header' }
  | { mode: 'new-paragraph' }
  | { mode: 'edit'; target: SkillPointBlock }
  | { mode: 'delete'; target: SkillPointBlock };


function getTagValue(tags: string[], prefix: string): string | null {
  const match = tags.find((t) => t.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function summarizeText(text: string, max = 56): string {
  const singleLine = stripParagraphMarkup(text).replace(/\s+/g, ' ').trim();
  if (!singleLine) return 'Untitled';
  return singleLine.length > max ? `${singleLine.slice(0, max)}…` : singleLine;
}

export function formatSkillPointsOrderList(
  codes: string[],
  items: RulesetItem[],
  lang: 'nl' | 'en'
): string {
  const byCode = new Map(items.map((i) => [i.code.toUpperCase(), i]));
  return codes
    .map((code, idx) => {
      const found = byCode.get(code.toUpperCase());
      const text = found
        ? lang === 'en'
          ? found.contentEn || found.contentNl
          : found.contentNl
        : code;
      return `${idx + 1}. ${text}`;
    })
    .join('\n\n');
}

export const ContentBlocksSection: React.FC<SkillPointsSectionProps> = ({
  pageSlug = 'skills-points',
  currentUser,
  roleDefinitions,
  inspectableItems,
  contentPages = INITIAL_CONTENT_PAGES,
  contentBlocks,
  onCreateItem,
  onOpenProposal,
}) => {
  const activePage = useMemo<ContentPageEntry>(
    () =>
      contentPages.find((p) => p.slug === pageSlug) ??
      INITIAL_CONTENT_PAGES.find((p) => p.slug === pageSlug) ?? {
        slug: pageSlug,
        categorySlug: 'Vaardigheden',
        titleNl: pageSlug,
        titleEn: pageSlug,
        subtitleNl: '',
        subtitleEn: '',
        codePrefix: 'VA-DOC',
        sortOrder: 99,
      },
    [contentPages, pageSlug]
  );
  const pagePrefix = activePage.codePrefix.toUpperCase();
  const pageCategory = activePage.categorySlug;
  const pageLabel = activePage.titleEn || activePage.titleNl;
  const pageTag = `page:${pageSlug}`;
  const [lang, setLang] = useState<'nl' | 'en'>('nl');
  const [modal, setModal] = useState<BlockModalState | null>(null);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [draftParagraphOrder, setDraftParagraphOrder] = useState<string[]>([]);
  const [draggingCode, setDraggingCode] = useState<string | null>(null);
  const [dragOverCode, setDragOverCode] = useState<string | null>(null);
  const [showReorderProposals, setShowReorderProposals] = useState(false);

  // Modal fields
  const [formTitleNl, setFormTitleNl] = useState('');
  const [formTitleEn, setFormTitleEn] = useState('');
  const [formContentNl, setFormContentNl] = useState('');
  const [formContentEn, setFormContentEn] = useState('');
  const [formPlacement, setFormPlacement] = useState<string>('__end__');
  const [deleteReasonNl, setDeleteReasonNl] = useState('');
  const [deleteReasonEn, setDeleteReasonEn] = useState('');

  const canAuthor =
    hasPermission(currentUser, 'propose_rules', roleDefinitions) ||
    hasPermission(currentUser, 'edit_rules', roleDefinitions);
  const canViewProposals = hasPermission(currentUser, 'view_drafts', roleDefinitions);

  useEffect(() => {
    if (!modal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modal]);

  // Build ordered blocks for this page from live content_blocks + active proposal overlays
  const { orderedBlocks, pendingReorderProposals } = useMemo(() => {
    const hdrPrefix = `${pagePrefix}-HDR-`;
    const parPrefix = `${pagePrefix}-PAR-`;
    const editPrefix = `${pagePrefix}-EDIT-`;
    const reorderPrefix = `${pagePrefix}-REORDER-`;

    const deletionProposals = inspectableItems.filter((item) => {
      const code = item.code.toUpperCase();
      return (
        (code.startsWith(hdrPrefix) || code.startsWith(parPrefix)) &&
        code.endsWith('-DEL') &&
        item.status !== 'Archived'
      );
    });

    const editProposals = inspectableItems.filter(
      (item) =>
        item.code.toUpperCase().startsWith(editPrefix) &&
        item.status !== 'Archived'
    );

    const reorderProposals = inspectableItems.filter(
      (item) =>
        item.code.toUpperCase().startsWith(reorderPrefix) &&
        item.status !== 'Archived'
    );

    const activeReorder = canViewProposals
      ? reorderProposals.filter(
          (item) => item.status === 'Draft' || item.status === 'Under Review'
        )
      : [];

    const approvedReorder = reorderProposals
      .filter((item) => item.status === 'Approved' || item.status === 'Published')
      .sort((a, b) => {
        const seqA = Number(getTagValue(a.tags, 'sp-seq:') ?? 0);
        const seqB = Number(getTagValue(b.tags, 'sp-seq:') ?? 0);
        return seqB - seqA;
      })[0];

    const liveDbBlocks = (
      contentBlocks && contentBlocks.length > 0
        ? contentBlocks
        : pageSlug === 'skills-points'
        ? buildDefaultContentBlockEntries()
        : []
    ).filter((b) => b.pageSlug === pageSlug);

    const sortOrderByCode = new Map<string, number>();
    const insertAfterByCode = new Map<string, string>();
    const dbBlockItems: RulesetItem[] = liveDbBlocks.map((b) => {
      sortOrderByCode.set(b.code.toUpperCase(), b.sortOrder);
      if (b.insertAfterCode) {
        insertAfterByCode.set(b.code.toUpperCase(), b.insertAfterCode);
      }
      return {
        id: b.id,
        code: b.code,
        titleNl: b.titleNl,
        titleEn: b.titleEn || b.titleNl,
        category: b.categorySlug,
        itemKind: 'content_block',
        sourceBook: b.sectionRef || pageLabel,
        version: b.version,
        status: b.status,
        contentNl: b.contentNl,
        contentEn: b.contentEn,
        tags: Array.from(
          new Set([
            ...(b.tags ?? []),
            pageTag,
            b.blockType === 'header' ? 'Header' : 'Paragraph',
          ])
        ),
        updatedAt: b.updatedAt ?? '',
        updatedBy: b.updatedBy ?? 'Codex Canon',
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
      };
    });

    const inspectableCodes = new Set(
      inspectableItems.map((item) => item.code.toUpperCase())
    );
    const mergedRawBlocks = [
      ...inspectableItems.filter((item) => {
        if (item.itemKind === 'content_block') {
          return inferContentBlockPageSlug(item.code, item.tags, item.sourceBook) === pageSlug;
        }
        return true;
      }),
      ...dbBlockItems.filter(
        (b) => !inspectableCodes.has(b.code.toUpperCase())
      ),
    ];

    const rawBlocks = mergedRawBlocks.filter((item) => {
      const code = item.code.toUpperCase();
      if (
        (!code.startsWith(hdrPrefix) && !code.startsWith(parPrefix)) ||
        code.endsWith('-DEL') ||
        item.status === 'Archived'
      ) {
        return false;
      }
      if (
        !canViewProposals &&
        (item.status === 'Draft' || item.status === 'Under Review')
      ) {
        return false;
      }
      return true;
    });

    const resolvedBlocks: SkillPointBlock[] = [];
    rawBlocks.forEach((item, index) => {
      const codeUpper = item.code.toUpperCase();
      const matchingDeletions = deletionProposals.filter(
        (del) => del.code.toUpperCase() === `${codeUpper}-DEL`
      );
      const isDeleted = matchingDeletions.some(
        (del) => del.status === 'Approved' || del.status === 'Published'
      );
      if (isDeleted) return;

      const activeDeleteProposal = canViewProposals
        ? matchingDeletions.find(
            (del) => del.status === 'Draft' || del.status === 'Under Review'
          ) ?? null
        : null;

      const matchingEdits = editProposals.filter((ed) => {
        const target = getTagValue(ed.tags, 'sp-target:');
        return target && target.toUpperCase() === codeUpper;
      });
      const approvedEdit =
        matchingEdits.find(
          (ed) => ed.status === 'Approved' || ed.status === 'Published'
        ) ?? null;
      const activeEditProposal = canViewProposals
        ? matchingEdits.find(
            (ed) => ed.status === 'Draft' || ed.status === 'Under Review'
          ) ?? null
        : null;

      const effectiveSource = approvedEdit ?? item;
      const dbOrder = sortOrderByCode.get(codeUpper);
      const seqTag = Number(getTagValue(item.tags, 'sp-seq:') ?? 0);
      const seq = dbOrder ?? (seqTag || index + 1);
      const insertAfter =
        insertAfterByCode.get(codeUpper) ??
        getTagValue(item.tags, 'sp-after:') ??
        '__end__';

      resolvedBlocks.push({
        item,
        code: item.code,
        blockType: codeUpper.startsWith(hdrPrefix) ? 'header' : 'paragraph',
        isPendingNew: item.status === 'Draft' || item.status === 'Under Review',
        seq,
        insertAfter,
        titleNl: effectiveSource.titleNl,
        titleEn: effectiveSource.titleEn,
        contentNl: effectiveSource.contentNl,
        contentEn: effectiveSource.contentEn,
        activeEditProposal,
        activeDeleteProposal,
      });
    });

    // Sort by persisted DB sort_order (and proposal timestamp for brand-new drafts)
    resolvedBlocks.sort((a, b) => a.seq - b.seq);

    const arranged: SkillPointBlock[] = [];
    for (const block of resolvedBlocks) {
      if (block.insertAfter === '__top__') {
        arranged.unshift(block);
      } else if (block.insertAfter === '__end__') {
        arranged.push(block);
      } else {
        const targetIdx = arranged.findIndex(
          (existing) =>
            existing.code.toUpperCase() === block.insertAfter.toUpperCase()
        );
        if (targetIdx >= 0) {
          arranged.splice(targetIdx + 1, 0, block);
        } else {
          arranged.push(block);
        }
      }
    }

    // Apply latest approved/published paragraph reorder if any
    if (approvedReorder) {
      const afterOrderRaw = getTagValue(approvedReorder.tags, 'sp-after-order:');
      if (afterOrderRaw) {
        const targetOrder = afterOrderRaw.split('|').filter(Boolean);
        const currentParagraphs = arranged.filter((b) => b.blockType === 'paragraph');
        const byCode = new Map(
          currentParagraphs.map((p) => [p.code.toUpperCase(), p])
        );
        const reorderedParagraphs: SkillPointBlock[] = [];
        for (const code of targetOrder) {
          const found = byCode.get(code.toUpperCase());
          if (found) {
            reorderedParagraphs.push(found);
            byCode.delete(code.toUpperCase());
          }
        }
        // Append any newer paragraphs added after the approved reorder
        for (const remaining of byCode.values()) {
          reorderedParagraphs.push(remaining);
        }

        let pIdx = 0;
        for (let i = 0; i < arranged.length; i += 1) {
          if (arranged[i].blockType === 'paragraph' && pIdx < reorderedParagraphs.length) {
            arranged[i] = reorderedParagraphs[pIdx];
            pIdx += 1;
          }
        }
      }
    }

    return {
      orderedBlocks: arranged,
      pendingReorderProposals: activeReorder,
    };
  }, [inspectableItems, contentBlocks, pageSlug, pagePrefix, pageLabel, pageTag, canViewProposals]);

  const orderedParagraphs = useMemo(
    () => orderedBlocks.filter((b) => b.blockType === 'paragraph'),
    [orderedBlocks]
  );

  // Merge draftParagraphOrder into display blocks when in Reorder Mode (headers stay fixed)
  const displayedBlocks = useMemo(() => {
    if (!isReorderMode || draftParagraphOrder.length === 0) {
      return orderedBlocks;
    }
    const byCode = new Map(orderedParagraphs.map((p) => [p.code, p]));
    const draftParagraphs = draftParagraphOrder
      .map((code) => byCode.get(code))
      .filter((b): b is SkillPointBlock => Boolean(b));

    // Include any paragraph added mid-session just in case
    for (const p of orderedParagraphs) {
      if (!draftParagraphOrder.includes(p.code)) {
        draftParagraphs.push(p);
      }
    }

    let pIdx = 0;
    return orderedBlocks.map((block) => {
      if (block.blockType !== 'paragraph') return block;
      const replacement = draftParagraphs[pIdx];
      pIdx += 1;
      return replacement ?? block;
    });
  }, [isReorderMode, draftParagraphOrder, orderedBlocks, orderedParagraphs]);

  const currentParagraphCodes = orderedParagraphs.map((p) => p.code);
  const hasOrderChanged =
    isReorderMode &&
    draftParagraphOrder.length === currentParagraphCodes.length &&
    draftParagraphOrder.some((code, idx) => code !== currentParagraphCodes[idx]);

  const blockLookupByCode = useMemo(() => {
    const map = new Map<string, SkillPointBlock>();
    orderedBlocks.forEach((b) => map.set(b.code.toUpperCase(), b));
    return map;
  }, [orderedBlocks]);

  const openNewHeaderModal = () => {
    setFormTitleNl('');
    setFormTitleEn('');
    setFormContentNl('');
    setFormContentEn('');
    setFormPlacement('__end__');
    setModal({ mode: 'new-header' });
  };

  const openNewParagraphModal = () => {
    setFormTitleNl('');
    setFormTitleEn('');
    setFormContentNl('');
    setFormContentEn('');
    setFormPlacement('__end__');
    setModal({ mode: 'new-paragraph' });
  };

  const openEditModal = (block: SkillPointBlock) => {
    setFormTitleNl(block.titleNl);
    setFormTitleEn(block.titleEn);
    setFormContentNl(block.contentNl);
    setFormContentEn(block.contentEn);
    setModal({ mode: 'edit', target: block });
  };

  const openDeleteModal = (block: SkillPointBlock) => {
    setDeleteReasonNl('');
    setDeleteReasonEn('');
    setModal({ mode: 'delete', target: block });
  };

  const startReorderMode = () => {
    setDraftParagraphOrder(orderedParagraphs.map((p) => p.code));
    setIsReorderMode(true);
  };

  const cancelReorderMode = () => {
    setIsReorderMode(false);
    setDraftParagraphOrder([]);
    setDraggingCode(null);
    setDragOverCode(null);
  };

  const moveParagraphInDraft = (fromCode: string, toCode: string) => {
    if (fromCode === toCode) return;
    setDraftParagraphOrder((prev) => {
      const fromIdx = prev.indexOf(fromCode);
      const toIdx = prev.indexOf(toCode);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const nudgeParagraphInDraft = (code: string, delta: -1 | 1) => {
    setDraftParagraphOrder((prev) => {
      const idx = prev.indexOf(code);
      const nextIdx = idx + delta;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(nextIdx, 0, moved);
      return next;
    });
  };

  const handleSubmitReorderProposal = () => {
    if (!canAuthor || !hasOrderChanged) return;
    const stamp = Date.now();
    const afterNl = draftParagraphOrder
      .map((code, idx) => {
        const block = blockLookupByCode.get(code.toUpperCase());
        return `${idx + 1}. ${block?.contentNl ?? code}`;
      })
      .join('\n\n');
    const afterEn = draftParagraphOrder
      .map((code, idx) => {
        const block = blockLookupByCode.get(code.toUpperCase());
        return `${idx + 1}. ${block?.contentEn || block?.contentNl || code}`;
      })
      .join('\n\n');

    onCreateItem({
      code: `${pagePrefix}-REORDER-${String(stamp).slice(-6)}`,
      titleNl: `Volgordevoorstel: ${activePage.titleNl} paragrafen`,
      titleEn: `Reorder proposal: ${pageLabel} paragraphs`,
      category: pageCategory,
      sourceBook: `${pageLabel} Reorder V07-Draft`,
      version: 'V07-Draft',
      contentNl: afterNl,
      contentEn: afterEn,
      tags: [
        pageLabel,
        pageTag,
        'Reorder Proposal',
        pageCategory,
        `sp-seq:${stamp}`,
        `sp-before-order:${currentParagraphCodes.join('|')}`,
        `sp-after-order:${draftParagraphOrder.join('|')}`,
      ],
    });

    setIsReorderMode(false);
    setDraftParagraphOrder([]);
    setShowReorderProposals(true);
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAuthor || !modal) return;
    const stamp = Date.now();
    const shortId = String(stamp).slice(-6);

    if (modal.mode === 'new-header') {
      if (!formTitleNl.trim() || !formTitleEn.trim()) return;
      const slug = formTitleNl
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 8);
      const code = `${pagePrefix}-HDR-${slug || 'SECTION'}-${shortId.slice(-4)}`;
      onCreateItem({
        code,
        titleNl: formTitleNl.trim(),
        titleEn: formTitleEn.trim(),
        category: pageCategory,
        sourceBook: `${pageLabel} Header V07-Draft`,
        version: 'V07-Draft',
        contentNl: formTitleNl.trim(),
        contentEn: formTitleEn.trim(),
        tags: [
          pageLabel,
          pageTag,
          'Header',
          pageCategory,
          `sp-seq:${stamp}`,
          `sp-after:${formPlacement}`,
        ],
      });
      setModal(null);
      return;
    }

    if (modal.mode === 'new-paragraph') {
      if (!formContentNl.trim() || !formContentEn.trim()) return;
      const code = `${pagePrefix}-PAR-${shortId}`;
      onCreateItem({
        code,
        titleNl: summarizeText(formContentNl.trim(), 48),
        titleEn: summarizeText(formContentEn.trim(), 48),
        category: pageCategory,
        sourceBook: `${pageLabel} Paragraph V07-Draft`,
        version: 'V07-Draft',
        contentNl: formContentNl.trim(),
        contentEn: formContentEn.trim(),
        tags: [
          pageLabel,
          pageTag,
          'Paragraph',
          pageCategory,
          `sp-seq:${stamp}`,
          `sp-after:${formPlacement}`,
        ],
      });
      setModal(null);
      return;
    }

    if (modal.mode === 'edit') {
      const target = modal.target;
      const isHeader = target.blockType === 'header';
      if (isHeader && (!formTitleNl.trim() || !formTitleEn.trim())) return;
      if (!isHeader && (!formContentNl.trim() || !formContentEn.trim())) return;

      const targetShort = target.code
        .replace(new RegExp(`^${pagePrefix}-(HDR|PAR)-`, 'i'), '')
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 12);

      onCreateItem({
        code: `${pagePrefix}-EDIT-${targetShort}-${shortId.slice(-4)}`,
        titleNl: isHeader
          ? formTitleNl.trim()
          : summarizeText(formContentNl.trim(), 48),
        titleEn: isHeader
          ? formTitleEn.trim()
          : summarizeText(formContentEn.trim(), 48),
        category: pageCategory,
        sourceBook: `${pageLabel} Edit (${target.code}) V07-Draft`,
        version: 'V07-Draft',
        contentNl: isHeader ? formTitleNl.trim() : formContentNl.trim(),
        contentEn: isHeader ? formTitleEn.trim() : formContentEn.trim(),
        tags: [
          pageLabel,
          pageTag,
          isHeader ? 'Header' : 'Paragraph',
          pageCategory,
          `sp-target:${target.code}`,
        ],
      });
      setModal(null);
      return;
    }

    if (modal.mode === 'delete') {
      const target = modal.target;
      const isHeader = target.blockType === 'header';
      const rationaleNl = deleteReasonNl.trim();
      const rationaleEn = deleteReasonEn.trim();
      const previewNl = isHeader
        ? `${target.titleNl}\n${target.titleEn}`
        : target.contentNl;
      const previewEn = isHeader
        ? `${target.titleNl}\n${target.titleEn}`
        : target.contentEn;

      onCreateItem({
        code: `${target.code}-DEL`,
        titleNl: `Verwijderingsvoorstel: ${
          isHeader ? target.titleNl : summarizeText(target.contentNl, 40)
        }`,
        titleEn: `Removal proposal: ${
          isHeader
            ? target.titleEn || target.titleNl
            : summarizeText(target.contentEn || target.contentNl, 40)
        }`,
        category: pageCategory,
        sourceBook: `${pageLabel} Removal (${target.code}) V07-Draft`,
        version: 'V07-Draft',
        contentNl: `${
          rationaleNl
            ? `Reden voor verwijdering: ${rationaleNl}\n\n`
            : `Voorstel om dit ${isHeader ? 'koptekstblok' : 'paragraafblok'} te verwijderen.\n\n`
        }Huidige tekst:\n${previewNl}`,
        contentEn: `${
          rationaleEn
            ? `Removal rationale: ${rationaleEn}\n\n`
            : `Proposal to remove this ${isHeader ? 'header' : 'paragraph'} block.\n\n`
        }Current text:\n${previewEn}`,
        tags: [
          pageLabel,
          pageTag,
          'Removal Proposal',
          isHeader ? 'Header' : 'Paragraph',
          pageCategory,
          `sp-target:${target.code}`,
        ],
      });
      setModal(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Controls */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#EBE6DF] pb-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#800020]">
              {pageCategory}
            </p>
            <h2 className="font-serif text-3xl font-semibold text-[#1C1917]">
              {pageLabel}
            </h2>
            <p className="text-xs text-[#6B6560]">
              {canAuthor
                ? 'Build this page with Header and Paragraph proposals. Use the flag toggle to switch paragraph text between Dutch and English.'
                : canViewProposals
                ? 'Review published rules and active proposals below. Use the flag toggle to switch paragraph text between Dutch and English.'
                : (lang === 'en' ? activePage.subtitleEn || activePage.subtitleNl : activePage.subtitleNl || activePage.subtitleEn) ||
                  'Use the flag toggle to switch paragraph text between Dutch and English.'}
            </p>
          </div>

          {/* Dutch / English Flag Toggle */}
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
              Paragraphs
            </span>
            <div
              role="group"
              aria-label="Switch paragraph language between Dutch and English"
              className="inline-flex rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-0.5"
            >
              <button
                type="button"
                onClick={() => setLang('nl')}
                aria-pressed={lang === 'nl'}
                className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                  lang === 'nl'
                    ? 'bg-[#800020] text-white'
                    : 'text-[#6B6560] hover:text-[#1C1917]'
                }`}
              >
                <DutchFlagIcon />
                <span>NL</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-pressed={lang === 'en'}
                className={`inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors ${
                  lang === 'en'
                    ? 'bg-[#800020] text-white'
                    : 'text-[#6B6560] hover:text-[#1C1917]'
                }`}
              >
                <UkFlagIcon />
                <span>EN</span>
              </button>
            </div>
          </div>
        </div>

        {/* Proposal Action Toolbar */}
        {canViewProposals && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {canAuthor && (
                <>
                  <button
                    type="button"
                    onClick={openNewHeaderModal}
                    disabled={isReorderMode}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <Heading2 className="h-3.5 w-3.5" />
                    <span>Propose Header</span>
                  </button>
                  <button
                    type="button"
                    onClick={openNewParagraphModal}
                    disabled={isReorderMode}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <Pilcrow className="h-3.5 w-3.5" />
                    <span>Propose Paragraph</span>
                  </button>
                  {!isReorderMode && (
                    <button
                      type="button"
                      onClick={startReorderMode}
                      disabled={orderedParagraphs.length < 2}
                      title={
                        orderedParagraphs.length < 2
                          ? 'Add at least 2 paragraphs to reorder'
                          : 'Drag and drop paragraphs into a new order'
                      }
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <GripVertical className="h-3.5 w-3.5 text-[#800020]" />
                      <span>Reorder Paragraphs</span>
                    </button>
                  )}
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowReorderProposals((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
                showReorderProposals
                  ? 'border-[#800020] bg-[#800020]/10 text-[#800020]'
                  : 'border-[#EBE6DF] bg-[#FAF9F7] text-[#44403C] hover:border-[#800020]/40 hover:text-[#800020]'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              <span>
                {showReorderProposals
                  ? 'Hide Reorder Proposals'
                  : 'Show Reorder Proposals'}
              </span>
              <span className="rounded-sm bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#800020] border border-[#EBE6DF]">
                {pendingReorderProposals.length}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Reorder Edit Mode Bar */}
      {canAuthor && isReorderMode && (
        <div className="flex flex-col justify-between gap-3 rounded-sm border border-[#800020]/40 bg-[#FAF9F7] px-4 py-3 sm:flex-row sm:items-center">
          <div className="space-y-0.5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#800020]">
              Reorder Mode Active
            </p>
            <p className="text-xs text-[#44403C]">
              Drag and drop Paragraph blocks (or use the up/down arrows) to set a new order. Headers stay anchored in place.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={cancelReorderMode}
              className="rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:text-[#1C1917]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmitReorderProposal}
              disabled={!hasOrderChanged}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Propose Order</span>
            </button>
          </div>
        </div>
      )}

      {/* Show/Hide Reorder Proposals Panel with Side-by-Side Diff */}
      {canViewProposals && showReorderProposals && (
        <div className="space-y-4 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#EBE6DF] pb-3">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#800020]">
                Reorder Proposals · Side-by-Side Diff
              </p>
              <p className="mt-0.5 text-xs text-[#6B6560]">
                Comparing current paragraph sequence against proposed drag-and-drop rearrangements ({lang.toUpperCase()} preview).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReorderProposals(false)}
              className="rounded-sm border border-[#EBE6DF] bg-white p-1 text-[#6B6560] hover:text-[#1C1917]"
              aria-label="Hide reorder proposals"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {pendingReorderProposals.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#6B6560]">
              No active reorder proposals yet. Click <strong className="text-[#1C1917]">Reorder Paragraphs</strong> to arrange paragraph blocks and submit an order proposal.
            </p>
          ) : (
            <div className="space-y-4">
              {pendingReorderProposals.map((proposal) => {
                const beforeRaw = getTagValue(proposal.tags, 'sp-before-order:') ?? '';
                const afterRaw = getTagValue(proposal.tags, 'sp-after-order:') ?? '';
                const beforeCodes = beforeRaw.split('|').filter(Boolean);
                const afterCodes = afterRaw.split('|').filter(Boolean);

                return (
                  <div
                    key={proposal.id}
                    className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBE6DF] pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-[#800020]">
                          {proposal.code}
                        </span>
                        <span className="rounded-sm border border-[#D97706]/30 bg-[#D97706]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B45309]">
                          {proposal.status === 'Draft' ? 'Draft' : 'In Review'}
                        </span>
                        <span className="text-xs text-[#6B6560]">
                          by {proposal.updatedBy} · {proposal.updatedAt}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProposal(proposal.id)}
                        className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2.5 py-1 text-[11px] font-medium text-[#800020] transition-colors hover:border-[#800020]/40 hover:bg-white"
                      >
                        Open Proposal
                      </button>
                    </div>

                    {/* Side-by-Side Order Diff */}
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {/* Left: Previous Order */}
                      <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
                        <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                          Current Order
                        </p>
                        <ol className="space-y-2">
                          {beforeCodes.map((code, idx) => {
                            const block = blockLookupByCode.get(code.toUpperCase());
                            const newIdx = afterCodes.findIndex(
                              (c) => c.toUpperCase() === code.toUpperCase()
                            );
                            const moved = newIdx !== -1 && newIdx !== idx;
                            const text = block
                              ? lang === 'en'
                                ? block.contentEn || block.contentNl
                                : block.contentNl
                              : code;

                            return (
                              <li
                                key={`${proposal.id}-before-${code}`}
                                className={`flex items-start gap-2 rounded-sm border px-2.5 py-2 text-xs leading-relaxed ${
                                  moved
                                    ? 'border-[#DC2626]/25 bg-[#FEF2F2] text-[#7F1D1D]'
                                    : 'border-[#EBE6DF] bg-white text-[#44403C]'
                                }`}
                              >
                                <span className="mt-0.5 font-mono text-[10px] font-semibold text-[#8C847B] tabular-nums">
                                  #{idx + 1}
                                </span>
                                <span className="min-w-0 flex-1 whitespace-pre-line">
                                  {renderFormattedParagraph(text)}
                                </span>
                                {moved && (
                                  <span className="shrink-0 font-mono text-[10px] font-semibold text-[#B91C1C]">
                                    → #{newIdx + 1}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>

                      {/* Right: Proposed Order */}
                      <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
                        <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                          Proposed Order
                        </p>
                        <ol className="space-y-2">
                          {afterCodes.map((code, idx) => {
                            const block = blockLookupByCode.get(code.toUpperCase());
                            const oldIdx = beforeCodes.findIndex(
                              (c) => c.toUpperCase() === code.toUpperCase()
                            );
                            const moved = oldIdx !== -1 && oldIdx !== idx;
                            const delta = oldIdx - idx;
                            const text = block
                              ? lang === 'en'
                                ? block.contentEn || block.contentNl
                                : block.contentNl
                              : code;

                            return (
                              <li
                                key={`${proposal.id}-after-${code}`}
                                className={`flex items-start gap-2 rounded-sm border px-2.5 py-2 text-xs leading-relaxed ${
                                  moved
                                    ? 'border-[#16A34A]/30 bg-[#F0FDF4] text-[#14532D]'
                                    : 'border-[#EBE6DF] bg-white text-[#44403C]'
                                }`}
                              >
                                <span className="mt-0.5 font-mono text-[10px] font-semibold text-[#800020] tabular-nums">
                                  #{idx + 1}
                                </span>
                                <span className="min-w-0 flex-1 whitespace-pre-line">
                                  {renderFormattedParagraph(text)}
                                </span>
                                {moved && (
                                  <span className="shrink-0 font-mono text-[10px] font-semibold text-[#15803D]">
                                    {delta > 0 ? `↑ from #${oldIdx + 1}` : `↓ from #${oldIdx + 1}`}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Ordered Content Blocks */}
      {displayedBlocks.length === 0 ? (
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-16 text-center">
          <ScrollText className="mx-auto h-7 w-7 text-[#800020]/70" />
          <h3 className="mt-3 font-serif text-xl font-semibold text-[#1C1917]">
            No {pageLabel} blocks yet
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#6B6560]">
            Use <strong className="text-[#1C1917]">Propose Header</strong> or{' '}
            <strong className="text-[#1C1917]">Propose Paragraph</strong> above to start composing this page in order.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedBlocks.map((block) => {
            const isHeader = block.blockType === 'header';
            const isDraggable = isReorderMode && !isHeader;
            const isDragging = draggingCode === block.code;
            const isDragOver =
              isReorderMode && dragOverCode === block.code && draggingCode !== block.code;
            const draftPos = isDraggable
              ? draftParagraphOrder.indexOf(block.code)
              : -1;

            return (
              <div
                key={block.code}
                draggable={isDraggable}
                onDragStart={(e) => {
                  if (!isDraggable) return;
                  setDraggingCode(block.code);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', block.code);
                }}
                onDragOver={(e) => {
                  if (!isDraggable) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverCode !== block.code) {
                    setDragOverCode(block.code);
                  }
                }}
                onDrop={(e) => {
                  if (!isDraggable) return;
                  e.preventDefault();
                  const sourceCode =
                    draggingCode || e.dataTransfer.getData('text/plain');
                  if (sourceCode) {
                    moveParagraphInDraft(sourceCode, block.code);
                  }
                  setDraggingCode(null);
                  setDragOverCode(null);
                }}
                onDragEnd={() => {
                  setDraggingCode(null);
                  setDragOverCode(null);
                }}
                className={`group rounded-sm border transition-all ${
                  isHeader
                    ? block.isPendingNew
                      ? 'border-[#D97706]/40 bg-[#FFFBEB]/60 px-5 py-4'
                      : 'border-[#EBE6DF] bg-[#FAF9F7] px-5 py-4'
                    : block.isPendingNew
                    ? 'border-[#D97706]/40 bg-[#FFFBEB]/40 px-5 py-3.5'
                    : 'border-[#EBE6DF] bg-white px-5 py-3.5'
                } ${isDragging ? 'opacity-50' : ''} ${
                  isDragOver ? 'border-[#800020] ring-1 ring-[#800020]/30' : ''
                } ${isDraggable ? 'cursor-grab active:cursor-grabbing' : ''}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {/* Paragraph Reorder Drag Handle */}
                    {isDraggable && (
                      <div className="mt-0.5 flex flex-col items-center gap-1 text-[#8C847B]">
                        <GripVertical className="h-4 w-4 text-[#800020]" />
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => nudgeParagraphInDraft(block.code, -1)}
                            disabled={draftPos <= 0}
                            aria-label="Move paragraph up"
                            className="rounded-sm border border-[#EBE6DF] bg-white p-0.5 text-[#6B6560] hover:text-[#800020] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgeParagraphInDraft(block.code, 1)}
                            disabled={
                              draftPos < 0 ||
                              draftPos >= draftParagraphOrder.length - 1
                            }
                            aria-label="Move paragraph down"
                            className="rounded-sm border border-[#EBE6DF] bg-white p-0.5 text-[#6B6560] hover:text-[#800020] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Block Content */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {/* Proposal Status Badges */}
                      {(block.isPendingNew ||
                        block.activeEditProposal ||
                        block.activeDeleteProposal) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {block.isPendingNew && (
                            <button
                              type="button"
                              onClick={() => onOpenProposal(block.item.id)}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                              title="Open new block proposal"
                            >
                              <span>
                                Proposed New {isHeader ? 'Header' : 'Paragraph'} ·{' '}
                                {block.item.status === 'Draft' ? 'Draft' : 'In Review'}
                              </span>
                            </button>
                          )}
                          {block.activeEditProposal && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenProposal(block.activeEditProposal!.id)
                              }
                              className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                              title="Open edit proposal"
                            >
                              <span>
                                Edit Proposal (
                                {block.activeEditProposal.status === 'Draft'
                                  ? 'Draft'
                                  : 'In Review'}
                                )
                              </span>
                            </button>
                          )}
                          {block.activeDeleteProposal && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenProposal(block.activeDeleteProposal!.id)
                              }
                              className="inline-flex items-center gap-1 rounded-sm border border-[#DC2626]/35 bg-[#DC2626]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#B91C1C] transition-colors hover:bg-[#DC2626]/20"
                              title="Open removal proposal"
                            >
                              <span>
                                Removal Proposal (
                                {block.activeDeleteProposal.status === 'Draft'
                                  ? 'Draft'
                                  : 'In Review'}
                                )
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      {isHeader ? (
                        <div>
                          <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                            {block.titleNl}
                          </h3>
                          {block.titleEn && (
                            <p className="mt-0.5 text-xs italic text-[#6B6560]">
                              {block.titleEn}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="whitespace-pre-line text-sm leading-relaxed text-[#292524]">
                          {renderFormattedParagraph(
                            lang === 'en'
                              ? block.contentEn || block.contentNl
                              : block.contentNl
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Block Actions: Edit & Delete Proposals */}
                  {canAuthor && !isReorderMode && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(block)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                        title={`Propose edit for this ${isHeader ? 'header' : 'paragraph'}`}
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeleteModal(block)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                        title={`Propose removal of this ${isHeader ? 'header' : 'paragraph'}`}
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Proposal Modal (New Header / New Paragraph / Edit / Delete) */}
      {modal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setModal(null)}
        >
          <form
            onSubmit={handleSubmitModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="skill-points-modal-title"
            className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                  {pageCategory} · {pageLabel} Proposal
                </p>
                <h3
                  id="skill-points-modal-title"
                  className="font-serif text-xl font-semibold text-[#1C1917]"
                >
                  {modal.mode === 'new-header'
                    ? 'Propose New Header Block'
                    : modal.mode === 'new-paragraph'
                    ? 'Propose New Paragraph Block'
                    : modal.mode === 'edit'
                    ? `Propose Edit: ${
                        modal.target.blockType === 'header' ? 'Header' : 'Paragraph'
                      }`
                    : `Propose Removal: ${
                        modal.target.blockType === 'header' ? 'Header' : 'Paragraph'
                      }`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                aria-label="Close modal"
                className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4 overflow-y-auto px-6 py-5">
              {(modal.mode === 'new-header' || modal.mode === 'new-paragraph') && (
                <div>
                  <label
                    htmlFor="sp-placement"
                    className="mb-1 block text-xs font-medium text-[#444444]"
                  >
                    Placement on Page
                  </label>
                  <select
                    id="sp-placement"
                    value={formPlacement}
                    onChange={(e) => setFormPlacement(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    <option value="__end__">At the end of the page</option>
                    <option value="__top__">At the top of the page</option>
                    {orderedBlocks.map((b, idx) => (
                      <option key={b.code} value={b.code}>
                        After #{idx + 1} (
                        {b.blockType === 'header'
                          ? `Header: ${b.titleNl}`
                          : `Paragraph: ${summarizeText(
                              lang === 'en' ? b.contentEn || b.contentNl : b.contentNl,
                              40
                            )}`}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(modal.mode === 'new-header' ||
                (modal.mode === 'edit' && modal.target.blockType === 'header')) && (
                <>
                  <div>
                    <label
                      htmlFor="sp-header-title"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Title (Dutch / Primary) *
                    </label>
                    <input
                      id="sp-header-title"
                      type="text"
                      required
                      value={formTitleNl}
                      onChange={(e) => setFormTitleNl(e.target.value)}
                      placeholder="e.g. Startpunten en Progressie"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sp-header-subtext"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      English Subtext *
                    </label>
                    <input
                      id="sp-header-subtext"
                      type="text"
                      required
                      value={formTitleEn}
                      onChange={(e) => setFormTitleEn(e.target.value)}
                      placeholder="e.g. Starting Points and Progression"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </>
              )}

              {(modal.mode === 'new-paragraph' ||
                (modal.mode === 'edit' && modal.target.blockType === 'paragraph')) && (
                <ParagraphMarkupFields
                  contentNl={formContentNl}
                  contentEn={formContentEn}
                  onChangeNl={setFormContentNl}
                  onChangeEn={setFormContentEn}
                  idPrefix="sp-para"
                />
              )}

              {modal.mode === 'delete' && (
                <>
                  <div className="rounded-sm border border-[#DC2626]/25 bg-[#FEF2F2] p-3 text-xs text-[#7F1D1D]">
                    <p className="font-semibold">
                      {modal.target.blockType === 'header'
                        ? modal.target.titleNl
                        : summarizeText(modal.target.contentNl, 120)}
                    </p>
                    {modal.target.blockType === 'header' && modal.target.titleEn && (
                      <p className="mt-0.5 italic">{modal.target.titleEn}</p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="sp-del-nl"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Removal Rationale (NL — Optional)
                    </label>
                    <textarea
                      id="sp-del-nl"
                      rows={2}
                      value={deleteReasonNl}
                      onChange={(e) => setDeleteReasonNl(e.target.value)}
                      placeholder="Waarom wordt dit blok verwijderd?"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sp-del-en"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Removal Rationale (EN — Optional)
                    </label>
                    <textarea
                      id="sp-del-en"
                      rows={2}
                      value={deleteReasonEn}
                      onChange={(e) => setDeleteReasonEn(e.target.value)}
                      placeholder="Why should this block be removed?"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#6B6560] hover:text-[#1C1917]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`rounded-sm px-4 py-1.5 text-xs font-semibold text-white transition-colors ${
                  modal.mode === 'delete'
                    ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                    : 'bg-[#800020] hover:bg-[#66001A]'
                }`}
              >
                {modal.mode === 'delete' ? 'Submit Removal Proposal' : 'Submit Proposal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export const SkillPointsSection: React.FC<SkillPointsSectionProps> = (props) => (
  <ContentBlocksSection pageSlug="skills-points" {...props} />
);
