import fs from 'node:fs';
import path from 'node:path';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';

import { LyricLine } from './components/LyricLine';
import { Spectrum } from './components/Spectrum';
import { useKaraokePlayer } from './hooks/useKaraokePlayer';
import type { RootLyricJson, Sentence } from './types';
import { AudioPlayer } from './utils/audioPlayer';
import { 
  STRINGS, 
  COLORS, 
  TIMINGS, 
  SYMBOLS, 
  PATHS, 
  LAYOUT 
} from './constants';
import { Shimmer, Flash } from 'ink-motion';

/**
 * Injects "musical note" sentences into gaps between lyrics.
 * Thresholds: 3s initial gap, 2s between lines.
 */
function processLyricsGaps(rawSentences: Sentence[]): Sentence[] {
  if (rawSentences.length === 0) return [];
  
  const processed: Sentence[] = [];
  const GAP_TEXT = STRINGS.GAP_TEXT;
  
  // 1. Check initial gap
  const firstSentence = rawSentences[0];
  if (firstSentence && firstSentence.words.length > 0) {
    const firstStart = firstSentence.words[0].startTime;
    if (firstStart > TIMINGS.GAP_INITIAL_THRESHOLD) {
      processed.push({
        isGap: true,
        words: [{ startTime: 0, endTime: firstStart - TIMINGS.GAP_BUFFER_MS, data: GAP_TEXT }]
      });
    }
  }

  // 2. Inter-sentence gaps
  for (let i = 0; i < rawSentences.length; i++) {
    const current = rawSentences[i];
    processed.push(current);
    
    const next = rawSentences[i + 1];
    if (current && next && current.words.length > 0 && next.words.length > 0) {
      const currentEnd = current.words[current.words.length - 1].endTime;
      const nextStart = next.words[0].startTime;
      const gap = nextStart - currentEnd;
      
      if (gap > TIMINGS.GAP_INTER_THRESHOLD) {
        processed.push({
          isGap: true,
          words: [{ startTime: currentEnd + TIMINGS.GAP_BUFFER_MS, endTime: nextStart - TIMINGS.GAP_BUFFER_MS, data: GAP_TEXT }]
        });
      }
    }
  }

  return processed;
}

// Read JSON synchronously at startup
const dataPath = path.join(process.cwd(), PATHS.LYRIC_JSON);
let sentences: RootLyricJson['data']['sentences'] = [];
try {
  const rawData = fs.readFileSync(dataPath, 'utf-8');
  const lyricJson: RootLyricJson = JSON.parse(rawData);
  sentences = processLyricsGaps(lyricJson.data.sentences);
} catch (error) {
  console.error(`Error reading ${PATHS.LYRIC_JSON}`, error);
}

// Convert timestamp (ms) to MM:SS.ms string
function formatTime(ms: number) {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${millis.toString().padStart(3, '0')}`;
}

/**
 * Intelligent audio path resolution.
 * Tries to find the file from constants, but falls back to matching by name or picking any mp3
 * if the exact path fails (handles macOS Unicode normalization issues).
 */
function resolveAudioPath(songName: string): string {
  const dataDir = path.join(process.cwd(), 'data');
  const exactPath = path.join(dataDir, songName + '.mp3');
  
  if (fs.existsSync(exactPath)) return exactPath;

  // If not found exactly, scan the directory for mp3s
  try {
    const files = fs.readdirSync(dataDir);
    const mp3s = files.filter(f => f.toLowerCase().endsWith('.mp3'));
    
    // 1. Try fuzzy match (ignore case and normalization)
    const normalizedTarget = songName.normalize('NFC').toLowerCase();
    const fuzzyMatch = mp3s.find(f => {
      const normalizedFile = f.normalize('NFC').toLowerCase();
      return normalizedFile.includes(normalizedTarget) || normalizedTarget.includes(normalizedFile.replace('.mp3', ''));
    });
    
    if (fuzzyMatch) return path.join(dataDir, fuzzyMatch);

    // 2. No matching song found, but if there's ONLY ONE mp3, it's likely the right one
    if (mp3s.length === 1) return path.join(dataDir, mp3s[0]!);

    // 3. Last fallback: return the original path anyway
    return exactPath;
  } catch {
    return exactPath;
  }
}

// Audio file path resolved intelligently
const audioPath = resolveAudioPath(STRINGS.SONG_NAME);

// Get real audio duration for precise bounding
const audioDuration = AudioPlayer.getDurationMs(audioPath);

// Convert timestamp (ms) to MM:SS string for timeline
function formatTimeShort(ms: number) {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// ─── Header Clock ──────────────────────────────────────────────────────
function IndependentHeaderClock({
  audioRef,
  fallbackTime,
}: {
  audioRef: React.RefObject<AudioPlayer | null>;
  fallbackTime: number;
}) {
  const [displayTime, setDisplayTime] = useState(fallbackTime);

  useEffect(() => {
    const interval = setInterval(() => {
      if (audioRef.current && audioRef.current['_isPlaying']) {
        setDisplayTime(audioRef.current.getPositionMs());
      }
    }, TIMINGS.HEADER_CLOCK_INTERVAL);
    return () => clearInterval(interval);
  }, [audioRef]);

  useEffect(() => {
    if (audioRef.current && !audioRef.current['_isPlaying']) {
      setDisplayTime(fallbackTime);
    }
  }, [fallbackTime, audioRef]);

  return <Text color={COLORS.TIMELINE_ELAPSED}>{formatTime(displayTime)}</Text>;
}

// ─── Progress Timeline ─────────────────────────────────────────────────
function IndependentFooterTimeline({
  audioRef,
  fallbackTime,
  totalDuration,
  barWidth,
}: {
  audioRef: React.RefObject<AudioPlayer | null>;
  fallbackTime: number;
  totalDuration: number;
  barWidth: number;
}) {
  const [displayTime, setDisplayTime] = useState(fallbackTime);

  useEffect(() => {
    const interval = setInterval(() => {
      const playing = !!(audioRef.current && audioRef.current['_isPlaying']);
      if (playing) {
        setDisplayTime(audioRef.current!.getPositionMs());
      }
    }, TIMINGS.TIMELINE_INTERVAL);
    return () => clearInterval(interval);
  }, [audioRef]);

  useEffect(() => {
    if (audioRef.current && !audioRef.current['_isPlaying']) {
      setDisplayTime(fallbackTime);
    }
  }, [fallbackTime, audioRef]);

  const effectiveBarWidth = Math.max(10, barWidth);
  const progress = totalDuration > 0 ? Math.min(1, Math.max(0, displayTime / totalDuration)) : 0;
  const filledLength = Math.floor(progress * effectiveBarWidth);
  const emptyLength = effectiveBarWidth - filledLength;

  const filledStr = SYMBOLS.TIMELINE_FILLED.repeat(filledLength);
  const emptyStr = SYMBOLS.TIMELINE_EMPTY.repeat(emptyLength);

  return (
    <Box flexDirection="row" alignItems="center" justifyContent="center">
      <Text color={COLORS.TIMELINE_ELAPSED}>{formatTimeShort(displayTime)}</Text>
      <Text color={COLORS.TIMELINE_REMAINING}>{' ╶'}</Text>
      <Text color={COLORS.TIMELINE_ELAPSED}>{filledStr}</Text>
      <Text color={Math.floor(Date.now() / 600) % 2 === 0 ? COLORS.KEYBINDS_HIGHLIGHT : COLORS.TIMELINE_ELAPSED} bold>{SYMBOLS.TIMELINE_MARKER}</Text>
      <Text color={COLORS.TIMELINE_REMAINING}>{emptyStr}</Text>
      <Text color={COLORS.TIMELINE_REMAINING}>{'╴ '}</Text>
      <Text color={COLORS.TIMELINE_ELAPSED}>{formatTimeShort(totalDuration)}</Text>
    </Box>
  );
}

// ─── Separator line ────────────────────────────────────────────────────
function Separator({ width, char = SYMBOLS.SEPARATOR_HORIZONTAL, color = COLORS.TIMELINE_REMAINING }: { width: number; char?: string; color?: string }) {
  return (
    <Box justifyContent="center" width="100%">
      <Text color={color}>{char.repeat(width)}</Text>
    </Box>
  );
}

// ── Scrolling Song Title Ticker (News style) ──────────────────────────
function ScrollingTicker({ title, currentTime, width }: { title: string; currentTime: number, width: number }) {
  const tickerWidth = Math.max(10, width);
  // Adaptive spacing: longer space for short titles
  const spacingChars = title.length < 15 ? 12 : 6;
  const spacing = " ".repeat(spacingChars) + "•" + " ".repeat(spacingChars);
  const repeatedTitle = title.toUpperCase() + spacing;
  
  // Slower speed: 1 character every Xms for better readability
  const scrollOffset = Math.floor(currentTime / TIMINGS.TICKER_SCROLL_SPEED);
  
  // Calculate minimal repetitions needed to fill the visible width + buffer
  const patternLen = repeatedTitle.length;
  const numReps = Math.ceil(tickerWidth / patternLen) + 1;
  const repeatedStr = repeatedTitle.repeat(numReps);
  
  // Take a substring based on the scrolling offset
  const startIndex = scrollOffset % patternLen;
  const visiblePart = repeatedStr.substring(startIndex, startIndex + tickerWidth);
  
  return (
    <Box width={width} overflowX="hidden" justifyContent="center">
      <Text color={COLORS.TICKER_TEXT} bold>{visiblePart}</Text>
    </Box>
  );
}

// ─── Main App ──────────────────────────────────────────────────────────
export default function App() {
  const { currentTime, isPlaying, play, pause, seekTo } = useKaraokePlayer(sentences, 0, audioDuration);
  const audioRef = useRef<AudioPlayer | null>(null);
  const { exit } = useApp();
  const SONG_NAME = STRINGS.SONG_NAME;

  const [showKeybinds, setShowKeybinds] = useState(true);
  const [spectrumData, setSpectrumData] = useState<{ bass: number[], mid: number[], treble: number[] }>({ bass: [], mid: [], treble: [] });
  const [isAnalysing, setIsAnalysing] = useState(false);

  useEffect(() => {
    async function loadWaveData() {
      if (audioPath) {
        setIsAnalysing(true);
        const data = await AudioPlayer.getSpectrumData(audioPath);
        setSpectrumData(data);
        setIsAnalysing(false);
      }
    }
    loadWaveData();
  }, []);

  const totalDuration = useMemo(() => {
    // If audio duration is found, it's the source of truth
    if (audioDuration > 0) return audioDuration;
    
    // Fallback to lyrics duration
    if (sentences.length === 0) return 0;
    const lastSentence = sentences[sentences.length - 1];
    if (!lastSentence || lastSentence.words.length === 0) return 0;
    return lastSentence.words[lastSentence.words.length - 1].endTime + 2000;
  }, [sentences]);

  useEffect(() => {
    audioRef.current = new AudioPlayer(audioPath);
    return () => {
      audioRef.current?.destroy();
    };
  }, []);

  const targetSeekTimeRef = useRef<number | null>(null);
  const seekTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const wasPlayingRef = useRef<boolean>(false);

  useInput((input, key) => {
    if (input === 'h' || input === 'H') {
      setShowKeybinds(prev => !prev);
    }

    if (input === ' ') {
      if (seekTimeoutRef.current) {
        clearTimeout(seekTimeoutRef.current);
        seekTimeoutRef.current = null;
        targetSeekTimeRef.current = null;
      }

      const audio = audioRef.current;
      if (!isPlaying) {
        audio?.playFrom(currentTime, () => {
          play();
        });
      } else {
        pause();
        audio?.pause();
      }
    }

    if (key.rightArrow || key.leftArrow) {
      const delta = key.rightArrow ? TIMINGS.SEEK_STEP_MS : -TIMINGS.SEEK_STEP_MS;
      const baseTime = targetSeekTimeRef.current !== null ? targetSeekTimeRef.current : currentTime;
      const newTime = Math.max(0, baseTime + delta);

      targetSeekTimeRef.current = newTime;
      seekTo(newTime);

      if (!seekTimeoutRef.current) {
        wasPlayingRef.current = isPlaying;
        if (isPlaying) pause();
      }

      if (seekTimeoutRef.current) clearTimeout(seekTimeoutRef.current);

      seekTimeoutRef.current = setTimeout(() => {
        audioRef.current?.seekTo(newTime, () => {
          if (wasPlayingRef.current) {
            play();
          }
          seekTimeoutRef.current = null;
          targetSeekTimeRef.current = null;
        });
      }, TIMINGS.SEEK_DEBOUNCE_MS);
    }

    if (input === 'q' || key.escape) {
      audioRef.current?.destroy();
      exit();
    }
  });

  // Active sentence index
  const activeIndexFloat = useMemo(() => {
    if (sentences.length === 0) return 0;
    let baseIndex = 0;
    
    // Find the CURRENT active sentence
    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      if (!sentence || sentence.words.length === 0) continue;
      
      const firstWordStart = sentence.words[0].startTime;
      if (currentTime >= firstWordStart) {
        baseIndex = i;
      } else {
        break;
      }
    }
    
    // Provide a smooth roll-in to the NEXT sentence
    const nextSentence = sentences[baseIndex + 1];
    if (nextSentence && nextSentence.words.length > 0) {
      const nextStart = nextSentence.words[0].startTime;
      // Fixed transition time for smooth scrolling between lines
      const transitionDuration = TIMINGS.SCROLL_TRANSITION_DURATION; 
      const timeUntilNext = nextStart - currentTime;
      
      if (timeUntilNext > 0 && timeUntilNext <= transitionDuration) {
        // We are within transition time of the next sentence starting.
        // Smoothly transition float index from baseIndex to baseIndex + 1
        // progress goes from 0 to 1
        const progress = 1 - (timeUntilNext / transitionDuration);
        
        // Easing function: easeInOutQuad
        const smoothProgress = progress < 0.5 
          ? 2 * progress * progress 
          : 1 - Math.pow(-2 * progress + 2, 2) / 2;
          
        return baseIndex + smoothProgress;
      }
    }
    
    return baseIndex;
  }, [currentTime]);

  // The integer index used for centering the window and determining strict active status
  const activeIndex = Math.floor(activeIndexFloat);

  // Visible window
  const windowSize = LAYOUT.WINDOW_SIZE;
  const halfWindow = Math.floor(windowSize / 2);
  const startIdx = activeIndex - halfWindow;
  const endIdx = activeIndex + halfWindow;

  const visibleSentences: (Sentence | null)[] = [];
  for (let i = startIdx; i <= endIdx; i++) {
    if (i < 0 || i >= sentences.length) {
      visibleSentences.push(null);
    } else {
      visibleSentences.push(sentences[i] as Sentence);
    }
  }

  if (sentences.length === 0) {
    return <Text color="red">Failed to load lyrics data! Make sure data/lr.json exists.</Text>;
  }

  const termWidth = process.stdout.columns || 80;
  const termHeight = process.stdout.rows || 24;
  const boxWidth = Math.min(termWidth - 2, LAYOUT.MAX_BOX_WIDTH); // cap max width for readability
  const innerWidth = boxWidth - 12; // padding accounted

  return (
    <Box
      width={termWidth}
      height={termHeight}
      alignItems="center"
      justifyContent="center"
    >
      <Box
        flexDirection="column"
        borderStyle="round"
        borderColor={COLORS.PRIMARY_BORDER}
        paddingX={5}
        paddingY={1}
        width={boxWidth}
        alignItems="center"
      >
        {/* ─── Header ─── */}
        <Box justifyContent="space-between" width="100%" marginBottom={0}>
          <Shimmer colors={[COLORS.HEADER_KARAOKE, COLORS.KEYBINDS_HIGHLIGHT, COLORS.HEADER_KARAOKE]} speed={0.8}>
            {STRINGS.APP_NAME}
          </Shimmer>
          {/* Small Top Keybinds */}
          {showKeybinds && (
            <Box marginLeft={2}>
              <Text color={COLORS.KEYBINDS_DIM} dimColor>
                <Text color={COLORS.KEYBINDS_HIGHLIGHT}>[Space]</Text> Play
                {' '}
                <Text color={COLORS.KEYBINDS_HIGHLIGHT}>[←][→]</Text> ±5s
                {' '}
                <Text color={COLORS.KEYBINDS_HIGHLIGHT}>[H]</Text> Toggle
                {' '}
                <Text color={COLORS.KEYBINDS_HIGHLIGHT}>[Q]</Text> Quit
              </Text>
            </Box>
          )}
          <Box>
            {isPlaying ? (
              <Box>
                <Flash color={COLORS.LIVE_INDICATOR} duration={800}>
                  {STRINGS.LIVE_LABEL}
                </Flash>
              </Box>
            ) : (
              <Text color={COLORS.PAUSED_INDICATOR}>{STRINGS.PAUSED_LABEL}</Text>
            )}
            <Text color={COLORS.TIMELINE_REMAINING}>{SYMBOLS.VBAR}</Text>
            <IndependentHeaderClock audioRef={audioRef} fallbackTime={currentTime} />
          </Box>
        </Box>

        <Separator width={innerWidth} />

        {/* ─── Lyrics Area ─── */}
        <Box
          flexDirection="column"
          alignItems="center"
          width="100%"
          marginY={1}
        >
          {(() => {
            let foundFutureGap = false;
            return visibleSentences.map((sentence, idx) => {
              const globalIdx = startIdx + idx;
              const key = `lyric-${globalIdx}`;

              // Determine if we should hide this line because there's a gap before it (in the future)
              // We only hide lines that are AFTER the active line AND after a detected future gap.
              const isFuture = globalIdx > activeIndex;
              if (isFuture && sentence?.isGap) {
                foundFutureGap = true;
              }
              const isAfterFutureGap = foundFutureGap && isFuture && !sentence?.isGap;
              
              // If it's a null sentence (outside the song boundary) or blocked by a future gap, render empty space
              if (sentence === null || isAfterFutureGap) {
                return (
                  <Box key={key} flexDirection="row" marginBottom={1}>
                    <Text>{' '}</Text>
                  </Box>
                );
              }

              let status: 'past' | 'active' | 'future' = 'future';
              if (globalIdx < activeIndex) status = 'past';
              else if (globalIdx === activeIndex) status = 'active';

              const isCurrentGapActive = !!sentences[activeIndex]?.isGap;
              const distance = Math.abs(globalIdx - activeIndexFloat);

              return (
                <LyricLine
                  key={key}
                  sentence={sentence}
                  currentTime={currentTime}
                  status={status}
                  distance={distance}
                  isGapActive={isCurrentGapActive}
                />
              );
            });
          })()}
        </Box>

        <Separator width={innerWidth} />

        {/* ─── Footer: Timeline + Controls ─── */}
        <Box
          flexDirection="column"
          alignItems="center"
          width="100%"
          marginTop={0}
          paddingTop={0}
        >
          {/* ─── Footer: Unified Action Bar (Ticker + Spectrum + Timeline + Controls) ─── */}
          <Box
            flexDirection="column"
            alignItems="center"
            width={innerWidth}
            backgroundColor={COLORS.ACTION_BAR_BG}
            paddingTop={0.5}
            paddingBottom={1.5}
            paddingX={2}
            marginTop={0.5}
          >
            {/* News Style Ticker Integrated Here */}
            <Box marginY={0.25}>
              <ScrollingTicker title={SONG_NAME} currentTime={currentTime} width={Math.floor(innerWidth * LAYOUT.TICKER_WIDTH_RATIO)} />
            </Box>

            {/* Audio Waveform Visualizer */}
            <Box height={3} width="100%" justifyContent="center">
              {isAnalysing ? (
                <Text color={COLORS.TIMELINE_REMAINING} dimColor>Analyzing Audio Waves...</Text>
              ) : (
                <Spectrum 
                  spectrumData={spectrumData} 
                  currentTime={currentTime} 
                  width={Math.floor(innerWidth * 0.9)} 
                  height={3}
                />
              )}
            </Box>

            {/* Timeline inside the bar */}
            <IndependentFooterTimeline
              audioRef={audioRef}
              fallbackTime={currentTime}
              totalDuration={totalDuration}
              barWidth={Math.floor(innerWidth * LAYOUT.TIMELINE_WIDTH_RATIO)}
            />

            {/* Playback controls inside the bar */}
            <Box marginTop={0.5} justifyContent="center" width="100%">
              <Text bold>
                <Text color={COLORS.TIMELINE_REMAINING}>  ⏮   </Text>
                {isPlaying ? (
                  <Text color={COLORS.LIVE_INDICATOR}>   ⏸   </Text>
                ) : (
                  <Text color={COLORS.PAUSED_INDICATOR}>   ▶   </Text>
                )}
                <Text color={COLORS.TIMELINE_REMAINING}>   ⏭  </Text>
              </Text>
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
