import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useUiState } from '../lib/uiState';
import { fontFamily, loadFont, SCRIPT_FONT_ID, uiFont } from '../lib/fonts';
import { contrast, css, mix, NEUTRAL_LOOK, readable, saturation, watchPageLook } from '../lib/pageLook';
import type { PageLook, Rgb } from '../lib/pageLook';

interface ThemeColors {
  /** Native controls and scrollbars follow this. */
  scheme: 'light' | 'dark';

  // Main backgrounds
  panelBg: string;
  panelBorder: string;
  headerBorder: string;
  sectionBg: string;
  expandedBg: string;
  logsBg: string;

  // Text colors. These and the accent colors below are all set as small text on the panel:
  // each keeps at least 4.5:1 against `panelBg` (tests/theme-contrast.test.mjs).
  textPrimary: string;
  textSecondary: string;
  textMuted: string;

  // Button colors
  buttonBg: string;
  buttonBgHover: string;
  buttonBorder: string;
  buttonText: string;

  // Accent colors
  successColor: string;
  dangerColor: string;
  warningColor: string;
  infoColor: string;

  // Media card
  cardBg: string;
  cardBgHover: string;
  cardBorder: string;
  cardBorderHover: string;
  thumbnailBg: string;

  // Close button
  closeBtnBg: string;
  closeBtnText: string;

  /**
   * Hover ink: what a hovered control's text is set on (with no padding), and the
   * color of the script titles and of what was just found. A hot, neon-like pigment
   * from across the color wheel from the theme's own hue, so it stands out from
   * everything else in the theme; the text on it keeps at least 4.5:1.
   */
  hoverBg: string;
  hoverFg: string;
}

/**
 * A theme tinted by one RGB base color: every translucent surface, border and
 * button is that color at a fixed strength, so a new theme only picks its
 * background, text and accent colors.
 */
function tinted(
  scheme: ThemeColors['scheme'],
  tint: string,
  panelBg: string,
  text: [primary: string, secondary: string, muted: string, button: string, close: string],
  accents: [success: string, danger: string, warning: string, info: string],
  [hoverBg, hoverFg]: [bg: string, fg: string],
): ThemeColors {
  const a = (alpha: number) => `rgba(${tint}, ${alpha})`;
  const [textPrimary, textSecondary, textMuted, buttonText, closeBtnText] = text;
  const [successColor, dangerColor, warningColor, infoColor] = accents;
  return {
    scheme,
    panelBg,
    panelBorder: a(0.25),
    headerBorder: a(0.15),
    sectionBg: a(0.06),
    expandedBg: a(0.1),
    logsBg: scheme === 'dark' ? 'rgba(0, 0, 0, 0.3)' : a(0.08),
    textPrimary,
    textSecondary,
    textMuted,
    buttonBg: a(0.12),
    buttonBgHover: a(0.22),
    buttonBorder: a(0.3),
    buttonText,
    successColor,
    dangerColor,
    warningColor,
    infoColor,
    cardBg: a(0.07),
    cardBgHover: a(0.13),
    cardBorder: a(0.18),
    cardBorderHover: a(0.36),
    thumbnailBg: a(0.12),
    closeBtnBg: a(0.12),
    closeBtnText,
    hoverBg,
    hoverFg,
  };
}

/** Exported for the contrast test. */
export const themes = {
  light: {
    scheme: 'light',
    panelBg: 'rgba(255, 255, 255, 0.97)',
    panelBorder: 'rgba(0, 0, 0, 0.12)',
    headerBorder: 'rgba(0, 0, 0, 0.08)',
    sectionBg: 'rgba(0, 0, 0, 0.02)',
    expandedBg: 'rgba(0, 0, 0, 0.04)',
    logsBg: 'rgba(0, 0, 0, 0.04)',

    textPrimary: '#1a1a1a',
    textSecondary: '#4a4a4a',
    textMuted: '#757575',

    buttonBg: 'rgba(0, 0, 0, 0.06)',
    buttonBgHover: 'rgba(0, 0, 0, 0.10)',
    buttonBorder: 'rgba(0, 0, 0, 0.12)',
    buttonText: '#333333',

    successColor: '#12873d',
    dangerColor: '#dc2626',
    warningColor: '#b06005',
    infoColor: '#2563eb',

    cardBg: 'rgba(0, 0, 0, 0.03)',
    cardBgHover: 'rgba(0, 0, 0, 0.06)',
    cardBorder: 'rgba(0, 0, 0, 0.08)',
    cardBorderHover: 'rgba(0, 0, 0, 0.15)',
    thumbnailBg: 'rgba(0, 0, 0, 0.08)',

    closeBtnBg: 'rgba(0, 0, 0, 0.06)',
    closeBtnText: '#666666',
    // No hue of its own: Shocking Pink (Schiaparelli, 1937).
    hoverBg: '#fc0fc0',
    hoverFg: '#000000',
  },
  periwinkle: {
    scheme: 'light',
    panelBg: 'rgba(240, 242, 255, 0.98)',
    panelBorder: 'rgba(130, 140, 200, 0.25)',
    headerBorder: 'rgba(130, 140, 200, 0.15)',
    sectionBg: 'rgba(200, 210, 255, 0.15)',
    expandedBg: 'rgba(180, 190, 240, 0.2)',
    logsBg: 'rgba(220, 225, 255, 0.5)',

    textPrimary: '#2d2d4a',
    textSecondary: '#4a4a6a',
    textMuted: '#6b6b88',

    buttonBg: 'rgba(130, 140, 200, 0.15)',
    buttonBgHover: 'rgba(130, 140, 200, 0.25)',
    buttonBorder: 'rgba(130, 140, 200, 0.3)',
    buttonText: '#3d3d5c',

    successColor: '#047c57',
    dangerColor: '#d32424',
    warningColor: '#a55a05',
    infoColor: '#5a5ddb',

    cardBg: 'rgba(200, 210, 255, 0.2)',
    cardBgHover: 'rgba(180, 190, 240, 0.35)',
    cardBorder: 'rgba(130, 140, 200, 0.2)',
    cardBorderHover: 'rgba(130, 140, 200, 0.4)',
    thumbnailBg: 'rgba(130, 140, 200, 0.15)',

    closeBtnBg: 'rgba(130, 140, 200, 0.15)',
    closeBtnText: '#5a5a7a',
    // Blue-violet against a deep orange (neon orange #ff5f1f was 2.7:1 on the panel; 3:1 is the least for the focus fill and the headings).
    hoverBg: '#e04a00',
    hoverFg: '#000000',
  },
  gold: {
    scheme: 'light',
    panelBg: 'rgba(255, 252, 245, 0.98)',
    panelBorder: 'rgba(180, 150, 100, 0.25)',
    headerBorder: 'rgba(180, 150, 100, 0.15)',
    sectionBg: 'rgba(245, 230, 200, 0.3)',
    expandedBg: 'rgba(240, 220, 180, 0.35)',
    logsBg: 'rgba(250, 245, 235, 0.6)',

    textPrimary: '#3d3020',
    textSecondary: '#5a4a35',
    textMuted: '#807159',

    buttonBg: 'rgba(180, 150, 100, 0.15)',
    buttonBgHover: 'rgba(180, 150, 100, 0.25)',
    buttonBorder: 'rgba(180, 150, 100, 0.3)',
    buttonText: '#4a3a25',

    successColor: '#537f2c',
    dangerColor: '#c44a30',
    warningColor: '#936b09',
    infoColor: '#8a6914',

    cardBg: 'rgba(245, 230, 200, 0.35)',
    cardBgHover: 'rgba(240, 220, 180, 0.5)',
    cardBorder: 'rgba(180, 150, 100, 0.2)',
    cardBorderHover: 'rgba(180, 150, 100, 0.4)',
    thumbnailBg: 'rgba(180, 150, 100, 0.15)',

    closeBtnBg: 'rgba(180, 150, 100, 0.15)',
    closeBtnText: '#6a5a40',
    // Warm sand against International Klein Blue.
    hoverBg: '#002fa7',
    hoverFg: '#fff6e0',
  },
  mint: tinted('light', '60, 150, 120', 'rgba(242, 252, 248, 0.98)',
    ['#1e3a32', '#35574c', '#5c776e', '#2a4a40', '#4a6a60'],
    ['#0e8259', '#c94040', '#9f6408', '#0e7490'],
    ['#e4007c', '#ffffff']), // green against quinacridone magenta
  rose: tinted('light', '200, 110, 140', 'rgba(255, 245, 247, 0.98)',
    ['#4a1f2e', '#6a3547', '#8f6371', '#5a2a3a', '#7a4a5a'],
    ['#2b7f49', '#c02650', '#a55f08', '#b0336a'],
    ['#00995c', '#000000']), // pink against viridian (neon #00d47e was 1.8:1 on the panel)
  sky: tinted('light', '70, 140, 200', 'rgba(240, 248, 255, 0.98)',
    ['#14304a', '#2f506e', '#557089', '#1f3f5c', '#44627c'],
    ['#0a7a50', '#c8322f', '#9a5f06', '#1c6fc0'],
    ['#ff2400', '#000000']), // sky blue against scarlet
  citron: tinted('light', '150, 160, 60', 'rgba(251, 253, 238, 0.98)',
    ['#2c3312', '#4a5226', '#6d7445', '#3a421c', '#5c6338'],
    ['#3f7d1e', '#c2412d', '#946a06', '#5b5fd6'],
    ['#8f00ff', '#ffffff']), // yellow-green against electric violet
  dark: tinted('dark', '255, 255, 255', 'rgba(24, 24, 27, 0.97)',
    ['#ececf0', '#b4b4bc', '#80808a', '#dcdce2', '#a0a0aa'],
    ['#4ade80', '#f87171', '#fbbf24', '#60a5fa'],
    ['#ff36a3', '#000000']), // no hue: Opera Pink
  midnight: tinted('dark', '120, 140, 255', 'rgba(15, 20, 40, 0.97)',
    ['#e4e8ff', '#aab2d8', '#767faa', '#d0d6ff', '#9aa4d8'],
    ['#34d399', '#fb7185', '#fbbf24', '#818cf8'],
    ['#ff8a00', '#0f1428']), // night blue against cadmium orange
  forest: tinted('dark', '130, 200, 150', 'rgba(18, 30, 24, 0.97)',
    ['#e2f2e6', '#a8c8b0', '#739a7e', '#cfe8d6', '#94b8a0'],
    ['#6ee7a0', '#f58a7a', '#e8c060', '#7dd3c0'],
    ['#ff4433', '#000000']), // green against vermilion
  mocha: tinted('dark', '220, 170, 120', 'rgba(36, 28, 24, 0.97)',
    ['#f2e6da', '#cdb8a2', '#9a8470', '#ead8c4', '#b8a08a'],
    ['#a3d977', '#f08a6e', '#f2b950', '#e0a870'],
    ['#00b4ff', '#000000']), // brown against cerulean
  plum: tinted('dark', '200, 140, 255', 'rgba(30, 18, 40, 0.97)',
    ['#f1e6fb', '#c9b3dc', '#9a82b0', '#e3d2f4', '#b79fce'],
    ['#7ee0a0', '#ff8095', '#f5c04a', '#c0a0ff'],
    ['#ccff00', '#000000']), // purple against electric lime
  lagoon: tinted('dark', '90, 200, 210', 'rgba(10, 30, 36, 0.97)',
    ['#dff4f5', '#a3c9cc', '#6f9a9e', '#cbe9eb', '#8fb8bc'],
    ['#5fe3a8', '#ff8a80', '#f2c14e', '#6fc8f0'],
    ['#ff6b5e', '#000000']), // teal against coral
  garnet: tinted('dark', '255, 130, 150', 'rgba(40, 14, 20, 0.97)',
    ['#fbe6ea', '#dcb0b9', '#b08089', '#f3d3d9', '#c99aa3'],
    ['#7fe0a0', '#ff8f7a', '#f5bd4a', '#8fc4ff'],
    ['#00e8c6', '#000000']), // deep red against turquoise
} satisfies Record<string, ThemeColors>;

/** The theme made from the page's own look (`pageTheme`), by name. */
export const PAGE_THEME = 'page';
export type ThemeName = keyof typeof themes | typeof PAGE_THEME;
export const THEME_NAMES = [...Object.keys(themes), PAGE_THEME] as ThemeName[];

// How much of the page shows through the page theme's panel (its backdrop is blurred: mountPanel.tsx).
const GLASS = 0.8;
const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];

/**
 * The "page" theme: the panel in the page's own colors, so it reads as part of the page. Its
 * surface is the page's background (as glass), its text the page's text, and its ink (hover,
 * titles, what was just found) the page's link color, which is where the pop comes from. The
 * page chooses all three, so each is moved until it is readable: text keeps 4.5:1 on the
 * surface, the ink 3:1, and a page with no color to its links gets a hot one.
 */
export function pageTheme(look: PageLook): ThemeColors {
  const { bg } = look;
  // Dark when white is what reads best on it (a mid grey takes black).
  const dark = contrast(bg, WHITE) >= contrast(bg, BLACK);
  const strongest = dark ? WHITE : BLACK;
  const fg = readable(look.fg, bg, strongest, 7);
  const text = (share: number) => css(readable(mix(fg, bg, share), bg, fg));
  const accent = (color: Rgb) => css(readable(color, bg, strongest));
  const fallbackInk: Rgb = dark ? [255, 54, 163] : [0, 47, 167];
  const ink = readable(saturation(look.accent) > 0.2 ? look.accent : fallbackInk, bg, strongest, 3);
  const onInk = contrast(ink, WHITE) >= contrast(ink, BLACK) ? WHITE : BLACK;
  return tinted(dark ? 'dark' : 'light', fg.join(', '), css(bg, GLASS),
    [css(fg), text(0.15), text(0.35), css(fg), text(0.2)],
    dark ? [accent([74, 222, 128]), accent([248, 113, 113]), accent([251, 191, 36]), accent(look.accent)]
      : [accent([21, 128, 61]), accent([185, 28, 28]), accent([161, 98, 7]), accent(look.accent)],
    [css(ink), css(onInk)]);
}

interface ThemeContextType {
  theme: ThemeName;
  colors: ThemeColors;
  setTheme: (theme: ThemeName) => void;
  /** The theme as CSS variables, on the element ThemeRoot renders. */
  rootStyle: React.CSSProperties;
  /** The page theme: surfaces are glass over the page, rounded, in the page's font (mountPanel.tsx). */
  glass: boolean;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useUiState('theme');
  // The page theme follows the page's look, watched only while it is the theme.
  const isPage = theme === PAGE_THEME;
  const [look, setLook] = useState<PageLook>(NEUTRAL_LOOK);
  useEffect(() => isPage ? watchPageLook(document, setLook) : undefined, [isPage]);
  const pageColors = useMemo(() => pageTheme(look), [look]);
  // A stored name from a removed theme falls back to the default.
  const colors: ThemeColors = isPage ? pageColors : themes[theme as keyof typeof themes] ?? themes.gold;
  const [fontId] = useUiState('uiFont');
  const font = uiFont(fontId);
  useEffect(() => { void loadFont(font.id); void loadFont(SCRIPT_FONT_ID); }, [font.id]);

  // The theme as CSS variables, for the shared styles (mountPanel.tsx) that inline styles can't give: hover, focus, scrollbars.
  const variables = {
    '--bg': colors.panelBg,
    '--fg': colors.textPrimary,
    '--muted': colors.textMuted,
    '--soft': colors.expandedBg,
    '--line': colors.textMuted,
    '--line-soft': colors.cardBorderHover,
    '--echo': colors.panelBorder,
    '--ink': colors.hoverBg,
    '--on-ink': colors.hoverFg,
    '--ui-font': `'${fontFamily(font.id)}'`,
    '--ui-scale': font.scale,
    '--ui-min': `${font.min}px`,
    '--script-font': `'${fontFamily(SCRIPT_FONT_ID)}'`,
    // The page theme sets what is read in the page's own font (already loaded: no request).
    ...isPage ? { '--page-font': look.font } : {},
  } as React.CSSProperties;

  const rootStyle: React.CSSProperties = { ...variables, display: 'contents', colorScheme: colors.scheme };
  return (
    <ThemeContext.Provider value={{ theme, colors, setTheme, rootStyle, glass: isPage }}>
      <ThemeRoot>{children}</ThemeRoot>
    </ThemeContext.Provider>
  );
};

/** The element carrying the theme's variables; again wherever the panel renders outside it (its own window). */
export function ThemeRoot({ children }: { children: React.ReactNode }) {
  const [clear] = useUiState('panelClear');
  const { rootStyle, glass } = useTheme();
  return <div data-theme-root data-clear={clear || undefined} data-glass={(glass && !clear) || undefined} style={rootStyle}>{children}</div>;
}
