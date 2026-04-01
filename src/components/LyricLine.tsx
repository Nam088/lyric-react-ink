import React from 'react';
import { Box, Text } from 'ink';

import type { Sentence, Word } from '../types';
import { 
  COLORS, 
  TIMINGS, 
  SYMBOLS, 
  STRINGS 
} from '../constants';

interface LyricLineProps {
  sentence: Sentence;
  currentTime: number;
  status: 'past' | 'active' | 'future';
  /** Distance from the active line (0 = active, 1 = adjacent, 2 = further, etc.) */
  distance: number;
  /** Whether the current active line in the app is a Gap (musical notes) */
  isGapActive?: boolean;
}

// ── Color interpolation helpers ────────────────────────────────────────

/** Linearly interpolate between two values */
function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Convert a hex color string (#RRGGBB) to [r, g, b] */
function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.substring(0, 2), 16),
    parseInt(h.substring(2, 4), 16),
    parseInt(h.substring(4, 6), 16),
  ];
}

/** Convert [r, g, b] to #RRGGBB */
function rgbToHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/**
 * Fade a hex color toward a dark base by a factor (0 = full color, 1 = fully dark).
 * Creates a smooth "spotlight" dimming effect.
 */
function fadeColor(hex: string, fadeFactor: number, darkBase = COLORS.DARK_BASE): string {
  const [r1, g1, b1] = hexToRgb(hex);
  const [r2, g2, b2] = hexToRgb(darkBase);
  const t = Math.min(1, Math.max(0, fadeFactor));
  return rgbToHex(lerp(r1, r2, t), lerp(g1, g2, t), lerp(b1, b2, t));
}

// ── Base colors (matching the user's existing palette) ─────────────────
const BASE_GRAY    = COLORS.LYRIC_FUTURE;
const BASE_GREEN   = COLORS.LYRIC_PAST;
const BASE_RED     = COLORS.LYRIC_SINGING;
const BASE_YELLOW  = COLORS.LYRIC_HIT;

/**
 * Calculate fade factor from distance.
 * distance 0 → 0 (no fade)
 * distance 1 → 0.30
 * distance 2 → 0.55
 * distance 3 → 0.75
 * distance 4+ → 0.88
 */
function distanceToFade(distance: number): number {
  if (distance <= 0) return 0;
  // Ease-out curve: rapid initial fade, then levels off
  return Math.min(0.88, 1 - 1 / (1 + distance * 0.7));
}

/**
 * Renders a single lyric line with character-level karaoke fill
 * and distance-based fade animation.
 */
export function LyricLine({ sentence, currentTime, status, distance, isGapActive }: LyricLineProps) {
  const isActiveLine = status === 'active';
  const isPast = status === 'past';
  const isGap = sentence.isGap;
  const fade = distanceToFade(distance);
  
  // ── Gap Spotlight Mode ──
  // If a gap is active, hide all other lines (past and future)
  if (isGapActive && !isActiveLine) {
    return (
      <Box
        flexDirection="row"
        justifyContent="center"
        marginBottom={1}
      >
        <Text>{' '}</Text>
      </Box>
    );
  }

  // ── Dancing Indicators ──
  // Cycle through ♪ ♫ ♬ ♯ every Xms
  const musicSymbols = SYMBOLS.MUSIC_NOTES;
  const symbolIdx = Math.floor((currentTime % (TIMINGS.DANCING_INDICATOR_SPEED * musicSymbols.length)) / TIMINGS.DANCING_INDICATOR_SPEED);
  const currentSymbol = musicSymbols[symbolIdx];

  // For the indicator, we only show it when distance < 1 to prevent cluttering the screen.
  // We fade it to completely black so it smoothly vanishes.
  const indicatorVisible = distance <= 1.0;
  const indicatorColor = indicatorVisible ? fadeColor(BASE_YELLOW, distance, COLORS.BLACK) : COLORS.BLACK;

  return (
    <Box
      flexDirection="row"
      justifyContent="center"
      flexWrap="wrap"
      paddingY={0}
      marginBottom={1}
    >
      {/* Constant width leading indicator area */}
      <Box width={5} justifyContent="center" alignItems="center">
        {indicatorVisible && <Text color={indicatorColor} bold>{currentSymbol}</Text>}
      </Box>

      <Box flexDirection="row" flexWrap="wrap">
        {sentence.words.map((word: Word, i: number) => {
          const isSung = currentTime >= word.endTime;
          const isSinging = currentTime >= word.startTime && currentTime < word.endTime;

          // ── Non-active lines ──
          if (!isActiveLine) {
            let baseColor = isPast ? BASE_GREEN : BASE_GRAY;
            // If it's a gap sentence, use Green
            if (isGap) baseColor = BASE_GREEN;
            
            const fadedColor = fadeColor(baseColor, fade);
            return (
              <Text key={i} color={fadedColor}>
                {word.data}{' '}
              </Text>
            );
          }

          // ── Active line: Special handling for Gap ──
          if (isGap) {
            // Blink effect: toggle between Green and a dimmed version every Xms
            const isBlinked = Math.floor(currentTime / TIMINGS.GAP_BLINK_INTERVAL) % 2 === 0;
            const blinkColor = isBlinked ? BASE_GREEN : fadeColor(BASE_GREEN, 0.4);
            
            // Alternating pattern for musical notes every Xms
            const isAltPattern = Math.floor(currentTime / TIMINGS.GAP_PATTERN_INTERVAL) % 2 === 0;
            const gapPattern = isAltPattern 
              ? STRINGS.GAP_TEXT 
              : STRINGS.GAP_ALT_TEXT;

            return (
              <Text key={i} color={blinkColor} bold>
                {gapPattern}{' '}
              </Text>
            );
          }

          // ── Active line: word already fully sung ──
          if (isSung) {
            return (
              <Text key={i} color={BASE_GREEN} bold>
                {word.data}{' '}
              </Text>
            );
          }

          // ── Active line: word currently being sung — character fill ──
          if (isSinging) {
            const duration = word.endTime - word.startTime;
            const elapsed = currentTime - word.startTime;
            const progress = duration > 0 ? elapsed / duration : 1;

            const totalChars = word.data.length;
            const filledChars = Math.min(totalChars, Math.ceil(progress * totalChars));

            // Sparkle logic: the "hit" character is the leading one.
            // We highlight the last character of the sungPart if it's very fresh.
            const sungPart = word.data.slice(0, Math.max(0, filledChars - 1));
            const hitChar = word.data.slice(Math.max(0, filledChars - 1), filledChars);
            const remainPart = word.data.slice(filledChars);

            return (
              <React.Fragment key={i}>
                {sungPart.length > 0 && (
                  <Text color={BASE_GREEN} bold>
                    {sungPart}
                  </Text>
                )}
                {hitChar.length > 0 && (
                  <Text color={BASE_YELLOW} bold>
                    {hitChar}
                  </Text>
                )}
                {remainPart.length > 0 && (
                  <Text color={BASE_RED} bold>
                    {remainPart}
                  </Text>
                )}
                <Text> </Text>
              </React.Fragment>
            );
          }

          // ── Active line: word not yet reached ──
          return (
            <Text key={i} color={BASE_RED} bold>
              {word.data}{' '}
            </Text>
          );
        })}
      </Box>

      {/* Constant width trailing indicator area */}
      <Box width={5} justifyContent="center" alignItems="center">
        {indicatorVisible && <Text color={indicatorColor} bold>{currentSymbol}</Text>}
      </Box>
    </Box>
  );
}
