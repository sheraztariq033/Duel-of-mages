import * as THREE from 'three';
import { DamageType, SpellData, StatusInstance } from '../types/game';

// Section 4.1 Real Human Physics Reference Constants
export const HUMAN_MASS_KG = 75;
export const HUMAN_HEIGHT_M = 1.75;
export const WALK_SPEED_MS = 6.0;
export const SPRINT_SPEED_MS = 9.0;
export const JUMP_VELOCITY_MS = 3.15; // ~0.50m jump height under 9.81 m/s^2
export const FALL_DAMAGE_THRESHOLD_MS = 7.7; // ~3m fall impact
export const BASE_GRAVITY_MS2 = 9.81;
export const AIR_DENSITY_KG_M3 = 1.225;
export const FIXED_PHYSICS_DT = 1 / 120; // 120 Hz fixed-timestep harness

export interface PhysicsImpactResult {
  totalDamage: number;
  kineticEnergyJ: number;
  impulseNs: number;
  deltaV: THREE.Vector3;
  knockdown: boolean;
  stagger: boolean;
  comboLabel: string | null;
}

/**
 * Quadratic aerodynamic drag: F_drag = 0.5 * rho * Cd * A * v^2
 * Modifies velocity in-place for zero GC allocations in the fixed-timestep loop.
 */
export function applyProjectileDragAndGravity(
  velocity: THREE.Vector3,
  massKg: number,
  dragCoeff: number,
  areaM2: number,
  gravityMs2: number,
  dt: number,
): void {
  const speedSq = velocity.lengthSq();
  if (speedSq > 0.0004) {
    const speed = Math.sqrt(speedSq);
    const dragForce = 0.5 * AIR_DENSITY_KG_M3 * dragCoeff * areaM2 * speedSq;
    const decel = Math.min(speed / dt, dragForce / Math.max(0.25, massKg));
    const scale = Math.max(0, 1 - (decel * dt) / speed);
    velocity.multiplyScalar(scale);
  }
  // Lighter magic bolts experience slightly reduced gravity so trajectories stay crisp & readable
  const gravityFactor = massKg > 4 ? 0.85 : 0.25;
  velocity.y -= gravityMs2 * gravityFactor * dt;
}

/**
 * Computes physically-inspired impact damage, kinetic energy, momentum transfer (Δv = J / 75),
 * and elemental status combo interactions (Section 3.7 & 4.2).
 */
export function computeSpellImpact(
  spell: SpellData,
  impactVelocity: THREE.Vector3,
  targetStatuses: StatusInstance[],
  realismSlider: number,
  distanceFromBlastCenter: number | null,
  sigilBonus = false,
): PhysicsImpactResult {
  const speedSq = impactVelocity.lengthSq();
  const ke = 0.5 * spell.physics.massKg * speedSq;

  // Realism scales KE weight & lethality (0.3 Arcade, 0.6 Standard, 1.0 Simulation)
  const realismScale = 0.72 + realismSlider * 0.52;
  let falloff = 1.0;
  if (distanceFromBlastCenter !== null && spell.physics.blastRadius > 0) {
    const r = Math.max(0.65, distanceFromBlastCenter);
    // Scaled-distance inverse-square falloff inside blast radius
    const normalized = r / spell.physics.blastRadius;
    falloff = THREE.MathUtils.clamp(1 / (0.65 + normalized * normalized * 2.4), 0.15, 1.0);
  }

  let rawDamage = (spell.baseDamage + 0.015 * ke) * falloff * realismScale;
  if (sigilBonus) rawDamage *= 1.15;

  let impulseMag = spell.physics.impulseNs * falloff * (realismSlider < 0.45 ? 1.25 : 1.0);
  let comboLabel: string | null = null;

  const hasStatus = (t: string) => targetStatuses.some((s) => s.type === t && s.remaining > 0);
  const dtype: DamageType = spell.damageType;

  // Section 3.7 Elemental Interactions & Status Vulnerabilities
  if (hasStatus('Soaked') && dtype === 'lightning') {
    rawDamage *= 1.6;
    comboLabel = 'CHAIN SHOCK (+60%)';
  } else if (hasStatus('Soaked') && dtype === 'cold') {
    rawDamage *= 1.25;
    comboLabel = 'FLASH FREEZE';
  } else if (hasStatus('Frozen') && (dtype === 'gravity' || dtype === 'force' || dtype === 'iron' || dtype === 'sonic')) {
    rawDamage *= 1.5;
    impulseMag *= 1.55;
    comboLabel = 'SHATTER (+50%)';
  } else if ((hasStatus('Rooted') || hasStatus('Poisoned')) && dtype === 'fire') {
    rawDamage *= 1.45;
    comboLabel = 'TOXIC INFERNO (+45%)';
  } else if (hasStatus('Marked')) {
    rawDamage *= 1.25;
    comboLabel = 'MARKED STRIKE (+25%)';
  } else if (hasStatus('Shocked') && (dtype === 'iron' || dtype === 'lightning' || dtype === 'sonic')) {
    rawDamage *= 1.2;
    comboLabel = 'OVERLOAD (+20%)';
  }

  if (hasStatus('Cursed') || hasStatus('Hexed')) {
    rawDamage *= 1.15;
  }

  // Momentum transfer: Δv = J / 75 kg
  const dir = impactVelocity.clone();
  if (dir.lengthSq() < 0.01) dir.set(0, 0.25, 1);
  dir.normalize();
  const deltaVMag = Math.min(24, impulseMag / HUMAN_MASS_KG);
  const deltaV = dir.multiplyScalar(deltaVMag);
  deltaV.y = Math.max(deltaV.y, deltaVMag * 0.28);

  return {
    totalDamage: Math.round(rawDamage),
    kineticEnergyJ: Math.round(ke),
    impulseNs: Math.round(impulseMag),
    deltaV,
    knockdown: impulseMag >= 1100,
    stagger: impulseMag >= 480,
    comboLabel,
  };
}

/**
 * Wall-slam / Fall impact formula from Section 4.2:
 * damage = max(0, (v_impact - 7.7) * 35)
 */
export function computeCollisionDamage(impactSpeedMs: number, realismSlider: number): number {
  if (impactSpeedMs <= FALL_DAMAGE_THRESHOLD_MS) return 0;
  return Math.round((impactSpeedMs - FALL_DAMAGE_THRESHOLD_MS) * 35 * (0.65 + realismSlider * 0.55));
}
