import React from 'react';
import vaCrestLogo from '../assets/images/va-crest-logo.png';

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
      src={vaCrestLogo}
      alt="Vortex Adventures Crest"
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size }}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
};

