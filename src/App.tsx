import React from 'react';
import { TriggerButton } from './components/TriggerButton';
import { ThumbnailSaver } from './components/ThumbnailSaver';
import { PageActionDial, PageActionHint, PageActionStatus } from './components/PageActions';
import { LinkQueue, useQueueLinkDetails } from './components/LinkQueue';
import { useTheme } from './context/ThemeContext';
import { useUiState } from './lib/uiState';
import { usePageVisible } from './lib/pageVisible';

/**
 * What a page of a site turned on shows: the on-page button (with the page actions, their status
 * and the queue beside it) and, opened, the site's panel: Instagram's (content.tsx) or the gallery's
 * (gallery-content.tsx). `title`: the button's name.
 */
export const App: React.FC<{ Panel: React.FC<{ onClose: () => void }>; title?: string }> = ({ Panel, title }) => {
  const [isOpen, setIsOpen] = useUiState('panelOpen');
  const [home] = useUiState('panelHome');
  const { colors } = useTheme();
  // In the extension's window, the page keeps its button: it brings the window forward.
  const inPage = home === 'page';
  // Drawn in the tab shown only: a background tab takes its panel down (and the saved items with it,
  // LibraryContext.tsx) and draws it again when shown, so tabs don't each hold a panel.
  const visible = usePageVisible();
  useQueueLinkDetails();
  const open = () => inPage ? setIsOpen(true) : void chrome.runtime.sendMessage({ channel: 'panel-window', open: true }).catch(() => {});

  return (
    <>
      {(!isOpen || !inPage) && (
        <TriggerButton
          onClick={open}
          title={title}
          hint={<PageActionHint />}
          aside={<>
            <PageActionStatus className="box" style={{ maxWidth: 280, marginBottom: 10, padding: '6px 10px', background: colors.panelBg }} />
            <LinkQueue />
          </>}
        >
          <PageActionDial />
        </TriggerButton>
      )}
      {isOpen && inPage && visible && <Panel onClose={() => setIsOpen(false)} />}
      <ThumbnailSaver />
    </>
  );
};
