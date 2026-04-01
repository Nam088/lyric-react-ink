import { spawn, type ChildProcess } from 'node:child_process';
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
