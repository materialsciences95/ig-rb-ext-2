// Which browser test covers which files, so a change runs only the suites it needs
// (scripts/test-browser.mjs: `npm run test:changed`). Each suite's `covers` lists path
// prefixes; a changed file that starts with one picks the suite. A suite is also picked
// when its own file changed, or when its text names a changed file (by path or file name:
// a fixture, a helper it imports). A shipped file no suite covers picks FALLBACK. The build
// a suite needs is read from its file ('dist', 'dist-test', 'dist-orion-test' or none).
// `--all` (`npm run test:browser`) runs every suite here, in this order;
// tests/suite-map.test.mjs fails when a browser test is missing from the list.

const CAPTURE = ['src/lib/capture/', 'src/lib/CaptureEngine.ts', 'src/context/Capture', 'src/components/CapturePanel.tsx'];
const GROUPS = ['src/lib/igGroups.ts', 'src/lib/sequenceGroups.ts', 'src/components/SequenceGroupCard.tsx'];
const GALLERY = ['src/lib/GalleryEngine.ts', 'src/context/Gallery', 'src/gallery-content.tsx'];
const SAVED = ['src/components/SavedMediaPanel.tsx', 'src/context/LibraryContext.tsx'];
const QUEUE = ['src/lib/linkQueue.ts', 'src/components/LinkQueue.tsx', 'src/reader/'];
const WINDOW = ['src/panel/', 'src/lib/panelWindow.ts', 'src/lib/goToTab.ts'];

// The extension's entry points and the guard: what every page the extension runs on goes through.
export const SHIPPED = ['src/', 'packages/browser-guard/src/', 'manifest.json', 'vite.config.ts'];
// Every suite depends on these: a change to one runs them all.
export const EVERYTHING = ['packages/browser-guard/testing/', 'vite.config.ts', 'package-lock.json'];
// Run for any change to a shipped file: it loads, and a page learns nothing (AGENTS.md).
export const ALWAYS = ['tests/browser-smoke.mjs', 'tests/browser-security.mjs'];
// Run besides ALWAYS for a shipped file no suite below covers, and for the shared files in HUBS
// that most of the extension goes through.
export const HUBS = ['src/App.tsx', 'src/content.tsx', 'src/background.ts', 'src/mountPanel.tsx', 'src/context/', 'src/components/MediaCard.tsx', 'src/lib/library/model.ts', 'packages/browser-guard/src/'];
export const FALLBACK = ['tests/browser-features.mjs', 'tests/browser-clicks.mjs', 'tests/browser-panel-clarity.mjs', 'tests/browser-window.mjs'];

export const browserTests = [
  { file: 'packages/browser-guard/test/dom.browser.mjs', covers: ['packages/browser-guard/src/', 'packages/browser-guard/testing/'] },
  { file: 'tests/browser-smoke.mjs', covers: ['src/content.tsx', 'src/background.ts', 'src/mountPanel.tsx', 'src/App.tsx', 'manifest.json', 'vite.config.ts'] },
  { file: 'tests/browser-features.mjs', covers: ['src/components/ThumbnailSaver.tsx', 'src/components/PinnedList.tsx', 'src/components/ReplaceList.tsx', 'src/components/MediaCard.tsx', 'src/lib/article.ts', 'src/lib/thumbnailLink.ts', 'src/lib/library/export.ts', 'src/lib/library/model.ts', ...SAVED] },
  { file: 'tests/browser-security.mjs', covers: ['packages/browser-guard/src/', 'src/content.tsx', 'src/mountPanel.tsx', 'src/background.ts', 'src/lib/agentPort.ts', 'src/context/CaptureAgent.tsx', 'src/context/GalleryAgent.tsx', 'manifest.json', 'vite.config.ts'] },
  { file: 'tests/browser-save-page.mjs', covers: ['src/lib/savePage.ts', 'src/components/PageActions.tsx', 'src/context/PageActionsContext.tsx', 'packages/browser-guard/src/inertCopy.ts'] },
  { file: 'tests/browser-clean-copy.mjs', covers: ['src/lib/cleanCopy.ts', 'src/lib/siteRules.ts', 'src/lib/savePage.ts', 'src/lib/article.ts'] },
  { file: 'tests/browser-clicks.mjs', covers: ['src/mountPanel.tsx', 'src/components/Layout.tsx', 'src/components/PanelShell.tsx', 'src/components/Flyout.tsx', 'src/components/Dropdown.tsx', 'src/components/TriggerButton.tsx', 'src/components/PanelRim.tsx', 'src/lib/pageTop.ts', 'packages/browser-guard/src/pageHost.ts'] },
  { file: 'tests/browser-window.mjs', covers: [...WINDOW, 'src/context/CaptureAgent.tsx', 'src/context/GalleryAgent.tsx', 'src/lib/agentPort.ts', 'packages/browser-guard/src/siteActivation.ts'] },
  { file: 'tests/browser-window-lan.mjs', covers: [...WINDOW, 'packages/browser-guard/src/localNetwork.ts', 'src/lib/localHost.ts', 'src/components/MediaCard.tsx'] },
  { file: 'tests/browser-window-layout.mjs', covers: [...WINDOW, 'src/components/Layout.tsx', 'src/components/PanelShell.tsx', ...SAVED] },
  { file: 'tests/browser-thumbnail-links.mjs', covers: ['src/lib/thumbnailLink.ts', 'src/components/ThumbnailSaver.tsx', 'src/lib/GalleryEngine.ts'] },
  { file: 'tests/browser-image-sizes.mjs', covers: ['src/lib/imageSizes.ts', 'src/lib/GalleryEngine.ts', 'src/components/SizesCard.tsx', 'src/components/ThumbnailSaver.tsx'] },
  { file: 'tests/browser-pairs.mjs', covers: ['src/lib/library/pairs.ts', 'src/lib/library/model.ts', 'src/components/SizesCard.tsx'] },
  { file: 'tests/browser-link-check.mjs', covers: ['src/components/ThumbnailSaver.tsx', 'src/lib/library/model.ts', 'src/components/MediaCard.tsx'] },
  { file: 'tests/browser-youtube.mjs', covers: ['src/lib/youtube.ts', 'src/lib/ytDlp.ts', 'src/lib/pageVideo.ts', 'src/components/YtDlpUpdate.tsx'] },
  { file: 'tests/browser-page-video.mjs', covers: ['src/lib/pageVideo.ts', 'src/lib/kvsPlayer.ts', 'src/components/MediaCard.tsx'] },
  { file: 'tests/browser-tiktok.mjs', covers: ['src/lib/tiktok.ts', 'src/components/ThumbnailSaver.tsx', 'packages/browser-guard/src/pageResponses.ts'] },
  { file: 'tests/browser-google-images.mjs', covers: ['src/lib/googleImages.ts', 'src/lib/GalleryEngine.ts'] },
  { file: 'tests/browser-chatgpt-images.mjs', covers: ['src/lib/chatgptImages.ts', 'src/lib/GalleryEngine.ts', 'src/lib/chat/markdown.ts', 'src/lib/library/export.ts', 'src/components/MediaCard.tsx'] },
  { file: 'tests/browser-this-page.mjs', covers: ['src/lib/currentPage.ts', 'src/components/FilterChips.tsx', 'src/lib/library/filter.ts', 'src/lib/uiState.ts'] },
  { file: 'tests/browser-activation.mjs', covers: ['packages/browser-guard/src/siteActivation.ts', 'src/background.ts', 'manifest.json'] },
  { file: 'tests/browser-instagram.mjs', covers: [...CAPTURE, ...GROUPS] },
  { file: 'tests/browser-instagram-api.mjs', covers: [...CAPTURE, 'src/lib/cdnLookup.ts', 'src/components/ReplaceList.tsx'] },
  { file: 'tests/browser-instagram-story.mjs', covers: CAPTURE },
  { file: 'tests/browser-instagram-reels.mjs', covers: CAPTURE },
  { file: 'tests/browser-instagram-feed.mjs', covers: [...CAPTURE, ...GROUPS] },
  { file: 'tests/browser-carousel-export.mjs', covers: ['src/lib/carouselExport.ts', 'src/lib/pdf.ts', 'src/lib/zip.ts', ...GROUPS] },
  { file: 'tests/browser-instagram-feed-details.mjs', covers: CAPTURE },
  { file: 'tests/browser-instagram-reels-tab.mjs', covers: CAPTURE },
  { file: 'tests/browser-instagram-post-page.mjs', covers: [...CAPTURE, ...GROUPS] },
  { file: 'tests/browser-instagram-profile-modal.mjs', covers: [...CAPTURE, ...GROUPS] },
  { file: 'tests/browser-instagram-auto.mjs', covers: CAPTURE },
  { file: 'tests/browser-scan-newest.mjs', covers: GALLERY },
  { file: 'tests/browser-archive.mjs', covers: ['src/lib/library/archive.ts', 'src/lib/library/store.ts', 'src/background.ts', ...SAVED] },
  { file: 'tests/browser-saved-focus.mjs', covers: ['src/lib/savedFocus.ts', ...SAVED] },
  { file: 'tests/browser-page-theme.mjs', covers: ['src/lib/pageLook.ts', 'src/context/ThemeContext.tsx', 'src/components/PanelRim.tsx', 'src/lib/fonts.ts'] },
  { file: 'tests/browser-saved-flyout.mjs', covers: ['src/components/Flyout.tsx', 'src/components/YtDlpUpdate.tsx', ...SAVED] },
  { file: 'tests/browser-panel-size.mjs', covers: ['src/lib/panelScale.ts', 'src/components/PanelShell.tsx', 'src/components/Dropdown.tsx', 'src/components/ThumbnailSaver.tsx', 'src/components/GalleryMediaPreview.tsx', 'src/lib/uiState.ts'] },
  { file: 'tests/browser-video-size.mjs', covers: ['src/components/FilterChips.tsx', 'src/lib/library/filter.ts'] },
  { file: 'tests/browser-guard-log.mjs', covers: ['packages/browser-guard/src/guardLog.ts', 'packages/browser-guard/src/localNetwork.ts', 'src/components/LogPanel.tsx', 'src/lib/logs.ts'] },
  { file: 'tests/browser-card-media.mjs', covers: ['src/components/MediaCard.tsx', 'src/components/GalleryMediaPreview.tsx', 'src/components/MediaPreviewPanel.tsx', 'src/lib/useNearViewport.ts', 'src/lib/lazyLoad.ts', 'vite.config.ts'] },
  { file: 'tests/browser-tab-index.mjs', covers: ['src/lib/library/tabIndex.ts', 'src/components/ThumbnailSaver.tsx'] },
  { file: 'tests/browser-site-tab.mjs', covers: ['src/lib/siteTab.ts', 'src/lib/pageVisible.ts'] },
  { file: 'tests/browser-page-top.mjs', covers: ['src/lib/pageTop.ts', 'src/components/TriggerButton.tsx', 'src/mountPanel.tsx', 'packages/browser-guard/src/pageHost.ts'] },
  { file: 'tests/browser-link-queue.mjs', covers: QUEUE },
  { file: 'tests/browser-queue-update.mjs', covers: [...QUEUE, 'src/lib/library/archive.ts', 'src/lib/library/store.ts'] },
  { file: 'tests/browser-queue-review.mjs', covers: QUEUE },
  { file: 'tests/browser-lightbox.mjs', covers: ['src/lib/library/model.ts', 'src/components/ThumbnailSaver.tsx'] },
  { file: 'tests/browser-panel-clarity.mjs', covers: ['src/components/Layout.tsx', 'src/components/FilterChips.tsx', 'src/components/Dropdown.tsx', 'src/components/Flyout.tsx', 'src/components/GalleryPanel.tsx', 'src/context/ThemeContext.tsx', ...SAVED] },
  { file: 'tests/browser-redl.mjs', covers: ['src/components/ReplaceList.tsx', 'src/lib/cdnLookup.ts', ...SAVED] },
  { file: 'tests/browser-mobile.mjs', covers: ['mobile/', 'scripts/capture.mjs', 'scripts/replay-sync.mjs', 'packages/browser-guard/src/inertCopy.ts'] },
  { file: 'tests/browser-chat.mjs', covers: ['src/lib/chat/'] },
  { file: 'tests/browser-page-fit.mjs', covers: ['src/lib/pageFit.ts'] },
  { file: 'tests/browser-x-archive.mjs', covers: ['src/lib/xArchive.ts', 'src/tw-interceptor.js'] },
  { file: 'tests/browser-undo.mjs', covers: ['src/components/Undo.tsx', 'src/lib/linkQueue.ts', 'src/lib/library/model.ts'] },
  { file: 'tests/browser-tw-store.mjs', covers: ['src/tw-interceptor.js'] },
  { file: 'tests/browser-video-poster.mjs', covers: ['src/lib/GalleryEngine.ts', 'src/tw-interceptor.js', 'src/components/MediaCard.tsx', ...CAPTURE] },
  { file: 'tests/browser-library-store.mjs', covers: ['src/lib/library/store.ts'] },
  { file: 'tests/browser-engine-cap.mjs', covers: ['src/lib/GalleryEngine.ts'] },
  { file: 'tests/browser-turn-off.mjs', covers: ['src/context/PageActionsContext.tsx', 'src/lib/savePage.ts', 'src/lib/xArchive.ts', 'src/lib/slides.ts', 'packages/browser-guard/src/siteActivation.ts'] },
  { file: 'tests/browser-transcript.mjs', covers: ['src/lib/transcript.ts', 'src/lib/article.ts'] },
  { file: 'tests/browser-orion.mjs', covers: ['scripts/orion.mjs', 'src/panel/', 'src/background.ts', 'manifest.json'] },
];
