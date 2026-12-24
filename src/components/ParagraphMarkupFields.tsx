import React, { useRef, useState } from 'react';
import { Bold, Italic, Underline } from 'lucide-react';
import { renderFormattedParagraph } from '../utils/paragraphMarkup';

export const DutchFlagIcon: React.FC<{ className?: string }> = ({
  className = 'h-3.5 w-5',
}) => (
  <svg
    viewBox="0 0 18 12"
    className={`${className} shrink-0 rounded-[1px] border border-black/15`}
    aria-hidden="true"
  >
    <rect width="18" height="4" y="0" fill="#AE1C28" />
    <rect width="18" height="4" y="4" fill="#FFFFFF" />
    <rect width="18" height="4" y="8" fill="#21468B" />
  </svg>
);

export const UkFlagIcon: React.FC<{ className?: string }> = ({
  className = 'h-3.5 w-5',
}) => (
  <svg
    viewBox="0 0 18 12"
    className={`${className} shrink-0 rounded-[1px] border border-black/15`}
    aria-hidden="true"
  >
    <rect width="18" height="12" fill="#012169" />
    <path d="M0 0L18 12M18 0L0 12" stroke="#FFFFFF" strokeWidth="2.2" />
    <path d="M0 0L18 12M18 0L0 12" stroke="#C8102E" strokeWidth="1" />
    <path d="M9 0V12M0 6H18" stroke="#FFFFFF" strokeWidth="3.2" />
    <path d="M9 0V12M0 6H18" stroke="#C8102E" strokeWidth="1.8" />
  </svg>
);

interface ParagraphMarkupFieldsProps {
  contentNl: string;
  contentEn: string;
  onChangeNl: (value: string) => void;
  onChangeEn: (value: string) => void;
  idPrefix?: string;
  nlLabel?: string;
  enLabel?: string;
  nlPlaceholder?: string;
  enPlaceholder?: string;
  requiredNl?: boolean;
  requiredEn?: boolean;
  rows?: number;
}

export const ParagraphMarkupFields: React.FC<ParagraphMarkupFieldsProps> = ({
  contentNl,
  contentEn,
  onChangeNl,
  onChangeEn,
  idPrefix = 'sp-para',
  nlLabel = 'Dutch Paragraph Text',
  enLabel = 'English Paragraph Text',
  nlPlaceholder = 'Voer de Nederlandse paragraaftekst in...',
  enPlaceholder = 'Enter the English paragraph text...',
  requiredNl = true,
  requiredEn = true,
  rows = 4,
}) => {
  const [colorHex, setColorHex] = useState('#800020');
  const nlTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const enTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const wrapSelectionWithMarkup = (
    target: 'nl' | 'en',
    openTag: string,
    closeTag: string
  ) => {
    const el = target === 'nl' ? nlTextareaRef.current : enTextareaRef.current;
    const value = target === 'nl' ? contentNl : contentEn;
    const setValue = target === 'nl' ? onChangeNl : onChangeEn;
    if (!el) {
      setValue(`${value}${openTag}${closeTag}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const selected = value.slice(start, end);
    const nextValue =
      value.slice(0, start) + openTag + selected + closeTag + value.slice(end);
    setValue(nextValue);
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorPos = selected
        ? start + openTag.length + selected.length + closeTag.length
        : start + openTag.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const renderToolbar = (target: 'nl' | 'en') => (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => wrapSelectionWithMarkup(target, '<b>', '</b>')}
        title="Bold (<b>)"
        className="rounded-sm border border-[#EBE6DF] bg-white p-1 text-[#44403C] hover:border-[#800020]/40 hover:text-[#800020]"
      >
        <Bold className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => wrapSelectionWithMarkup(target, '<i>', '</i>')}
        title="Italic (<i>)"
        className="rounded-sm border border-[#EBE6DF] bg-white p-1 text-[#44403C] hover:border-[#800020]/40 hover:text-[#800020]"
      >
        <Italic className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() => wrapSelectionWithMarkup(target, '<u>', '</u>')}
        title="Underline (<u>)"
        className="rounded-sm border border-[#EBE6DF] bg-white p-1 text-[#44403C] hover:border-[#800020]/40 hover:text-[#800020]"
      >
        <Underline className="h-3 w-3" />
      </button>
      <button
        type="button"
        onClick={() =>
          wrapSelectionWithMarkup(
            target,
            `<${colorHex.toUpperCase()}>`,
            `</${colorHex.toUpperCase()}>`
          )
        }
        title={`Apply color ${colorHex.toUpperCase()}`}
        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#44403C] hover:border-[#800020]/40 hover:text-[#800020]"
      >
        <span
          className="inline-block h-2.5 w-2.5 rounded-[1px] border border-black/15"
          style={{ backgroundColor: colorHex }}
        />
        <span>Color</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-[11px] text-[#6B6560]">
        <span>
          Markup: <code className="font-mono text-[#1C1917]">&lt;b&gt;</code>,{' '}
          <code className="font-mono text-[#1C1917]">&lt;i&gt;</code>,{' '}
          <code className="font-mono text-[#1C1917]">&lt;u&gt;</code>,{' '}
          <code className="font-mono text-[#1C1917]">
            &lt;#RRGGBB&gt;...&lt;/#RRGGBB&gt;
          </code>
        </span>
        <label className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#444444]">
          <span>Color:</span>
          <input
            type="color"
            value={colorHex}
            onChange={(e) => setColorHex(e.target.value)}
            aria-label="Pick RGB markup color"
            className="h-5 w-6 cursor-pointer rounded-sm border border-[#EBE6DF] bg-white p-0"
          />
          <span className="uppercase">{colorHex}</span>
        </label>
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-nl`}
            className="flex items-center gap-1.5 text-xs font-medium text-[#444444]"
          >
            <DutchFlagIcon />
            <span>
              {nlLabel}
              {requiredNl ? ' *' : ''}
            </span>
          </label>
          {renderToolbar('nl')}
        </div>
        <textarea
          ref={nlTextareaRef}
          id={`${idPrefix}-nl`}
          required={requiredNl}
          rows={rows}
          value={contentNl}
          onChange={(e) => onChangeNl(e.target.value)}
          placeholder={nlPlaceholder}
          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
        />
        {contentNl.trim() && (
          <div className="mt-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2">
            <p className="mb-0.5 font-mono text-[9px] uppercase tracking-wider text-[#8C847B]">
              Preview (NL)
            </p>
            <p className="whitespace-pre-line text-xs leading-relaxed text-[#292524]">
              {renderFormattedParagraph(contentNl)}
            </p>
          </div>
        )}
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`${idPrefix}-en`}
            className="flex items-center gap-1.5 text-xs font-medium text-[#444444]"
          >
            <UkFlagIcon />
            <span>
              {enLabel}
              {requiredEn ? ' *' : ''}
            </span>
          </label>
          {renderToolbar('en')}
        </div>
        <textarea
          ref={enTextareaRef}
          id={`${idPrefix}-en`}
          required={requiredEn}
          rows={rows}
          value={contentEn}
          onChange={(e) => onChangeEn(e.target.value)}
          placeholder={enPlaceholder}
          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
        />
        {contentEn.trim() && (
          <div className="mt-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2">
            <p className="mb-0.5 font-mono text-[9px] uppercase tracking-wider text-[#8C847B]">
              Preview (EN)
            </p>
            <p className="whitespace-pre-line text-xs leading-relaxed text-[#292524]">
              {renderFormattedParagraph(contentEn)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
