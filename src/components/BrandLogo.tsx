import React from 'react';

type BrandLogoSize = 'nav' | 'auth' | 'setup' | 'loader';

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  nav: 'h-12 w-[78px] sm:h-14 sm:w-[90px]',
  auth: 'h-16 w-[104px] sm:h-20 sm:w-[130px]',
  setup: 'h-14 w-[90px] sm:h-16 sm:w-[104px]',
  loader: 'h-24 w-[154px] sm:h-28 sm:w-[180px]',
};

export function BrandLogo({
  size = 'nav',
  className = '',
}: {
  size?: BrandLogoSize;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src="/assets/aistudio/DuoSpend_Logo-Photoroom_3dc8682c.png"
        alt="DuoSpend"
        className="w-[185%] h-auto max-w-none select-none pointer-events-none"
      />
    </span>
  );
}
