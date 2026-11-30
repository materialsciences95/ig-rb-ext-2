import React from 'react';
import { useTheme } from '../context/ThemeContext';

/** Style for a list that fills what is left of its panel or flyout and scrolls on its own. */
export const SCROLL_FILL: React.CSSProperties = { flex: '1 1 auto', minHeight: 0, overflowY: 'auto' };

/** The one row of controls above a panel's list. */
export function Toolbar({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, padding: '6px 8px',
    borderBottom: `1px solid ${colors.headerBorder}`, flexShrink: 0 }}>
    {children}
  </div>;
}
