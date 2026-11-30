import { useEffect, useState } from 'react';
import { pageKey } from './youtube';

type NavigationTarget = Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;

/**
 * The page this tab shows (as `pageKey` has it), kept current as a site moves to
 * another address without loading (history.pushState, back and forward).
 */
export function useCurrentPage(): string {
  const [page, setPage] = useState(() => pageKey(location.href));
  useEffect(() => {
    const update = () => setPage(pageKey(location.href));
    const navigation = (window as unknown as { navigation?: NavigationTarget }).navigation;
    navigation?.addEventListener('currententrychange', update);
    window.addEventListener('popstate', update);
    return () => {
      navigation?.removeEventListener('currententrychange', update);
      window.removeEventListener('popstate', update);
    };
  }, []);
  return page;
}

/**
 * A list, oldest first, with the items of the page shown moved to its end, as the newest:
 * where the lists stay pinned (the bottom, or the top when newest come first).
 */
export const thisPageLast = <T,>(items: T[], onThisPage: (item: T) => boolean): T[] => {
  const here = items.filter(onThisPage);
  return here.length ? [...items.filter(item => !onThisPage(item)), ...here] : items;
};
