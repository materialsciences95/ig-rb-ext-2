import { App } from './App';
import { CapturePanel } from './components/CapturePanel';
import { CaptureProvider } from './context/CaptureContext';
import { useCaptureAgent } from './context/CaptureAgent';
import type { CaptureAgent } from './context/CaptureAgent';
import { PageActionsProvider, usePageActionsAgent } from './context/PageActionsContext';
import { useAgentServer } from './lib/agentPort';
import { mountPanel } from './mountPanel';

/** The page agents, also served to the panel in the extension's window (lib/agentPort.ts). */
function ServeAgents({ capture }: { capture: CaptureAgent }) {
  useAgentServer({ capture, pageActions: usePageActionsAgent() });
  return null;
}

/** The panel in the page, given the page agents directly. */
function CaptureInPage() {
  const agent = useCaptureAgent();
  return <PageActionsProvider>
    <ServeAgents capture={agent} />
    <CaptureProvider agent={agent}><App Panel={CapturePanel} /></CaptureProvider>
  </PageActionsProvider>;
}

mountPanel('ig-capture-root', () => <CaptureInPage />);
