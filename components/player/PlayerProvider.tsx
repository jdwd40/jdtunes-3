'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { QueueTrack } from '@/lib/catalogue';
import {
  AUDIO_PLAY_EVENT,
  DEFAULT_VOLUME,
  HISTORY_KEY,
  LEGACY_HISTORY_KEY,
  MAX_HISTORY,
  STORAGE_KEY,
  YT_PLAY_EVENT,
  nextIndex as computeNextIndex,
  prevIndex as computePrevIndex,
  queueFromList,
  queueWithMove,
  queueWithTrack,
  queueWithoutIndex,
  readPersisted,
  serialisePersisted,
  type RepeatMode,
} from '@/lib/player-queue';

export type { RepeatMode };

interface HistoryEntry {
  track: QueueTrack;
  at: number;
}

interface QueueState {
  queue: QueueTrack[];
  index: number;
}

interface PlayerContextValue {
  queue: QueueTrack[];
  index: number;
  current: QueueTrack | null;
  playing: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  /** Play a lone track with no list context (inserted after the current track). */
  playTrack: (track: QueueTrack) => void;
  /** Replace the queue with `tracks` and start at `startIndex`, continuing in order. */
  playFromList: (tracks: QueueTrack[], startIndex?: number) => void;
  /** Replace the queue with a whole collection (album/playlist) and play it. */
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

interface ProgressContextValue {
  position: number;
  duration: number;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);
// Progress ticks several times a second, so it lives in its own context: track
// lists subscribe to PlayerContext only and don't re-render while time advances.
const ProgressContext = createContext<ProgressContextValue>({ position: 0, duration: 0 });

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}

export function usePlayerProgress(): ProgressContextValue {
  return useContext(ProgressContext);
}

export function getHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY) ?? localStorage.getItem(LEGACY_HISTORY_KEY);
    const parsed = JSON.parse(raw || '[]') as HistoryEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [{ queue, index }, setQueueState] = useState<QueueState>({ queue: [], index: -1 });
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [volume, setVolumeState] = useState(DEFAULT_VOLUME);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hydrated, setHydrated] = useState(false);

  const current = index >= 0 && index < queue.length ? queue[index] : null;

  // Mirrors of state for stable callbacks / effects that must not re-run on every tick.
  const stateRef = useRef<QueueState>({ queue, index });
  const positionRef = useRef(position);
  const shuffleRef = useRef(shuffle);
  const repeatRef = useRef(repeat);
  const volumeRef = useRef(volume);
  const hydratedRef = useRef(false);
  stateRef.current = { queue, index };
  positionRef.current = position;
  shuffleRef.current = shuffle;
  repeatRef.current = repeat;
  volumeRef.current = volume;
  hydratedRef.current = hydrated;

  const loadedSrcRef = useRef<string | null>(null);
  const restoredRef = useRef(false);
  const lastCountedRef = useRef<string | null>(null);
  const errorCountRef = useRef(0);
  // Src whose `ended` event has already been handled; reset on the next play.
  const endedSrcRef = useRef<string | null>(null);

  // Hydrate from localStorage on mount (migrating legacy keys if needed).
  useEffect(() => {
    const p = readPersisted(localStorage);
    if (p) {
      setQueueState({ queue: p.queue, index: p.index });
      setVolumeState(p.volume);
      setShuffle(p.shuffle);
      setRepeat(p.repeat);
      if (p.position > 0) restoredRef.current = true;
      setPosition(p.position);
    }
    setHydrated(true);
  }, []);

  const persist = useCallback(() => {
    if (!hydratedRef.current) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        serialisePersisted({
          queue: stateRef.current.queue,
          index: stateRef.current.index,
          position: positionRef.current,
          volume: volumeRef.current,
          shuffle: shuffleRef.current,
          repeat: repeatRef.current,
        }),
      );
    } catch {
      // storage full/blocked — non-fatal
    }
  }, []);

  // Persist on meaningful changes; position is flushed periodically instead of
  // on every timeupdate so scrubbing/playback doesn't hammer localStorage.
  useEffect(() => {
    persist();
  }, [queue, index, volume, shuffle, repeat, playing, hydrated, persist]);

  useEffect(() => {
    if (!hydrated) return;
    const id = setInterval(persist, 5000);
    const onHide = () => persist();
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(id);
      window.removeEventListener('pagehide', onHide);
      persist();
    };
  }, [hydrated, persist]);

  // Load the current track into the audio element when it changes.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!current) {
      loadedSrcRef.current = null;
      return;
    }
    if (loadedSrcRef.current === current.streamUrl) return;
    loadedSrcRef.current = current.streamUrl;
    const restorePos = restoredRef.current ? positionRef.current : 0;
    restoredRef.current = false;
    setDuration(current.durationSeconds || 0);
    audio.src = current.streamUrl;
    audio.load();
    if (restorePos > 0) {
      audio.addEventListener('loadedmetadata', function onMeta() {
        audio.removeEventListener('loadedmetadata', onMeta);
        if (restorePos < (audio.duration || Infinity) - 1) audio.currentTime = restorePos;
      });
    }
  }, [current]);

  // Keep the element playing when the selection changes while `playing` is true.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current || !playing) return;
    if (audio.paused) {
      audio.play().catch(() => setPlaying(false));
    }
  }, [current, index, playing]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  // YouTube coordination: a YT embed starting pauses our audio.
  useEffect(() => {
    const onYt = () => audioRef.current?.pause();
    window.addEventListener(YT_PLAY_EVENT, onYt);
    return () => window.removeEventListener(YT_PLAY_EVENT, onYt);
  }, []);

  const addToHistory = useCallback((track: QueueTrack) => {
    try {
      const history = getHistory().filter((h) => h.track?.id !== track.id);
      history.unshift({ track, at: Date.now() });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
    } catch {
      // non-fatal
    }
  }, []);

  const handlePlayEvent = useCallback(() => {
    setPlaying(true);
    errorCountRef.current = 0;
    // A new playback cycle: allow the next `ended` for this src through again.
    endedSrcRef.current = null;
    if (!current) return;
    // Audio starting pauses any active YouTube embed.
    window.dispatchEvent(new CustomEvent(AUDIO_PLAY_EVENT, { detail: { trackId: current.id } }));
    addToHistory(current);
    if (lastCountedRef.current !== current.id) {
      lastCountedRef.current = current.id;
      fetch(`/api/tracks/${current.id}/play`, { method: 'POST' }).catch(() => {});
    }
  }, [current, addToHistory]);

  const next = useCallback(() => {
    const { queue: q, index: i } = stateRef.current;
    const ni = computeNextIndex({
      index: i,
      length: q.length,
      shuffle: shuffleRef.current,
      repeat: repeatRef.current,
    });
    if (ni === null) {
      setPlaying(false);
      return;
    }
    setQueueState({ queue: q, index: ni });
    setPosition(0);
  }, []);

  const prev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setPosition(0);
      return;
    }
    const { queue: q, index: i } = stateRef.current;
    const pi = computePrevIndex(i, q.length);
    if (pi === null) {
      if (audio) audio.currentTime = 0;
      setPosition(0);
      return;
    }
    setQueueState({ queue: q, index: pi });
    setPosition(0);
  }, []);

  const handleEnded = useCallback(() => {
    // Some browsers/WebViews dispatch `ended` more than once for a single track
    // end; act only on the first one so a duplicate can't skip a track.
    const src = loadedSrcRef.current;
    if (src && endedSrcRef.current === src) return;
    endedSrcRef.current = src;
    if (repeatRef.current === 'one') {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      }
      return;
    }
    next();
  }, [next]);

  /** Apply a new queue selection and start playback. */
  const applyAndPlay = useCallback((nextState: QueueState) => {
    const prevTrack = stateRef.current.queue[stateRef.current.index] ?? null;
    const nextTrack = nextState.queue[nextState.index] ?? null;
    restoredRef.current = false;
    errorCountRef.current = 0;
    setQueueState(nextState);
    setPosition(0);
    setPlaying(true);
    // Re-selecting the track already loaded won't retrigger the load effect.
    const audio = audioRef.current;
    if (audio && nextTrack && prevTrack && prevTrack.id === nextTrack.id) {
      audio.currentTime = 0;
      audio.play().catch(() => setPlaying(false));
    }
  }, []);

  const playFromList = useCallback(
    (tracks: QueueTrack[], startIndex = 0) => {
      const nextState = queueFromList(tracks, startIndex);
      if (!nextState) return;
      applyAndPlay(nextState);
    },
    [applyAndPlay],
  );

  const playAll = useCallback(
    (tracks: QueueTrack[], startIndex = 0) => playFromList(tracks, startIndex),
    [playFromList],
  );

  const playTrack = useCallback(
    (track: QueueTrack) => {
      const { queue: q, index: i } = stateRef.current;
      applyAndPlay(queueWithTrack(q, i, track));
    },
    [applyAndPlay],
  );

  const jumpTo = useCallback(
    (i: number) => {
      const { queue: q } = stateRef.current;
      if (i < 0 || i >= q.length) return;
      applyAndPlay({ queue: q, index: i });
    },
    [applyAndPlay],
  );

  const addToQueue = useCallback((track: QueueTrack) => {
    setQueueState(({ queue: q, index: i }) => {
      if (q.some((t) => t.id === track.id)) return { queue: q, index: i };
      return { queue: [...q, track], index: q.length === 0 ? 0 : i };
    });
  }, []);

  const playNextInQueue = useCallback((track: QueueTrack) => {
    setQueueState(({ queue: q, index: i }) => {
      const filtered = q.filter((t) => t.id !== track.id);
      const removedBefore = q.findIndex((t) => t.id === track.id);
      const adjusted = removedBefore >= 0 && removedBefore < i ? i - 1 : i;
      const insertAt = adjusted >= 0 ? adjusted + 1 : 0;
      return { queue: [...filtered.slice(0, insertAt), track, ...filtered.slice(insertAt)], index: adjusted };
    });
  }, []);

  const removeFromQueue = useCallback((i: number) => {
    const { queue: q, index: idx } = stateRef.current;
    const nextState = queueWithoutIndex(q, idx, i);
    setQueueState(nextState);
    if (nextState.queue.length === 0) {
      setPlaying(false);
      setPosition(0);
      audioRef.current?.pause();
    } else if (i === idx) {
      setPosition(0);
    }
  }, []);

  const moveInQueue = useCallback((from: number, to: number) => {
    const { queue: q, index: idx } = stateRef.current;
    setQueueState(queueWithMove(q, idx, from, to));
  }, []);

  const clearQueue = useCallback(() => {
    setQueueState({ queue: [], index: -1 });
    setPlaying(false);
    setPosition(0);
    loadedSrcRef.current = null;
    audioRef.current?.pause();
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !stateRef.current.queue.length) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    } else {
      audio.pause();
      setPlaying(false);
    }
  }, []);

  const seek = useCallback((sec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = sec;
    setPosition(sec);
  }, []);

  const setVolume = useCallback((v: number) => setVolumeState(Math.min(1, Math.max(0, v))), []);
  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);
  const cycleRepeat = useCallback(
    () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    [],
  );

  const value = useMemo<PlayerContextValue>(
    () => ({
      queue,
      index,
      current,
      playing,
      shuffle,
      repeat,
      volume,
      playTrack,
      playFromList,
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
    }),
    [
      queue,
      index,
      current,
      playing,
      shuffle,
      repeat,
      volume,
      playTrack,
      playFromList,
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
    ],
  );

  const progressValue = useMemo<ProgressContextValue>(() => ({ position, duration }), [position, duration]);

  return (
    <PlayerContext.Provider value={value}>
      <ProgressContext.Provider value={progressValue}>
        {children}
        <audio
          ref={audioRef}
          preload="metadata"
          onPlay={handlePlayEvent}
          onPause={(e) => {
            // A track that finishes fires `pause` (with `ended` already true)
            // just before `ended`. Treating that as a user pause would clear
            // `playing` and stop the auto-advance from starting the next track.
            if (e.currentTarget.ended) return;
            setPlaying(false);
          }}
          onEnded={handleEnded}
          onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onError={() => {
            // Recover from unavailable audio by advancing, without looping forever.
            const { queue: q } = stateRef.current;
            errorCountRef.current += 1;
            if (q.length > 1 && errorCountRef.current < q.length) {
              next();
            } else {
              errorCountRef.current = 0;
              setPlaying(false);
            }
          }}
        />
      </ProgressContext.Provider>
    </PlayerContext.Provider>
  );
}
