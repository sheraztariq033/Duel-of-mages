export type SpellSchool =
  | 'Ember'
  | 'Tide'
  | 'Storm'
  | 'Root'
  | 'Umbra'
  | 'Chrono'
  | 'Gravity'
  | 'Spirit'
  | 'Sonic'
  | 'Crystal'
  | 'Iron'
  | 'Aether';

export type SpellTier = 'Common' | 'Devastating' | 'God' | 'UltraMax';

export type SpellDelivery =
  | 'Projectile'
  | 'Beam'
  | 'Area'
  | 'Wall'
  | 'Field'
  | 'SelfBuff'
  | 'Summon'
  | 'Curse'
  | 'Dash';

export type DamageType =
  | 'fire'
  | 'cold'
  | 'lightning'
  | 'force'
  | 'poison'
  | 'shadow'
  | 'spirit'
  | 'time'
  | 'gravity'
  | 'sonic'
  | 'aether'
  | 'iron';

export type StatusEffectType =
  | 'Burning'
  | 'Soaked'
  | 'Frozen'
  | 'Shocked'
  | 'Poisoned'
  | 'Cursed'
  | 'Bleeding'
  | 'Slowed'
  | 'Weighted'
  | 'Silenced'
  | 'Rooted'
  | 'Blinded'
  | 'Hexed'
  | 'Marked'
  | 'Warded'
  | 'Hasted'
  | 'Regenerating';

export type GameMode = 'menu' | 'duel' | 'royale' | 'story' | 'training' | 'demo';
export type ArenaSize = 'Small' | 'Medium' | 'Large';
export type CastingStyle = 'Quick' | 'Chant' | 'Sigil';
export type BotDifficulty = 'Novice' | 'Adept' | 'Veteran' | 'Archmage';
export type BotPersonality =
  | 'Aggressor'
  | 'Sniper'
  | 'Coward'
  | 'Trickster'
  | 'Hoarder'
  | 'Duelist'
  | 'Vulture';

export type GraphicsQuality = 'Low' | 'Medium' | 'High' | 'Ultra';
export type TensionLevel = 0 | 1 | 2 | 3 | 4 | 5;

export type MageGender = 'female' | 'male';

export type MageEthnicity =
  | 'West African'
  | 'East Asian'
  | 'South Asian'
  | 'Middle Eastern'
  | 'Mediterranean'
  | 'Nordic'
  | 'Indigenous Andean'
  | 'Afro-Caribbean';

export type HairStyle = 'flowing' | 'braids' | 'locs' | 'bun' | 'turban' | 'hood';

export interface MageAppearance {
  gender: MageGender;
  ethnicity: MageEthnicity;
  skinHex: string;
  hairHex: string;
  hairStyle: HairStyle;
  accentTrimHex: string;
  voicePitch: number; // 0.72 - 1.25
  voiceTone: string;
}

export interface MageTrait {
  name: string;
  desc: string;
  speedMult: number;
  damageMult: number;
  castSpeedMult: number;
  destructionMult: number;
}

export interface MageDialogueSet {
  intro: string;
  cast: string[];
  ultimate: string;
  hit: string;
  victory: string;
}

export interface SpellPhysicsProfile {
  massKg: number;
  speed: number; // m/s
  dragCoeff: number;
  areaM2: number;
  blastRadius: number;
  impulseNs: number;
  heatKelvin: number;
}

export interface SpellData {
  id: string;
  index: number;
  name: string;
  school: SpellSchool;
  tier: SpellTier;
  delivery: SpellDelivery;
  damageType: DamageType;
  manaCost: number;
  chantTime: number; // seconds
  cooldown: number; // seconds
  auraRequired: number;
  auraGain: number;
  baseDamage: number;
  healAmount?: number;
  shieldAmount?: number;
  statusEffect?: StatusEffectType;
  statusDuration?: number;
  modifier?: string;
  awakenedModifier?: string;
  lore: string;
  effectText: string;
  counterNote: string;
  chantText: string;
  physics: SpellPhysicsProfile;
}

export interface FactionInfo {
  id: string;
  name: string;
  philosophy: string;
  magicStyle: string;
  home: string;
  primarySchool: SpellSchool;
  accentColor: string;
  robeColor: string;
  trimColor: string;
  starterSpellIds: string[];
}

export interface StoryTrial {
  id: string;
  act: 'Prologue' | 'Act I' | 'Act II' | 'Act III';
  title: string;
  wardenName: string;
  wardenTitle: string;
  faction: string;
  school: SpellSchool;
  arenaBiome: string;
  difficulty: BotDifficulty;
  dialogue: string;
  rewardSpellId: string;
  arenaSize: ArenaSize;
}

export interface BiomeInfo {
  id: string;
  name: string;
  terrain: string;
  hazards: string;
  notableLoot: string;
  school: SpellSchool;
  landmark: string;
  center: [number, number];
  radius: number;
  groundColor: string;
  accentColor: string;
}

export interface BotProfile {
  id: string;
  name: string;
  faction: string;
  school: SpellSchool;
  personality: BotPersonality;
  backstory: string;
  robeColor: string;
  appearance: MageAppearance;
  trait: MageTrait;
  dialogues: MageDialogueSet;
}

export interface StatusInstance {
  type: StatusEffectType;
  remaining: number;
  intensity: number;
}

export interface FloatingDamagePopup {
  id: number;
  xPct: number;
  yPct: number;
  amount: number;
  label: string;
  colorHex: string;
  isCrit: boolean;
  alpha: number;
}

export interface ActiveDialogueLine {
  id: number;
  speaker: string;
  ethnicity: MageEthnicity;
  traitName: string;
  text: string;
  school: SpellSchool;
  isUltimate: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  round: number;
  playerWins: number;
  enemyWins: number;
  roundTimer: number;
  suddenDeath: boolean;
  tensionLevel: TensionLevel;
  tensionLabel: string;
  player: {
    name: string;
    ethnicity: MageEthnicity;
    traitName: string;
    hp: number;
    maxHp: number;
    shieldHp: number;
    mp: number;
    maxMp: number;
    focus: number;
    maxFocus: number;
    aura: number;
    speedMs: number;
    isChanting: boolean;
    chantSpellName: string;
    chantProgress: number;
    chantText: string;
    isBlocking: boolean;
    isKnockedDown: boolean;
    blinded: boolean;
    statuses: StatusInstance[];
    equippedSpellIds: string[];
    ultimateSpellId: string;
    cooldowns: number[]; // 7 slots (0-5 + ultimate)
    ultimateUsed: boolean;
    kills: number;
    consumables: { hpPotions: number; mpPotions: number; wardCharms: number };
    position: [number, number, number];
    biomeName: string;
  };
  target: {
    name: string;
    faction: string;
    ethnicity: MageEthnicity;
    traitName: string;
    backstory: string;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    focus: number;
    maxFocus: number;
    aura: number;
    school: SpellSchool;
    isChanting: boolean;
    chantSpellName: string;
    chantProgress: number;
    distance: number;
    statuses: StatusInstance[];
  } | null;
  royale: {
    aliveCount: number;
    totalCount: number;
    phase: number;
    phaseTimer: number;
    safeRadius: number;
    damageOutside: number;
    inSafeZone: boolean;
    activeEvent: string | null;
    warningText: string | null;
    vaultOpen: boolean;
    vaultHolder: string | null;
    minimapPoints: Array<{ x: number; z: number; kind: 'player' | 'bot' | 'crate' | 'airdrop' | 'shrine' | 'vault' }>;
  };
  demo: {
    active: boolean;
    focusMageName: string;
    focusMageEthnicity: MageEthnicity;
    focusMageTrait: string;
    focusMageSchool: SpellSchool;
    cameraShotLabel: string;
    slowMoActive: boolean;
    structuresBroken: number;
    spellsUnleashed: number;
    aliveMages: Array<{ id: string; name: string; school: SpellSchool; ethnicity: MageEthnicity; hpPct: number }>;
  };
  dialogueLine: ActiveDialogueLine | null;
  damagePopups: FloatingDamagePopup[];
  feed: Array<{ id: number; text: string; tone: 'neutral' | 'damage' | 'combo' | 'ultimate' | 'kill' }>;
  nearbyPrompt: string | null;
  matchResult: {
    outcome: 'victory' | 'defeat';
    title: string;
    subtitle: string;
    killerBackstory?: string;
    stats: {
      damageDealt: number;
      spellsCast: number;
      combosTriggered: number;
      structuresBroken: number;
      placement?: number;
    };
  } | null;
  activeStoryTrial: StoryTrial | null;
  physicsReadout: {
    lastKineticEnergyJ: number;
    lastImpulseNs: number;
    lastImpactVelMs: number;
    gravityMs2: number;
    activeDebris: number;
    activeProjectiles: number;
    substepsPerSec: number;
  };
}

export interface PlayerProfile {
  name: string;
  gender: MageGender;
  ethnicity: MageEthnicity;
  hairStyle: HairStyle;
  factionId: string;
  castingStyle: CastingStyle;
  realism: number; // 0.3 Arcade, 0.6 Standard, 1.0 Simulation
  difficulty: BotDifficulty;
  arenaSize: ArenaSize;
  quality: GraphicsQuality;
  volume: number;
  loadoutIds: string[]; // 6 slots — ANY spell tier allowed!
  ultimateId: string;
  masteryCounts: Record<string, number>;
  unlockedUltraMaxIds: string[];
  completedTrialIds: string[];
  xp: number;
}
