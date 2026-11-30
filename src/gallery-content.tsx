import { App } from './App';
import { GalleryPanel } from './components/GalleryPanel';
import { GalleryProvider } from './context/GalleryContext';
import { useGalleryAgent } from './context/GalleryAgent';
import type { GalleryAgent } from './context/GalleryAgent';
import { PageActionsProvider, usePageActionsAgent } from './context/PageActionsContext';
import { useAgentServer } from './lib/agentPort';
import { mountPanel } from './mountPanel';

/** The page agents, also served to the panel in the extension's window (lib/agentPort.ts). */
function ServeAgents({ gallery }: { gallery: GalleryAgent }) {
  useAgentServer({ gallery, pageActions: usePageActionsAgent() });
  return null;
}

/** The panel in the page, given the page agents directly. */
function GalleryInPage() {
  const agent = useGalleryAgent();
  return <PageActionsProvider>
    <ServeAgents gallery={agent} />
    <GalleryProvider agent={agent}><App Panel={GalleryPanel} title="Open Gallery Collector" /></GalleryProvider>
  </PageActionsProvider>;
}

mountPanel('gallery-collector-root', () => <GalleryInPage />);
