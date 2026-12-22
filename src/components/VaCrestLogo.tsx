import React from 'react';

interface VaCrestLogoProps {
  size?: number;
  className?: string;
}

/**
 * Vector emblem faithful to the Vortex Adventures Brand Style Guide:
 * Flat-topped chevron shield, #A52A2A crest rim, vertically bisected
 * #800020 / #650016 field, crisp white inner contour, and calligraphic VA monogram.
 */
export const VaCrestLogo: React.FC<VaCrestLogoProps> = ({ size = 40, className = '' }) => {
  const height = Math.round((size * 116) / 100);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 100 116"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Vortex Adventures Crest"
      className={className}
    >
      {/* Outer crest border (#A52A2A) */}
      <path d="M4 4 H96 V72 L50 112 L4 72 Z" fill="#A52A2A" />

      {/* Left shield field (#800020) */}
      <path d="M8 8 H50 V106 L8 70 Z" fill="#800020" />

      {/* Right shield field (#650016) */}
      <path d="M50 8 H92 V70 L50 106 Z" fill="#650016" />

      {/* Thin white inner shield contour */}
      <path
        d="M14 14 H86 V67 L50 98.5 L14 67 Z"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinejoin="miter"
      />

      {/* Calligraphic intertwined VA monogram */}
      <g stroke="#FFFFFF" strokeLinecap="round" strokeLinejoin="round">
        {/* Stylized V descending from upper-left loop into central serif curl */}
        <path
          d="M27.5 29 C23 29 22 36 27 37.5 C31.5 39 33 44 36.5 55 L45 77.5 C46.2 80.5 49.5 80 50.5 76 L58.5 37 C59.8 31.5 64 29.5 66 32"
          strokeWidth="3.8"
        />

        {/* Intertwined A apex & diagonal legs */}
        <path d="M47 68 L61.5 34.5 L72 67.5" strokeWidth="3.8" />

        {/* Sweeping horizontal loop bar connecting V and A */}
        <path
          d="M35.5 59.5 C43.5 55.5 58 55.5 69.5 60.5 C75 63 75.5 68.5 70.5 70 C65.5 71.5 61 67 64 62.5"
          strokeWidth="3.1"
        />
      </g>

      {/* Circular calligraphic finials */}
      <circle cx="28" cy="30.5" r="3" fill="#FFFFFF" />
      <circle cx="66" cy="32.5" r="2.6" fill="#FFFFFF" />
      <circle cx="71.5" cy="67" r="2.6" fill="#FFFFFF" />
    </svg>
  );
};
