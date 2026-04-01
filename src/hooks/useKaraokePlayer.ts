import { useState, useEffect, useRef, useCallback } from 'react';

import type { Sentence } from '../types';

// ── Constants ──────────────────────────────────────────────────────────
const CHAR_RENDER_INTERVAL = 30; // ms – smooth character-level fill (~33 fps)

/**
 * Karaoke timing engine.
 *
 * Instead of setInterval, this hook uses a scheduling loop based on
 * `performance.now()` + `setTimeout`.
 *
 * **How it works:**
 *   1. Pre-compute a sorted timeline of every word startTime / endTime.
 *   2. Between word boundaries, sleep with `setTimeout` (zero CPU cost).
 *   3. While *inside* a word (start <= now < end), switch to a fast
 *      ~30 ms tick so the character-level fill animates smoothly.
 *   4. Once the word ends, jump back to "sleep until next boundary" mode.
 *
 * This gives us the best of both worlds:
 *   - Idle when nothing is happening (no wasted renders).
 *   - Buttery character-fill animation during active singing.
 */
export function useKaraokePlayer(sentences: Sentence[], initialTime = 0, forcedMaxTime?: number) {
  // Wall-clock anchor
  const startedAtRef = useRef<number | null>(null);
  const offsetRef = useRef(initialTime);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(initialTime);

  // Pre-compute sorted timeline and max duration
  const timelineRef = useRef<number[]>([]);
  const maxTimeRef = useRef<number>(0);
  
  useEffect(() => {
    const set = new Set<number>();
    let max = 0;
    for (const s of sentences) {
      for (const w of s.words) {
        set.add(w.startTime);
        set.add(w.endTime);
        if (w.endTime > max) max = w.endTime;
      }
    }
    timelineRef.current = [...set].sort((a, b) => a - b);
    
    // Use the forced duration if provided, otherwise lyric-based duration
    if (forcedMaxTime && forcedMaxTime > 0) {
      maxTimeRef.current = forcedMaxTime;
    } else {
      maxTimeRef.current = max + 2000; 
    }
  }, [sentences, forcedMaxTime]);

  // Get the true playback time without depending on React state
  const getRealTime = useCallback(() => {
    if (startedAtRef.current !== null) {
      return offsetRef.current + (performance.now() - startedAtRef.current);
    }
    return offsetRef.current;
  }, []);

  // ── Determine if `now` is inside any word ──
  const isInsideWord = useCallback(
    (now: number): boolean => {
      for (const s of sentences) {
        for (const w of s.words) {
          if (now >= w.startTime && now < w.endTime) return true;
        }
      }
      return false;
    },
    [sentences],
  );

  // ── Find the next timeline timestamp strictly after `now` ──
  const getNextBoundary = useCallback((now: number): number | undefined => {
    const tl = timelineRef.current;
    for (const t of tl) {
      if (t > now) return t;
    }
    return undefined;
  }, []);

  // ── Main scheduling loop ──
  useEffect(() => {
    if (!isPlaying) return;

    startedAtRef.current = performance.now();
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout>;

    function tick() {
      if (cancelled) return;

      const now = getRealTime();
      
      // ── Auto-stop at song end ──
      if (now >= maxTimeRef.current) {
        setCurrentTime(maxTimeRef.current);
        setIsPlaying(false);
        return;
      }

      setCurrentTime(now);

      // Always tick quickly (30ms) to ensure smooth animations (like fade) work
      // even in gaps between active words or sentences.
      timerId = setTimeout(tick, CHAR_RENDER_INTERVAL);
    }

    tick();

    return () => {
      cancelled = true;
      clearTimeout(timerId);
      offsetRef.current = getRealTime();
      startedAtRef.current = null;
    };
  }, [isPlaying, getRealTime, isInsideWord, getNextBoundary]);

  // ── Public API ──
  const play = useCallback(() => {
    setIsPlaying(true);
  }, []);

  const pause = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => !prev);
  }, []);

  const seek = useCallback(
    (delta: number) => {
      const now = getRealTime();
      const newTime = Math.max(0, Math.min(maxTimeRef.current, now + delta));
      offsetRef.current = newTime;

      if (startedAtRef.current !== null) {
        startedAtRef.current = performance.now();
      }
      setCurrentTime(newTime);

      // Restart scheduling loop if we were playing
      if (startedAtRef.current !== null) {
        setIsPlaying(false);
        queueMicrotask(() => setIsPlaying(true));
      }
    },
    [getRealTime],
  );

  const seekTo = useCallback(
    (timeMs: number) => {
      const newTime = Math.max(0, Math.min(maxTimeRef.current, timeMs));
      offsetRef.current = newTime;

      if (startedAtRef.current !== null) {
        startedAtRef.current = performance.now();
      }
      setCurrentTime(newTime);

      if (startedAtRef.current !== null) {
        setIsPlaying(false);
        queueMicrotask(() => setIsPlaying(true));
      }
    },
    [],
  );

  return { isPlaying, currentTime, play, pause, togglePlay, seek, seekTo };
}
