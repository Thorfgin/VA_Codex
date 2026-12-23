import React from 'react';
import { ScrollText } from 'lucide-react';

export type SkillCategoryType = 'basic' | 'extra';

export interface SkillEntry {
  id: string;
  category: SkillCategoryType;
  nameNl: string;
  nameEn: string;
  costPoints: number;
  requirementsNl: string;
  requirementsEn: string;
  descriptionNl: string;
  descriptionEn: string;
}

const MOCK_SKILLS: SkillEntry[] = [
  {
    id: 'mock-basic-1',
    category: 'basic',
    nameNl: 'Wapengebruik I',
    nameEn: 'WEAPON USE I',
    costPoints: 4,
    requirementsNl: 'Geen vereisten',
    requirementsEn: 'No requirements',
    descriptionNl:
      'Voorbeeldomschrijving voor een basisvaardigheid. Hier komt de volledige regeltekst uit de Vaardigheden-PDF te staan, inclusief mechanische werking, eventuele beperkingen en voorbeelden van gebruik tijdens een evenement.',
    descriptionEn:
      'Sample description for a basic skill. The full English translation of the rules text, mechanics, limitations, and event usage examples will appear here.',
  },
  {
    id: 'mock-extra-1',
    category: 'extra',
    nameNl: 'Meesterlijke Tactiek',
    nameEn: 'MASTERFUL TACTICS',
    costPoints: 6,
    requirementsNl: 'Wapengebruik I of Leiderschap I',
    requirementsEn: 'Weapon Use I or Leadership I',
    descriptionNl:
      'Voorbeeldomschrijving voor een extra vaardigheid. Extra vaardigheden bouwen doorgaans voort op basisvaardigheden of vereisen een specifieke combinatie om vrijgespeeld te worden tijdens karakteropbouw.',
    descriptionEn:
      'Sample description for an extra skill. Extra skills typically build upon basic skills or require a specific combination to unlock during character creation.',
  },
];

interface SkillsSectionProps {
  category: SkillCategoryType;
}

export const SkillsSection: React.FC<SkillsSectionProps> = ({ category }) => {
  const isBasic = category === 'basic';
  const title = isBasic ? 'Basic Skills' : 'Extra Skills';
  const subtitle = isBasic
    ? 'Foundation skills available to characters during creation and progression.'
    : 'Specialized and advanced skills requiring prerequisites or additional investment.';

  const entries = MOCK_SKILLS.filter((skill) => skill.category === category);

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-[#EBE6DF] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#800020]">
            01 · Core Rules · Skills
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#1C1917]">
            {title}
          </h2>
          <p className="text-sm text-[#6B6560]">{subtitle}</p>
        </div>

        <p className="font-mono text-[11px] text-[#6B6560]">
          {entries.length} {entries.length === 1 ? 'preview entry' : 'preview entries'}
        </p>
      </div>

      {/* Layout Preview Notice */}
      <p className="text-xs italic text-[#6B6560]">
        Layout mock-up using bilingual placeholder data based on the Vaardigheden PDF structure. Extra fields can be added as we populate real entries.
      </p>

      {/* Skill Entries */}
      <div className="space-y-4">
        {entries.length === 0 ? (
          <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-14 text-center">
            <ScrollText className="mx-auto h-6 w-6 text-[#800020]/70" />
            <p className="mt-2.5 text-sm font-medium text-[#1C1917]">
              No skills added yet
            </p>
            <p className="mt-1 text-xs text-[#6B6560]">
              Entries for {title} will appear here once loaded from the Vaardigheden PDF.
            </p>
          </div>
        ) : (
          entries.map((skill) => (
            <article
              key={skill.id}
              className="rounded-sm border border-[#EBE6DF] bg-white transition-colors hover:border-[#800020]/30"
            >
              {/* Title, English Name & Point Cost */}
              <div className="flex flex-col justify-between gap-4 px-6 py-5 sm:flex-row sm:items-start">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-serif text-2xl font-semibold leading-tight text-[#1C1917]">
                    {skill.nameNl}{' '}
                    <span className="font-mono text-base font-normal text-[#800020]">
                      ({skill.costPoints})
                    </span>
                  </h3>
                  <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
                    ({skill.nameEn})
                  </p>
                </div>

                <div className="shrink-0 sm:text-right">
                  <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                    {skill.costPoints}
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6560]">
                    {skill.costPoints === 1 ? 'punt' : 'punten'}
                  </p>
                  <p className="font-mono text-[9px] italic tracking-[0.08em] text-[#8C847B]">
                    {skill.costPoints === 1 ? 'point' : 'points'}
                  </p>
                </div>
              </div>

              {/* Bilingual Requirements & Description */}
              <div className="space-y-4 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                  <div className="w-32 shrink-0">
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
                  <div className="w-32 shrink-0">
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                      Omschrijving
                    </span>
                    <span className="block font-mono text-[10px] italic text-[#8C847B]">
                      Description
                    </span>
                  </div>
                  <div className="min-w-0 max-w-3xl flex-1 space-y-1.5">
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
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
