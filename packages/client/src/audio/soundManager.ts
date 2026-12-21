import type { SfxType } from '@gwent/shared';

const MUSIC_TRACKS = [
  '/audio/music/TavernMusic.mp3',
  '/audio/music/AStoryYou.mp3',
  '/audio/music/MustyScent.mp3',
];

export type UiSfxType =
  | SfxType
  | 'ui_card'
  | 'ui_card_bank'
  | 'common_close'
  | 'common_ranged'
  | 'common_siege'
  | 'draw'
  | 'discard'
  | 'mardroeme'
  | 'round1_start'
  | 'game_opening'
  | 'menu_opening'
  | 'warning';

const SFX_MAP: Record<UiSfxType, string> = {
  card: '/audio/sfx/common_close.mp3',
  common_close: '/audio/sfx/common_close.mp3',
  common_ranged: '/audio/sfx/common_ranged.mp3',
  common_siege: '/audio/sfx/common_siege.mp3',
  hero: '/audio/sfx/hero.mp3',
  spy: '/audio/sfx/spy.mp3',
  medic: '/audio/sfx/medic.mp3',
  horn: '/audio/sfx/horn.mp3',
  morale: '/audio/sfx/morale.mp3',
  bond: '/audio/sfx/bond.mp3',
  muster: '/audio/sfx/muster.mp3',
  scorch: '/audio/sfx/scorch.mp3',
  frost: '/audio/sfx/frost.mp3',
  fog: '/audio/sfx/fog.mp3',
  rain: '/audio/sfx/rain.mp3',
  clear: '/audio/sfx/clear.mp3',
  mardroeme: '/audio/sfx/mardroeme.mp3',
  redraw: '/audio/sfx/redraw.mp3',
  pass: '/audio/sfx/pass.mp3',
  turn_me: '/audio/sfx/turn_me.mp3',
  turn_op: '/audio/sfx/turn_op.mp3',
  round_win: '/audio/sfx/round_win.mp3',
  round_lose: '/audio/sfx/round_lose.mp3',
  round1_start: '/audio/sfx/round1_start.mp3',
  game_win: '/audio/sfx/game_win.mp3',
  game_lose: '/audio/sfx/game_lose.mp3',
  game_start: '/audio/sfx/game_start.mp3',
  game_opening: '/audio/sfx/game_opening.mp3',
  menu_opening: '/audio/sfx/menu_opening.mp3',
  decoy: '/audio/sfx/decoy.mp3',
  draw: '/audio/sfx/draw.mp3',
  discard: '/audio/sfx/discard.mp3',
  ui_card: '/audio/sfx/ui_card.mp3',
  ui_card_bank: '/audio/sfx/ui_card_bank.mp3',
  warning: '/audio/sfx/warning.mp3',
};

class SoundManager {
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicVolume = 0.25;
  private sfxVolume = 0.6;
  private currentTrackIdx = 0;
  private musicEl: HTMLAudioElement | null = null;
  private musicStarted = false;
  private readonly sfxPool = new Map<UiSfxType, HTMLAudioElement>();
  private readonly lastPlayedAt = new Map<UiSfxType, number>();

  constructor() {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function') {
        const savedSfx = window.localStorage.getItem('gwent_sfx');
        const savedMusic = window.localStorage.getItem('gwent_music');
        if (savedSfx !== null) this.sfxEnabled = savedSfx === 'true';
        if (savedMusic !== null) this.musicEnabled = savedMusic === 'true';
      }
    } catch {
      // ignore storage errors in restricted environments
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
        this.musicStarted = false;
      });
    }
  }

  public playSfx(type: UiSfxType): void {
    if (!this.sfxEnabled || typeof Audio === 'undefined') return;
    const src = SFX_MAP[type];
    if (!src) return;

    const now = Date.now();
    const cooldownMs = type === 'ui_card' ? 75 : 40;
    const prev = this.lastPlayedAt.get(type) ?? 0;
    if (now - prev < cooldownMs) return;
    this.lastPlayedAt.set(type, now);

    try {
      let audio = this.sfxPool.get(type);
      if (!audio) {
        audio = new Audio(src);
        audio.volume = this.sfxVolume;
        this.sfxPool.set(type, audio);
      } else {
        audio.currentTime = 0;
      }
      void audio.play().catch(() => {});
    } catch {
      // Ignore in headless environments
    }
  }
}

export const soundManager = new SoundManager();
