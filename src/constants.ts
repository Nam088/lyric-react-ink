/**
 * Karaoke CLI Configuration & Constants
 */

export const STRINGS = {
  APP_NAME: '🎤 Karaoke',
  LIVE_LABEL: '● LIVE',
  PAUSED_LABEL: '⏸ PAUSED',
  SONG_NAME: 'Xuân Thì - Phan Mạnh Quỳnh',
  GAP_TEXT: '♫  ♪  ♫  ♪  ♫  ♪  ♫',
  GAP_ALT_TEXT: '♪  ♫  ♪  ♫  ♪  ♫  ♪',
};

export const COLORS = {
  // UI Elements
  PRIMARY_BORDER: 'cyan',
  HEADER_KARAOKE: 'magenta',
  LIVE_INDICATOR: 'green',
  PAUSED_INDICATOR: 'yellow',
  TIMELINE_ELAPSED: 'cyan',
  TIMELINE_REMAINING: 'gray',
  ACTION_BAR_BG: '#1a1a1a',
  TICKER_TEXT: 'cyan',
  KEYBINDS_DIM: 'gray',
  KEYBINDS_HIGHLIGHT: 'white',
  
  // Lyrics & States
  LYRIC_PAST: '#00FF00',    // Green
  LYRIC_FUTURE: '#808080',  // Gray
  LYRIC_SINGING: '#FF3333', // Red
  LYRIC_HIT: '#FFFF00',     // Yellow
  
  // Background & Dimming
  DARK_BASE: '#111111',
  BLACK: '#000000',
};

export const TIMINGS = {
  // Animation Intervals (ms)
  TICK_INTERVAL: 30,
  HEADER_CLOCK_INTERVAL: 100,
  TIMELINE_INTERVAL: 100,
  LIVE_BLINK_INTERVAL: 500,
  GAP_BLINK_INTERVAL: 400,
  GAP_PATTERN_INTERVAL: 800,
  DANCING_INDICATOR_SPEED: 200,
  TICKER_SCROLL_SPEED: 350,
  SCROLL_TRANSITION_DURATION: 500,
  SEEK_DEBOUNCE_MS: 400,
  
  // Logic Thresholds (ms)
  GAP_INITIAL_THRESHOLD: 3000,
  GAP_INTER_THRESHOLD: 2000,
  SEEK_STEP_MS: 5000,
  GAP_BUFFER_MS: 500,
};

export const SYMBOLS = {
  MUSIC_NOTES: [' ♪ ', ' ♫ ', ' ♬ ', ' ♯ '],
  TIMELINE_MARKER: '●',
  TIMELINE_FILLED: '━',
  TIMELINE_EMPTY: '─',
  SEPARATOR_HORIZONTAL: '─',
  SEPARATOR_DASHED: '┄',
  VBAR: ' │ ',
};

export const PATHS = {
  LYRIC_JSON: 'data/lr.json',
  AUDIO_FILE: 'Xuân Thì - Phan Mạnh Quỳnh.mp3', // Note: app.tsx uses data/ + SONG_NAME + .mp3 sometimes. 
                                  // I'll stick to what app.tsx currently uses.
};

export const LAYOUT = {
  WINDOW_SIZE: 7,
  MAX_BOX_WIDTH: 120,
  TICKER_WIDTH_RATIO: 0.8,
  TIMELINE_WIDTH_RATIO: 0.7,
};
