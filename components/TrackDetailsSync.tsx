'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { usePlayer } from './player/PlayerProvider';

/**
 * Keeps the Song Details page (/track/[id]) aligned with the persistent
 * player. When playback advances (autoplay on `ended`, or manual Next /
 * Previous) away from the track this page is showing, the details follow the
 * player to the newly playing track. Playback itself is never touched — the
 * player lives in the root layout and survives the client-side navigation.
 *
 * The page only follows the player once its own track has actually been the
 * playing one: opening another track's details while something else plays
 * must not yank the user back to the playing track.
 */
export function TrackDetailsSync({ trackId }: { trackId: string }) {
  const { current } = usePlayer();
  const router = useRouter();
  const currentId = current?.id ?? null;
  // Becomes true once this page's track is (or was) the playing track.
  const followingRef = useRef(false);
  // The track id this mounted page is anchored to; re-anchors when the user
  // navigates client-side to a different track's details.
  const pageTrackRef = useRef(trackId);

  useEffect(() => {
    if (pageTrackRef.current !== trackId) {
      // User navigated to a different track's page — re-anchor without
      // treating it as playback advancing.
      pageTrackRef.current = trackId;
      followingRef.current = currentId === trackId;
      return;
    }
    if (currentId === trackId) {
      followingRef.current = true;
      return;
    }
    if (followingRef.current && currentId) {
      // Playback moved on from the track this page shows. Replace (not push)
      // so autoplay chains can't build history loops.
      followingRef.current = false;
      router.replace(`/track/${currentId}`);
    }
  }, [trackId, currentId, router]);

  return null;
}
