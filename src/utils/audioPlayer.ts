import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';

/**
 * Audio player powered by ffmpeg-static (bundled in node_modules).
 * Zero system installs required.
 *
 * Uses ffmpeg → AudioToolbox (macOS Core Audio) for direct playback.
 *
 * Features:
 *   - Play from any offset (seek support via -ss flag)
 *   - Pause / Resume via SIGSTOP / SIGCONT (OS-level, sample-perfect)
 *   - Fully managed lifecycle
 */
export class AudioPlayer {
  private process: ChildProcess | null = null;
  private filePath: string;
  private _isPlaying = false;
  private _isPaused = false;
  private _currentOffsetMs = 0; // the offset we started playback from
  private _playStartedAt = 0; // Date.now() when play/resume happened

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  /**
   * Probes the audio file using ffmpeg to get its actual duration in milliseconds.
   */
  static getDurationMs(filePath: string): number {
    try {
      const result = spawnSync(ffmpegPath as string, ['-i', filePath], { encoding: 'utf8' });
      // ffmpeg outputs metadata to stderr
      const stderr = result.stderr;
      const durationMatch = stderr.match(/Duration: (\d+):(\d+):(\d+\.\d+)/);
      
      if (durationMatch) {
        const hours = parseInt(durationMatch[1]!, 10);
        const minutes = parseInt(durationMatch[2]!, 10);
        const seconds = parseFloat(durationMatch[3]!);
        
        return (hours * 3600 + minutes * 60 + seconds) * 1000;
      }
    } catch {
      // ignore
    }
    return 0;
  }

  /**
   * Scans the audio file and extracts three discrete frequency bands (Bass, Mid, Treble)
   * using FFmpeg filters. Returns an object with normalized amplitude arrays.
   */
  static async getSpectrumData(filePath: string): Promise<{ bass: number[], mid: number[], treble: number[] }> {
    return new Promise((resolve) => {
      const proc = spawn(ffmpegPath as string, [
        '-i', filePath,
        '-filter_complex', '[0:a]asplit=3[l][m][h];[l]lowpass=f=250[low];[m]bandpass=f=1000:width_type=h:w=1000[mid];[h]highpass=f=4000[high];[low][mid][high]amerge=3[out]',
        '-map', '[out]',
        '-f', 's16le', // 16-bit signed PCM (more accurate)
        '-ac', '3',    // 3 channels (Bass, Mid, Treble)
        '-ar', '1000',  // 1000Hz sampling
        '-loglevel', 'quiet',
        '-'
      ]);

      const chunks: Buffer[] = [];
      proc.stdout.on('data', (d) => chunks.push(d));
      
      proc.on('close', () => {
        const buffer = Buffer.concat(chunks);
        // s16le has 2 bytes per sample. 3 channels = 6 bytes per "frame"
        const frameSize = 6;
        const frames = buffer.length / frameSize;
        
        const bassPre: number[] = [];
        const midPre: number[] = [];
        const treblePre: number[] = [];
        
        let bMax = 0, mMax = 0, tMax = 0;

        // Down-sample to ~20Hz (every 50 frames)
        const samplesPerPoint = 50;

        for (let i = 0; i < frames; i += samplesPerPoint) {
            let bPeak = 0, mPeak = 0, tPeak = 0;
            const end = Math.min(i + samplesPerPoint, frames);
            
            for (let j = i; j < end; j++) {
                const off = j * frameSize;
                // Read 16-bit signed ints
                const b = Math.abs(buffer.readInt16LE(off));
                const m = Math.abs(buffer.readInt16LE(off + 2));
                const t = Math.abs(buffer.readInt16LE(off + 4));
                
                if (b > bPeak) bPeak = b;
                if (m > mPeak) mPeak = m;
                if (t > tPeak) tPeak = t;
            }
            
            bassPre.push(bPeak);
            midPre.push(mPeak);
            treblePre.push(tPeak);

            if (bPeak > bMax) bMax = bPeak;
            if (mPeak > mMax) mMax = mPeak;
            if (tPeak > tMax) tMax = tPeak;
        }

        // Normalize each band independently for visual consistency
        const normalize = (arr: number[], max: number) => arr.map(v => Math.min(1, v / (max || 1)));

        resolve({
          bass: normalize(bassPre, bMax),
          mid: normalize(midPre, mMax),
          treble: normalize(treblePre, tMax)
        });
      });

      proc.on('error', () => resolve({ bass: [], mid: [], treble: [] }));
    });
  }

  get isPlaying() {
    return this._isPlaying;
  }

  get isPaused() {
    return this._isPaused;
  }

  /**
   * Approximate current playback position in ms.
   * (Computed from wall-clock time since last play/resume.)
   */
  get currentPositionMs(): number {
    if (!this._isPlaying) return this._currentOffsetMs;
    if (this._isPaused) return this._currentOffsetMs;
    return this._currentOffsetMs + (Date.now() - this._playStartedAt);
  }

  /**
   * Start (or restart) playback from a given offset in milliseconds.
   * @param onStarted - called once ffmpeg has spawned and audio begins
   */
  playFrom(offsetMs: number = 0, onStarted?: () => void): void {
    this.stop();

    const offsetSecs = Math.max(0, offsetMs / 1000);
    this._currentOffsetMs = offsetMs;

    const proc = spawn(
      ffmpegPath as string,
      [
        '-ss',
        String(offsetSecs),
        '-i',
        this.filePath,
        '-f',
        'audiotoolbox',
        '-loglevel',
        'quiet',
        '-',
      ],
      {
        stdio: 'ignore',
        detached: false,
      },
    );

    this.process = proc;
    this._isPlaying = true;
    this._isPaused = false;
    this._playStartedAt = Date.now();

    // Fire callback once the process has actually spawned
    proc.on('spawn', () => {
      if (this.process === proc) {
        onStarted?.();
      }
    });

    proc.on('exit', () => {
      if (this.process === proc) {
        this._isPlaying = false;
        this._isPaused = false;
        this.process = null;
      }
    });

    proc.on('error', () => {
      if (this.process === proc) {
        this._isPlaying = false;
        this._isPaused = false;
        this.process = null;
      }
    });
  }

  /** Pause playback (SIGSTOP — freezes the process at OS level) */
  pause(): void {
    if (this.process && this._isPlaying && !this._isPaused) {
      // Snapshot the current position before pausing
      this._currentOffsetMs = this.currentPositionMs;
      this.process.kill('SIGSTOP');
      this._isPaused = true;
    }
  }

  /** Resume playback (SIGCONT — thaws the process) */
  resume(): void {
    if (this.process && this._isPaused) {
      this.process.kill('SIGCONT');
      this._isPaused = false;
      this._playStartedAt = Date.now();
    }
  }

  /** Seek to a specific offset (kills current process and restarts) */
  seekTo(offsetMs: number, onStarted?: () => void): void {
    if (this._isPlaying || this._isPaused) {
      this.playFrom(offsetMs, onStarted);
    } else {
      this._currentOffsetMs = offsetMs;
      onStarted?.();
    }
  }

  /** Toggle play/pause */
  toggle(startOffsetMs: number = 0): void {
    if (!this._isPlaying) {
      this.playFrom(startOffsetMs);
    } else if (this._isPaused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  /** Get the true physical playback position of the audio. */
  getPositionMs(): number {
    if (this._isPlaying && this._playStartedAt !== null) {
      // time passed since play() plus start offset
      return this._currentOffsetMs + (Date.now() - this._playStartedAt);
    }
    return this._currentOffsetMs;
  }

  /** Stop playback and kill the process */
  stop(): void {
    if (this.process) {
      if (this._isPaused) {
        this.process.kill('SIGCONT');
      }
      this.process.kill('SIGKILL');
      this.process = null;
    }
    this._isPlaying = false;
    this._isPaused = false;
  }

  /** Cleanup — call on app exit */
  destroy(): void {
    this.stop();
  }
}
