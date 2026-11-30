/// <reference types="vite/client" />

// Build-time constants injected by Vite
declare const __BUILD_ID__: string;
/** True only in a test build (`npm run build:test`): the panel's root is left open to the page. */
declare const __OPEN_PANEL__: boolean;
