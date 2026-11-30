import { useEffect, useState } from 'react';
import { useLibrary, useLibraryActions } from '../context/LibraryContext';
import { useTheme } from '../context/ThemeContext';
import { cdnVideoHint, isInstagramCdn, isInstagramPost, mediaKeyOf, postUrlFromCdn } from '../lib/cdnLookup';
import type { LibraryItem } from '../lib/library/model';
import { useUiState } from '../lib/uiState';

/** Whether a card offers "find source": an Instagram CDN file whose post isn't known. */
export const needsSource = (item: LibraryItem) => isInstagramCdn(item.mediaUrl) && !isInstagramPost(item.postUrl);

/**
 * The post a saved item takes as its own: one with no page (a bare URL from a file) or only
 * an Instagram feed or profile. A page of another site it was found on stays.
 */
const takesPost = (item: LibraryItem) => item.postUrl === item.mediaUrl || /^https:\/\/(www\.)?instagram\.com\//i.test(item.postUrl);

/** The page a detected copy of the same media was found for (`mediaKeyOf`), when it is a post or a story. */
const detectedPost = (detected: LibraryItem[], key: string) =>
  detected.find(found => isInstagramPost(found.postUrl) && mediaKeyOf(found.mediaUrl) === key)?.postUrl;

/**
 * "find source" next to Source post, on every Instagram CDN file whose post isn't known: the
 * post it belongs to, by what can tell. First a detected copy of the same media found for a post
 * (the same video asset or picture file, `mediaKeyOf`); then a photo's own address, which names
 * its post (`postUrlFromCdn`); else a search: the media's key goes on the shared `sourceSearch`
 * list, and an Instagram tab with the panel open reads Instagram's own answers for it as the user
 * scrolls the account (CaptureAgent), and its pages' copies are watched for (SourceWatch).
 * Found, it is a Source post link, and a saved item keeps it (`takesPost`).
 */
export function FindSource({ item, savedId }: { item: LibraryItem; savedId?: string }) {
  const { colors } = useTheme();
  const { dispatch } = useLibraryActions();
  const [found, setFound] = useState<string>();
  const [searching, setSearching] = useUiState('sourceSearch');
  const key = mediaKeyOf(item.mediaUrl);
  const isSearching = !!key && searching.includes(key);
  const photoPost = postUrlFromCdn(item.mediaUrl);

  const keep = (postUrl: string) => {
    setFound(postUrl);
    if (savedId && takesPost(item)) void dispatch({ type: 'refresh', id: savedId, fields: { postUrl } });
  };
  const stopSearching = () => setSearching(previous => previous.filter(other => other !== key));
  // SourceWatch, mounted by the search, takes a copy detected already, else the photo's own post.
  const find = () => key && (isSearching ? stopSearching() : setSearching(previous => [...previous.filter(other => other !== key), key]));

  if (found) return <a href={found} target="_blank" rel="noopener noreferrer" title={found} style={{ color: colors.infoColor, marginLeft: 6 }}>Source post ↗</a>;
  const where = item.username ? `@${item.username}'s` : 'the account\'s';
  const hint = !key ? 'This address is no Instagram file'
    : isSearching ? `Searching (click to stop): open ${where} posts, Reels or stories on Instagram with the panel open, and scroll; once Instagram lists this file, its post is the card's.${cdnVideoHint(item.mediaUrl) ? `\n${cdnVideoHint(item.mediaUrl)}` : ''}`
    : photoPost ? 'Find the post this photo is from (its address names it)'
    : `Find the post this ${item.isVideo ? 'video' : 'picture'} is from: its address names none, so it is searched for in what Instagram lists as you browse.${cdnVideoHint(item.mediaUrl) ? `\n${cdnVideoHint(item.mediaUrl)}` : ''}`;
  return <>
    <button className="control" style={{ marginLeft: 8 }} disabled={!key} onClick={find} title={hint} aria-label="Find source post">
      {isSearching ? 'searching…' : 'find source'}
    </button>
    {isSearching && <SourceWatch mediaKey={key!} photoPost={photoPost} onFound={postUrl => { stopSearching(); keep(postUrl); }} />}
  </>;
}

/**
 * While a file is searched for: its post, once a copy of it is detected for one. A copy is
 * the surer (a carousel's slide's address may name the slide, not its post), so a photo's own
 * post (`photoPost`) is taken only when none is detected.
 */
function SourceWatch({ mediaKey, photoPost, onFound }: { mediaKey: string; photoPost?: string; onFound: (postUrl: string) => void }) {
  const { state } = useLibrary();
  const post = detectedPost(state.detected, mediaKey) ?? photoPost;
  useEffect(() => {
    if (post) onFound(post);
  }, [post]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
