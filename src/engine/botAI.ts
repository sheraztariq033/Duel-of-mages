import * as THREE from 'three';
import { BotDifficulty, BotPersonality, SpellData } from '../types/game';

export interface DifficultyConfig {
  reactionDelaySec: number;
  aimErrorRad: number;
  usesCombos: boolean;
  readsAura: boolean;
  castAggression: number;
}

export const DIFFICULTY_TABLE: Record<BotDifficulty, DifficultyConfig> = {
  Novice: { reactionDelaySec: 0.6, aimErrorRad: 0.24, usesCombos: false, readsAura: false, castAggression: 0.55 },
  Adept: { reactionDelaySec: 0.45, aimErrorRad: 0.14, usesCombos: false, readsAura: false, castAggression: 0.72 },
  Veteran: { reactionDelaySec: 0.3, aimErrorRad: 0.08, usesCombos: true, readsAura: true, castAggression: 0.88 },
  Archmage: { reactionDelaySec: 0.18, aimErrorRad: 0.035, usesCombos: true, readsAura: true, castAggression: 1.0 },
};

export interface BotEntityView {
  id: string;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  aura: number;
  isAlive: boolean;
  isChanting: boolean;
  chantTier: string | null;
  personality: BotPersonality;
  spells: SpellData[];
  ultimate: SpellData;
  cooldowns: number[];
  ultimateUsed: boolean;
}

export interface BotDecision {
  moveDirX: number;
  moveDirZ: number;
  sprint: boolean;
  block: boolean;
  dodge: boolean;
  castSlot: number | null; // 0-5 or 6 for ultimate
  aimPoint: THREE.Vector3 | null;
}

const _tmpVec = new THREE.Vector3();

/**
 * Utility AI + Behavior Tree hybrid (Section 14.1–14.5).
 * Fair play: bots use the same MP, cooldowns, perception range, and human-like reaction delay.
 */
export function evaluateBotUtility(
  bot: BotEntityView,
  candidates: BotEntityView[],
  difficulty: BotDifficulty,
  safeRadius: number,
  isRoyale: boolean,
  time: number,
): BotDecision {
  const cfg = DIFFICULTY_TABLE[difficulty];
  const decision: BotDecision = {
    moveDirX: 0,
    moveDirZ: 0,
    sprint: false,
    block: false,
    dodge: false,
    castSlot: null,
    aimPoint: null,
  };

  // 1. Safe-zone survival utility (Ashfall Royale Skyfall Rings)
  const distFromCenter = Math.hypot(bot.position.x, bot.position.z);
  if (isRoyale && distFromCenter > safeRadius - 8) {
    const inv = 1 / Math.max(0.01, distFromCenter);
    decision.moveDirX = -bot.position.x * inv;
    decision.moveDirZ = -bot.position.z * inv;
    decision.sprint = true;
    return decision;
  }

  // 2. Perception: find nearest living enemy within perception radius
  let target: BotEntityView | null = null;
  let bestScore = -Infinity;
  const perceptionRange = isRoyale ? 58 : 110;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c.isAlive || c.id === bot.id) continue;
    const d = bot.position.distanceTo(c.position);
    if (d > perceptionRange) continue;

    // Personality weighting
    let score = 100 - d * 1.4;
    if (bot.personality === 'Vulture' && c.hp / c.maxHp < 0.5) score += 35;
    if (bot.personality === 'Aggressor') score += 15;
    if (c.isChanting && cfg.readsAura) score += 25;
    if (score > bestScore) {
      bestScore = score;
      target = c;
    }
  }

  if (!target) {
    // Roam toward center or patrol smoothly
    const angle = time * 0.35 + bot.id.length * 1.7;
    decision.moveDirX = Math.cos(angle) * 0.7 - bot.position.x * 0.005;
    decision.moveDirZ = Math.sin(angle) * 0.7 - bot.position.z * 0.005;
    return decision;
  }

  _tmpVec.subVectors(target.position, bot.position);
  const dist = _tmpVec.length();
  const dirX = dist > 0.01 ? _tmpVec.x / dist : 1;
  const dirZ = dist > 0.01 ? _tmpVec.z / dist : 0;

  // 3. Aura Reading & Defensive Utility
  const hpRatio = bot.hp / bot.maxHp;
  if (cfg.readsAura && target.isChanting && dist < 34) {
    if (target.chantTier === 'God' || target.chantTier === 'UltraMax') {
      // Veteran/Archmage bots either rush to interrupt or raise ward!
      if (dist < 14 && bot.cooldowns[5] <= 0 && bot.mp >= 25) {
        decision.castSlot = 5; // Interrupt / Hush slot
      } else {
        decision.block = true;
        decision.dodge = Math.sin(time * 7) > 0.85;
      }
    }
  }

  // 4. Desired combat range based on Personality
  let desiredRange = 14;
  if (bot.personality === 'Aggressor') desiredRange = 8;
  else if (bot.personality === 'Sniper') desiredRange = 24;
  else if (bot.personality === 'Coward' && hpRatio < 0.55) desiredRange = 28;
  else if (bot.personality === 'Trickster') desiredRange = 16;

  const strafeDir = Math.sin(time * 0.9 + bot.id.charCodeAt(0)) > 0 ? 1 : -1;
  const perpX = -dirZ * strafeDir;
  const perpZ = dirX * strafeDir;

  if (dist > desiredRange + 3) {
    decision.moveDirX = dirX * 0.85 + perpX * 0.35;
    decision.moveDirZ = dirZ * 0.85 + perpZ * 0.35;
    decision.sprint = dist > desiredRange + 10 && bot.mp > 120;
  } else if (dist < desiredRange - 3) {
    decision.moveDirX = -dirX * 0.75 + perpX * 0.55;
    decision.moveDirZ = -dirZ * 0.75 + perpZ * 0.55;
  } else {
    decision.moveDirX = perpX;
    decision.moveDirZ = perpZ;
  }

  // 5. Spell Utility Scoring
  if (!bot.isChanting && !decision.block) {
    // Check Ultimate first if Aura is ready
    if (
      !bot.ultimateUsed &&
      bot.aura >= bot.ultimate.auraRequired &&
      bot.mp >= bot.ultimate.manaCost &&
      bot.cooldowns[6] <= 0 &&
      dist < 34 &&
      Math.random() < 0.35 * cfg.castAggression
    ) {
      decision.castSlot = 6;
    } else if (decision.castSlot === null) {
      let bestSlot: number | null = null;
      let bestSpellUtil = -1;

      for (let s = 0; s < bot.spells.length; s++) {
        const sp = bot.spells[s];
        if (!sp || bot.cooldowns[s] > 0) continue;
        // Match engine's accessible high-tier slot costs so bots never stall trying to cast unpayable slots
        const slotMana = sp.tier === 'God' || sp.tier === 'UltraMax' ? Math.min(180, sp.manaCost) : sp.manaCost;
        const slotAura = Math.min(30, Math.round(sp.auraRequired * 0.4));
        if (bot.mp < slotMana || bot.aura < slotAura) continue;

        let u = 12 + Math.random() * 14;

        if (sp.healAmount && hpRatio < 0.55) u += 44;
        else if (sp.healAmount && hpRatio > 0.85 && sp.baseDamage <= 20) u -= 24;

        if (sp.delivery === 'Dash' && dist > 16) u += 22;
        if (sp.delivery === 'Wall' && (target.isChanting || hpRatio < 0.6)) u += 24;
        if (sp.delivery === 'SelfBuff' && (hpRatio < 0.65 || dist < 10)) u += 20;
        if ((sp.delivery === 'Area' || sp.delivery === 'Field') && dist < 26) u += 22;
        if (sp.delivery === 'Projectile' && dist < 36) u += 20;
        if (sp.delivery === 'Beam' && dist < 30) u += 22;
        if (sp.delivery === 'Curse' && dist < 28) u += 21;
        if (sp.delivery === 'Summon' && dist < 32) u += 24;
        if ((sp.tier === 'Devastating' || sp.tier === 'God') && cfg.usesCombos) u += 18;

        if (u > bestSpellUtil) {
          bestSpellUtil = u;
          bestSlot = s;
        }
      }

      if (bestSlot !== null && Math.random() < cfg.castAggression) {
        decision.castSlot = bestSlot;
      }
    }
  }

  // Aim point with human-like difficulty aim error
  const aimPoint = target.position.clone();
  aimPoint.y += 1.05;
  const errAngle = (Math.random() - 0.5) * 2 * cfg.aimErrorRad;
  const cos = Math.cos(errAngle);
  const sin = Math.sin(errAngle);
  const rx = (aimPoint.x - bot.position.x) * cos - (aimPoint.z - bot.position.z) * sin;
  const rz = (aimPoint.x - bot.position.x) * sin + (aimPoint.z - bot.position.z) * cos;
  aimPoint.x = bot.position.x + rx;
  aimPoint.z = bot.position.z + rz;
  decision.aimPoint = aimPoint;

  return decision;
}
