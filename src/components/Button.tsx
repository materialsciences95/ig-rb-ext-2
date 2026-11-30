import React from 'react';

interface TextButtonProps {
  onClick: () => void;
  title: string;
  /** Marks a toggle that is on (underlined). */
  pressed?: boolean;
  /** Opens a menu: whether it is open (underlined then too). Such a control is no toggle: it has no pressed state. */
  expanded?: boolean;
  disabled?: boolean;
  /** Its name to screen readers where the text says too little (a ×: what it closes or removes). */
  label?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/** A control that is only its text; hovered, the text sits on the theme's ink (see mountPanel.tsx). */
export const TextButton: React.FC<TextButtonProps> = ({ onClick, title, pressed, expanded, disabled, label, style, children }) => (
  <button className={pressed || expanded ? 'control control--on' : 'control'} onClick={onClick} title={title} aria-label={label}
    aria-pressed={expanded === undefined ? pressed : undefined} aria-expanded={expanded} disabled={disabled} style={style}>
    {children}
  </button>
);
