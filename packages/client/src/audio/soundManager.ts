import type { SfxType } from '@gwent/shared';

const MUSIC_TRACKS = [
  '/audio/music/TavernMusic.mp3',
  '/audio/music/AStoryYou.mp3',
  '/audio/music/MustyScent.mp3',
];

const SFX_MAP: Record<SfxType, string> = {
  card: '/audio/effects/card.mp3',
  hero: '/audio/effects/hero.mp3',
  spy: '/audio/effects/spy.mp3',
  medic: '/audio/effects/med.mp3',
  horn: '/audio/effects/horn.mp3',
  morale: '/audio/effects/moral.mp3',
  bond: '/audio/effects/ally.mp3',
  muster: '/audio/effects/common2.mp3',
  scorch: '/audio/effects/scorch.mp3',
  frost: '/audio/effects/cold.mp3',
  fog: '/audio/effects/fog.mp3',
  rain: '/audio/effects/rain.mp3',
  clear: '/audio/effects/clear.mp3',
  redraw: '/audio/effects/redraw.mp3',
  pass: '/audio/effects/resilience.mp3',
  turn_me: '/audio/effects/turn_me.mp3',
  turn_op: '/audio/effects/turn_op.mp3',
  round_win: '/audio/effects/round_win.mp3',
  round_lose: '/audio/effects/round_lose.mp3',
  game_win: '/audio/effects/game_win.mp3',
  game_lose: '/audio/effects/game_lose.mp3',
  game_start: '/audio/effects/game_start.mp3',
  decoy: '/audio/effects/seize.mp3',
};

class SoundManager {
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicVolume = 0.28;
  private sfxVolume = 0.55;
  private currentTrackIdx = 0;
  private musicEl: HTMLAudioElement | null = null;
  private musicStarted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const savedSfx = localStorage.getItem('gwent_sfx');
      const savedMusic = localStorage.getItem('gwent_music');
      if (savedSfx !== null) this.sfxEnabled = savedSfx === 'true';
      if (savedMusic !== null) this.musicEnabled = savedMusic === 'true';
    }
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public toggleSfx(): boolean {
    this.sfxEnabled = !this.sfxEnabled;
    localStorage.setItem('gwent_sfx', String(this.sfxEnabled));
    return this.sfxEnabled;
  }

  public toggleMusic(): boolean {
    this.musicEnabled = !this.musicEnabled;
    localStorage.setItem('gwent_music', String(this.musicEnabled));
    if (this.musicEnabled) {
      this.ensureMusicPlaying();
    } else if (this.musicEl) {
      this.musicEl.pause();
    }
    return this.musicEnabled;
  }

  public ensureMusicPlaying(): void {
    if (!this.musicEnabled || typeof Audio === 'undefined') return;
    if (!this.musicEl) {
      this.musicEl = new Audio(MUSIC_TRACKS[this.currentTrackIdx]);
      this.musicEl.volume = this.musicVolume;
      this.musicEl.addEventListener('ended', () => {
        this.currentTrackIdx = (this.currentTrackIdx + 1) % MUSIC_TRACKS.length;
        if (this.musicEl) {
          this.musicEl.src = MUSIC_TRACKS[this.currentTrackIdx]!;
          if (this.musicEnabled) {
            void this.musicEl.play().catch(() => {});
          }
        }
      });
    }
    if (this.musicEl.paused || !this.musicStarted) {
      this.musicStarted = true;
      void this.musicEl.play().catch(() => {
        // Autoplay blocked until next user gesture
        this.musicStarted = false;
      });
    }
  }

  public playSfx(type: SfxType): void {
    if (!this.sfxEnabled || typeof Audio === 'undefined') return;
    const src = SFX_MAP[type];
    if (!src) return;
    try {
      const audio = new Audio(src);
      audio.volume = this.sfxVolume;
      void audio.play().catch(() => {});
    } catch {
      // Ignore playback errors in headless environments
    }
  }
}

export const soundManager = new SoundManager();
