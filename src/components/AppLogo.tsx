import React from 'react';

// One mark on a solid navy tile, so it reads the same in light and dark.
export const AppLogo: React.FC<{ className?: string }> = ({
  className = 'h-10 w-10',
}) => (
  <span
    className={`${className} block flex-shrink-0 overflow-hidden rounded-xl`}
  >
    <img src="/logo.svg" alt="LorryLedger" className="h-full w-full object-contain" />
  </span>
);
