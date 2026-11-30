import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { copyFileSync, mkdirSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { FONTS } from './src/lib/fonts';

// A test build (`npm run build:test`) goes to its own folder, with the panel's root
// left open so the browser tests can select inside it. The real build, in dist/,
// keeps the panel closed to the pages it sits in (see mountPanel.tsx).
const testBuild = process.env.PANEL_TEST === '1';
const outDir = testBuild ? 'dist-test' : 'dist';

// Plugin to copy extension files to the build folder (only on first build pass)
const copyExtensionFiles = () => ({
  name: 'copy-extension-files',
  writeBundle() {
    // Copy manifest.json
    copyFileSync('manifest.json', `${outDir}/manifest.json`);

    // Copy standalone scripts
    if (existsSync('src/tw-interceptor.js')) {
      copyFileSync('src/tw-interceptor.js', `${outDir}/tw-interceptor.js`);
    }

    // The page a clean copy opens in (html → Open clean copy), and the panel's own window
    for (const file of ['reader.html', 'reader.js']) copyFileSync(`src/reader/${file}`, `${outDir}/${file}`);
    copyFileSync('src/panel/panel.html', `${outDir}/panel.html`);

    // The panel's fonts, read by the background worker (src/lib/fonts.ts)
    mkdirSync(`${outDir}/fonts`, { recursive: true });
    for (const font of Object.values(FONTS)) {
      copyFileSync(`node_modules/@fontsource/${font.package}/files/${font.file}`, `${outDir}/fonts/${font.file}`);
    }

    // Copy icons if they exist
    if (existsSync('icons')) {
      if (!existsSync(`${outDir}/icons`)) {
        mkdirSync(`${outDir}/icons`, { recursive: true });
      }
      readdirSync('icons').forEach(file => {
        copyFileSync(`icons/${file}`, `${outDir}/icons/${file}`);
      });
    }
  }
});

// Generate a short build ID from timestamp (base36 for compactness)
const generateBuildId = () => {
  const now = Date.now();
  // Use last 8 digits of timestamp in base36 = ~5 chars
  return (now % 100000000).toString(36).toUpperCase();
};

// Read or generate persistent build ID
const BUILD_ID_FILE = '.build-id';
let BUILD_ID: string;

if (existsSync(BUILD_ID_FILE)) {
  BUILD_ID = readFileSync(BUILD_ID_FILE, 'utf-8').trim();
} else {
  BUILD_ID = generateBuildId();
  writeFileSync(BUILD_ID_FILE, BUILD_ID);
}

console.log(`\n  Build ID: ${BUILD_ID}\n`);

// Build each content script separately so each is self-contained (no shared chunks).
// Chrome content scripts don't reliably support ES module imports.
const target = process.env.BUILD_TARGET;

const getInput = () => {
  if (target === 'background') return { background: resolve(__dirname, 'src/background.ts') };
  if (target === 'panel') return { panel: resolve(__dirname, 'src/panel/panel.tsx') };
  if (target === 'gallery') {
    return { 'gallery-content': resolve(__dirname, 'src/gallery-content.tsx') };
  }
  return { content: resolve(__dirname, 'src/content.tsx') };
};

export default defineConfig({
  plugins: [react(), copyExtensionFiles()],
  // Preact in place of React: the same components, a fraction of the code in every page the
  // extension is on (each content script carries its own copy).
  resolve: {
    alias: [
      { find: /^react$/, replacement: 'preact/compat' },
      { find: /^react-dom$/, replacement: 'preact/compat' },
      { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
      { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react\/jsx-dev-runtime$/, replacement: 'preact/jsx-dev-runtime' },
    ],
  },
  build: {
    outDir,
    emptyOutDir: !target, // Only clear the folder on first build
    rollupOptions: {
      input: getInput(),
      output: {
        // Wrapped, so a script injected into a tab that already runs it (after an
        // extension reload) does not fail on its top-level names being declared twice.
        format: 'iife',
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name].[ext]',
      },
    },
    // Inline everything into single file for content script
    cssCodeSplit: false,
    assetsInlineLimit: 100000,
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    '__BUILD_ID__': JSON.stringify(BUILD_ID),
    '__OPEN_PANEL__': JSON.stringify(testBuild),
  },
});
