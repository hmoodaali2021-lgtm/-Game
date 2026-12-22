export type SoundEffect =
  | 'click'
  | 'nav'
  | 'toggle'
  | 'confirm'
  | 'error'
  | 'coin'
  | 'diplomacy'
  | 'turn'
  | 'war_alert'
  | 'artillery'
  | 'jet'
  | 'naval_horn'
  | 'radar'
  | 'deploy'
  | 'arms_order'
  | 'exercise'
  | 'peace'
  | 'cheat';

export type AmbientMode = 'off' | 'command' | 'war';

const STORAGE_ENABLED = 'wn_sound_enabled';
const STORAGE_VOLUME = 'wn_sound_volume';
const STORAGE_AMBIENT = 'wn_sound_ambient';

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let ambientNodes: { stop: () => void } | null = null;
let lastClickMs = 0;

function readStorageBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return fallback;
    return v === 'true';
  } catch {
    return fallback;
  }
}

function readStorageNum(key: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
  } catch {
    return fallback;
  }
}

let enabled = typeof window !== 'undefined' ? readStorageBool(STORAGE_ENABLED, true) : true;
let volume = typeof window !== 'undefined' ? readStorageNum(STORAGE_VOLUME, 0.65) : 0.65;
let ambientMode: AmbientMode = typeof window !== 'undefined'
  ? ((localStorage.getItem(STORAGE_AMBIENT) as AmbientMode) || 'off')
  : 'off';

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = enabled ? volume : 0;
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export function isSoundEnabled(): boolean {
  return enabled;
}

export function getSoundVolume(): number {
  return volume;
}

export function getAmbientMode(): AmbientMode {
  return ambientMode;
}

export function setSoundEnabled(next: boolean): void {
  enabled = next;
  try {
    localStorage.setItem(STORAGE_ENABLED, String(next));
  } catch {
    // ignore storage quota errors
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(enabled ? volume : 0, audioCtx.currentTime, 0.03);
  }
  if (!enabled) {
    stopAmbient();
  } else if (ambientMode !== 'off') {
    startAmbient(ambientMode);
  }
}

export function setSoundVolume(next: number): void {
  volume = Math.max(0, Math.min(1, next));
  try {
    localStorage.setItem(STORAGE_VOLUME, String(volume));
  } catch {
    // ignore
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(enabled ? volume : 0, audioCtx.currentTime, 0.03);
  }
}

function stopAmbient(): void {
  if (ambientNodes) {
    ambientNodes.stop();
    ambientNodes = null;
  }
}

function startAmbient(mode: AmbientMode): void {
  stopAmbient();
  if (!enabled || mode === 'off') return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  const ambGain = ctx.createGain();
  ambGain.gain.value = mode === 'war' ? 0.09 : 0.045;
  ambGain.connect(masterGain);

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sawtooth';
  osc2.type = 'triangle';
  osc1.frequency.value = mode === 'war' ? 46 : 55;
  osc2.frequency.value = mode === 'war' ? 69.3 : 82.4;

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = mode === 'war' ? 140 : 110;

  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  lfo.frequency.value = mode === 'war' ? 0.25 : 0.12;
  lfoGain.gain.value = mode === 'war' ? 45 : 22;
  lfo.connect(lfoGain);
  lfoGain.connect(filter.frequency);

  osc1.connect(filter);
  osc2.connect(filter);
  filter.connect(ambGain);

  osc1.start();
  osc2.start();
  lfo.start();

  let rumbleTimer: number | null = null;
  if (mode === 'war') {
    rumbleTimer = window.setInterval(() => {
      if (!enabled || ambientMode !== 'war') return;
      const c = ensureContext();
      if (!c || !masterGain) return;
      const now = c.currentTime;
      const n = c.createBufferSource();
      n.buffer = createNoiseBuffer(c, 1.4);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(160, now);
      lp.frequency.exponentialRampToValueAtTime(42, now + 1.3);
      const g = c.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.08, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.35);
      n.connect(lp);
      lp.connect(g);
      g.connect(masterGain);
      n.start(now);
      n.stop(now + 1.4);
    }, 6500);
  }

  ambientNodes = {
    stop: () => {
      try {
        osc1.stop();
        osc2.stop();
        lfo.stop();
        ambGain.disconnect();
      } catch {
        // already stopped
      }
      if (rumbleTimer !== null) window.clearInterval(rumbleTimer);
    },
  };
}

export function setAmbientMode(mode: AmbientMode): void {
  ambientMode = mode;
  try {
    localStorage.setItem(STORAGE_AMBIENT, mode);
  } catch {
    // ignore
  }
  if (mode === 'off' || !enabled) {
    stopAmbient();
  } else {
    startAmbient(mode);
  }
}

export function unlockAudio(): void {
  const ctx = ensureContext();
  if (ctx && enabled && ambientMode !== 'off' && !ambientNodes) {
    startAmbient(ambientMode);
  }
}

export function playSound(effect: SoundEffect): void {
  if (!enabled || volume <= 0.001) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  const now = ctx.currentTime;

  switch (effect) {
    case 'click': {
      // Crisp mechanical tactile button tick
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.042);
      break;
    }
    case 'nav': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.055);
      g.gain.setValueAtTime(0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.075);
      break;
    }
    case 'toggle': {
      [520, 740].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.045;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.055);
      });
      break;
    }
    case 'confirm': {
      [440, 554.37, 659.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.055;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.13, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.25);
      });
      break;
    }
    case 'error': {
      [210, 165].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 600;
        const t = now + i * 0.095;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        osc.connect(lp);
        lp.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.095);
      });
      break;
    }
    case 'coin': {
      [987.77, 1318.51].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const t = now + i * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.3);
      });
      break;
    }
    case 'diplomacy': {
      [587.33, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const t = now + i * 0.09;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.12, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
        osc.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.36);
      });
      break;
    }
    case 'turn': {
      // Crisp command-desk stamp + soft chime
      const n = ctx.createBufferSource();
      n.buffer = createNoiseBuffer(ctx, 0.09);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(masterGain);
      n.start(now);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);
      og.gain.setValueAtTime(0.22, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(og);
      og.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.13);
      break;
    }
    case 'war_alert': {
      // Urgent military klaxon + deep horn swell
      for (let i = 0; i < 2; i++) {
        const t = now + i * 0.38;
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(420, t);
        osc.frequency.linearRampToValueAtTime(640, t + 0.18);
        osc.frequency.linearRampToValueAtTime(390, t + 0.34);
        lp.type = 'lowpass';
        lp.frequency.value = 1350;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.22, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(lp);
        lp.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + 0.37);
      }
      // Sub brass impact
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sawtooth';
      const slp = ctx.createBiquadFilter();
      slp.type = 'lowpass';
      slp.frequency.value = 260;
      sub.frequency.setValueAtTime(73.4, now);
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.28, now + 0.08);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      sub.connect(slp);
      slp.connect(sg);
      sg.connect(masterGain);
      sub.start(now);
      sub.stop(now + 1.0);
      break;
    }
    case 'artillery': {
      // Heavy cannon blast + rolling echo
      const punch = ctx.createOscillator();
      const pg = ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(140, now);
      punch.frequency.exponentialRampToValueAtTime(30, now + 0.28);
      pg.gain.setValueAtTime(0.45, now);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      punch.connect(pg);
      pg.connect(masterGain);
      punch.start(now);
      punch.stop(now + 0.38);

      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 1.35);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + 1.15);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.38, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.3);
      noise.connect(lp);
      lp.connect(ng);
      ng.connect(masterGain);
      noise.start(now);
      noise.stop(now + 1.35);
      break;
    }
    case 'jet': {
      // Sweeping supersonic fighter flyby
      const noise = ctx.createBufferSource();
      noise.buffer = createNoiseBuffer(ctx, 1.45);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(220, now);
      bp.frequency.exponentialRampToValueAtTime(2100, now + 0.45);
      bp.frequency.exponentialRampToValueAtTime(260, now + 1.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.42);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
      noise.connect(bp);
      bp.connect(g);
      g.connect(masterGain);
      noise.start(now);
      noise.stop(now + 1.45);

      const whine = ctx.createOscillator();
      const wg = ctx.createGain();
      whine.type = 'sine';
      whine.frequency.setValueAtTime(980, now);
      whine.frequency.exponentialRampToValueAtTime(420, now + 1.2);
      wg.gain.setValueAtTime(0.001, now);
      wg.gain.linearRampToValueAtTime(0.07, now + 0.4);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
      whine.connect(wg);
      wg.connect(masterGain);
      whine.start(now);
      whine.stop(now + 1.3);
      break;
    }
    case 'naval_horn': {
      // Resonant warship foghorn
      const freqs = [65.41, 98.0, 130.81];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.linearRampToValueAtTime(f * 0.97, now + 1.25);
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        const amp = idx === 0 ? 0.2 : idx === 1 ? 0.14 : 0.08;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(amp, now + 0.18);
        g.gain.setValueAtTime(amp * 0.9, now + 0.85);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
        osc.connect(lp);
        lp.connect(g);
        g.connect(masterGain!);
        osc.start(now);
        osc.stop(now + 1.5);
      });
      break;
    }
    case 'radar': {
      // Crisp air-defense / sonar ping
      [1480, 1480].forEach((freq, i) => {
        const t = now + i * 0.34;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.3);
      });
      break;
    }
    case 'deploy': {
      // Tactical radio chirp + lock-in metallic thud
      const radio = ctx.createOscillator();
      const rg = ctx.createGain();
      radio.type = 'square';
      const rlp = ctx.createBiquadFilter();
      rlp.type = 'bandpass';
      rlp.frequency.value = 1800;
      radio.frequency.setValueAtTime(1650, now);
      radio.frequency.setValueAtTime(2150, now + 0.045);
      rg.gain.setValueAtTime(0.09, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      radio.connect(rlp);
      rlp.connect(rg);
      rg.connect(masterGain);
      radio.start(now);
      radio.stop(now + 0.11);

      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(190, now + 0.09);
      thud.frequency.exponentialRampToValueAtTime(52, now + 0.26);
      tg.gain.setValueAtTime(0.28, now + 0.09);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      thud.connect(tg);
      tg.connect(masterGain);
      thud.start(now + 0.09);
      thud.stop(now + 0.3);
      break;
    }
    case 'arms_order': {
      // Heavy metallic breech / crate lock
      [0, 0.08].forEach((offset, i) => {
        const t = now + offset;
        const n = ctx.createBufferSource();
        n.buffer = createNoiseBuffer(ctx, 0.06);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = i === 0 ? 1200 : 720;
        bp.Q.value = 2.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.24, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
        n.connect(bp);
        bp.connect(g);
        g.connect(masterGain!);
        n.start(t);
        n.stop(t + 0.06);
      });
      const lock = ctx.createOscillator();
      const lg = ctx.createGain();
      lock.type = 'triangle';
      lock.frequency.setValueAtTime(340, now + 0.16);
      lock.frequency.exponentialRampToValueAtTime(95, now + 0.29);
      lg.gain.setValueAtTime(0.2, now + 0.16);
      lg.gain.exponentialRampToValueAtTime(0.001, now + 0.31);
      lock.connect(lg);
      lg.connect(masterGain);
      lock.start(now + 0.16);
      lock.stop(now + 0.32);
      break;
    }
    case 'exercise': {
      // Rhythmic military snare cadence + distant shot
      [0, 0.14, 0.22, 0.36, 0.5].forEach((offset, idx) => {
        const t = now + offset;
        const n = ctx.createBufferSource();
        n.buffer = createNoiseBuffer(ctx, 0.07);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = idx % 2 === 0 ? 900 : 1400;
        const g = ctx.createGain();
        g.gain.setValueAtTime(idx === 4 ? 0.22 : 0.14, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        n.connect(hp);
        hp.connect(g);
        g.connect(masterGain!);
        n.start(t);
        n.stop(t + 0.07);
      });
      const boom = ctx.createOscillator();
      const bg = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(110, now + 0.56);
      boom.frequency.exponentialRampToValueAtTime(38, now + 0.85);
      bg.gain.setValueAtTime(0.26, now + 0.56);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      boom.connect(bg);
      bg.connect(masterGain);
      boom.start(now + 0.56);
      boom.stop(now + 0.9);
      break;
    }
    case 'peace': {
      // Warm brass triad chord for treaties / peace
      [261.63, 329.63, 392.0, 523.25].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.09;
        osc.frequency.setValueAtTime(freq, t);
        lp.type = 'lowpass';
        lp.frequency.value = 1600;
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.14, t + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(lp);
        lp.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.68);
      });
      break;
    }
    case 'cheat': {
      // Crisp sandbox override arpeggio
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const t = now + i * 0.045;
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.11, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(g);
        g.connect(masterGain!);
        osc.start(t);
        osc.stop(t + 0.24);
      });
      break;
    }
  }
}

export function attachGlobalClickSounds(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onPointerDown = (ev: PointerEvent) => {
    unlockAudio();
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const interactive = target.closest('button, [role="button"], select, summary');
    if (!interactive) return;
    if (interactive.hasAttribute('disabled') || interactive.hasAttribute('data-silent')) return;
    const now = performance.now();
    if (now - lastClickMs < 45) return;
    lastClickMs = now;
    const customSfx = interactive.getAttribute('data-sfx') as SoundEffect | null;
    if (customSfx) {
      playSound(customSfx);
      return;
    }
    playSound('click');
  };
  const onKeyDown = () => unlockAudio();
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeyDown, true);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('keydown', onKeyDown, true);
  };
}
