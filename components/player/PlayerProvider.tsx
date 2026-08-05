'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { QueueTrack } from '@/lib/catalogue';

export type RepeatMode = 'off' | 'all' | 'one';

interface PersistedState {
  queue: QueueTrack[];
  index: number;
  position: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

interface HistoryEntry {
  track: QueueTrack;
  at: number;
}

interface PlayerContextValue {
  queue: QueueTrack[];
  index: number;
  current: QueueTrack | null;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  position: number;
  duration: number;
  playTrack: (track: QueueTrack) => void;
  playAll: (tracks: QueueTrack[], startIndex?: number) => void;
  addToQueue: (track: QueueTrack) => void;
  playNextInQueue: (track: QueueTrack) => void;
  removeFromQueue: (i: number) => void;
  moveInQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  jumpTo: (i: number) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const STORAGE_KEY = 'jdtunes:player';
const HISTORY_KEY = 'jdtunes:history';

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}

function loadPersisted(): PersistedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedState;
    if (!Array.isArray(parsed.queue)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getHistory(): HistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]') as HistoryEntry[];
  } catch {
    return [];
  }
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<QueueTrack[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolumeState] = useState(0.9);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const lastCountedRef = useRef<string | null>(null);
  const restoredRef = useRef(false);

  const current = index >= 0 && index < queue.length ? queue[index] : null;

  // Hydrate from localStorage on mount.
  useEffect(() => {
    const p = loadPersisted();
    if (p) {
      setQueue(p.queue);
      setIndex(p.queue.length > 0 ? Math.min(Math.max(p.index, 0), p.queue.length - 1) : -1);
      setVolumeState(typeof p.volume === 'number' ? p.volume : 0.9);
      setShuffle(!!p.shuffle);
      setRepeat(p.repeat === 'all' || p.repeat === 'one' ? p.repeat : 'off');
      if (p.position > 0) restoredRef.current = true;
      setPosition(p.position || 0);
    }
    setHydrated(true);
  }, []);

  // Persist state.
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ queue, index, position, volume, shuffle, repeat } satisfies PersistedState),
      );
    } catch {
      // storage full/blocked — non-fatal
    }
  }, [queue, index, position, volume, shuffle, repeat, hydrated]);

  // Load track into audio element when it changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    const src = current.streamUrl;
    if (!audio.src.endsWith(src)) {
      const restorePos = restoredRef.current ? position : 0;
      restoredRef.current = false;
      audio.src = src;
      audio.load();
      if (restorePos > 0) {
        audio.addEventListener('loadedmetadata', function onMeta() {
          audio.removeEventListener('loadedmetadata', onMeta);
          if (restorePos < (audio.duration || Infinity) - 1) audio.currentTime = restorePos;
        });
      }
    }
  }, [current, position]);

  // Volume.
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  // YouTube coordination: YT start pauses audio.
  useEffect(() => {
    const onYt = () => {
      audioRef.current?.pause();
    };
    window.addEventListener('jdtunes:yt-play', onYt);
    return () => window.removeEventListener('jdtunes:yt-play', onYt);
  }, []);

  const addToHistory = useCallback((track: QueueTrack) => {
    try {
      const history = getHistory().filter((h) => h.track.id !== track.id);
      history.unshift({ track, at: Date.now() });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
    } catch {
      // non-fatal
    }
  }, []);

  const handlePlayEvent = useCallback(() => {
    setPlaying(true);
    if (!current) return;
    // Audio starting pauses any active YouTube embed.
    window.dispatchEvent(new CustomEvent('jdtunes:audio-play', { detail: { trackId: current.id } }));
    addToHistory(current);
    if (lastCountedRef.current !== current.id) {
      lastCountedRef.current = current.id;
      fetch(`/api/tracks/${current.id}/play`, { method: 'POST' }).catch(() => {});
    }
  }, [current, addToHistory]);

  const next = useCallback(() => {
    if (queue.length === 0) return;
    if (shuffle && queue.length > 1) {
      let r = index;
      while (r === index) r = Math.floor(Math.random() * queue.length);
      setIndex(r);
      setPosition(0);
      return;
    }
    if (index < queue.length - 1) {
      setIndex(index + 1);
      setPosition(0);
    } else if (repeat === 'all') {
      setIndex(0);
      setPosition(0);
    } else {
      setPlaying(false);
    }
  }, [queue.length, shuffle, index, repeat]);

  const prev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    if (index > 0) {
      setIndex(index - 1);
      setPosition(0);
    }
  }, [index]);

  const handleEnded = useCallback(() => {
    if (repeat === 'one') {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      }
      return;
    }
    next();
  }, [repeat, next]);

  // Auto-advance: when index changes due to next(), keep playing.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current || !playing) return;
    if (audio.paused) {
      audio.play().catch(() => setPlaying(false));
    }
  }, [index, current, playing]);

  const playTrack = useCallback(
    (track: QueueTrack) => {
      const existing = queue.findIndex((t) => t.id === track.id);
      if (existing >= 0) {
        setIndex(existing);
      } else {
        setQueue((q) => {
          const insertAt = index >= 0 ? index + 1 : q.length;
          const nq = [...q.slice(0, insertAt), track, ...q.slice(insertAt)];
          setIndex(insertAt);
          return nq;
        });
      }
      setPosition(0);
      setPlaying(true);
      const audio = audioRef.current;
      if (audio) {
        // src is set by the effect; defer play slightly if src must change.
        setTimeout(() => audio.play().catch(() => setPlaying(false)), 0);
      }
    },
    [queue, index],
  );

  const playAll = useCallback((tracks: QueueTrack[], startIndex = 0) => {
    if (tracks.length === 0) return;
    setQueue(tracks);
    setIndex(startIndex);
    setPosition(0);
    setPlaying(true);
    setTimeout(() => audioRef.current?.play().catch(() => setPlaying(false)), 0);
  }, []);

  const addToQueue = useCallback((track: QueueTrack) => {
    setQueue((q) => {
      if (q.some((t) => t.id === track.id)) return q;
      const nq = [...q, track];
      if (nq.length === 1) setIndex(0);
      return nq;
    });
  }, []);

  const playNextInQueue = useCallback(
    (track: QueueTrack) => {
      setQueue((q) => {
        const filtered = q.filter((t) => t.id !== track.id);
        const insertAt = index >= 0 ? index + 1 : 0;
        return [...filtered.slice(0, insertAt), track, ...filtered.slice(insertAt)];
      });
    },
    [index],
  );

  const removeFromQueue = useCallback(
    (i: number) => {
      setQueue((q) => q.filter((_, j) => j !== i));
      if (i < index) setIndex(index - 1);
      else if (i === index) {
        setPosition(0);
        if (index >= queue.length - 1) {
          setIndex(queue.length - 2);
          if (queue.length - 2 < 0) setPlaying(false);
        }
      }
    },
    [index, queue.length],
  );

  const moveInQueue = useCallback(
    (from: number, to: number) => {
      if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return;
      setQueue((q) => {
        const nq = [...q];
        const [item] = nq.splice(from, 1);
        nq.splice(to, 0, item);
        return nq;
      });
      if (index === from) setIndex(to);
      else if (from < index && to >= index) setIndex(index - 1);
      else if (from > index && to <= index) setIndex(index + 1);
    },
    [queue.length, index],
  );

  const clearQueue = useCallback(() => {
    setQueue([]);
    setIndex(-1);
    setPlaying(false);
    setPosition(0);
    audioRef.current?.pause();
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !current) return;
    if (audio.paused) {
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else {
      audio.pause();
      setPlaying(false);
    }
  }, [current]);

  const seek = useCallback((sec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = sec;
    setPosition(sec);
  }, []);

  const setVolume = useCallback((v: number) => {
    setVolumeState(Math.min(1, Math.max(0, v)));
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(() => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')), []);
  const jumpTo = useCallback((i: number) => {
    setIndex(i);
    setPosition(0);
    setPlaying(true);
    setTimeout(() => audioRef.current?.play().catch(() => setPlaying(false)), 0);
  }, []);

  const value: PlayerContextValue = {
    queue,
    index,
    current,
    playing,
    shuffle,
    repeat,
    volume,
    position,
    duration,
    playTrack,
    playAll,
    addToQueue,
    playNextInQueue,
    removeFromQueue,
    moveInQueue,
    clearQueue,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    jumpTo,
  };

  return (
    <PlayerContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        preload="metadata"
        onPlay={handlePlayEvent}
        onPause={() => setPlaying(false)}
        onEnded={handleEnded}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onError={() => {
          // Recover from unavailable tracks by advancing.
          if (queue.length > 1) next();
          else setPlaying(false);
        }}
      />
    </PlayerContext.Provider>
  );
}
