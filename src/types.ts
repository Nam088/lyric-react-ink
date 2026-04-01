export interface Word {
  startTime: number;
  endTime: number;
  data: string;
}

export interface Sentence {
  words: Word[];
  isGap?: boolean;
}

export interface LyricsData {
  enabledVideoBG: boolean;
  sentences: Sentence[];
}

export interface RootLyricJson {
  err: number;
  msg: string;
  data: LyricsData;
  timestamp: number;
}
