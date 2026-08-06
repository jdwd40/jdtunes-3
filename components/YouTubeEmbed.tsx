'use client';

import { useEffect, useRef } from 'react';
import { AUDIO_PLAY_EVENT, YT_PLAY_EVENT } from '@/lib/player-queue';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement,
        opts: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: { onStateChange?: (e: { data: number }) => void };
        },
      ) => { pauseVideo: () => void; destroy: () => void };
      PlayerState?: { PLAYING: number };
      onYouTubeIframeAPIReady?: () => void;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

/**
 * YouTube embed coordinated with the audio player:
 * - Starting the video dispatches `freqdom:yt-play` (audio pauses).
 * - `freqdom:audio-play` pauses the video.
 */
export function YouTubeEmbed({ videoId }: { videoId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<{ pauseVideo: () => void; destroy: () => void } | null>(null);

  useEffect(() => {
    let cancelled = false;

    const createPlayer = () => {
      if (cancelled || !containerRef.current || !window.YT?.Player) return;
      playerRef.current = new window.YT.Player(containerRef.current, {
        videoId,
        playerVars: { rel: '0', modestbranding: '1' },
        events: {
          onStateChange: (e) => {
            if (e.data === 1) {
              window.dispatchEvent(new CustomEvent(YT_PLAY_EVENT));
            }
          },
        },
      });
    };

    if (window.YT?.Player) {
      createPlayer();
    } else {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        createPlayer();
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }
    }

    const onAudioPlay = () => playerRef.current?.pauseVideo();
    window.addEventListener(AUDIO_PLAY_EVENT, onAudioPlay);
    return () => {
      cancelled = true;
      window.removeEventListener(AUDIO_PLAY_EVENT, onAudioPlay);
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [videoId]);

  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg border border-[var(--border)] bg-black">
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
