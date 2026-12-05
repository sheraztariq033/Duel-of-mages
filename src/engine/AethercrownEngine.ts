import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BOT_ROSTER, ETHNICITY_PRESETS, FACTIONS, ROYALE_BIOMES, ROYALE_EVENTS, SKYFALL_PHASES } from '../data/lore';
import {
  ALL_SPELLS,
  DEVASTATING_SPELLS,
  getMasteryLevel,
  GOD_SPELLS,
  SCHOOL_COLORS,
  SPELL_BY_ID,
  ULTRAMAX_SPELLS,
} from '../data/spells';
import {
  ActiveDialogueLine,
  ArenaSize,
  BotDifficulty,
  BotPersonality,
  BotProfile,
  FloatingDamagePopup,
  GameMode,
  HudSnapshot,
  MageAppearance,
  MageDialogueSet,
  MageTrait,
  PlayerProfile,
  SpellData,
  SpellSchool,
  StatusEffectType,
  StatusInstance,
  StoryTrial,
  TensionLevel,
} from '../types/game';
import { buildWorld, WorldObjects } from './architecture';
import { SpatialAudioEngine } from './audio';
import { DIFFICULTY_TABLE, evaluateBotUtility } from './botAI';
import { createMageRig, MageRig } from './mageModel';
import {
  applyProjectileDragAndGravity,
  BASE_GRAVITY_MS2,
  computeCollisionDamage,
  computeSpellImpact,
  FIXED_PHYSICS_DT,
  JUMP_VELOCITY_MS,
  SPRINT_SPEED_MS,
  WALK_SPEED_MS,
} from './physics';
import { createMaterialLibrary, MaterialLibrary } from './textures';
import { VfxManager } from './vfx';

interface MageActor {
  id: string;
  isPlayer: boolean;
  name: string;
  faction: string;
  backstory: string;
  school: SpellSchool;
  personality: BotPersonality;
  appearance: MageAppearance;
  trait: MageTrait;
  dialogues: MageDialogueSet;
  voiceVariant: number;
  rig: MageRig;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  focus: number;
  maxFocus: number;
  aura: number;
  shieldHp: number;
  isAlive: boolean;
  isGrounded: boolean;
  isBlocking: boolean;
  isKnockedDown: boolean;
  knockdownTimer: number;
  dodgeCooldown: number;
  spells: SpellData[];
  ultimate: SpellData;
  cooldowns: number[]; // length 7
  ultimateUsed: boolean;
  statuses: StatusInstance[];
  chanting: {
    spell: SpellData;
    slotIdx: number;
    elapsed: number;
    duration: number;
    targetPos: THREE.Vector3;
    sigilBonus: boolean;
  } | null;
  aiThinkTimer: number;
  aiMoveX: number;
  aiMoveZ: number;
  aiSprint: boolean;
  kills: number;
  phoenixTimer: number;
  damageBuffTimer: number;
  damageBuffMult: number;
  knockbackImmuneTimer: number;
  reflectTimer: number;
  damageReductionTimer: number;
  echoCastTimer: number;
  auraPulseTimer: number;
  auraPulseTick: number;
  auraPulseSchool: SpellSchool;
  intangibleTimer: number;
  positionHistory: Array<{ x: number; z: number }>;
  historySampleTimer: number;
  consumables: { hpPotions: number; mpPotions: number; wardCharms: number };
}

interface ActiveProjectile {
  id: number;
  ownerId: string;
  spell: SpellData;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  sigilBonus: boolean;
  bouncesLeft: number;
  homingTargetId: string | null;
  damageScale: number;
}

interface ActiveAreaField {
  ownerId: string;
  spell: SpellData;
  center: THREE.Vector3;
  radius: number;
  remaining: number;
  tickTimer: number;
  ringMesh: THREE.Mesh;
  kind: 'standard' | 'vortex' | 'timeSlow' | 'vampiric' | 'ice' | 'ion' | 'eclipse';
}

interface ActiveSummon {
  id: number;
  ownerId: string;
  spell: SpellData;
  mesh: THREE.Group;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  remaining: number;
  attackCooldown: number;
  speed: number;
  hitCount: number;
}

interface ActiveSpellWall {
  id: number;
  ownerId: string;
  spell: SpellData;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  remaining: number;
  reflects: boolean;
  explodesOnBreak: boolean;
  damagesOnTouch: boolean;
  touchTick: number;
}

interface DelayedEvent {
  delay: number;
  fn: () => void;
}

interface LootDrop {
  id: string;
  kind: 'crate' | 'airdrop' | 'shrine' | 'vault' | 'tome';
  position: THREE.Vector3;
  mesh: THREE.Group;
  opened: boolean;
  spellReward?: SpellData;
  label: string;
}

const TENSION_LABELS: Record<TensionLevel, string> = {
  0: 'Calm',
  1: 'Alert',
  2: 'Pressure',
  3: 'Dread',
  4: 'Climax',
  5: 'Aftermath',
};

// Reusable scratch vectors (zero GC in loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class AethercrownEngine {
  private container: HTMLElement;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private mats: MaterialLibrary;
  private vfx: VfxManager;
  private audio = new SpatialAudioEngine();

  private world: WorldObjects | null = null;
  private actors: MageActor[] = [];
  private projectiles: ActiveProjectile[] = [];
  private fields: ActiveAreaField[] = [];
  private summons: ActiveSummon[] = [];
  private spellWalls: ActiveSpellWall[] = [];
  private delayedEvents: DelayedEvent[] = [];
  private lootDrops: LootDrop[] = [];
  private projIdCounter = 1;
  private feedIdCounter = 1;

  // Shared projectile geometries (zero GPU geometry leaks)
  private projCoreGeoSmall = new THREE.SphereGeometry(0.22, 10, 10);
  private projCoreGeoLarge = new THREE.SphereGeometry(0.36, 10, 10);
  private projHaloGeoSmall = new THREE.SphereGeometry(0.4, 10, 10);
  private projHaloGeoLarge = new THREE.SphereGeometry(0.62, 10, 10);
  private aimReticleMesh: THREE.Mesh;

  private mode: GameMode = 'menu';
  private profile: PlayerProfile;
  private activeTrial: StoryTrial | null = null;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onSpellCastRecord: (spellId: string) => void;
  private onTrialComplete: (trial: StoryTrial) => void;

  // Match state
  private round = 1;
  private playerWins = 0;
  private enemyWins = 0;
  private roundTimer = 90;
  private suddenDeath = false;
  private tensionLevel: TensionLevel = 0;
  private hitStopTimer = 0;
  private aftermathTimer = 0;
  private cameraShake = 0;
  private gravityMs2 = BASE_GRAVITY_MS2;
  private timeScale = 1.0;

  // Battle Royale state
  private brPhase = 1;
  private brPhaseTimer = SKYFALL_PHASES[0].duration;
  private brSafeRadius = SKYFALL_PHASES[0].safeRadius;
  private brAirdropTimer = 38;
  private brEventTimer = 42;
  private brActiveEvent: { id: string; name: string; remaining: number } | null = null;
  private brWarningText: string | null = null;
  private brVaultOpen = false;
  private brVaultHolder: string | null = null;

  // Match stats, dialogues, floating damage popups & Cinematic Movie Demo director
  private damageDealt = 0;
  private spellsCast = 0;
  private combosTriggered = 0;
  private structuresBroken = 0;
  private lastKineticEnergyJ = 0;
  private lastImpulseNs = 0;
  private lastImpactVelMs = 0;
  private feed: HudSnapshot['feed'] = [];
  private matchResult: HudSnapshot['matchResult'] = null;
  private paused = false;

  private activeDialogue: (ActiveDialogueLine & { remaining: number }) | null = null;
  private dialogueIdCounter = 1;
  private damagePopups: Array<{
    id: number;
    worldPos: THREE.Vector3;
    amount: number;
    label: string;
    colorHex: string;
    isCrit: boolean;
    life: number;
    maxLife: number;
  }> = [];
  private popupIdCounter = 1;

  // Cinematic AI Movie Demo Director state
  private demoFocusIdx = 0;
  private demoShotTimer = 0;
  private demoShotMode: 'orbit' | 'closeup' | 'action' | 'crane' = 'orbit';
  private demoSlowMoOverride = false;
  private demoSlowMoTimer = 0;
  private demoSpellsUnleashed = 0;

  // Controls state
  private keys = new Set<string>();
  private mouseNdc = { x: 0, y: 0 };
  private isRightMouseDown = false;
  private isDraggingCamera = false;
  private lastDragX = 0;
  private cameraYaw = 0;
  private cameraPitch = 0.28;
  private aimWorldPoint = new THREE.Vector3(0, 1.1, -10);
  private holdChantSlot: number | null = null;

  // Fixed-timestep physics harness loop
  private frameId = 0;
  private running = true;
  private lastFrameMs = performance.now();
  private elapsedTime = 0;
  private physicsAccumulator = 0;
  private hudEmitTimer = 0;
  private menuDuelTimer = 0;
  private contextLost = false;

  constructor(
    container: HTMLElement,
    profile: PlayerProfile,
    callbacks: {
      onHudUpdate: (snap: HudSnapshot) => void;
      onSpellCastRecord: (spellId: string) => void;
      onTrialComplete: (trial: StoryTrial) => void;
    },
  ) {
    this.container = container;
    this.profile = profile;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onSpellCastRecord = callbacks.onSpellCastRecord;
    this.onTrialComplete = callbacks.onTrialComplete;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // WebGL context safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#141826');
    this.scene.fog = new THREE.FogExp2('#1c1e2c', 0.0032);

    // Restrained IBL environment reflection (0.24 intensity prevents bright studio whiteout!)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.24;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      620,
    );
    this.camera.position.set(0, 14, 38);

    // Rich Moody Twilight Lighting Rig (Crisp contrast, clear silhouettes, zero blinding washout)
    this.hemiLight = new THREE.HemisphereLight(0x7c97c7, 0x242c1d, 0.46);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffb86b, 1.38);
    this.keyLight.position.set(-55, 42, -45);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 210;
    const d = 72;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.00045;
    this.keyLight.shadow.normalBias = 0.03;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x5272b8, 0.42);
    this.rimLight.position.set(48, 28, 42);
    this.scene.add(this.rimLight);

    // High-threshold restrained bloom so ONLY hot spell cores glow (never washing out ground/sky)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight),
        0.22,
        0.34,
        0.94,
      );
      this.composer.addPass(this.bloomPass);
    }

    this.mats = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.vfx = new VfxManager(this.scene, this.mats);
    this.audio.setVolume(profile.volume);

    // Subtle crisp 3D ground aim reticle showing exact cursor spell target
    this.aimReticleMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.58, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.aimReticleMesh.rotation.x = -Math.PI / 2;
    this.aimReticleMesh.visible = false;
    this.scene.add(this.aimReticleMesh);

    this.bindEvents();
    this.loadMode('menu');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.startLoop();
  }

  private buildPlayerAppearance(profile: PlayerProfile): MageAppearance {
    const eth = ETHNICITY_PRESETS[profile.ethnicity] || ETHNICITY_PRESETS['South Asian'];
    return {
      gender: profile.gender || 'female',
      ethnicity: profile.ethnicity || 'South Asian',
      skinHex: eth.skinHex,
      hairHex: eth.hairHex,
      hairStyle: profile.hairStyle || eth.defaultHair,
      accentTrimHex: eth.accentTrimHex,
      voicePitch: (profile.gender || 'female') === 'female' ? 1.05 : 0.78,
      voiceTone: `${profile.ethnicity || 'South Asian'} ${(profile.gender || 'female') === 'female' ? 'sorceress' : 'archmage'}`,
    };
  }

  public updateProfile(profile: PlayerProfile): void {
    const appearanceChanged =
      profile.gender !== this.profile.gender ||
      profile.ethnicity !== this.profile.ethnicity ||
      profile.hairStyle !== this.profile.hairStyle ||
      profile.factionId !== this.profile.factionId;

    this.profile = profile;
    this.audio.setVolume(profile.volume);
    if (this.bloomPass) {
      this.bloomPass.enabled = profile.quality !== 'Low';
      this.bloomPass.strength = profile.quality === 'Ultra' ? 0.28 : profile.quality === 'High' ? 0.22 : 0.14;
    }

    const player = this.getPlayer();
    if (player) {
      player.spells = this.resolveLoadoutSpells(profile.loadoutIds);
      player.ultimate = SPELL_BY_ID[profile.ultimateId] || ULTRAMAX_SPELLS[0];
      const fac = FACTIONS.find((f) => f.id === profile.factionId) || FACTIONS[0];
      player.school = fac.primarySchool;
      if (appearanceChanged) {
        const nextApp = this.buildPlayerAppearance(profile);
        player.appearance = nextApp;
        this.scene.remove(player.rig.root);
        player.rig = createMageRig(fac.robeColor, fac.primarySchool, this.mats, true, nextApp);
        player.rig.root.position.copy(player.position);
        this.scene.add(player.rig.root);
      } else {
        player.rig.setSchoolColor(fac.primarySchool);
      }
      this.emitHud();
    } else if (this.mode === 'menu' && appearanceChanged) {
      this.loadMode('menu');
    }
  }

  public setPaused(p: boolean): void {
    this.paused = p;
  }

  public loadMode(mode: GameMode, trial: StoryTrial | null = null): void {
    this.mode = mode;
    this.activeTrial = trial;
    this.paused = false;
    this.matchResult = null;
    this.round = 1;
    this.playerWins = 0;
    this.enemyWins = 0;
    this.damageDealt = 0;
    this.spellsCast = 0;
    this.combosTriggered = 0;
    this.structuresBroken = 0;
    this.feed = [];
    this.damagePopups = [];
    this.activeDialogue = null;
    this.gravityMs2 = BASE_GRAVITY_MS2;
    this.tensionLevel = 0;
    this.aftermathTimer = 0;
    this.hitStopTimer = 0;
    this.timeScale = 1.0;
    this.demoSlowMoOverride = false;
    this.demoSlowMoTimer = 0;
    this.demoSpellsUnleashed = 0;
    this.demoFocusIdx = 0;
    this.demoShotTimer = 0;
    this.demoShotMode = 'orbit';

    // Clear previous world & entities
    this.clearDynamicEntities();
    if (this.world) {
      this.scene.remove(this.world.root);
      this.world = null;
    }

    const arenaSize: ArenaSize = trial ? trial.arenaSize : mode === 'demo' ? 'Large' : this.profile.arenaSize;
    this.world = buildWorld(mode === 'menu' || mode === 'demo' ? 'duel' : mode, mode === 'menu' ? 'Medium' : arenaSize, this.mats);
    this.scene.add(this.world.root);

    this.scene.fog = new THREE.FogExp2('#1c1e2c', mode === 'royale' ? 0.0028 : 0.0032);

    if (mode === 'menu') {
      // Live showcase: Player's Female Sorceress + 3 diverse ethnic Archmages dueling in the Colosseum
      this.spawnMenuShowcaseCast();
      this.emitHud();
      return;
    }

    if (mode === 'demo') {
      this.initCinematicMovieDemo();
      this.emitHud();
      return;
    }

    if (mode === 'royale') {
      this.initBattleRoyale();
    } else {
      this.initDuelOrStoryOrTraining(mode, trial);
    }

    // Pre-warm real multi-voice sorceress/archmage chants for the active loadout
    const player = this.getPlayer();
    if (player) {
      this.audio.unlock();
      this.audio.prewarmChants([
        ...player.spells.map((s) => ({
          chantText: s.chantText,
          school: s.school,
          tier: s.tier,
          gender: player.appearance.gender,
        })),
        {
          chantText: player.ultimate.chantText,
          school: player.ultimate.school,
          tier: player.ultimate.tier,
          gender: player.appearance.gender,
        },
      ]);
    }

    this.emitHud();
  }

  public triggerCastFromUI(slotIdx: number, sigilBonus = false): void {
    this.audio.unlock();
    const player = this.getPlayer();
    if (!player || !player.isAlive || this.paused || this.matchResult) return;
    // Clicking HUD buttons uses smart forward/enemy targeting instead of the bottom-screen button coordinates!
    this.beginCast(player, slotIdx, this.getForwardAimPoint(player), sigilBonus);
  }

  public triggerSigilCast(shape: 'triangle' | 'circle' | 'zigzag' | 'spiral'): void {
    this.audio.unlock();
    const player = this.getPlayer();
    if (!player || !player.isAlive || this.paused || this.matchResult) return;
    const map: Record<typeof shape, number> = { triangle: 0, circle: 2, zigzag: 1, spiral: 4 };
    const slotIdx = map[shape];
    this.pushFeed(`Sigil woven (${shape}) — +15% spell power!`, 'combo');
    this.beginCast(player, slotIdx, this.getForwardAimPoint(player), true);
  }

  public triggerInteract(): void {
    const player = this.getPlayer();
    if (!player || !player.isAlive) return;
    this.tryInteractWithLoot(player);
  }

  public useConsumable(kind: 'hp' | 'mp' | 'ward'): void {
    const player = this.getPlayer();
    if (!player || !player.isAlive) return;
    if (kind === 'hp' && player.consumables.hpPotions > 0) {
      player.consumables.hpPotions--;
      player.hp = Math.min(player.maxHp, player.hp + 260);
      this.pushFeed('Drank Vitality Draught (+260 HP).', 'neutral');
    } else if (kind === 'mp' && player.consumables.mpPotions > 0) {
      player.consumables.mpPotions--;
      player.mp = Math.min(player.maxMp, player.mp + 220);
      this.pushFeed('Drank Aether Draught (+220 MP).', 'neutral');
    } else if (kind === 'ward' && player.consumables.wardCharms > 0) {
      player.consumables.wardCharms--;
      player.shieldHp += 220;
      this.applyStatus(player, 'Warded', 6);
      this.pushFeed('Activated Ward Charm (+220 Ward).', 'neutral');
    }
  }

  public fillTrainingAura(): void {
    const p = this.getPlayer();
    if (!p) return;
    p.aura = 100;
    p.mp = p.maxMp;
    p.hp = p.maxHp;
    p.cooldowns = p.cooldowns.map(() => 0);
    p.ultimateUsed = false;
    this.pushFeed('Aura Core surged to 100 — Ultimate ready.', 'ultimate');
  }

  public previewDarkVoice(chantText: string, school: SpellSchool = 'Ember'): void {
    this.audio.unlock();
    this.audio.playDarkChant(chantText, school, 'God', 2.4, true, this.profile.gender || 'female', 0);
  }

  public previewSpellAudio(spell: SpellData): void {
    this.audio.unlock();
    this.audio.playDarkChant(
      spell.chantText,
      spell.school,
      spell.tier,
      Math.max(1.2, spell.chantTime),
      true,
      this.profile.gender || 'female',
      0,
    );
    setTimeout(() => {
      this.audio.playCast(spell.school, spell.tier);
    }, 650);
  }

  public cycleDemoFocus(): void {
    const alive = this.actors.filter((a) => a.isAlive);
    if (!alive.length) return;
    this.demoFocusIdx = (this.demoFocusIdx + 1) % alive.length;
    this.demoShotTimer = 0;
    this.demoShotMode = 'closeup';
  }

  public toggleDemoSlowMo(): void {
    this.demoSlowMoOverride = !this.demoSlowMoOverride;
  }

  public triggerDemoCataclysm(): void {
    this.audio.unlock();
    const alive = this.actors.filter((a) => a.isAlive);
    if (alive.length < 2) return;
    const caster = alive[this.demoFocusIdx % alive.length];
    const target = alive[(this.demoFocusIdx + 1) % alive.length];
    caster.aura = 100;
    caster.mp = caster.maxMp;
    caster.cooldowns[6] = 0;
    caster.ultimateUsed = false;
    caster.chanting = null;
    this.demoShotMode = 'closeup';
    this.demoShotTimer = 0;
    this.demoSlowMoTimer = 2.4;
    this.beginCast(caster, 6, target.position.clone(), true);
  }

  private getListenerSpatial(worldPos: THREE.Vector3): { distance: number; pan: number } {
    const player = this.getPlayer();
    const listenerPos = player ? player.position : this.camera.position;
    const dx = worldPos.x - listenerPos.x;
    const dy = worldPos.y - listenerPos.y;
    const dz = worldPos.z - listenerPos.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance < 0.25) return { distance: 0, pan: 0 };

    // Project onto camera right vector for natural left/right stereo directional hearing
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);
    const pan = THREE.MathUtils.clamp((dx * rightX + dz * rightZ) / Math.max(4, distance), -0.9, 0.9);
    return { distance, pan };
  }

  private spawnMenuShowcaseCast(): void {
    const fac = FACTIONS.find((f) => f.id === this.profile.factionId) || FACTIONS[0];
    const pSpells = this.resolveLoadoutSpells(this.profile.loadoutIds);
    const pUlt = SPELL_BY_ID[this.profile.ultimateId] || ULTRAMAX_SPELLS[0];
    const hero = this.spawnPlayer(new THREE.Vector3(-9, 0, 5), fac.primarySchool, fac.robeColor, pSpells, pUlt);
    hero.isPlayer = false;
    hero.aura = 100;

    const showcases = [BOT_ROSTER[0], BOT_ROSTER[1], BOT_ROSTER[2]];
    const positions = [
      new THREE.Vector3(10, 0, -4),
      new THREE.Vector3(-4, 0, -11),
      new THREE.Vector3(9, 0, 9),
    ];
    showcases.forEach((bp, i) => {
      const bot = this.spawnActor(bp, positions[i], false, true);
      bot.aura = 100;
    });
  }

  private initCinematicMovieDemo(): void {
    this.audio.unlock();
    const fac = FACTIONS.find((f) => f.id === this.profile.factionId) || FACTIONS[0];
    const pSpells = this.resolveLoadoutSpells(this.profile.loadoutIds);
    const pUlt = SPELL_BY_ID[this.profile.ultimateId] || ULTRAMAX_SPELLS[0];

    const hero = this.spawnPlayer(new THREE.Vector3(0, 0, 14), fac.primarySchool, fac.robeColor, pSpells, pUlt);
    hero.isPlayer = false;
    hero.maxHp = 1800;
    hero.hp = 1800;
    hero.aura = 100;

    const demoCast = [BOT_ROSTER[0], BOT_ROSTER[1], BOT_ROSTER[2], BOT_ROSTER[4], BOT_ROSTER[5]];
    demoCast.forEach((bp, idx) => {
      const ang = ((idx + 1) / 6) * Math.PI * 2;
      const pos = new THREE.Vector3(Math.cos(ang) * 16, 0, Math.sin(ang) * 16);
      const bot = this.spawnActor(bp, pos, false, true);
      bot.maxHp = 1650;
      bot.hp = 1650;
      bot.aura = 100;
    });
  }

  private triggerDialogue(_actor: MageActor, _text: string, _isUltimate: boolean): void {
    // English dialogue chatter intentionally disabled — mages speak ONLY pure ancient arcane incantations!
    this.activeDialogue = null;
  }

  private spawnDamagePopup(worldPos: THREE.Vector3, amount: number, label: string, colorHex: string, isCrit: boolean): void {
    this.damagePopups.push({
      id: this.popupIdCounter++,
      worldPos: worldPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.9, (Math.random() - 0.5) * 0.8)),
      amount,
      label,
      colorHex,
      isCrit,
      life: 0,
      maxLife: isCrit ? 1.45 : 1.05,
    });
    if (this.damagePopups.length > 18) this.damagePopups.shift();
  }

  private resolveLoadoutSpells(ids: string[]): SpellData[] {
    return ids.slice(0, 6).map((id, i) => SPELL_BY_ID[id] || ALL_SPELLS[i]);
  }

  private initDuelOrStoryOrTraining(mode: GameMode, trial: StoryTrial | null): void {
    this.roundTimer = 90;
    this.suddenDeath = false;

    const fac = FACTIONS.find((f) => f.id === this.profile.factionId) || FACTIONS[0];
    const pSpells = this.resolveLoadoutSpells(this.profile.loadoutIds);
    const pUlt = SPELL_BY_ID[this.profile.ultimateId] || ULTRAMAX_SPELLS[0];
    const dist = Math.min(20, (this.world?.playRadius || 28) * 0.52);

    this.spawnPlayer(new THREE.Vector3(0, 0, dist), fac.primarySchool, fac.robeColor, pSpells, pUlt);

    if (mode === 'training') {
      const rook = BOT_ROSTER[BOT_ROSTER.length - 1];
      const bot = this.spawnActor(rook, new THREE.Vector3(0, 0, -dist * 0.75), false, false);
      bot.maxHp = 2800;
      bot.hp = 2800;
    } else if (trial) {
      const baseBot = BOT_ROSTER.find((b) => b.school === trial.school) || BOT_ROSTER[0];
      const botProfile: BotProfile = {
        ...baseBot,
        id: trial.id,
        name: trial.wardenName,
        faction: trial.faction,
        school: trial.school,
        personality: 'Duelist',
        backstory: trial.dialogue,
        robeColor: FACTIONS.find((f) => f.name === trial.faction)?.robeColor || baseBot.robeColor,
        dialogues: {
          ...baseBot.dialogues,
          intro: trial.dialogue.replace(/[“”]/g, ''),
        },
      };
      const boss = this.spawnActor(botProfile, new THREE.Vector3(0, 0, -dist), false, true);
      boss.maxHp = trial.act === 'Act III' ? 1600 : trial.act === 'Act II' ? 1350 : 1150;
      boss.hp = boss.maxHp;
      const reward = SPELL_BY_ID[trial.rewardSpellId];
      if (reward && (reward.tier === 'God' || reward.tier === 'UltraMax')) {
        boss.ultimate = reward;
      }
    } else {
      const opponent = BOT_ROSTER[Math.floor(Math.random() * (BOT_ROSTER.length - 1))];
      this.spawnActor(opponent, new THREE.Vector3(0, 0, -dist), false, true);
    }

    this.cameraYaw = 0;
  }

  private initBattleRoyale(): void {
    this.brPhase = 1;
    this.brPhaseTimer = SKYFALL_PHASES[0].duration;
    this.brSafeRadius = SKYFALL_PHASES[0].safeRadius;
    this.brAirdropTimer = 32;
    this.brEventTimer = 40;
    this.brActiveEvent = null;
    this.brWarningText = null;
    this.brVaultOpen = false;
    this.brVaultHolder = null;

    const fac = FACTIONS.find((f) => f.id === this.profile.factionId) || FACTIONS[0];
    // Equip player's chosen high-power loadout right into Royale so combat feels explosive immediately!
    const brStartSpells = this.resolveLoadoutSpells(this.profile.loadoutIds);
    const brStartUlt = SPELL_BY_ID[this.profile.ultimateId] || ULTRAMAX_SPELLS[0];
    const startAngle = Math.random() * Math.PI * 2;
    const startPos = new THREE.Vector3(Math.cos(startAngle) * 44, 0, Math.sin(startAngle) * 44);
    startPos.y = this.world?.groundHeightAt(startPos.x, startPos.z) || 0;

    const player = this.spawnPlayer(startPos, fac.primarySchool, fac.robeColor, brStartSpells, brStartUlt);
    player.consumables = { hpPotions: 2, mpPotions: 2, wardCharms: 2 };

    // Spawn 29 diverse multi-ethnic AI mages across all 9 biomes (Total = 30 mages)
    for (let i = 0; i < 29; i++) {
      const bp = BOT_ROSTER[i % BOT_ROSTER.length];
      const biome = ROYALE_BIOMES[(i + 1) % ROYALE_BIOMES.length];
      const ang = (i * 2.399) % (Math.PI * 2);
      const r = 10 + (i % 4) * 7;
      const bx = THREE.MathUtils.clamp(biome.center[0] + Math.cos(ang) * r, -110, 110);
      const bz = THREE.MathUtils.clamp(biome.center[1] + Math.sin(ang) * r, -110, 110);
      const by = this.world?.groundHeightAt(bx, bz) || 0;
      this.spawnActor(bp, new THREE.Vector3(bx, by, bz), true, false);
    }

    // Spawn Relic Crates & Aura Shrines across all 9 Biomes
    ROYALE_BIOMES.forEach((biome, idx) => {
      for (let c = 0; c < 2; c++) {
        const a = idx * 1.1 + c * 2.6;
        const cx = biome.center[0] + Math.cos(a) * 14;
        const cz = biome.center[1] + Math.sin(a) * 14;
        this.spawnLootDrop('crate', new THREE.Vector3(cx, this.world?.groundHeightAt(cx, cz) || 0, cz), `${biome.name} Relic Crate`);
      }
      if (idx % 2 === 1) {
        this.spawnLootDrop(
          'shrine',
          new THREE.Vector3(biome.center[0] + 8, this.world?.groundHeightAt(biome.center[0] + 8, biome.center[1] - 8) || 0, biome.center[1] - 8),
          'Aura Shrine (+40 Aura)',
        );
      }
    });
  }

  private spawnLootDrop(kind: LootDrop['kind'], pos: THREE.Vector3, label: string, spellReward?: SpellData): void {
    const g = new THREE.Group();
    g.position.copy(pos);

    const color =
      kind === 'vault'
        ? 0xf43f5e
        : kind === 'airdrop'
          ? 0xfacc15
          : kind === 'shrine'
            ? 0x38bdf8
            : kind === 'tome'
              ? 0xc084fc
              : 0xd97706;

    if (kind === 'shrine') {
      const obelisk = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), this.mats.crownCrystal);
      obelisk.scale.set(0.6, 2.2, 0.6);
      obelisk.position.y = 2.0;
      g.add(obelisk);
    } else {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(kind === 'vault' ? 1.8 : 1.15, kind === 'vault' ? 1.3 : 0.85, kind === 'vault' ? 1.8 : 1.15),
        kind === 'vault' || kind === 'airdrop' ? this.mats.patinaBronze : this.mats.timberWood,
      );
      box.position.y = 0.55;
      box.castShadow = true;
      g.add(box);
    }

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.55, kind === 'airdrop' || kind === 'vault' ? 36 : 9, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: kind === 'airdrop' || kind === 'vault' ? 0.35 : 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    beacon.position.y = kind === 'airdrop' || kind === 'vault' ? 18 : 4.5;
    g.add(beacon);

    this.scene.add(g);
    this.lootDrops.push({
      id: `loot_${this.projIdCounter++}`,
      kind,
      position: pos.clone(),
      mesh: g,
      opened: false,
      spellReward,
      label,
    });
  }

  private spawnPlayer(
    pos: THREE.Vector3,
    school: SpellSchool,
    robeColor: string,
    spells: SpellData[],
    ultimate: SpellData,
  ): MageActor {
    const appearance = this.buildPlayerAppearance(this.profile);
    const rig = createMageRig(robeColor, school, this.mats, true, appearance);
    rig.root.position.copy(pos);
    this.scene.add(rig.root);

    const playerTrait: MageTrait = {
      name: 'Witherborn Sovereign',
      desc: '+15% Spell Power & +25% Structural Destruction',
      speedMult: 1.08,
      damageMult: 1.15,
      castSpeedMult: 1.12,
      destructionMult: 1.25,
    };
    const playerDialogues: MageDialogueSet = {
      intro: 'By the shattered sky — witness my ancient grimoire!',
      cast: [
        'Feel the fury of Veyrath!',
        'No ward will hold against this incantation!',
        'Let the earth fracture beneath us!',
      ],
      ultimate: 'Heavens tear open — behold the Forbidden Crown!',
      hit: 'Not enough to break me!',
      victory: 'The Crown answers only to unyielding will.',
    };

    const actor: MageActor = {
      id: 'player',
      isPlayer: true,
      name: this.profile.name || 'Lyra Veyrath',
      faction: FACTIONS.find((f) => f.id === this.profile.factionId)?.name || 'The Emberhold',
      backstory: 'Female Witherborn Sorceress wielding the ancient 1,000-spell Grimoire.',
      school,
      personality: 'Duelist',
      appearance,
      trait: playerTrait,
      dialogues: playerDialogues,
      voiceVariant: 0,
      rig,
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: Math.PI,
      hp: 1150,
      maxHp: 1150,
      mp: 600,
      maxMp: 600,
      focus: 220,
      maxFocus: 220,
      aura: this.mode === 'training' || this.mode === 'demo' ? 100 : 65,
      shieldHp: 0,
      isAlive: true,
      isGrounded: true,
      isBlocking: false,
      isKnockedDown: false,
      knockdownTimer: 0,
      dodgeCooldown: 0,
      spells,
      ultimate,
      cooldowns: [0, 0, 0, 0, 0, 0, 0],
      ultimateUsed: false,
      statuses: [],
      chanting: null,
      aiThinkTimer: 0,
      aiMoveX: 0,
      aiMoveZ: 0,
      aiSprint: false,
      kills: 0,
      phoenixTimer: 0,
      consumables: { hpPotions: 1, mpPotions: 1, wardCharms: 1 },
    };
    this.actors.push(actor);
    return actor;
  }

  private spawnActor(
    bp: BotProfile,
    pos: THREE.Vector3,
    isRoyale: boolean,
    highTierLoadout = false,
  ): MageActor {
    const rig = createMageRig(bp.robeColor, bp.school, this.mats, false, bp.appearance);
    rig.root.position.copy(pos);
    this.scene.add(rig.root);

    const schoolSpells = ALL_SPELLS.filter((s) => s.school === bp.school && s.tier === 'Common');
    const devSpells = DEVASTATING_SPELLS.filter((s) => s.school === bp.school);
    const godSpells = GOD_SPELLS.filter((s) => s.school === bp.school);
    const ultraSpells = ULTRAMAX_SPELLS.filter((s) => s.school === bp.school);

    const spells: SpellData[] = highTierLoadout
      ? [
          devSpells[0] || DEVASTATING_SPELLS[0],
          devSpells[1] || DEVASTATING_SPELLS[1],
          godSpells[0] || GOD_SPELLS[0],
          ALL_SPELLS[2], // Spark Step
          godSpells[1] || devSpells[2] || GOD_SPELLS[5],
          ALL_SPELLS[1], // Frost Veil
        ]
      : [
          devSpells[0] || schoolSpells[0] || ALL_SPELLS[0],
          devSpells[1] || ALL_SPELLS[1],
          ALL_SPELLS[1],
          ALL_SPELLS[2],
          schoolSpells[3] || ALL_SPELLS[6],
          ALL_SPELLS[4],
        ];
    const ult = ultraSpells[0] || godSpells[0] || ULTRAMAX_SPELLS[this.actors.length % ULTRAMAX_SPELLS.length];

    const actor: MageActor = {
      id: `${bp.id}_${this.actors.length}`,
      isPlayer: false,
      name: bp.name,
      faction: bp.faction,
      backstory: bp.backstory,
      school: bp.school,
      personality: bp.personality,
      appearance: bp.appearance,
      trait: bp.trait,
      dialogues: bp.dialogues,
      voiceVariant: this.actors.length % 3,
      rig,
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: 0,
      hp: isRoyale ? 820 : 1150,
      maxHp: isRoyale ? 820 : 1150,
      mp: 600,
      maxMp: 600,
      focus: 200,
      maxFocus: 200,
      aura: highTierLoadout ? 85 : 35,
      shieldHp: 0,
      isAlive: true,
      isGrounded: true,
      isBlocking: false,
      isKnockedDown: false,
      knockdownTimer: 0,
      dodgeCooldown: 0,
      spells,
      ultimate: ult,
      cooldowns: [0, 0, 0, 0, 0, 0, 0],
      ultimateUsed: false,
      statuses: [],
      chanting: null,
      aiThinkTimer: Math.random() * 0.4,
      aiMoveX: 0,
      aiMoveZ: 0,
      aiSprint: false,
      kills: 0,
      phoenixTimer: 0,
      consumables: { hpPotions: 0, mpPotions: 0, wardCharms: 0 },
    };
    this.actors.push(actor);
    return actor;
  }

  private clearDynamicEntities(): void {
    this.actors.forEach((a) => this.scene.remove(a.rig.root));
    this.actors = [];
    this.projectiles.forEach((p) => this.scene.remove(p.mesh));
    this.projectiles = [];
    this.fields.forEach((f) => {
      this.scene.remove(f.ringMesh);
      f.ringMesh.geometry.dispose();
      (f.ringMesh.material as THREE.Material).dispose();
    });
    this.fields = [];
    this.lootDrops.forEach((l) => this.scene.remove(l.mesh));
    this.lootDrops = [];
    this.vfx.clear();
  }

  private getPlayer(): MageActor | undefined {
    return this.actors.find((a) => a.isPlayer);
  }

  private pushFeed(text: string, tone: HudSnapshot['feed'][number]['tone']): void {
    this.feed.unshift({ id: this.feedIdCounter++, text, tone });
    if (this.feed.length > 6) this.feed.pop();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.resolution.set(w, h);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.mode === 'menu' || this.paused) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;

    this.audio.unlock();
    const code = e.code;
    this.keys.add(code);
    const player = this.getPlayer();
    if (!player || !player.isAlive || this.matchResult) return;

    if (code === 'Space') {
      e.preventDefault();
      this.performDodgeOrJump(player);
    } else if (code === 'KeyE') {
      this.tryInteractWithLoot(player);
    } else if (code === 'KeyR') {
      this.beginCast(player, 6, this.getAimPointForPlayer(player), false);
    } else if (code === 'Digit7') {
      this.useConsumable('hp');
    } else if (code === 'Digit8') {
      this.useConsumable('mp');
    } else if (code === 'Digit9') {
      this.useConsumable('ward');
    } else if (code.startsWith('Digit')) {
      const idx = Number(code.slice(5)) - 1;
      if (idx >= 0 && idx <= 5) {
        if (this.profile.castingStyle === 'Chant') {
          this.holdChantSlot = idx;
          this.beginCast(player, idx, this.getAimPointForPlayer(player), false);
        } else {
          this.beginCast(player, idx, this.getAimPointForPlayer(player), false);
        }
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (this.holdChantSlot !== null && e.code === `Digit${this.holdChantSlot + 1}`) {
      const player = this.getPlayer();
      if (player?.chanting && player.chanting.slotIdx === this.holdChantSlot && player.chanting.elapsed >= 0.25) {
        // Release early in Chant-Cast mode for faster cast scaled by charge
        this.releaseSpell(player, player.chanting.spell, player.chanting.slotIdx, player.chanting.targetPos, false);
        player.chanting = null;
      }
      this.holdChantSlot = null;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mouseNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.mouseNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

    if (this.isDraggingCamera) {
      const dx = e.clientX - this.lastDragX;
      this.lastDragX = e.clientX;
      this.cameraYaw -= dx * 0.0065;
    }
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.mode === 'menu' || this.paused) return;
    this.audio.unlock();
    const player = this.getPlayer();
    if (!player || !player.isAlive || this.matchResult) return;

    if (e.button === 0) {
      this.beginCast(player, 0, this.getAimPointForPlayer(player), false);
    } else if (e.button === 2) {
      this.isRightMouseDown = true;
      this.isDraggingCamera = true;
      this.lastDragX = e.clientX;
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 2) {
      this.isRightMouseDown = false;
      this.isDraggingCamera = false;
    }
  };

  private getAimPointForPlayer(player: MageActor): THREE.Vector3 {
    _ndc.set(this.mouseNdc.x, this.mouseNdc.y);
    _raycaster.setFromCamera(_ndc, this.camera);
    _groundPlane.constant = -player.position.y - 1.0;
    const hit = _raycaster.ray.intersectPlane(_groundPlane, this.aimWorldPoint);
    if (hit) {
      // Soft magnetic assist if aiming near an enemy mage
      let bestTarget: MageActor | null = null;
      let bestDist = 3.2;
      for (const a of this.actors) {
        if (!a.isAlive || a.id === player.id) continue;
        const d = Math.hypot(a.position.x - hit.x, a.position.z - hit.z);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = a;
        }
      }
      if (bestTarget) {
        return new THREE.Vector3(bestTarget.position.x, bestTarget.position.y + 1.05, bestTarget.position.z);
      }
      return hit.clone();
    }
    return player.position.clone().add(new THREE.Vector3(-Math.sin(this.cameraYaw) * 15, 1.1, -Math.cos(this.cameraYaw) * 15));
  }

  private performDodgeOrJump(actor: MageActor): void {
    // Mid-air / knockdown recovery costs 20 MP (Section 4.3)
    if (actor.isKnockedDown) {
      if (actor.mp >= 20) {
        actor.mp -= 20;
        actor.isKnockedDown = false;
        actor.knockdownTimer = 0;
        actor.velocity.y = JUMP_VELOCITY_MS * 1.1;
        this.pushFeed('Air-recovery executed (-20 MP).', 'neutral');
      }
      return;
    }

    if (actor.dodgeCooldown <= 0) {
      actor.dodgeCooldown = 1.6;
      const forwardX = -Math.sin(this.cameraYaw);
      const forwardZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);
      let dx = 0;
      let dz = 0;
      if (this.keys.has('KeyW')) { dx += forwardX; dz += forwardZ; }
      if (this.keys.has('KeyS')) { dx -= forwardX; dz -= forwardZ; }
      if (this.keys.has('KeyD')) { dx += rightX; dz += rightZ; }
      if (this.keys.has('KeyA')) { dx -= rightX; dz -= rightZ; }
      const len = Math.hypot(dx, dz);
      if (len > 0.01) {
        actor.velocity.x += (dx / len) * 11.5;
        actor.velocity.z += (dz / len) * 11.5;
      } else if (actor.isGrounded) {
        actor.velocity.y = JUMP_VELOCITY_MS;
        actor.isGrounded = false;
      }
      // Reward perfect dodge near an incoming projectile with Aura
      for (const p of this.projectiles) {
        if (p.ownerId !== actor.id && p.position.distanceTo(actor.position) < 5.5) {
          actor.aura = Math.min(100, actor.aura + 14);
          this.pushFeed('Perfect Dodge! (+14 Aura)', 'combo');
          break;
        }
      }
    }
  }

  private beginCast(actor: MageActor, slotIdx: number, targetPos: THREE.Vector3, sigilBonus: boolean): void {
    if (actor.chanting || actor.isKnockedDown) return;
    if (actor.statuses.some((s) => s.type === 'Silenced' && s.remaining > 0)) {
      if (actor.isPlayer) this.pushFeed('Silenced — cannot chant!', 'damage');
      return;
    }

    const spell = slotIdx === 6 ? actor.ultimate : actor.spells[slotIdx];
    if (!spell) return;

    const unlimitedUlt = this.mode === 'training' || this.mode === 'demo' || this.mode === 'menu';
    if (slotIdx === 6 && actor.ultimateUsed && !unlimitedUlt) {
      if (actor.isPlayer) this.pushFeed('Ultra-Max limit: one cast per match.', 'neutral');
      return;
    }
    if (actor.cooldowns[slotIdx] > 0) return;

    const wildAetherMult = this.brActiveEvent?.id === 'wild_aether' ? 0.5 : 1.0;
    const manaCost = Math.round(spell.manaCost * wildAetherMult);
    if (actor.mp < manaCost) {
      if (actor.isPlayer) this.pushFeed(`Not enough Mana for ${spell.name} (${manaCost} MP).`, 'neutral');
      return;
    }

    // Unrestricted high-level spellbook: God/UltraMax spells equipped in Slots 1-6 use accessible Aura cost!
    const requiredAura =
      unlimitedUlt
        ? 0
        : slotIdx === 6
          ? spell.auraRequired
          : Math.min(30, Math.round(spell.auraRequired * 0.4));
    if (actor.aura < requiredAura) {
      if (actor.isPlayer) this.pushFeed(`${spell.name} requires ${requiredAura} Aura.`, 'neutral');
      return;
    }

    // Face target
    actor.yaw = Math.atan2(targetPos.x - actor.position.x, targetPos.z - actor.position.z);

    // Quick-cast skips short chants for Common spells, while Devastating/God/UltraMax preserve dramatic animations
    const rawChant =
      actor.isPlayer && this.profile.castingStyle === 'Quick' && spell.tier === 'Common'
        ? 0.08
        : spell.tier === 'UltraMax'
          ? this.mode === 'demo'
            ? 2.6
            : 3.6
          : spell.tier === 'God'
            ? this.mode === 'demo'
              ? 1.65
              : 2.1
            : spell.chantTime;
    const effectiveChant = Math.max(0.08, rawChant / Math.max(0.65, actor.trait.castSpeedMult));

    if (spell.tier === 'God') {
      actor.focus = 0;
      this.pushFeed(`${actor.name} invokes GOD SPELL: ${spell.name}!`, 'ultimate');
    } else if (spell.tier === 'UltraMax') {
      actor.focus = 0;
      this.pushFeed(`${actor.name} chants ULTRA-MAX: ${spell.name}!`, 'ultimate');
      if (this.mode === 'demo') {
        const idx = this.actors.filter((a) => a.isAlive).findIndex((a) => a.id === actor.id);
        if (idx >= 0) this.demoFocusIdx = idx;
        this.demoShotMode = 'closeup';
        this.demoShotTimer = 0;
      }
    }

    if (spell.delivery === 'Area' || spell.delivery === 'Field' || spell.tier === 'God' || spell.tier === 'UltraMax') {
      this.vfx.spawnTelegraph(
        new THREE.Vector3(targetPos.x, this.world?.groundHeightAt(targetPos.x, targetPos.z) || 0, targetPos.z),
        Math.max(3.8, spell.physics.blastRadius),
        spell.school,
        effectiveChant + 0.35,
      );
    }

    if (spell.modifier !== 'Silent' && this.mode !== 'menu') {
      const { distance, pan } = this.getListenerSpatial(actor.position);
      // In Movie Demo, only the camera's focused archmage speaks clearly while others remain distant whispers
      const aliveDemo = this.mode === 'demo' ? this.actors.filter((a) => a.isAlive) : [];
      const isFocusedDemo =
        this.mode === 'demo' &&
        aliveDemo.length > 0 &&
        aliveDemo[this.demoFocusIdx % aliveDemo.length]?.id === actor.id;
      const isPrimaryVoice = actor.isPlayer || isFocusedDemo;
      this.audio.playDarkChant(
        spell.chantText,
        spell.school,
        spell.tier,
        effectiveChant,
        isPrimaryVoice,
        actor.appearance.gender,
        actor.voiceVariant,
        actor.isPlayer ? 0 : distance,
        pan,
      );
    }

    actor.chanting = {
      spell,
      slotIdx,
      elapsed: 0,
      duration: effectiveChant,
      targetPos: targetPos.clone(),
      sigilBonus,
    };
  }

  private releaseSpell(
    actor: MageActor,
    spell: SpellData,
    slotIdx: number,
    targetPos: THREE.Vector3,
    sigilBonus: boolean,
  ): void {
    const wildAetherMult = this.brActiveEvent?.id === 'wild_aether' ? 0.5 : 1.0;
    actor.mp = Math.max(0, actor.mp - Math.round(spell.manaCost * wildAetherMult));
    actor.cooldowns[slotIdx] = this.mode === 'demo' ? Math.max(1.2, spell.cooldown * 0.55) : spell.cooldown;

    const unlimitedUlt = this.mode === 'training' || this.mode === 'demo' || this.mode === 'menu';
    if (spell.tier === 'UltraMax') {
      if (slotIdx === 6) {
        actor.aura = unlimitedUlt ? 55 : 0;
        if (!unlimitedUlt) actor.ultimateUsed = true;
      } else {
        actor.aura = Math.max(0, actor.aura - 28);
      }
    } else if (spell.tier === 'God') {
      actor.aura = Math.max(0, actor.aura - (slotIdx === 6 ? 45 : 18));
    } else {
      actor.aura = Math.min(100, actor.aura + spell.auraGain);
    }

    if (actor.isPlayer) {
      this.spellsCast++;
      this.onSpellCastRecord(spell.id);
    }
    if (this.mode === 'demo') {
      this.demoSpellsUnleashed++;
      if (spell.tier === 'UltraMax' || spell.tier === 'God') {
        this.demoSlowMoTimer = Math.max(this.demoSlowMoTimer, spell.tier === 'UltraMax' ? 1.85 : 1.15);
      }
    }

    // Trigger dramatic per-spell release choreography & movie-grade signature VFX!
    actor.rig.triggerReleaseAnim(spell.delivery, spell.tier);
    this.vfx.spawnSpellSignatureVfx(actor.position, targetPos, spell.school, spell.delivery, spell.tier);

    if (this.mode !== 'menu') {
      const { distance, pan } = this.getListenerSpatial(actor.position);
      this.audio.playCast(spell.school, spell.tier, actor.isPlayer ? 0 : distance, pan, actor.isPlayer);
    }

    const origin = actor.position.clone().add(new THREE.Vector3(0, 1.25, 0));
    const dir = targetPos.clone().sub(origin);
    if (dir.lengthSq() < 0.01) dir.set(Math.sin(actor.yaw), 0, Math.cos(actor.yaw));
    dir.normalize();

    // Special Ultra-Max & God mechanics
    if (spell.name === 'Phoenix Paradox') {
      actor.phoenixTimer = 20;
      this.vfx.spawnExplosion(actor.position, 'Ember', 9, true);
      this.pushFeed(`${actor.name} seals the Phoenix Paradox oath!`, 'ultimate');
      return;
    }
    if (spell.name === 'Weightless Dominion') {
      this.gravityMs2 = 1.6;
      setTimeout(() => {
        this.gravityMs2 = BASE_GRAVITY_MS2;
      }, 8000);
    } else if (spell.name === 'Crushing Anchor') {
      this.gravityMs2 = BASE_GRAVITY_MS2 * 2.5;
      setTimeout(() => {
        this.gravityMs2 = BASE_GRAVITY_MS2;
      }, 6000);
    }

    if (spell.delivery === 'SelfBuff' || spell.delivery === 'Wall') {
      if (spell.healAmount) {
        actor.hp = Math.min(actor.maxHp, actor.hp + spell.healAmount);
      }
      if (spell.shieldAmount) {
        actor.shieldHp += spell.shieldAmount;
      }
      if (spell.statusEffect) {
        this.applyStatus(actor, spell.statusEffect, spell.statusDuration || 4);
      }
      this.vfx.spawnExplosion(actor.position, spell.school, 4.5, spell.tier !== 'Common');
      return;
    }

    if (spell.delivery === 'Dash') {
      const dashDist = spell.tier === 'Devastating' || spell.tier === 'God' ? 12.5 : 8.5;
      const nx = actor.position.x + dir.x * dashDist;
      const nz = actor.position.z + dir.z * dashDist;
      const clamped = this.clampToWorld(nx, nz);
      this.vfx.spawnBeam(origin, new THREE.Vector3(clamped.x, origin.y, clamped.z), spell.school, 0.42);
      actor.position.x = clamped.x;
      actor.position.z = clamped.z;
      this.applyStatus(actor, 'Hasted', 2.5);
      this.applyAreaExplosion(actor, spell, actor.position, sigilBonus);
      return;
    }

    if (spell.delivery === 'Beam') {
      const beamEnd = origin.clone().addScaledVector(dir, 34);
      this.vfx.spawnBeam(origin, beamEnd, spell.school, spell.tier === 'UltraMax' ? 0.72 : spell.tier === 'God' ? 0.55 : 0.28);
      for (const other of this.actors) {
        if (!other.isAlive || other.id === actor.id) continue;
        const toEnemy = other.position.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(origin);
        const proj = toEnemy.dot(dir);
        if (proj > 0 && proj < 34) {
          const perpSq = toEnemy.lengthSq() - proj * proj;
          if (perpSq < 4.0) {
            this.applyDirectHit(actor, other, spell, dir.clone().multiplyScalar(spell.physics.speed), sigilBonus, null);
          }
        }
      }
      // Beam slices & shatters destructible pillars, walls, trees, and crystals in its path!
      if (this.world) {
        for (const prop of this.world.destructibles) {
          if (prop.destroyed) continue;
          const toProp = new THREE.Vector3(prop.x - origin.x, 0, prop.z - origin.z);
          const proj = toProp.x * dir.x + toProp.z * dir.z;
          if (proj > 0 && proj < 34) {
            const perpSq = toProp.x * toProp.x + toProp.z * toProp.z - proj * proj;
            if (perpSq < (prop.radius + 1.1) * (prop.radius + 1.1)) {
              this.damageDestructible(prop, spell.baseDamage * 1.9 * actor.trait.destructionMult, origin);
            }
          }
        }
      }
      const groundTarget = targetPos.clone();
      groundTarget.y = this.world?.groundHeightAt(groundTarget.x, groundTarget.z) || 0;
      this.applyAreaExplosion(actor, spell, groundTarget, sigilBonus);
      return;
    }

    if (spell.delivery === 'Area' || spell.delivery === 'Field' || spell.delivery === 'Curse' || spell.delivery === 'Summon') {
      const impactCenter = targetPos.clone();
      impactCenter.y = this.world?.groundHeightAt(impactCenter.x, impactCenter.z) || 0;
      this.applyAreaExplosion(actor, spell, impactCenter, sigilBonus);

      if (spell.delivery === 'Field' || spell.tier === 'God' || spell.tier === 'UltraMax') {
        const radius = Math.max(4.8, spell.physics.blastRadius);
        const col = SCHOOL_COLORS[spell.school]?.num ?? 0xf97316;
        const mesh = new THREE.Mesh(
          new THREE.RingGeometry(radius * 0.85, radius, 36),
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.58,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(impactCenter.x, impactCenter.y + 0.09, impactCenter.z);
        this.scene.add(mesh);
        this.fields.push({
          ownerId: actor.id,
          spell,
          center: impactCenter,
          radius,
          remaining: spell.tier === 'UltraMax' ? 8.0 : spell.tier === 'God' ? 6.0 : 4.2,
          tickTimer: 0.5,
          ringMesh: mesh,
        });
      }
      return;
    }

    // Projectile delivery (with Splitting / Rapid / Homing / Reflecting modifiers!)
    const volleyCount = spell.modifier === 'Splitting' || spell.tier === 'God' ? 3 : 1;
    const spread = 0.16;
    for (let k = 0; k < volleyCount; k++) {
      const offsetAngle = (k - (volleyCount - 1) / 2) * spread;
      const cos = Math.cos(offsetAngle);
      const sin = Math.sin(offsetAngle);
      const vDir = new THREE.Vector3(dir.x * cos - dir.z * sin, dir.y + 0.04, dir.x * sin + dir.z * cos).normalize();
      this.spawnProjectile(actor, spell, origin, vDir, sigilBonus);
    }
  }

  private spawnProjectile(
    owner: MageActor,
    spell: SpellData,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    sigilBonus: boolean,
  ): void {
    const col = SCHOOL_COLORS[spell.school]?.num ?? 0xf97316;
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(spell.tier === 'Devastating' ? 0.36 : 0.22, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(spell.tier === 'Devastating' ? 0.62 : 0.4, 10, 10),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    g.add(core);
    g.add(halo);
    g.position.copy(origin);
    this.scene.add(g);

    // Find homing target if Homing modifier
    let homingTargetId: string | null = null;
    if (spell.modifier === 'Homing') {
      let best = Infinity;
      for (const a of this.actors) {
        if (!a.isAlive || a.id === owner.id) continue;
        const d = a.position.distanceTo(origin);
        if (d < best) {
          best = d;
          homingTargetId = a.id;
        }
      }
    }

    this.projectiles.push({
      id: this.projIdCounter++,
      ownerId: owner.id,
      spell,
      mesh: g,
      position: origin.clone(),
      velocity: dir.clone().multiplyScalar(spell.physics.speed),
      life: 0,
      maxLife: 4.5,
      sigilBonus,
      bouncesLeft: spell.modifier === 'Reflecting' ? 2 : 0,
      homingTargetId,
    });
  }

  private applyDirectHit(
    attacker: MageActor | undefined,
    victim: MageActor,
    spell: SpellData,
    impactVel: THREE.Vector3,
    sigilBonus: boolean,
    blastDistance: number | null,
  ): void {
    if (!victim.isAlive) return;

    // Ward reflection / block mitigation
    if (victim.isBlocking && spell.delivery === 'Projectile') {
      this.audio.playWardBlock();
      victim.aura = Math.min(100, victim.aura + 8);
      if (victim.statuses.some((s) => s.type === 'Warded' && s.remaining > 0) && attacker) {
        // Reflect projectile back!
        const reflectDir = attacker.position.clone().sub(victim.position).normalize();
        this.spawnProjectile(victim, spell, victim.position.clone().add(new THREE.Vector3(0, 1.2, 0)), reflectDir, false);
        this.pushFeed(`${victim.name} reflected ${spell.name}!`, 'combo');
        return;
      }
    }

    const res = computeSpellImpact(
      spell,
      impactVel,
      victim.statuses,
      this.profile.realism,
      blastDistance,
      sigilBonus,
    );

    let dmg = Math.round(res.totalDamage * (attacker ? attacker.trait.damageMult : 1.0));
    if (victim.isBlocking && spell.modifier !== 'Piercing') {
      dmg = Math.round(dmg * 0.45);
    }

    // Absorb with active ward shield
    if (victim.shieldHp > 0) {
      const absorbed = Math.min(victim.shieldHp, dmg);
      victim.shieldHp -= absorbed;
      dmg -= absorbed;
    }

    victim.hp = Math.max(0, victim.hp - dmg);
    victim.focus = Math.max(0, victim.focus - Math.round(res.impulseNs * 0.08));
    victim.aura = Math.min(100, victim.aura + Math.round(dmg * 0.07));
    victim.velocity.add(res.deltaV);

    // Dramatic visual damage feedback: hit-flash + floating 3D damage number!
    if (dmg > 0) {
      victim.rig.triggerHitFlash(Math.min(1.5, dmg / 95));
      if (this.mode !== 'menu') {
        const isCrit = dmg >= 140 || !!res.comboLabel || spell.tier === 'God' || spell.tier === 'UltraMax';
        const tag =
          res.comboLabel ||
          (spell.tier === 'UltraMax' ? 'CATACLYSM' : spell.tier === 'God' ? 'GODLIKE' : '');
        this.spawnDamagePopup(
          victim.position,
          dmg,
          tag,
          SCHOOL_COLORS[spell.school]?.hex || '#facc15',
          isCrit,
        );
      }
      if (dmg >= 125 && !this.activeDialogue && this.mode !== 'menu' && Math.random() < 0.28) {
        this.triggerDialogue(victim, victim.dialogues.hit, false);
      }
    }

    if (attacker) {
      attacker.aura = Math.min(100, attacker.aura + Math.round(dmg * 0.06));
      if (spell.healAmount || spell.modifier === 'Parasitic') {
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(dmg * 0.22));
      }
      if (attacker.isPlayer) {
        this.damageDealt += dmg;
        this.lastKineticEnergyJ = res.kineticEnergyJ;
        this.lastImpulseNs = res.impulseNs;
        this.lastImpactVelMs = Number(impactVel.length().toFixed(1));
      }
    }

    if (res.comboLabel) {
      this.combosTriggered++;
      this.pushFeed(`${res.comboLabel} on ${victim.name} (${dmg} dmg)`, 'combo');
    }

    if (spell.statusEffect) {
      this.applyStatus(victim, spell.statusEffect, spell.statusDuration || 3);
      if (res.comboLabel === 'FLASH FREEZE') {
        this.applyStatus(victim, 'Frozen', 2.0);
      }
    }

    // Interrupt chants when Focus breaks or during first half of Ultra-Max (Section 3.6)
    if (victim.chanting) {
      const isUltraFirstHalf =
        victim.chanting.spell.tier === 'UltraMax' && victim.chanting.elapsed < victim.chanting.duration * 0.5;
      if (victim.focus <= 0 || isUltraFirstHalf || spell.statusEffect === 'Silenced') {
        if (victim.chanting.spell.tier === 'UltraMax') victim.aura = 0;
        this.pushFeed(`${victim.name}’s ${victim.chanting.spell.name} was INTERRUPTED!`, 'combo');
        victim.chanting = null;
      }
    }

    // Active Ragdoll Knockdown
    if (res.knockdown) {
      victim.isKnockedDown = true;
      victim.knockdownTimer = 1.5;
    }

    // Cinematic hit-stop & concussive aftermath for heavy/God/UltraMax impacts
    const player = this.getPlayer();
    const distToPlayer = player
      ? victim.position.distanceTo(player.position)
      : victim.position.distanceTo(this.camera.position);
    if (dmg >= 140 || spell.tier === 'God' || spell.tier === 'UltraMax') {
      if (victim.isPlayer || attacker?.isPlayer || this.mode === 'demo') {
        this.hitStopTimer = spell.tier === 'UltraMax' ? 0.13 : 0.06;
        this.cameraShake = Math.min(1.8, 0.38 + dmg * 0.0028);
        this.aftermathTimer = 2.4;
        if (victim.isPlayer && dmg >= 160) {
          this.audio.triggerConcussion();
        }
      }
    }
    if (this.mode !== 'menu') {
      this.audio.playImpact(distToPlayer, Math.min(1.5, dmg / 160), spell.school);
    }

    // Check lethal damage (with Phoenix Paradox check!)
    if (victim.hp <= 0) {
      if (victim.phoenixTimer > 0) {
        victim.phoenixTimer = 0;
        victim.hp = victim.maxHp;
        this.vfx.spawnExplosion(victim.position, 'Ember', 12, true);
        this.pushFeed(`${victim.name} rose from ash via PHOENIX PARADOX!`, 'ultimate');
      } else {
        this.handleActorDeath(victim, attacker);
      }
    }
  }

  private applyAreaExplosion(
    attacker: MageActor | undefined,
    spell: SpellData,
    center: THREE.Vector3,
    sigilBonus: boolean,
  ): void {
    const groundY = this.world?.groundHeightAt(center.x, center.z) ?? center.y;
    const blastPos = new THREE.Vector3(center.x, Math.max(groundY, center.y), center.z);
    const radius = Math.max(spell.tier === 'Common' ? 3.2 : 5.2, spell.physics.blastRadius);
    const isHeavy = spell.tier !== 'Common' || radius >= 5.2;
    this.vfx.spawnExplosion(new THREE.Vector3(blastPos.x, groundY, blastPos.z), spell.school, radius, isHeavy);

    const player = this.getPlayer();
    const distToPlayer = player ? blastPos.distanceTo(player.position) : blastPos.distanceTo(this.camera.position);
    if (this.mode !== 'menu') {
      this.audio.playImpact(distToPlayer, isHeavy ? 1.25 : 0.75, spell.school);
    }
    if (isHeavy && distToPlayer < 34) {
      this.cameraShake = Math.max(this.cameraShake, spell.tier === 'UltraMax' ? 1.45 : 0.58);
    }

    // Physical shockwave damage + ballistic knockback to all mages inside blast area
    for (const a of this.actors) {
      if (!a.isAlive || (attacker && a.id === attacker.id)) continue;
      const d = a.position.distanceTo(blastPos);
      if (d <= radius) {
        const pushDir = a.position.clone().sub(blastPos);
        if (pushDir.lengthSq() < 0.01) pushDir.set(1, 0.5, 0);
        pushDir.y = Math.max(0.45, pushDir.y + 0.55);
        pushDir.normalize().multiplyScalar(Math.max(18, spell.physics.speed * 0.92));
        this.applyDirectHit(attacker, a, spell, pushDir, sigilBonus, d);
      }
    }

    // True area destruction on pillars, ruined walls, trees, barricades, and crystal monoliths!
    if (this.world) {
      const destMult = (attacker ? attacker.trait.destructionMult : 1.0) * (this.mode === 'demo' ? 1.45 : 1.2);
      for (const prop of this.world.destructibles) {
        if (prop.destroyed) continue;
        const d = Math.hypot(prop.x - blastPos.x, prop.z - blastPos.z);
        if (d <= radius + prop.radius + 1.2) {
          const falloff = Math.max(0.45, 1 - d / (radius + prop.radius + 2.0));
          const structDmg =
            spell.baseDamage *
            (spell.school === 'Sonic' || spell.school === 'Iron' || spell.school === 'Gravity' ? 2.1 : 1.45) *
            destMult *
            falloff;
          this.damageDestructible(prop, structDmg, blastPos);
        }
      }
    }
  }

  private damageDestructible(
    prop: WorldObjects['destructibles'][number],
    dmg: number,
    fromPos: THREE.Vector3,
  ): void {
    if (prop.destroyed) return;
    prop.hp -= dmg;
    const pos = new THREE.Vector3(prop.x, prop.y + 1.1, prop.z);
    const dir = new THREE.Vector3(prop.x - fromPos.x, 0.75, prop.z - fromPos.z);
    if (dir.lengthSq() < 0.01) dir.set(1, 0.75, 0);
    dir.normalize();

    if (prop.hp > 0) {
      // Progressive visible damage: chips fly off, object shakes & leans away from the blast!
      const dmgFrac = 1 - Math.max(0, prop.hp / prop.maxHp);
      prop.tiltX = THREE.MathUtils.clamp(prop.tiltX + dir.z * 0.14 * (0.5 + dmgFrac), -0.34, 0.34);
      prop.tiltZ = THREE.MathUtils.clamp(prop.tiltZ - dir.x * 0.14 * (0.5 + dmgFrac), -0.34, 0.34);
      prop.shakeTimer = 0.28;
      this.vfx.spawnFractureDebris(pos, prop.colorHex, dir, 7);
      if (this.mode !== 'menu') {
        const dist = pos.distanceTo(this.getPlayer()?.position || this.camera.position);
        this.audio.playImpact(dist, 0.55, prop.materialKind === 'crystal' ? 'Crystal' : 'Iron');
      }
      return;
    }

    // Full structural collapse!
    prop.destroyed = true;
    prop.mesh.visible = false;
    if (prop.ruinMesh) {
      prop.ruinMesh.visible = true;
    }
    this.structuresBroken++;
    this.vfx.spawnFractureDebris(pos, prop.colorHex, dir, 30);
    this.vfx.spawnDecal(prop.x, prop.y, prop.z, 5.5, prop.materialKind === 'crystal' ? 'frost' : 'scorch');

    const dist = pos.distanceTo(this.getPlayer()?.position || this.camera.position);
    if (this.mode !== 'menu') {
      this.audio.playStructureShatter(dist, prop.materialKind);
      this.spawnDamagePopup(pos, 0, 'SHATTERED', '#f59e0b', true);
    }
    this.cameraShake = Math.max(this.cameraShake, 0.62);
    this.pushFeed(`Shattered ${prop.materialKind} structure!`, 'neutral');

    // Volatile Arcane Crystal Monoliths chain-detonate in a shockwave that damages nearby mages & props!
    if (prop.materialKind === 'crystal') {
      const blastCenter = new THREE.Vector3(prop.x, prop.y, prop.z);
      this.vfx.spawnExplosion(blastCenter, 'Crystal', 7.5, true);
      for (const a of this.actors) {
        if (!a.isAlive) continue;
        const ad = a.position.distanceTo(blastCenter);
        if (ad < 7.5) {
          const push = a.position.clone().sub(blastCenter).normalize();
          push.y = 0.55;
          a.velocity.addScaledVector(push, 13 * (1 - ad / 8.0));
          a.hp = Math.max(1, a.hp - Math.round(95 * (1 - ad / 8.5)));
          a.rig.triggerHitFlash(1.1);
        }
      }
    }
  }

  private handleActorDeath(victim: MageActor, killer: MageActor | undefined): void {
    victim.isAlive = false;
    victim.hp = 0;
    victim.chanting = null;
    if (killer && killer.id !== victim.id) {
      killer.kills++;
    }

    if (this.mode === 'demo' || this.mode === 'menu') {
      if (this.mode === 'demo' && killer && killer.id !== victim.id) {
        this.triggerDialogue(killer, killer.dialogues.victory, true);
      }
      this.vfx.spawnExplosion(victim.position, victim.school, 6.5, true);
      setTimeout(() => {
        if ((this.mode === 'demo' || this.mode === 'menu') && this.running) {
          const ang = Math.random() * Math.PI * 2;
          const r = 13 + Math.random() * 6;
          victim.isAlive = true;
          victim.hp = victim.maxHp;
          victim.mp = victim.maxMp;
          victim.aura = 90;
          victim.ultimateUsed = false;
          victim.statuses = [];
          victim.isKnockedDown = false;
          victim.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
          victim.velocity.set(0, 0, 0);
        }
      }, 3600);
      return;
    }

    if (this.mode === 'training') {
      // Rook resets after a quick dramatic stumble
      this.pushFeed('Rook shattered — recalibrating training automaton.', 'kill');
      setTimeout(() => {
        if (this.mode === 'training' && this.running) {
          victim.isAlive = true;
          victim.hp = victim.maxHp;
          victim.position.set(0, 0, -14);
          victim.velocity.set(0, 0, 0);
        }
      }, 2200);
      return;
    }

    if (this.mode === 'royale') {
      // Drop fallen mage's best spell tome!
      const dropSpell = victim.spells[1] || DEVASTATING_SPELLS[Math.floor(Math.random() * DEVASTATING_SPELLS.length)];
      this.spawnLootDrop('tome', victim.position.clone(), `${dropSpell.name} Tome`, dropSpell);

      const alive = this.actors.filter((a) => a.isAlive);
      if (victim.isPlayer) {
        this.matchResult = {
          outcome: 'defeat',
          title: `Fallen in Ashfall Royale — #${alive.length + 1}`,
          subtitle: killer ? `Eliminated by ${killer.name} (${killer.faction})` : 'Consumed by the Skyfall Collapse',
          killerBackstory: killer?.backstory,
          stats: {
            damageDealt: this.damageDealt,
            spellsCast: this.spellsCast,
            combosTriggered: this.combosTriggered,
            structuresBroken: this.structuresBroken,
            placement: alive.length + 1,
          },
        };
      } else if (alive.length === 1 && alive[0].isPlayer) {
        this.matchResult = {
          outcome: 'victory',
          title: 'CROWNBEARER OF ASHFALL ROYALE',
          subtitle: 'Last mage standing across the Shattered Crown.',
          stats: {
            damageDealt: this.damageDealt,
            spellsCast: this.spellsCast,
            combosTriggered: this.combosTriggered,
            structuresBroken: this.structuresBroken,
            placement: 1,
          },
        };
      } else if (killer?.isPlayer) {
        this.pushFeed(`Eliminated ${victim.name} (${alive.length} remaining)`, 'kill');
      }
      return;
    }

    // 1v1 Duel or Story Trial (Best of 3 rounds)
    if (victim.isPlayer) {
      this.enemyWins++;
      this.pushFeed(`Round ${this.round} lost to ${killer?.name || 'Opponent'}.`, 'kill');
    } else {
      this.playerWins++;
      this.pushFeed(`Round ${this.round} won!`, 'kill');
    }

    const roundsNeeded = this.activeTrial ? 2 : 2;
    if (this.playerWins >= roundsNeeded) {
      if (this.activeTrial) {
        this.onTrialComplete(this.activeTrial);
      }
      this.matchResult = {
        outcome: 'victory',
        title: this.activeTrial ? `${this.activeTrial.title} Cleared` : 'VICTORY IN THE DUEL',
        subtitle: this.activeTrial
          ? `Warden ${this.activeTrial.wardenName} defeated — reward spell unlocked.`
          : `Won ${this.playerWins}–${this.enemyWins} beneath the Aethercrown.`,
        stats: {
          damageDealt: this.damageDealt,
          spellsCast: this.spellsCast,
          combosTriggered: this.combosTriggered,
          structuresBroken: this.structuresBroken,
        },
      };
    } else if (this.enemyWins >= roundsNeeded) {
      this.matchResult = {
        outcome: 'defeat',
        title: 'DEFEATED',
        subtitle: killer ? `${killer.name} claimed the arena (${this.playerWins}–${this.enemyWins}).` : 'Defeated.',
        killerBackstory: killer?.backstory,
        stats: {
          damageDealt: this.damageDealt,
          spellsCast: this.spellsCast,
          combosTriggered: this.combosTriggered,
          structuresBroken: this.structuresBroken,
        },
      };
    } else {
      // Advance to next round after short pause
      this.round++;
      setTimeout(() => {
        if (!this.running || this.matchResult || this.mode === 'menu') return;
        this.resetDuelRound();
      }, 2100);
    }
  }

  private resetDuelRound(): void {
    this.roundTimer = 90;
    this.suddenDeath = false;
    const dist = Math.min(20, (this.world?.playRadius || 28) * 0.52);
    this.actors.forEach((a, idx) => {
      a.isAlive = true;
      a.hp = a.maxHp;
      a.mp = a.maxMp;
      a.focus = a.maxFocus;
      a.shieldHp = 0;
      a.statuses = [];
      a.chanting = null;
      a.isKnockedDown = false;
      a.velocity.set(0, 0, 0);
      a.position.set(0, 0, idx === 0 ? dist : -dist);
      a.cooldowns = a.cooldowns.map(() => 0);
    });
    this.pushFeed(`Round ${this.round} begins!`, 'neutral');
  }

  private applyStatus(actor: MageActor, type: StatusEffectType, duration: number): void {
    const existing = actor.statuses.find((s) => s.type === type);
    if (existing) {
      existing.remaining = Math.max(existing.remaining, duration);
    } else {
      actor.statuses.push({ type, remaining: duration, intensity: 1 });
    }
  }

  private clampToWorld(x: number, z: number): { x: number; z: number; hitBoundary: boolean } {
    const maxR = (this.world?.playRadius || 32) - 1.1;
    const r = Math.hypot(x, z);
    if (r > maxR) {
      return { x: (x / r) * maxR, z: (z / r) * maxR, hitBoundary: true };
    }
    return { x, z, hitBoundary: false };
  }

  private tryInteractWithLoot(player: MageActor): void {
    for (const drop of this.lootDrops) {
      if (drop.opened) continue;
      if (drop.position.distanceTo(player.position) <= 4.4) {
        if (drop.kind === 'shrine') {
          drop.opened = true;
          player.aura = Math.min(100, player.aura + 40);
          this.vfx.spawnExplosion(drop.position, 'Crystal', 4, false);
          this.pushFeed('Channeled Aura Shrine (+40 Aura).', 'combo');
          drop.mesh.visible = false;
          return;
        }
        drop.opened = true;
        drop.mesh.visible = false;
        this.vfx.spawnExplosion(drop.position, 'Aether', 4.5, drop.kind === 'vault' || drop.kind === 'airdrop');

        if (drop.kind === 'vault') {
          const ultra = ULTRAMAX_SPELLS[Math.floor(Math.random() * ULTRAMAX_SPELLS.length)];
          player.ultimate = ultra;
          player.aura = 100;
          this.brVaultHolder = player.name;
          this.pushFeed(`Claimed Crown Vault ULTRA-MAX TOME: ${ultra.name}!`, 'ultimate');
          return;
        }
        if (drop.kind === 'airdrop') {
          const god = GOD_SPELLS[Math.floor(Math.random() * GOD_SPELLS.length)];
          player.ultimate = god;
          player.aura = Math.min(100, player.aura + 35);
          this.pushFeed(`Crownshard Airdrop: Learned GOD SPELL ${god.name}!`, 'ultimate');
          return;
        }
        if (drop.kind === 'tome' && drop.spellReward) {
          player.spells[1] = drop.spellReward;
          this.pushFeed(`Equipped Fallen Tome: ${drop.spellReward.name} (Slot 2).`, 'combo');
          return;
        }
        // Standard Relic Crate Drop Table (Section 13.4: 55% Common, 25% Devastating, 12% Potion, 5% Ward, 3% God)
        const roll = Math.random();
        if (roll < 0.03) {
          const god = GOD_SPELLS[Math.floor(Math.random() * GOD_SPELLS.length)];
          player.ultimate = god;
          this.pushFeed(`Relic Crate (3%): GOD TOME ${god.name}!`, 'ultimate');
        } else if (roll < 0.08) {
          player.consumables.wardCharms++;
          this.pushFeed('Relic Crate: Found Ward Charm (Key 9).', 'neutral');
        } else if (roll < 0.2) {
          player.consumables.hpPotions++;
          player.consumables.mpPotions++;
          this.pushFeed('Relic Crate: Found Vitality & Aether Draughts (Keys 7/8).', 'neutral');
        } else if (roll < 0.45) {
          const dev = DEVASTATING_SPELLS[Math.floor(Math.random() * DEVASTATING_SPELLS.length)];
          const slot = Math.random() < 0.5 ? 1 : 4;
          player.spells[slot] = dev;
          this.pushFeed(`Relic Crate: Devastating Tome ${dev.name} (Slot ${slot + 1}).`, 'combo');
        } else {
          const common = ALL_SPELLS[10 + Math.floor(Math.random() * 825)];
          player.spells[0] = common;
          this.pushFeed(`Relic Crate: Awakened Tome ${common.name} (Slot 1).`, 'neutral');
        }
        return;
      }
    }
  }

  // Fixed-timestep simulation harness step (120 Hz)
  private stepPhysics(dt: number): void {
    if (!this.world || this.paused) return;

    // Tick active mage dialogue subtitle & floating 3D damage popups
    if (this.activeDialogue) {
      this.activeDialogue.remaining -= dt;
      if (this.activeDialogue.remaining <= 0) this.activeDialogue = null;
    }
    for (let i = this.damagePopups.length - 1; i >= 0; i--) {
      const pop = this.damagePopups[i];
      pop.life += dt;
      pop.worldPos.y += dt * 1.45;
      if (pop.life >= pop.maxLife) this.damagePopups.splice(i, 1);
    }

    if (this.matchResult) return;

    // Timers & Battle Royale Collapse
    if (this.mode === 'royale') {
      this.stepBattleRoyaleSystems(dt);
    } else if (this.mode !== 'training' && this.mode !== 'demo' && this.mode !== 'menu') {
      this.roundTimer = Math.max(0, this.roundTimer - dt);
      if (this.roundTimer <= 0 && !this.suddenDeath) {
        this.suddenDeath = true;
        this.pushFeed('SUDDEN DEATH — Mana regen doubled, damage surged!', 'ultimate');
      }
    }

    // Step all mage actors (including full cinematic AI combat in 'demo' & 'menu'!)
    const difficulty: BotDifficulty =
      this.mode === 'demo'
        ? 'Archmage'
        : this.mode === 'menu'
          ? 'Veteran'
          : this.activeTrial
            ? this.activeTrial.difficulty
            : this.profile.difficulty;
    const isEclipse = this.brActiveEvent?.id === 'eclipse';

    for (let i = 0; i < this.actors.length; i++) {
      const a = this.actors[i];
      if (!a.isAlive) continue;

      // Cooldowns & timers
      for (let c = 0; c < a.cooldowns.length; c++) {
        if (a.cooldowns[c] > 0) a.cooldowns[c] = Math.max(0, a.cooldowns[c] - dt);
      }
      if (a.dodgeCooldown > 0) a.dodgeCooldown = Math.max(0, a.dodgeCooldown - dt);
      if (a.phoenixTimer > 0) a.phoenixTimer = Math.max(0, a.phoenixTimer - dt);

      // Regen MP & Aura (supercharged in Cinematic Movie Demo so high-tier spells clash nonstop!)
      const mpRegen = this.mode === 'demo' || this.mode === 'menu' ? 42 : this.suddenDeath ? 24 : 15;
      a.mp = Math.min(a.maxMp, a.mp + mpRegen * dt);
      if (this.mode === 'demo' || this.mode === 'menu') {
        a.aura = Math.min(100, a.aura + 9 * dt);
      }
      if (!a.chanting) {
        a.focus = Math.min(a.maxFocus, a.focus + 24 * dt);
      }

      // Status effect ticks
      let speedMult = a.trait.speedMult;
      for (let s = a.statuses.length - 1; s >= 0; s--) {
        const st = a.statuses[s];
        st.remaining -= dt;
        if (st.type === 'Burning' || st.type === 'Poisoned') {
          a.hp = Math.max(1, a.hp - 14 * dt);
        } else if (st.type === 'Regenerating' && this.profile.realism < 0.95) {
          a.hp = Math.min(a.maxHp, a.hp + 26 * dt);
        } else if (st.type === 'Frozen' || st.type === 'Rooted') {
          speedMult = 0.0;
        } else if (st.type === 'Slowed' || st.type === 'Weighted') {
          speedMult = Math.min(speedMult, 0.55);
        } else if (st.type === 'Hasted') {
          speedMult = Math.max(speedMult, 1.38);
        }
        if (st.remaining <= 0) a.statuses.splice(s, 1);
      }

      // Knockdown recovery timer (1.5s per Section 4.3)
      if (a.isKnockedDown) {
        a.knockdownTimer -= dt;
        if (a.knockdownTimer <= 0) a.isKnockedDown = false;
      }

      // Chant progress
      if (a.chanting) {
        a.chanting.elapsed += dt;
        speedMult *= a.chanting.spell.tier === 'UltraMax' ? 0.0 : 0.35;
        if (a.chanting.elapsed >= a.chanting.duration) {
          const ch = a.chanting;
          a.chanting = null;
          this.releaseSpell(a, ch.spell, ch.slotIdx, ch.targetPos, ch.sigilBonus);
        }
      }

      // Compute desired movement direction
      let moveX = 0;
      let moveZ = 0;
      let sprinting = false;

      if (a.isPlayer) {
        // Camera yaw rotate with Q/E keys if desired
        if (this.keys.has('KeyQ')) this.cameraYaw += 2.1 * dt;
        if (this.keys.has('KeyC')) this.cameraYaw -= 2.1 * dt;

        const fwdX = -Math.sin(this.cameraYaw);
        const fwdZ = -Math.cos(this.cameraYaw);
        const rightX = Math.cos(this.cameraYaw);
        const rightZ = -Math.sin(this.cameraYaw);

        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) { moveX += fwdX; moveZ += fwdZ; }
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) { moveX -= fwdX; moveZ -= fwdZ; }
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) { moveX += rightX; moveZ += rightZ; }
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) { moveX -= rightX; moveZ -= rightZ; }

        sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && a.mp > 15;
        a.isBlocking = (this.isRightMouseDown || this.keys.has('KeyF')) && !a.chanting;

        // Smoothly face aim point
        const aim = this.getAimPointForPlayer(a);
        const desiredYaw = Math.atan2(aim.x - a.position.x, aim.z - a.position.z);
        a.yaw = desiredYaw;
      } else {
        // Bot Utility AI with realistic human reaction cadence
        a.aiThinkTimer -= dt;
        if (a.aiThinkTimer <= 0) {
          a.aiThinkTimer = DIFFICULTY_TABLE[difficulty].reactionDelaySec * (0.85 + Math.random() * 0.35);
          const views = this.actors.map((act) => ({
            id: act.id,
            position: act.position,
            hp: act.hp,
            maxHp: act.maxHp,
            mp: act.mp,
            maxMp: act.maxMp,
            aura: act.aura,
            isAlive: act.isAlive,
            isChanting: !!act.chanting,
            chantTier: act.chanting?.spell.tier || null,
            personality: act.personality,
            spells: act.spells,
            ultimate: act.ultimate,
            cooldowns: act.cooldowns,
            ultimateUsed: act.ultimateUsed,
          }));
          const dec = evaluateBotUtility(views[i], views, difficulty, this.brSafeRadius, this.mode === 'royale', this.elapsedTime);
          a.aiMoveX = dec.moveDirX;
          a.aiMoveZ = dec.moveDirZ;
          a.aiSprint = dec.sprint;
          a.isBlocking = dec.block;
          if (dec.aimPoint) {
            a.yaw = Math.atan2(dec.aimPoint.x - a.position.x, dec.aimPoint.z - a.position.z);
          }
          if (dec.castSlot !== null && dec.aimPoint) {
            this.beginCast(a, dec.castSlot, dec.aimPoint, false);
          }
        }
        moveX = a.aiMoveX;
        moveZ = a.aiMoveZ;
        sprinting = a.aiSprint;
      }

      // Surface physics (Section 4.4: Ice friction = 0.05, Water/Swamp slows + Soaked)
      const surface = this.world.surfaceTypeAt(a.position.x, a.position.z);
      const friction = surface === 'ice' ? 1.8 : 11.0;
      if (surface === 'swamp' || surface === 'water') {
        speedMult *= 0.7;
        this.applyStatus(a, 'Soaked', 2.0);
      } else if (surface === 'lava') {
        this.applyStatus(a, 'Burning', 2.0);
      }

      const len = Math.hypot(moveX, moveZ);
      const maxSpd = (sprinting ? SPRINT_SPEED_MS : WALK_SPEED_MS) * speedMult * (a.isBlocking ? 0.55 : 1.0);
      if (sprinting && len > 0.01) a.mp = Math.max(0, a.mp - 14 * dt);

      if (!a.isKnockedDown && len > 0.01) {
        const targetVx = (moveX / len) * maxSpd;
        const targetVz = (moveZ / len) * maxSpd;
        a.velocity.x = THREE.MathUtils.damp(a.velocity.x, targetVx, friction, dt);
        a.velocity.z = THREE.MathUtils.damp(a.velocity.z, targetVz, friction, dt);
      } else {
        a.velocity.x = THREE.MathUtils.damp(a.velocity.x, 0, a.isKnockedDown ? 3.5 : friction, dt);
        a.velocity.z = THREE.MathUtils.damp(a.velocity.z, 0, a.isKnockedDown ? 3.5 : friction, dt);
      }

      // Gravity integration
      a.velocity.y -= this.gravityMs2 * dt;
      a.position.addScaledVector(a.velocity, dt);

      // Ground contact & fall impact damage (Section 4.2)
      const gy = this.world.groundHeightAt(a.position.x, a.position.z);
      if (a.position.y <= gy) {
        const impactVy = Math.abs(a.velocity.y);
        if (impactVy > 7.7) {
          const fallDmg = computeCollisionDamage(impactVy, this.profile.realism);
          if (fallDmg > 0) {
            a.hp = Math.max(1, a.hp - fallDmg);
            if (a.isPlayer) this.pushFeed(`Hard fall impact (-${fallDmg} HP)`, 'damage');
          }
        }
        a.position.y = gy;
        a.velocity.y = 0;
        a.isGrounded = true;
      } else {
        a.isGrounded = false;
      }

      // Arena perimeter & Wall-Slam physics damage (Section 4.2)
      const clamped = this.clampToWorld(a.position.x, a.position.z);
      if (clamped.hitBoundary) {
        const horizSpeed = Math.hypot(a.velocity.x, a.velocity.z);
        const slamDmg = computeCollisionDamage(horizSpeed, this.profile.realism);
        if (slamDmg > 0) {
          a.hp = Math.max(1, a.hp - slamDmg);
          this.vfx.spawnExplosion(a.position, 'Iron', 2.4, false);
          if (a.isPlayer) this.pushFeed(`Wall-slam collision (-${slamDmg} HP)!`, 'damage');
        }
        a.position.x = clamped.x;
        a.position.z = clamped.z;
        a.velocity.x *= -0.35;
        a.velocity.z *= -0.35;
      }

      // Collisions against destructible pillars & static building columns
      for (const prop of this.world.destructibles) {
        if (prop.destroyed) continue;
        const dx = a.position.x - prop.x;
        const dz = a.position.z - prop.z;
        const minD = prop.radius + 0.55;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          const speed = Math.hypot(a.velocity.x, a.velocity.z);
          if (speed > 8.2) {
            const slam = computeCollisionDamage(speed, this.profile.realism);
            a.hp = Math.max(1, a.hp - slam);
            this.damageDestructible(prop, slam * 2.5, a.position);
          }
          a.position.x = prop.x + nx * minD;
          a.position.z = prop.z + nz * minD;
        }
      }

      // Skyfall Ring damage in Battle Royale
      if (this.mode === 'royale') {
        const distC = Math.hypot(a.position.x, a.position.z);
        const phaseCfg = SKYFALL_PHASES[Math.min(SKYFALL_PHASES.length - 1, this.brPhase - 1)];
        if (distC > this.brSafeRadius && phaseCfg.damage > 0) {
          a.hp -= phaseCfg.damage * dt;
          if (a.hp <= 0) this.handleActorDeath(a, undefined);
        }
      }

      // Update visual rig transform + dramatic spellcasting choreography
      a.rig.root.position.copy(a.position);
      a.rig.root.rotation.y = a.yaw;
      a.rig.updateVisuals({
        dt,
        time: this.elapsedTime,
        speed: Math.hypot(a.velocity.x, a.velocity.z),
        aura: a.aura,
        mpRatio: a.mp / a.maxMp,
        isChanting: !!a.chanting,
        chantProgress: a.chanting ? a.chanting.elapsed / Math.max(0.01, a.chanting.duration) : 0,
        chantTier: a.chanting?.spell.tier || null,
        chantDelivery: a.chanting?.spell.delivery || null,
        isBlocking: a.isBlocking,
        isKnockedDown: a.isKnockedDown,
        isDead: !a.isAlive,
        eclipseHidden: isEclipse && !a.isPlayer,
      });
    }

    // Animate shaking & progressive leaning on damaged destructible objects
    for (const prop of this.world.destructibles) {
      if (prop.destroyed) continue;
      if (prop.shakeTimer > 0) {
        prop.shakeTimer = Math.max(0, prop.shakeTimer - dt);
        const s = prop.shakeTimer * 0.65;
        prop.mesh.position.set(
          prop.x + (Math.random() - 0.5) * s,
          prop.y,
          prop.z + (Math.random() - 0.5) * s,
        );
      } else {
        prop.mesh.position.set(prop.x, prop.y, prop.z);
      }
      prop.mesh.rotation.x = THREE.MathUtils.damp(prop.mesh.rotation.x, prop.tiltX, 8, dt);
      prop.mesh.rotation.z = THREE.MathUtils.damp(prop.mesh.rotation.z, prop.tiltZ, 8, dt);
    }

    this.stepProjectiles(dt);
    this.stepFields(dt);
    this.updateTensionDirector(dt);
  }

  private stepProjectiles(dt: number): void {
    if (!this.world) return;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      // Homing steering
      if (p.homingTargetId) {
        const tgt = this.actors.find((a) => a.id === p.homingTargetId && a.isAlive);
        if (tgt) {
          _v1.copy(tgt.position).add(_v2.set(0, 1.1, 0)).sub(p.position).normalize();
          const spd = p.velocity.length();
          p.velocity.lerp(_v1.multiplyScalar(spd), Math.min(1, dt * 3.8));
        }
      }

      // Section 4.2 Quadratic Drag + Gravity
      applyProjectileDragAndGravity(
        p.velocity,
        p.spell.physics.massKg,
        p.spell.physics.dragCoeff,
        p.spell.physics.areaM2,
        this.gravityMs2,
        dt,
      );
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      let hit = false;

      // Ground hit
      const gy = this.world.groundHeightAt(p.position.x, p.position.z);
      if (p.position.y <= gy + 0.15) {
        if (p.bouncesLeft > 0) {
          p.bouncesLeft--;
          p.position.y = gy + 0.2;
          p.velocity.y = Math.abs(p.velocity.y) * 0.78;
        } else {
          hit = true;
        }
      }

      // Actor hit check
      if (!hit) {
        for (const a of this.actors) {
          if (!a.isAlive || a.id === p.ownerId) continue;
          const dx = a.position.x - p.position.x;
          const dz = a.position.z - p.position.z;
          const dy = a.position.y + 1.0 - p.position.y;
          if (dx * dx + dz * dz < 1.15 && Math.abs(dy) < 1.25) {
            const owner = this.actors.find((x) => x.id === p.ownerId);
            this.applyDirectHit(owner, a, p.spell, p.velocity, p.sigilBonus, null);
            hit = true;
            break;
          }
        }
      }

      // Destructible pillar / tree / wall / crystal hit check
      if (!hit) {
        for (const prop of this.world.destructibles) {
          if (prop.destroyed) continue;
          const d = Math.hypot(prop.x - p.position.x, prop.z - p.position.z);
          if (d < prop.radius + 0.55 && p.position.y < prop.y + prop.height + 0.4) {
            this.damageDestructible(prop, p.spell.baseDamage * 1.65, p.position);
            if (p.bouncesLeft > 0) {
              p.bouncesLeft--;
              p.velocity.x = -p.velocity.x * 0.85;
              p.velocity.z = -p.velocity.z * 0.85;
            } else {
              hit = true;
            }
            break;
          }
        }
      }

      if (hit) {
        const owner = this.actors.find((x) => x.id === p.ownerId);
        // Every projectile impact triggers real area splash, cratering, and object damage!
        this.applyAreaExplosion(owner, p.spell, p.position, p.sigilBonus);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private stepFields(dt: number): void {
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i];
      f.remaining -= dt;
      f.tickTimer -= dt;
      f.ringMesh.rotation.z += dt * 0.8;

      if (f.tickTimer <= 0) {
        f.tickTimer = 0.75;
        const owner = this.actors.find((a) => a.id === f.ownerId);
        for (const a of this.actors) {
          if (!a.isAlive || a.id === f.ownerId) continue;
          if (a.position.distanceTo(f.center) <= f.radius) {
            a.hp = Math.max(0, a.hp - Math.round(f.spell.baseDamage * 0.22));
            if (f.spell.statusEffect) this.applyStatus(a, f.spell.statusEffect, 2.0);
            if (a.hp <= 0) this.handleActorDeath(a, owner);
          }
        }
      }

      if (f.remaining <= 0) {
        this.scene.remove(f.ringMesh);
        f.ringMesh.geometry.dispose();
        (f.ringMesh.material as THREE.Material).dispose();
        this.fields.splice(i, 1);
      }
    }
  }

  private stepBattleRoyaleSystems(dt: number): void {
    this.brPhaseTimer -= dt;
    this.brWarningText = this.brPhaseTimer < 15 && this.brPhase < 6 ? `Skyfall Ring collapsing to Phase ${this.brPhase + 1} in ${Math.ceil(this.brPhaseTimer)}s!` : null;

    if (this.brPhaseTimer <= 0 && this.brPhase < SKYFALL_PHASES.length) {
      this.brPhase++;
      const cfg = SKYFALL_PHASES[this.brPhase - 1];
      this.brPhaseTimer = cfg.duration;
      this.pushFeed(`Skyfall Phase ${this.brPhase}: Safe zone shrinking to ${cfg.safeRadius}m!`, 'ultimate');
      if (this.brPhase >= 4 && !this.brVaultOpen) {
        this.brVaultOpen = true;
        this.spawnLootDrop('vault', new THREE.Vector3(0, 0, 0), 'THE CROWN VAULT (Ultra-Max Tome)');
        this.pushFeed('THE CROWN VAULT HAS OPENED AT THE CROWN CORE!', 'ultimate');
      }
    }

    const targetR = SKYFALL_PHASES[Math.min(SKYFALL_PHASES.length - 1, this.brPhase - 1)].safeRadius;
    this.brSafeRadius = THREE.MathUtils.damp(this.brSafeRadius, targetR, 0.35, dt);
    if (this.world?.skyfallRingMesh) {
      const s = this.brSafeRadius / 122;
      this.world.skyfallRingMesh.scale.set(s, 1, s);
    }

    // Crownshard Airdrops
    this.brAirdropTimer -= dt;
    if (this.brAirdropTimer <= 0) {
      this.brAirdropTimer = 46;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * Math.max(12, this.brSafeRadius * 0.65);
      const ax = Math.cos(a) * r;
      const az = Math.sin(a) * r;
      const ay = this.world?.groundHeightAt(ax, az) || 0;
      this.spawnLootDrop('airdrop', new THREE.Vector3(ax, ay, az), 'Crownshard Airdrop (Guaranteed God Tome)');
      this.vfx.spawnExplosion(new THREE.Vector3(ax, ay, az), 'Aether', 10, true);
      this.pushFeed('A Crownshard Airdrop has struck the island!', 'ultimate');
    }

    // Random Battle Royale World Events (Section 13.6)
    if (this.brActiveEvent) {
      this.brActiveEvent.remaining -= dt;
      if (this.brActiveEvent.id === 'gravity_gale') {
        this.gravityMs2 = 5.5 + Math.sin(this.elapsedTime * 1.4) * 3.8;
      } else if (this.brActiveEvent.id === 'thunderhead' && Math.random() < dt * 0.7) {
        const rx = (Math.random() - 0.5) * this.brSafeRadius;
        const rz = (Math.random() - 0.5) * this.brSafeRadius;
        this.vfx.spawnBeam(new THREE.Vector3(rx, 42, rz), new THREE.Vector3(rx, 0, rz), 'Storm', 0.45);
        this.vfx.spawnExplosion(new THREE.Vector3(rx, 0, rz), 'Storm', 6, true);
      }
      if (this.brActiveEvent.remaining <= 0) {
        this.brActiveEvent = null;
        this.gravityMs2 = BASE_GRAVITY_MS2;
      }
    } else {
      this.brEventTimer -= dt;
      if (this.brEventTimer <= 0) {
        this.brEventTimer = 50;
        const ev = ROYALE_EVENTS[Math.floor(Math.random() * ROYALE_EVENTS.length)];
        this.brActiveEvent = { id: ev.id, name: ev.name, remaining: 24 };
        this.pushFeed(`WORLD EVENT: ${ev.name} — ${ev.desc}`, 'ultimate');
      }
    }
  }

  private updateTensionDirector(dt: number): void {
    const player = this.getPlayer();
    let targetLevel: TensionLevel = 0;

    if (this.demoSlowMoTimer > 0) {
      this.demoSlowMoTimer = Math.max(0, this.demoSlowMoTimer - dt);
    }

    if (this.aftermathTimer > 0) {
      this.aftermathTimer -= dt;
      targetLevel = 5;
    } else if (this.actors.some((a) => a.isAlive && a.chanting?.spell.tier === 'UltraMax')) {
      targetLevel = 4;
    } else if (this.actors.some((a) => a.isAlive && a.chanting?.spell.tier === 'God')) {
      targetLevel = 3;
    } else if (player && player.hp / player.maxHp < 0.5) {
      targetLevel = 2;
    } else if (this.mode === 'demo' || this.damageDealt > 0 || (player && player.hp < player.maxHp)) {
      targetLevel = 1;
    }

    this.tensionLevel = targetLevel;
    if (this.mode === 'demo' && (this.demoSlowMoOverride || this.demoSlowMoTimer > 0)) {
      this.timeScale = 0.36;
    } else {
      this.timeScale = targetLevel === 4 ? 0.72 : 1.0;
    }

    // Dynamic lighting & FOV adaptation per Tension Level (Section 5.2)
    const targetFov =
      this.mode === 'demo' && this.demoShotMode === 'closeup'
        ? 46
        : targetLevel === 4
          ? 64
          : targetLevel === 2
            ? 53
            : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4, dt);
      this.camera.updateProjectionMatrix();
    }

    const targetKeyInt = targetLevel === 3 ? 1.15 : targetLevel === 4 ? 1.75 : 1.38;
    this.keyLight.intensity = THREE.MathUtils.damp(this.keyLight.intensity, targetKeyInt, 3, dt);
    if (this.mode !== 'menu') {
      this.audio.updateTension(targetLevel, this.elapsedTime);
    }
  }

  private updateCamera(dt: number): void {
    if (this.mode === 'menu') {
      // Sweeping golden-dusk open-world valley vista showing live AI archmages battling in the Colosseum
      const angle = this.elapsedTime * 0.12 + 0.55;
      this.camera.position.set(
        Math.cos(angle) * 32,
        12.5 + Math.sin(angle * 0.65) * 3.0,
        Math.sin(angle) * 32,
      );
      this.camera.lookAt(0, 3.2, 0);
      return;
    }

    if (this.mode === 'demo') {
      // Autonomous Cinematic Movie Director Camera!
      const alive = this.actors.filter((a) => a.isAlive);
      if (!alive.length) return;

      this.demoShotTimer += dt;
      const modes: Array<'orbit' | 'closeup' | 'action' | 'crane'> = ['action', 'closeup', 'orbit', 'crane'];
      if (this.demoShotTimer > 4.6) {
        this.demoShotTimer = 0;
        const chanterIdx = alive.findIndex(
          (a) => a.chanting && (a.chanting.spell.tier === 'UltraMax' || a.chanting.spell.tier === 'God'),
        );
        if (chanterIdx >= 0) {
          this.demoFocusIdx = chanterIdx;
          this.demoShotMode = 'closeup';
        } else {
          this.demoFocusIdx = (this.demoFocusIdx + 1) % alive.length;
          this.demoShotMode = modes[(modes.indexOf(this.demoShotMode) + 1) % modes.length];
        }
      }

      const focus = alive[this.demoFocusIdx % alive.length];
      const ang = this.elapsedTime * 0.42;

      if (this.demoShotMode === 'closeup') {
        const fwdX = Math.sin(focus.yaw);
        const fwdZ = Math.cos(focus.yaw);
        _camDesired.set(
          focus.position.x + fwdX * 4.2 + Math.cos(ang) * 2.4,
          focus.position.y + 2.35,
          focus.position.z + fwdZ * 4.2 + Math.sin(ang) * 2.4,
        );
        _camTarget.set(focus.position.x, focus.position.y + 1.55, focus.position.z);
      } else if (this.demoShotMode === 'action') {
        const fwdX = Math.sin(focus.yaw);
        const fwdZ = Math.cos(focus.yaw);
        _camDesired.set(
          focus.position.x - fwdX * 8.5 + fwdZ * 3.5,
          focus.position.y + 3.6,
          focus.position.z - fwdZ * 8.5 - fwdX * 3.5,
        );
        _camTarget.set(
          focus.position.x + fwdX * 6.5,
          focus.position.y + 1.65,
          focus.position.z + fwdZ * 6.5,
        );
      } else if (this.demoShotMode === 'crane') {
        _camDesired.set(
          Math.cos(ang * 0.55) * 25,
          16.5 + Math.sin(ang) * 2.2,
          Math.sin(ang * 0.55) * 25,
        );
        _camTarget.set(focus.position.x * 0.4, 2.4, focus.position.z * 0.4);
      } else {
        _camDesired.set(
          focus.position.x + Math.cos(ang * 0.8) * 14.5,
          focus.position.y + 6.2,
          focus.position.z + Math.sin(ang * 0.8) * 14.5,
        );
        _camTarget.set(focus.position.x, focus.position.y + 1.8, focus.position.z);
      }

      if (this.cameraShake > 0.01) {
        _camDesired.x += (Math.random() - 0.5) * this.cameraShake;
        _camDesired.y += (Math.random() - 0.5) * this.cameraShake * 0.7;
        this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 7, dt);
      }

      const alpha = 1 - Math.exp(-4.2 * dt);
      this.camera.position.lerp(_camDesired, alpha);
      this.camera.lookAt(_camTarget);
      return;
    }

    const player = this.getPlayer();
    if (!player) return;

    const camDist = player.chanting?.spell.tier === 'UltraMax' ? 14.5 : 10.5;
    const camHeight = player.chanting?.spell.tier === 'UltraMax' ? 6.5 : 4.9;
    _camDesired.set(
      player.position.x + Math.sin(this.cameraYaw) * camDist,
      player.position.y + camHeight,
      player.position.z + Math.cos(this.cameraYaw) * camDist,
    );

    if (this.cameraShake > 0.01) {
      _camDesired.x += (Math.random() - 0.5) * this.cameraShake;
      _camDesired.y += (Math.random() - 0.5) * this.cameraShake * 0.7;
      this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 8, dt);
    }

    const alpha = 1 - Math.exp(-8 * dt);
    this.camera.position.lerp(_camDesired, alpha);

    _camTarget.set(
      player.position.x - Math.sin(this.cameraYaw) * 6,
      player.position.y + 1.85,
      player.position.z - Math.cos(this.cameraYaw) * 6,
    );
    this.camera.lookAt(_camTarget);
  }

  private animateWorldDetails(dt: number): void {
    if (!this.world) return;
    // Rotate Aethercrown & shards in the sky
    this.world.aethercrownGroup.rotation.y += dt * 0.11;
    // Rotate Baroque Clocktower astronomical gears
    for (let i = 0; i < this.world.clockGears.length; i++) {
      this.world.clockGears[i].rotation.z += dt * (i % 2 === 0 ? 0.45 : -0.7);
      this.world.clockGears[i].rotation.y += dt * 0.25;
    }
    // Flicker iron brazier flames
    for (let i = 0; i < this.world.brazierFlames.length; i++) {
      const f = this.world.brazierFlames[i];
      const s = 0.85 + Math.sin(this.elapsedTime * 11 + i * 2.1) * 0.22;
      f.scale.set(0.9 + (s - 0.85) * 0.4, s, 0.9 + (s - 0.85) * 0.4);
    }
    // Gentle golden-dusk breeze swaying forest canopies and meadow grass
    for (let i = 0; i < this.world.swayingFoliage.length; i++) {
      const foliage = this.world.swayingFoliage[i];
      const phase = this.elapsedTime * 1.15 + i * 1.3;
      foliage.rotation.z = Math.sin(phase) * 0.0085;
      foliage.rotation.x = Math.cos(phase * 0.7) * 0.006;
    }
  }

  private emitHud(): void {
    const player = this.getPlayer();
    const aliveList = this.actors.filter((a) => a.isAlive);

    // Find closest living enemy as HUD target
    let nearestEnemy: MageActor | null = null;
    let nearestDist = Infinity;
    if (player) {
      for (const a of aliveList) {
        if (a.isPlayer) continue;
        const d = a.position.distanceTo(player.position);
        if (d < nearestDist) {
          nearestDist = d;
          nearestEnemy = a;
        }
      }
    }

    // Current biome name
    let biomeName = this.activeTrial?.arenaBiome || 'The Crown Core';
    if (player && this.mode === 'royale') {
      let best = Infinity;
      for (const b of ROYALE_BIOMES) {
        const d = Math.hypot(player.position.x - b.center[0], player.position.z - b.center[1]);
        if (d < best) {
          best = d;
          biomeName = b.name;
        }
      }
    }

    // Nearby loot interact prompt
    let nearbyPrompt: string | null = null;
    if (player && this.mode === 'royale') {
      for (const drop of this.lootDrops) {
        if (!drop.opened && drop.position.distanceTo(player.position) <= 4.4) {
          nearbyPrompt = `Press [E] — ${drop.label}`;
          break;
        }
      }
    }

    const phaseCfg = SKYFALL_PHASES[Math.min(SKYFALL_PHASES.length - 1, this.brPhase - 1)];
    const minimapPoints: HudSnapshot['royale']['minimapPoints'] = [];
    if (this.mode === 'royale') {
      for (const a of aliveList) {
        minimapPoints.push({ x: a.position.x, z: a.position.z, kind: a.isPlayer ? 'player' : 'bot' });
      }
      for (const d of this.lootDrops) {
        if (!d.opened && d.kind !== 'tome') {
          minimapPoints.push({ x: d.position.x, z: d.position.z, kind: d.kind });
        }
      }
    }

    // Project 3D floating damage popups into screen percentages (never obstructing center reticle!)
    const projectedPopups: FloatingDamagePopup[] = [];
    if (this.mode !== 'menu') {
      for (const pop of this.damagePopups) {
        _v3.copy(pop.worldPos).project(this.camera);
        if (_v3.z < 1 && _v3.z > -1) {
          const xPct = (_v3.x * 0.5 + 0.5) * 100;
          const yPct = (-_v3.y * 0.5 + 0.5) * 100;
          const inCenterCrosshair = xPct > 42 && xPct < 58 && yPct > 41 && yPct < 59;
          if (!inCenterCrosshair && xPct >= 4 && xPct <= 96 && yPct >= 6 && yPct <= 90) {
            projectedPopups.push({
              id: pop.id,
              xPct,
              yPct,
              amount: pop.amount,
              label: pop.label,
              colorHex: pop.colorHex,
              isCrit: pop.isCrit,
              alpha: Math.max(0, 1 - pop.life / pop.maxLife),
            });
          }
        }
      }
    }

    const demoFocus = aliveList.length ? aliveList[this.demoFocusIdx % aliveList.length] : null;
    const shotLabelMap: Record<typeof this.demoShotMode, string> = {
      closeup: 'CLOSE-UP · INCANTATION',
      action: 'DUEL TRACKING CAM',
      orbit: 'ORBITAL ARENA CAM',
      crane: 'EPIC DESTRUCTION CRANE',
    };

    this.onHudUpdate({
      mode: this.mode,
      round: this.round,
      playerWins: this.playerWins,
      enemyWins: this.enemyWins,
      roundTimer: Math.ceil(this.roundTimer),
      suddenDeath: this.suddenDeath,
      tensionLevel: this.tensionLevel,
      tensionLabel: TENSION_LABELS[this.tensionLevel],
      player: player
        ? {
            name: player.name,
            ethnicity: player.appearance.ethnicity,
            traitName: player.trait.name,
            hp: Math.round(player.hp),
            maxHp: player.maxHp,
            mp: Math.round(player.mp),
            maxMp: player.maxMp,
            focus: Math.round(player.focus),
            maxFocus: player.maxFocus,
            aura: Math.round(player.aura),
            speedMs: Number(Math.hypot(player.velocity.x, player.velocity.z).toFixed(1)),
            isChanting: !!player.chanting,
            chantSpellName: player.chanting?.spell.name || '',
            chantProgress: player.chanting ? player.chanting.elapsed / Math.max(0.01, player.chanting.duration) : 0,
            chantText: player.chanting?.spell.chantText || '',
            isBlocking: player.isBlocking,
            isKnockedDown: player.isKnockedDown,
            statuses: player.statuses.map((s) => ({ ...s })),
            cooldowns: [...player.cooldowns],
            ultimateUsed: player.ultimateUsed,
            kills: player.kills,
            consumables: { ...player.consumables },
            position: [player.position.x, player.position.y, player.position.z],
            biomeName,
          }
        : {
            name: this.profile.name,
            ethnicity: this.profile.ethnicity || 'South Asian',
            traitName: 'Witherborn Sovereign',
            hp: 1150,
            maxHp: 1150,
            mp: 600,
            maxMp: 600,
            focus: 220,
            maxFocus: 220,
            aura: 0,
            speedMs: 0,
            isChanting: false,
            chantSpellName: '',
            chantProgress: 0,
            chantText: '',
            isBlocking: false,
            isKnockedDown: false,
            statuses: [],
            cooldowns: [0, 0, 0, 0, 0, 0, 0],
            ultimateUsed: false,
            kills: 0,
            consumables: { hpPotions: 0, mpPotions: 0, wardCharms: 0 },
            position: [0, 0, 0],
            biomeName: 'The Crown Core',
          },
      target: nearestEnemy
        ? {
            name: nearestEnemy.name,
            faction: nearestEnemy.faction,
            ethnicity: nearestEnemy.appearance.ethnicity,
            traitName: nearestEnemy.trait.name,
            backstory: nearestEnemy.backstory,
            hp: Math.round(nearestEnemy.hp),
            maxHp: nearestEnemy.maxHp,
            mp: Math.round(nearestEnemy.mp),
            maxMp: nearestEnemy.maxMp,
            focus: Math.round(nearestEnemy.focus),
            maxFocus: nearestEnemy.maxFocus,
            aura: Math.round(nearestEnemy.aura),
            school: nearestEnemy.school,
            isChanting: !!nearestEnemy.chanting,
            chantSpellName: nearestEnemy.chanting?.spell.name || '',
            chantProgress: nearestEnemy.chanting
              ? nearestEnemy.chanting.elapsed / Math.max(0.01, nearestEnemy.chanting.duration)
              : 0,
            distance: Number(nearestDist.toFixed(1)),
            statuses: nearestEnemy.statuses.map((s) => ({ ...s })),
          }
        : null,
      royale: {
        aliveCount: aliveList.length,
        totalCount: 30,
        phase: this.brPhase,
        phaseTimer: Math.max(0, Math.ceil(this.brPhaseTimer)),
        safeRadius: Math.round(this.brSafeRadius),
        damageOutside: phaseCfg.damage,
        inSafeZone: player ? Math.hypot(player.position.x, player.position.z) <= this.brSafeRadius : true,
        activeEvent: this.brActiveEvent ? this.brActiveEvent.name : null,
        warningText: this.brWarningText,
        vaultOpen: this.brVaultOpen,
        vaultHolder: this.brVaultHolder,
        minimapPoints,
      },
      demo: {
        active: this.mode === 'demo',
        focusMageName: demoFocus?.name || 'Lyra Veyrath',
        focusMageEthnicity: demoFocus?.appearance.ethnicity || 'South Asian',
        focusMageTrait: demoFocus?.trait.name || 'Witherborn Sovereign',
        focusMageSchool: demoFocus?.school || 'Ember',
        cameraShotLabel: shotLabelMap[this.demoShotMode],
        slowMoActive: this.demoSlowMoOverride || this.demoSlowMoTimer > 0,
        structuresBroken: this.structuresBroken,
        spellsUnleashed: this.demoSpellsUnleashed,
        aliveMages: aliveList.slice(0, 6).map((m) => ({
          id: m.id,
          name: m.name,
          school: m.school,
          ethnicity: m.appearance.ethnicity,
          hpPct: Math.round((m.hp / m.maxHp) * 100),
        })),
      },
      dialogueLine: this.activeDialogue
        ? {
            id: this.activeDialogue.id,
            speaker: this.activeDialogue.speaker,
            ethnicity: this.activeDialogue.ethnicity,
            traitName: this.activeDialogue.traitName,
            text: this.activeDialogue.text,
            school: this.activeDialogue.school,
            isUltimate: this.activeDialogue.isUltimate,
          }
        : null,
      damagePopups: projectedPopups,
      feed: [...this.feed],
      nearbyPrompt,
      matchResult: this.matchResult,
      activeStoryTrial: this.activeTrial,
      physicsReadout: {
        lastKineticEnergyJ: this.lastKineticEnergyJ,
        lastImpulseNs: this.lastImpulseNs,
        lastImpactVelMs: this.lastImpactVelMs,
        gravityMs2: Number(this.gravityMs2.toFixed(2)),
        activeDebris: this.vfx.activeDebrisCount,
        activeProjectiles: this.projectiles.length,
        substepsPerSec: 120,
      },
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (!this.running) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (!this.running) return;
      const now = performance.now();
      const rawDt = Math.min(0.08, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;

      if (!this.contextLost) {
        if (this.hitStopTimer > 0) {
          this.hitStopTimer -= rawDt;
        } else {
          const scaledDt = rawDt * this.timeScale;
          this.elapsedTime += scaledDt;

          // Fixed-timestep physics harness accumulator (120 Hz, max 6 substeps per frame)
          this.physicsAccumulator += scaledDt;
          let steps = 0;
          while (this.physicsAccumulator >= FIXED_PHYSICS_DT && steps < 6) {
            this.stepPhysics(FIXED_PHYSICS_DT);
            this.physicsAccumulator -= FIXED_PHYSICS_DT;
            steps++;
          }

          if (this.world) {
            this.vfx.update(scaledDt, this.elapsedTime, this.gravityMs2, this.world.groundHeightAt);
          }
          this.animateWorldDetails(scaledDt);
          this.updateCamera(rawDt);
        }

        // Render frame: composer on GPU, direct render on software WebGL
        if (this.isSoftwareGl || !this.composer) {
          this.renderer.render(this.scene, this.camera);
        } else {
          this.composer.render();
        }

        this.hudEmitTimer += rawDt;
        if (this.hudEmitTimer >= 0.08) {
          this.hudEmitTimer = 0;
          this.emitHud();
        }
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);

    this.clearDynamicEntities();
    this.vfx.dispose();
    this.mats.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
