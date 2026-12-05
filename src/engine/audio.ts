import { MageGender, SpellSchool, SpellTier, TensionLevel } from '../types/game';

const SPEED_OF_SOUND_MS = 343;
const ENEMY_CHANT_MAX_DIST_M = 20;
const ENEMY_CAST_MAX_DIST_M = 46;

const SCHOOL_FREQ: Record<SpellSchool, number> = {
  Ember: 82.4,
  Tide: 98.0,
  Storm: 110.0,
  Root: 73.4,
  Umbra: 61.7,
  Chrono: 123.5,
  Gravity: 49.0,
  Spirit: 130.8,
  Sonic: 146.8,
  Crystal: 164.8,
  Iron: 69.3,
  Aether: 116.5,
};

// Human vocal-tract vowel formant frequencies [F1, F2, F3] in Hz for scary ritual chanting
const VOWEL_FORMANTS: Record<string, [number, number, number]> = {
  a: [700, 1180, 2500],
  e: [480, 1820, 2550],
  i: [310, 2180, 2900],
  o: [460, 820, 2400],
  u: [320, 740, 2250],
};

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function buildCathedralImpulse(ctx: AudioContext, seconds = 2.6, decay = 2.8): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const early = i < ctx.sampleRate * 0.055 ? (i % 640 < 24 ? 0.45 : 0.08) : 0;
      const tail = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      data[i] = (tail * 0.72 + early * (Math.random() * 2 - 1)) * 0.48;
    }
  }
  return impulse;
}

export class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muffleFilter: BiquadFilterNode | null = null;
  private cathedralSend: GainNode | null = null;
  private cathedralConvolver: ConvolverNode | null = null;
  private cathedralWetGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private volume = 0.65;
  private lastPulseTime = 0;

  // Cached real dark sorceress/archmage chant buffers from /api/voice/chant
  private chantCache = new Map<string, AudioBuffer>();
  private pendingFetches = new Map<string, Promise<AudioBuffer | null>>();
  private ttsUnavailable = false;
  private activePlayerNodes: AudioScheduledSourceNode[] = [];
  private lastEnemyChantMs = 0;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupGraph();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private setupGraph(): void {
    if (!this.ctx) return;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume;

    this.muffleFilter = this.ctx.createBiquadFilter();
    this.muffleFilter.type = 'lowpass';
    this.muffleFilter.frequency.value = 18000;

    // Dark stone cathedral reverb bus
    this.cathedralSend = this.ctx.createGain();
    this.cathedralSend.gain.value = 1.0;

    this.cathedralConvolver = this.ctx.createConvolver();
    this.cathedralConvolver.buffer = buildCathedralImpulse(this.ctx, 2.7, 2.7);

    const reverbTone = this.ctx.createBiquadFilter();
    reverbTone.type = 'lowpass';
    reverbTone.frequency.value = 1750;

    this.cathedralWetGain = this.ctx.createGain();
    this.cathedralWetGain.gain.value = 0.52;

    this.cathedralSend.connect(this.cathedralConvolver);
    this.cathedralConvolver.connect(reverbTone);
    reverbTone.connect(this.cathedralWetGain);
    this.cathedralWetGain.connect(this.muffleFilter);

    this.muffleFilter.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    // Subtle dark atmospheric drone
    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'triangle';
    this.droneOsc.frequency.value = 55;
    const droneLp = this.ctx.createBiquadFilter();
    droneLp.type = 'lowpass';
    droneLp.frequency.value = 125;
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.0;

    this.droneOsc.connect(droneLp);
    droneLp.connect(this.droneGain);
    this.droneGain.connect(this.muffleFilter);
    this.droneOsc.start();
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  prewarmChants(
    chants: Array<{ chantText: string; school: SpellSchool; tier: SpellTier; gender?: MageGender }>,
  ): void {
    if (this.ttsUnavailable) return;
    let delayMs = 260;
    for (const item of chants) {
      if (!item.chantText) continue;
      const g = item.gender || 'female';
      const key = `${g}:0:${item.tier}:${item.school}:${item.chantText.toLowerCase()}`;
      if (this.chantCache.has(key) || this.pendingFetches.has(key)) continue;
      setTimeout(() => {
        if (!this.ttsUnavailable) {
          this.fetchChantBuffer(item.chantText, item.school, item.tier, g, 0).catch(() => {});
        }
      }, delayMs);
      delayMs += 520;
    }
  }

  private async fetchChantBuffer(
    chantText: string,
    school: SpellSchool,
    tier: SpellTier,
    gender: MageGender,
    voiceVariant: number,
  ): Promise<AudioBuffer | null> {
    if (this.ttsUnavailable) return null;
    const key = `${gender}:${voiceVariant}:${tier}:${school}:${chantText.toLowerCase()}`;
    const existing = this.chantCache.get(key);
    if (existing) return existing;
    const pending = this.pendingFetches.get(key);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const res = await fetch('/api/voice/chant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chantText, school, tier, gender, voiceVariant }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { audioBase64?: string | null; fallback?: boolean };
        if (!data.audioBase64) {
          if (data.fallback) this.ttsUnavailable = true;
          return null;
        }
        this.unlock();
        if (!this.ctx) return null;
        const arrBuf = base64ToArrayBuffer(data.audioBase64);
        const decoded = await this.ctx.decodeAudioData(arrBuf.slice(0));
        this.chantCache.set(key, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.pendingFetches.delete(key);
      }
    })();

    this.pendingFetches.set(key, promise);
    return promise;
  }

  private stopActivePlayerVoice(): void {
    for (const src of this.activePlayerNodes) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.activePlayerNodes = [];
  }

  private createSpatialOut(distanceMeters: number, pan: number, isPlayer: boolean): AudioNode | null {
    if (!this.ctx || !this.muffleFilter || !this.cathedralSend) return null;
    const input = this.ctx.createGain();
    const prox = isPlayer ? 1.0 : Math.max(0, 1 - distanceMeters / ENEMY_CHANT_MAX_DIST_M);

    // Distance atmospheric low-pass muffle: close player is crisp, distant enemy is dark & muffled
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = isPlayer ? 12000 : 580 + prox * 1750;

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = isPlayer ? 0 : Math.max(-0.92, Math.min(0.92, pan));

    const dry = this.ctx.createGain();
    dry.gain.value = isPlayer ? 0.92 : 0.32 * prox;

    const wet = this.ctx.createGain();
    wet.gain.value = isPlayer ? 0.45 : 0.72 * prox;

    input.connect(lp);
    lp.connect(panner);
    panner.connect(dry);
    panner.connect(wet);
    dry.connect(this.muffleFilter);
    wet.connect(this.cathedralSend);
    return input;
  }

  private playDecodedDarkVoice(
    buf: AudioBuffer,
    tier: SpellTier,
    gender: MageGender,
    gainScale: number,
    isPlayer: boolean,
    distanceMeters: number,
    pan: number,
  ): void {
    if (!this.ctx) return;
    const spatialOut = this.createSpatialOut(distanceMeters, pan, isPlayer);
    if (!spatialOut) return;
    if (isPlayer) this.stopActivePlayerVoice();

    const now = this.ctx.currentTime;
    const baseRate = gender === 'female' ? 0.92 : 0.84;
    const rate = tier === 'UltraMax' ? baseRate - 0.08 : tier === 'God' ? baseRate - 0.04 : baseRate;

    const mainSrc = this.ctx.createBufferSource();
    mainSrc.buffer = buf;
    mainSrc.playbackRate.value = rate;

    const chestBoost = this.ctx.createBiquadFilter();
    chestBoost.type = 'lowshelf';
    chestBoost.frequency.value = gender === 'female' ? 230 : 170;
    chestBoost.gain.value = 6.0;

    const voiceGain = this.ctx.createGain();
    voiceGain.gain.value = 0.92 * gainScale;

    mainSrc.connect(chestBoost);
    chestBoost.connect(voiceGain);
    voiceGain.connect(spatialOut);
    mainSrc.start(now);

    // Scary ghostly shadow-double pitched down in the dark cathedral reverb
    const shadowSrc = this.ctx.createBufferSource();
    shadowSrc.buffer = buf;
    shadowSrc.playbackRate.value = rate * (gender === 'female' ? 0.8 : 0.74);

    const shadowLp = this.ctx.createBiquadFilter();
    shadowLp.type = 'lowpass';
    shadowLp.frequency.value = gender === 'female' ? 680 : 440;

    const shadowGain = this.ctx.createGain();
    shadowGain.gain.value = (tier === 'UltraMax' ? 0.42 : 0.24) * gainScale;

    shadowSrc.connect(shadowLp);
    shadowLp.connect(shadowGain);
    shadowGain.connect(spatialOut);
    shadowSrc.start(now + 0.06);

    if (isPlayer) this.activePlayerNodes = [mainSrc, shadowSrc];
  }

  /**
   * Scary Procedural Dark-Ritual Vocal Formant Engine (ZERO robotic browser speechSynthesis!).
   * Synthesizes haunting, ominous Old-Veyric / Latin syllabic whispers & cathedral chants
   * directly from the incantation syllables using real vocal-tract F1/F2/F3 formants + breath sibilance.
   */
  private synthesizeDarkRitualChant(
    chantText: string,
    school: SpellSchool,
    tier: SpellTier,
    durationSec: number,
    gender: MageGender,
    variant: number,
    gainScale: number,
    isPlayer: boolean,
    distanceMeters: number,
    pan: number,
  ): void {
    if (!this.ctx) return;
    const spatialOut = this.createSpatialOut(distanceMeters, pan, isPlayer);
    if (!spatialOut) return;
    if (isPlayer) this.stopActivePlayerVoice();

    const now = this.ctx.currentTime;
    const clean = chantText.toLowerCase().replace(/[^a-z\s-]/g, '');
    const tokens = clean.split(/[\s-]+/).filter(Boolean).slice(0, 6);
    const sylCount = Math.max(2, Math.min(5, tokens.length || 3));
    const totalDur = Math.max(0.55, Math.min(2.6, durationSec * 0.92));
    const stepDur = totalDur / sylCount;

    // Female sorceress: chilling dark contralto (~172-196Hz). Male archmage: sepulchral bass (~82-98Hz).
    const baseF0 =
      gender === 'female'
        ? (174 + variant * 11) * (tier === 'UltraMax' ? 0.9 : 1.0)
        : (84 + variant * 7) * (tier === 'UltraMax' ? 0.9 : 1.0);

    const startedNodes: AudioScheduledSourceNode[] = [];

    for (let i = 0; i < sylCount; i++) {
      const token = tokens[i % tokens.length] || 'vael';
      const vowelMatch = token.match(/[aeiou]/);
      const vowel = vowelMatch ? vowelMatch[0] : 'a';
      const [f1, f2, f3] = VOWEL_FORMANTS[vowel] || VOWEL_FORMANTS.a;
      const formantScale = gender === 'female' ? 1.12 : 0.88;

      const t0 = now + i * stepDur;
      const sylDur = stepDur * 0.88;
      // Scary liturgical intonation contour: rises slightly then drops ominously on final syllable
      const pitchContour = i === sylCount - 1 ? 0.86 : i === 0 ? 1.04 : 0.98 + (i % 2) * 0.04;
      const f0 = baseF0 * pitchContour;

      // 1) Breathy consonant onset whisper (sh / kh / th / v)
      const hasSibilant = /^[skvtzrnmh]/.test(token);
      if (hasSibilant) {
        const cons = this.createNoiseSource(0.085, (t) => Math.sin(t * Math.PI));
        if (cons) {
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'bandpass';
          hp.frequency.value = token.startsWith('s') || token.startsWith('z') ? 3800 : 1450;
          hp.Q.value = 2.4;
          const cg = this.ctx.createGain();
          cg.gain.setValueAtTime(0.14 * gainScale, t0);
          cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
          cons.connect(hp);
          hp.connect(cg);
          cg.connect(spatialOut);
          cons.start(t0);
          startedNodes.push(cons);
        }
      }

      // 2) Glottal vocal cords (sawtooth + sub-harmonic shadow voice) through F1/F2/F3 formant filters
      const glottal = this.ctx.createOscillator();
      glottal.type = 'sawtooth';
      glottal.frequency.setValueAtTime(f0 * 1.02, t0);
      glottal.frequency.exponentialRampToValueAtTime(f0 * 0.94, t0 + sylDur);

      const shadow = this.ctx.createOscillator();
      shadow.type = 'triangle';
      shadow.frequency.setValueAtTime(f0 * 0.5, t0);

      // Subtle eerie vibrato
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 4.8 + variant * 0.6;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = f0 * 0.018;
      lfo.connect(lfoGain);
      lfoGain.connect(glottal.frequency);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0005, t0);
      env.gain.linearRampToValueAtTime(0.32 * gainScale, t0 + 0.045);
      env.gain.setValueAtTime(0.28 * gainScale, t0 + sylDur * 0.68);
      env.gain.exponentialRampToValueAtTime(0.0008, t0 + sylDur);

      // Whispered breath layer mixed into formants for creepy human realism
      const breath = this.createNoiseSource(sylDur, (t) => Math.sin(t * Math.PI));
      const breathGain = this.ctx.createGain();
      breathGain.gain.value = 0.22;

      const mix = this.ctx.createGain();
      glottal.connect(mix);
      const shadowMix = this.ctx.createGain();
      shadowMix.gain.value = isPlayer ? 0.45 : 0.6;
      shadow.connect(shadowMix);
      shadowMix.connect(mix);
      if (breath) {
        breath.connect(breathGain);
        breathGain.connect(mix);
      }

      const formants: Array<[number, number, number]> = [
        [f1 * formantScale, 5.5, 1.0],
        [f2 * formantScale, 7.5, 0.58],
        [f3 * formantScale, 9.0, 0.24],
      ];
      for (const [freq, q, wt] of formants) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = Math.min(4800, freq);
        bp.Q.value = q;
        const fg = this.ctx.createGain();
        fg.gain.value = wt;
        mix.connect(bp);
        bp.connect(fg);
        fg.connect(env);
      }

      env.connect(spatialOut);
      glottal.start(t0);
      shadow.start(t0);
      lfo.start(t0);
      if (breath) breath.start(t0);
      glottal.stop(t0 + sylDur + 0.04);
      shadow.stop(t0 + sylDur + 0.04);
      lfo.stop(t0 + sylDur + 0.04);
      startedNodes.push(glottal, shadow, lfo);
    }

    // Player-exclusive unmistakable crystalline soul-resonance so you ALWAYS distinguish YOUR chant!
    if (isPlayer) {
      const sig = this.ctx.createOscillator();
      sig.type = 'sine';
      const sigFreq = (SCHOOL_FREQ[school] || 110) * 3;
      sig.frequency.setValueAtTime(sigFreq, now);
      sig.frequency.exponentialRampToValueAtTime(sigFreq * 1.12, now + totalDur);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.0005, now);
      sg.gain.linearRampToValueAtTime(0.038 * gainScale, now + 0.12);
      sg.gain.exponentialRampToValueAtTime(0.0005, now + totalDur);
      sig.connect(sg);
      sg.connect(spatialOut);
      sig.start(now);
      sig.stop(now + totalDur + 0.05);
      startedNodes.push(sig);
      this.activePlayerNodes = startedNodes;
    }
  }

  /**
   * Spatialized Dark Ritual Chanting Voice:
   * - Enemies beyond 20m are COMPLETELY SILENT.
   * - Nearby enemies (<20m) have very light, haunting, distance-muffled directional whispers.
   * - Player's own chant is clear, centered, commanding, and immediately distinct!
   */
  playDarkChant(
    chantText: string,
    school: SpellSchool,
    tier: SpellTier,
    durationSec: number,
    isPlayer = true,
    gender: MageGender = 'female',
    voiceVariant = 0,
    distanceMeters = 0,
    pan = 0,
  ): void {
    if (this.volume <= 0.01) return;

    // Hard spatial distance cutoff: NEVER hear mages chanting far away!
    if (!isPlayer && distanceMeters > ENEMY_CHANT_MAX_DIST_M) return;

    this.unlock();

    const nowMs = performance.now();
    // Prevent overlapping enemy chant soup — only 1 nearby rival chant every 2.2s
    if (!isPlayer) {
      const minGap = tier === 'UltraMax' || tier === 'God' ? 1400 : 2300;
      if (nowMs - this.lastEnemyChantMs < minGap) return;
      this.lastEnemyChantMs = nowMs;
    }

    const cleanChant = (chantText || 'Veyr-khor, aether morun').trim();
    const variant = Math.abs(voiceVariant) % 3;
    const key = `${gender}:${variant}:${tier}:${school}:${cleanChant.toLowerCase()}`;

    // Inverse-square distance falloff: nearby enemy chants are very light & haunting; player chant is bold & distinct
    const prox = isPlayer ? 1.0 : Math.max(0, 1 - distanceMeters / ENEMY_CHANT_MAX_DIST_M);
    const enemyCap = tier === 'UltraMax' ? 0.3 : tier === 'God' ? 0.24 : 0.16;
    const gainScale = isPlayer ? 0.82 : prox * prox * enemyCap;
    if (gainScale < 0.012) return;

    // Subtle school-colored arcane build-up texture (attenuated by distance!)
    this.playSchoolChargeSignature(school, tier, durationSec, gainScale * 0.65, distanceMeters, pan, isPlayer);

    const cached = this.chantCache.get(key);
    if (cached) {
      this.playDecodedDarkVoice(cached, tier, gender, gainScale, isPlayer, distanceMeters, pan);
      return;
    }

    // Immediate zero-latency scary vocal-formant ritual chant while server TTS caches in background
    this.synthesizeDarkRitualChant(
      cleanChant,
      school,
      tier,
      durationSec,
      gender,
      variant,
      gainScale,
      isPlayer,
      distanceMeters,
      pan,
    );

    if (!this.ttsUnavailable && (isPlayer || tier === 'UltraMax' || tier === 'God')) {
      this.fetchChantBuffer(cleanChant, school, tier, gender, variant).catch(() => {});
    }
  }

  /**
   * Grounded, Dark, Physical School Charge Bed (no cartoonish arcade beeps!)
   */
  private playSchoolChargeSignature(
    school: SpellSchool,
    tier: SpellTier,
    durationSec: number,
    gainScale: number,
    distanceMeters: number,
    pan: number,
    isPlayer: boolean,
  ): void {
    const out = this.createSpatialOut(distanceMeters, pan, isPlayer);
    if (!this.ctx || !out) return;
    const now = this.ctx.currentTime;
    const dur = Math.min(2.2, Math.max(0.28, durationSec));
    const base = SCHOOL_FREQ[school] || 73.4;
    const peak = (tier === 'UltraMax' ? 0.16 : tier === 'God' ? 0.11 : 0.065) * gainScale;

    if (school === 'Ember' || school === 'Storm' || school === 'Tide' || school === 'Umbra') {
      // Organic elemental air/flame/static/dark-wind swell
      const noise = this.createNoiseSource(dur, (t) => Math.pow(t, 0.8) * Math.sin(t * Math.PI));
      if (noise) {
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(school === 'Storm' ? 750 : school === 'Ember' ? 260 : 380, now);
        bp.frequency.exponentialRampToValueAtTime(school === 'Storm' ? 2100 : school === 'Umbra' ? 140 : 620, now + dur);
        bp.Q.value = school === 'Umbra' ? 4.0 : 2.2;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(peak * 1.4, now);
        ng.gain.exponentialRampToValueAtTime(0.0006, now + dur);
        noise.connect(bp);
        bp.connect(ng);
        ng.connect(out);
        noise.start(now);
      }
      return;
    }

    // Deep ominous harmonic resonance tailored per school
    const osc = this.ctx.createOscillator();
    osc.type = school === 'Gravity' || school === 'Iron' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(school === 'Gravity' ? base * 0.58 : base * 1.18, now + dur);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = school === 'Crystal' ? 920 : 420;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  private createNoiseSource(durationSec: number, shapeFn?: (t: number) => number): AudioBufferSourceNode | null {
    if (!this.ctx) return null;
    const len = Math.max(256, Math.floor(this.ctx.sampleRate * durationSec));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = shapeFn ? shapeFn(t) : Math.sin(t * Math.PI) * Math.exp(-t * 1.4);
      ch[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    return src;
  }

  /**
   * Grounded, Dark, Cinematic 12-School Spell Release SFX with Distance Attenuation!
   */
  playCast(school: SpellSchool, tier: SpellTier, distanceMeters = 0, pan = 0, isPlayer = true): void {
    if (!this.ctx || this.volume <= 0.01) return;
    if (!isPlayer && distanceMeters > ENEMY_CAST_MAX_DIST_M) return;

    const out = this.createSpatialOut(Math.min(distanceMeters * 0.45, ENEMY_CHANT_MAX_DIST_M - 1), pan, isPlayer);
    if (!out) return;

    const now = this.ctx.currentTime;
    const distAtten = isPlayer ? 1.0 : Math.max(0.08, 1 / (1 + distanceMeters * 0.065));
    const scale =
      (tier === 'UltraMax' ? 1.45 : tier === 'God' ? 1.2 : tier === 'Devastating' ? 1.0 : 0.78) * distAtten;

    switch (school) {
      case 'Ember': {
        // Deep roaring flame whoosh + sub-bass ignition punch
        const flame = this.createNoiseSource(0.52, (t) => Math.pow(Math.sin(t * Math.PI), 0.65));
        if (flame) {
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'bandpass';
          lp.frequency.setValueAtTime(480, now);
          lp.frequency.exponentialRampToValueAtTime(140, now + 0.5);
          lp.Q.value = 1.1;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.32 * scale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
          flame.connect(lp);
          lp.connect(g);
          g.connect(out);
          flame.start(now);
        }
        this.playSubPunch(now, 96, 34, 0.28 * scale, 0.32, out);
        break;
      }

      case 'Storm': {
        // Sharp atmospheric thunder snap + deep rolling thunder rumble
        const crack = this.createNoiseSource(0.22, (t) => Math.exp(-t * 9));
        if (crack) {
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 1400;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.36 * scale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
          crack.connect(hp);
          hp.connect(g);
          g.connect(out);
          crack.start(now);
        }
        const thunder = this.createNoiseSource(0.75, (t) => Math.exp(-t * 2.2));
        if (thunder) {
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(260, now + 0.04);
          lp.frequency.exponentialRampToValueAtTime(75, now + 0.75);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.34 * scale, now + 0.04);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
          thunder.connect(lp);
          lp.connect(g);
          g.connect(out);
          thunder.start(now + 0.04);
        }
        break;
      }

      case 'Tide': {
        // Heavy rushing glacial water surge + crisp ice fracture crack
        const wave = this.createNoiseSource(0.62, (t) => Math.sin(t * Math.PI));
        if (wave) {
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'bandpass';
          lp.frequency.setValueAtTime(240, now);
          lp.frequency.exponentialRampToValueAtTime(860, now + 0.24);
          lp.frequency.exponentialRampToValueAtTime(190, now + 0.62);
          lp.Q.value = 1.6;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.28 * scale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
          wave.connect(lp);
          lp.connect(g);
          g.connect(out);
          wave.start(now);
        }
        break;
      }

      case 'Gravity': {
        // Terrifying seismic cinema bass drop + low pressure vacuum
        this.playSubPunch(now, 130, 22, 0.44 * scale, 0.72, out);
        break;
      }

      case 'Iron': {
        // Heavy dark forged-steel anvil strike (inharmonic metallic clang)
        [1.0, 1.54, 2.31, 3.18].forEach((ratio, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = 185 * ratio;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime((0.16 / (idx + 1)) * scale, now);
          g.gain.exponentialRampToValueAtTime(0.0008, now + 0.52 / (idx * 0.4 + 1));
          osc.connect(g);
          g.connect(out);
          osc.start(now);
          osc.stop(now + 0.56);
        });
        this.playSubPunch(now, 110, 40, 0.24 * scale, 0.25, out);
        break;
      }

      case 'Crystal': {
        // Sharp high-frequency glass/quartz fracture burst (NO arcade melody!)
        const shatter = this.createNoiseSource(0.32, (t) => Math.exp(-t * 6.5));
        if (shatter) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 3400;
          bp.Q.value = 3.2;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.24 * scale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
          shatter.connect(bp);
          bp.connect(g);
          g.connect(out);
          shatter.start(now);
        }
        [1046, 1568, 2217].forEach((freq, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.055 * scale, now + idx * 0.018);
          g.gain.exponentialRampToValueAtTime(0.0005, now + 0.34);
          osc.connect(g);
          g.connect(out);
          osc.start(now + idx * 0.018);
          osc.stop(now + 0.38);
        });
        break;
      }

      case 'Sonic': {
        // Deep tolling iron cathedral bell shockwave
        [110, 220, 264, 330].forEach((freq, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime((0.2 / (idx + 1)) * scale, now);
          g.gain.exponentialRampToValueAtTime(0.0006, now + 0.88);
          osc.connect(g);
          g.connect(out);
          osc.start(now);
          osc.stop(now + 0.92);
        });
        break;
      }

      case 'Umbra': {
        // Dark void implosion hiss + low dread sweep
        const hiss = this.createNoiseSource(0.55, (t) => Math.sin(t * Math.PI));
        if (hiss) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1600, now);
          bp.frequency.exponentialRampToValueAtTime(220, now + 0.55);
          bp.Q.value = 3.5;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.24 * scale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
          hiss.connect(bp);
          bp.connect(g);
          g.connect(out);
          hiss.start(now);
        }
        this.playSubPunch(now, 74, 28, 0.28 * scale, 0.45, out);
        break;
      }

      case 'Root': {
        // Cracking ancient timber & ripping vine whip
        const whip = this.createNoiseSource(0.36, (t) => Math.exp(-t * 4.5));
        if (whip) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(320, now);
          bp.frequency.exponentialRampToValueAtTime(1250, now + 0.14);
          bp.frequency.exponentialRampToValueAtTime(210, now + 0.36);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.28 * scale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
          whip.connect(bp);
          bp.connect(g);
          g.connect(out);
          whip.start(now);
        }
        break;
      }

      case 'Chrono': {
        // Deep mechanical pendulum click + dark time-warp pitch bend
        this.playSubPunch(now, 240, 62, 0.24 * scale, 0.42, out);
        break;
      }

      case 'Spirit':
      case 'Aether':
      default: {
        // Haunting dark minor cathedral chord swell + sub shock
        [110, 130.8, 164.8].forEach((freq, idx) => {
          if (!this.ctx) return;
          const osc = this.ctx.createOscillator();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 650;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime((0.12 - idx * 0.02) * scale, now + 0.08);
          g.gain.exponentialRampToValueAtTime(0.0006, now + 0.65);
          osc.connect(lp);
          lp.connect(g);
          g.connect(out);
          osc.start(now);
          osc.stop(now + 0.68);
        });
        this.playSubPunch(now, 92, 32, 0.24 * scale, 0.38, out);
        break;
      }
    }
  }

  private playSubPunch(
    start: number,
    startHz: number,
    endHz: number,
    gainPeak: number,
    dur: number,
    out: AudioNode,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, endHz), start + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, start);
    g.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(start);
    osc.stop(start + dur + 0.04);
  }

  playImpact(distanceMeters: number, power: number, school: SpellSchool): void {
    if (!this.ctx || !this.muffleFilter || !this.cathedralSend || this.volume <= 0.01) return;
    if (distanceMeters > 58) return;
    const delay = Math.min(0.35, distanceMeters / SPEED_OF_SOUND_MS);
    const atten = Math.max(0.08, 1 / (1 + distanceMeters * 0.048));
    const start = this.ctx.currentTime + delay;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(school === 'Gravity' ? 140 : 102, start);
    sub.frequency.exponentialRampToValueAtTime(24, start + 0.42 + power * 0.22);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.42, (0.16 + power * 0.22) * atten), start);
    g.gain.exponentialRampToValueAtTime(0.001, start + 0.48 + power * 0.24);

    sub.connect(g);
    g.connect(this.muffleFilter);
    g.connect(this.cathedralSend);
    sub.start(start);
    sub.stop(start + 0.78);

    const crack = this.createNoiseSource(0.24, (t) => Math.exp(-t * 5.2));
    if (crack) {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value =
        school === 'Crystal' || school === 'Tide'
          ? 2200
          : school === 'Storm'
            ? 1500
            : school === 'Iron'
              ? 980
              : 460;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(Math.min(0.28, (0.12 + power * 0.14) * atten), start);
      ng.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      crack.connect(bp);
      bp.connect(ng);
      ng.connect(this.muffleFilter);
      crack.start(start);
    }
  }

  playStructureShatter(distanceMeters: number, materialKind: 'wood' | 'brick' | 'stone' | 'ruinStone' | 'crystal' = 'stone'): void {
    if (!this.ctx || !this.muffleFilter || !this.cathedralSend || this.volume <= 0.01) return;
    if (distanceMeters > 62) return;
    const atten = Math.max(0.14, 1 / (1 + distanceMeters * 0.036));
    const now = this.ctx.currentTime;

    // Heavy masonry / timber collapse rumble + crack
    const rumble = this.createNoiseSource(0.88, (t) => Math.sin(t * Math.PI) * Math.exp(-t * 1.5));
    if (rumble) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = materialKind === 'crystal' ? 'bandpass' : 'lowpass';
      lp.frequency.setValueAtTime(materialKind === 'crystal' ? 2800 : materialKind === 'wood' ? 680 : 380, now);
      lp.frequency.exponentialRampToValueAtTime(materialKind === 'crystal' ? 950 : 95, now + 0.85);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.42 * atten, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.88);
      rumble.connect(lp);
      lp.connect(g);
      g.connect(this.muffleFilter);
      g.connect(this.cathedralSend);
      rumble.start(now);
    }
    this.playSubPunch(now, 88, 24, 0.34 * atten, 0.55, this.muffleFilter);
  }

  updateTension(level: TensionLevel, elapsed: number): void {
    if (!this.ctx || !this.droneGain || !this.droneOsc || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const targetDrone =
      level === 0 ? 0.006 : level === 1 ? 0.014 : level === 2 ? 0.028 : level === 3 ? 0.052 : level === 4 ? 0.08 : 0.018;
    const targetFreq = level >= 4 ? 65.4 : level === 3 ? 58.3 : 55;
    this.droneGain.gain.setTargetAtTime(targetDrone, now, 0.3);
    this.droneOsc.frequency.setTargetAtTime(targetFreq, now, 0.35);

    const interval = level === 2 ? 0.82 : level === 1 ? 1.55 : level >= 4 ? 0.62 : 99;
    if (elapsed - this.lastPulseTime >= interval && level >= 1 && level <= 4) {
      this.lastPulseTime = elapsed;
      this.playPulseBeat(level === 2);
    }
  }

  private playPulseBeat(isHeartbeat: boolean): void {
    if (!this.ctx || !this.muffleFilter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isHeartbeat ? 60 : 78, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.2);
    g.gain.setValueAtTime(isHeartbeat ? 0.09 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.muffleFilter);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  triggerConcussion(): void {
    if (!this.ctx || !this.muffleFilter || !this.masterGain || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    this.muffleFilter.frequency.setValueAtTime(480, now);
    this.muffleFilter.frequency.exponentialRampToValueAtTime(18000, now + 2.4);
  }

  playWardBlock(): void {
    if (!this.ctx || !this.muffleFilter || !this.cathedralSend || this.volume <= 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.muffleFilter);
    g.connect(this.cathedralSend);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  dispose(): void {
    this.stopActivePlayerVoice();
    if (this.droneOsc) {
      try {
        this.droneOsc.stop();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
    }
  }
}
