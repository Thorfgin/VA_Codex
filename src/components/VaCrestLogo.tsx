import React from 'react';

interface VaCrestLogoProps {
  size?: number;
  className?: string;
}

/**
 * Official Vortex Adventures crest image used across the site header,
 * dashboard hero, footer, and authentication modal.
 */
export const VaCrestLogo: React.FC<VaCrestLogoProps> = ({ size = 40, className = '' }) => {
  return (
    <img
      src="/assets/aistudio/image_8693e6f2.png"
      alt="Vortex Adventures Crest"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size }}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
};

