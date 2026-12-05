import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Film,
  Flame,
  Image as ImageIcon,
  Settings,
  Shield,
  Swords,
  Volume2,
  X,
} from 'lucide-react';
import { ALL_ETHNICITIES, FACTIONS } from './data/lore';
import { ULTRAMAX_SPELLS } from './data/spells';
import { AethercrownEngine } from './engine/AethercrownEngine';
import { ConceptStudioModal } from './components/ConceptStudioModal';
import { GameHud } from './components/GameHud';
import { GrimoireModal } from './components/GrimoireModal';
import { StoryModal } from './components/StoryModal';
import {
  ArenaSize,
  BotDifficulty,
  CastingStyle,
  GameMode,
  GraphicsQuality,
  HairStyle,
  HudSnapshot,
  MageEthnicity,
  MageGender,
  PlayerProfile,
  SpellSchool,
  StoryTrial,
} from './types/game';

const PROFILE_STORAGE_KEY = 'aethercrown_profile_v2';

const HAIR_STYLES: Array<{ id: HairStyle; label: string }> = [
  { id: 'flowing', label: 'Flowing Locks' },
  { id: 'braids', label: 'Braided Crown' },
  { id: 'locs', label: 'Long Locs' },
  { id: 'bun', label: 'High Bun' },
  { id: 'turban', label: 'Royal Wrap' },
  { id: 'hood', label: 'Mystic Hood' },
];

const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Lyra Veyrath',
  gender: 'female',
  ethnicity: 'South Asian',
  hairStyle: 'flowing',
  factionId: 'emberhold',
  castingStyle: 'Quick',
  realism: 0.6,
  difficulty: 'Adept',
  arenaSize: 'Medium',
  quality: 'High',
  volume: 0.68,
  loadoutIds: FACTIONS[0].starterSpellIds,
  ultimateId: ULTRAMAX_SPELLS[0].id,
  masteryCounts: {},
  unlockedUltraMaxIds: ULTRAMAX_SPELLS.map((u) => u.id),
  completedTrialIds: [],
  xp: 0,
};

function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PROFILE;
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AethercrownEngine | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(loadProfile);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [activeMode, setActiveMode] = useState<GameMode>('menu');
  const [activeTrial, setActiveTrial] = useState<StoryTrial | null>(null);
  const [showGrimoire, setShowGrimoire] = useState(false);
  const [showStory, setShowStory] = useState(false);
  const [showIdeas, setShowIdeas] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const updateProfile = (next: PlayerProfile) => {
    setProfile(next);
    engineRef.current?.updateProfile(next);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!canvasMountRef.current) return;
    const engine = new AethercrownEngine(canvasMountRef.current, profile, {
      onHudUpdate: (snap) => setHud(snap),
      onSpellCastRecord: (spellId) => {
        setProfile((prev) => {
          const next = {
            ...prev,
            xp: prev.xp + 5,
            masteryCounts: {
              ...prev.masteryCounts,
              [spellId]: (prev.masteryCounts[spellId] || 0) + 1,
            },
          };
          try {
            localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      },
      onTrialComplete: (trial) => {
        setProfile((prev) => {
          const completed = prev.completedTrialIds.includes(trial.id)
            ? prev.completedTrialIds
            : [...prev.completedTrialIds, trial.id];
          const unlocked = prev.unlockedUltraMaxIds.includes(trial.rewardSpellId)
            ? prev.unlockedUltraMaxIds
            : [...prev.unlockedUltraMaxIds, trial.rewardSpellId];
          const next = { ...prev, completedTrialIds: completed, unlockedUltraMaxIds: unlocked, xp: prev.xp + 250 };
          try {
            localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      },
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setPaused(showGrimoire || showStory || showIdeas || showSettings);
  }, [showGrimoire, showStory, showIdeas, showSettings]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.code === 'KeyH' && activeMode !== 'menu' && activeMode !== 'demo') {
        setDockCollapsed((v) => !v);
      } else if (e.code === 'Escape') {
        setShowGrimoire(false);
        setShowStory(false);
        setShowIdeas(false);
        setShowSettings(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeMode]);

  const startMode = (mode: GameMode, trial: StoryTrial | null = null) => {
    setShowStory(false);
    setShowGrimoire(false);
    setShowIdeas(false);
    setShowSettings(false);
    setActiveMode(mode);
    setActiveTrial(trial);
    setDockCollapsed(false);
    engineRef.current?.loadMode(mode, trial);
  };

  const selectFaction = (factionId: string) => {
    const fac = FACTIONS.find((f) => f.id === factionId);
    if (!fac) return;
    updateProfile({
      ...profile,
      factionId: fac.id,
      loadoutIds: fac.starterSpellIds,
    });
  };

  const auditionChant = (chantText: string, school: SpellSchool) => {
    engineRef.current?.previewDarkVoice(chantText, school);
  };

  const activeFaction = FACTIONS.find((f) => f.id === profile.factionId) || FACTIONS[0];

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#2b2228]">
      {/* Full-Viewport Live 3D Golden-Dusk Forested Open World */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full z-0" />

      {/* UNOBSTRUCTED TITLE SCREEN: Open-world vista dominates 100% of screen */}
      {activeMode === 'menu' && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-8 pointer-events-none">
          {/* Quiet Top-Right Utility Buttons */}
          <div className="flex items-center justify-end gap-2 pointer-events-auto">
            <button
              onClick={() => setShowGrimoire(true)}
              className="px-3 py-1.5 bg-[#090c12]/68 hover:bg-[#141925]/92 border border-[#f0dfc0]/20 rounded text-xs text-[#f3ead8] flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#eab308]" />
              Ancient Spellbook
            </button>
            <button
              onClick={() => setShowIdeas(true)}
              className="px-3 py-1.5 bg-[#090c12]/68 hover:bg-[#141925]/92 border border-[#f0dfc0]/20 rounded text-xs text-[#f3ead8] flex items-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#eab308]" />
              Idea Studio
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="px-3 py-1.5 bg-[#090c12]/68 hover:bg-[#141925]/92 border border-[#f0dfc0]/20 rounded text-xs text-[#f3ead8] flex items-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </button>
          </div>

          {/* Slim Floating Bottom-Left Title & Mode Launchers */}
          <div className="max-w-[660px] space-y-4 pointer-events-auto">
            <div className="drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
              <div className="text-xs font-mono-num tracking-[0.18em] uppercase text-[#f5d08a]">
                AETHERCROWN · Open-World Magic Royale
              </div>
              <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-wide text-[#fff7e8] mt-1 leading-[1.06]">
                Duel of the Last Mages
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => startMode('royale')}
                className="px-5 py-2.5 bg-[#d9822b] hover:bg-[#e5923c] text-[#090b10] text-sm font-semibold rounded flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Flame className="w-4 h-4" />
                Play Ashfall Royale
              </button>
              <button
                onClick={() => startMode('demo')}
                className="px-4 py-2.5 bg-[#2d180e]/90 hover:bg-[#422212] border border-[#eab308]/70 text-[#fde68a] text-sm font-semibold rounded flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Film className="w-4 h-4 text-[#eab308]" />
                Watch Movie Demo
              </button>
              <button
                onClick={() => startMode('duel')}
                className="px-4 py-2.5 bg-[#0a0e16]/78 hover:bg-[#151c2b]/92 border border-[#f0dfc0]/28 text-[#f7eedc] text-sm font-medium rounded flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Swords className="w-4 h-4 text-[#f5d08a]" />
                1v1 Duel
              </button>
              <button
                onClick={() => setShowStory(true)}
                className="px-4 py-2.5 bg-[#0a0e16]/74 hover:bg-[#151c2b]/92 border border-[#f0dfc0]/22 text-[#eae4d7] text-sm font-medium rounded flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Compass className="w-4 h-4 text-[#eab308]" />
                Story Trials
              </button>
              <button
                onClick={() => startMode('training')}
                className="px-3.5 py-2.5 bg-[#0a0e16]/68 hover:bg-[#151c2b]/92 border border-[#f0dfc0]/18 text-[#dfd6c5] text-sm font-medium rounded flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Shield className="w-4 h-4" />
                Training
              </button>
            </div>

            {/* Compact Sorceress Customization & Voice Audition Strip */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={activeFaction.id}
                onChange={(e) => selectFaction(e.target.value)}
                title="Faction & Magic School"
                className="px-2.5 py-1.5 bg-[#0a0e16]/82 border border-[#f0dfc0]/25 rounded text-xs text-[#f7eedc] focus:outline-none focus:border-[#d9822b] cursor-pointer"
              >
                {FACTIONS.map((fac) => (
                  <option key={fac.id} value={fac.id} className="bg-[#0e1118] text-[#f7eedc]">
                    {fac.name} ({fac.primarySchool})
                  </option>
                ))}
              </select>

              <select
                value={profile.ethnicity}
                onChange={(e) => updateProfile({ ...profile, ethnicity: e.target.value as MageEthnicity })}
                title="Sorceress Ethnicity"
                className="px-2.5 py-1.5 bg-[#0a0e16]/82 border border-[#f0dfc0]/25 rounded text-xs text-[#f7eedc] focus:outline-none focus:border-[#d9822b] cursor-pointer"
              >
                {ALL_ETHNICITIES.map((eth) => (
                  <option key={eth} value={eth} className="bg-[#0e1118] text-[#f7eedc]">
                    {eth} ({profile.gender === 'female' ? 'Sorceress' : 'Archmage'})
                  </option>
                ))}
              </select>

              <select
                value={profile.hairStyle}
                onChange={(e) => updateProfile({ ...profile, hairStyle: e.target.value as HairStyle })}
                title="Hairstyle"
                className="px-2.5 py-1.5 bg-[#0a0e16]/82 border border-[#f0dfc0]/25 rounded text-xs text-[#f7eedc] focus:outline-none focus:border-[#d9822b] cursor-pointer"
              >
                {HAIR_STYLES.map((hs) => (
                  <option key={hs.id} value={hs.id} className="bg-[#0e1118] text-[#f7eedc]">
                    {hs.label}
                  </option>
                ))}
              </select>

              <button
                onClick={() => auditionChant('Khor-vael, aether-seth morun!', activeFaction.primarySchool)}
                className="px-2.5 py-1.5 bg-[#0a0e16]/72 hover:bg-[#192030] border border-[#f0dfc0]/20 rounded text-xs text-[#fde68a] flex items-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Hear Sorceress Voice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ULTRA-MINIMAL IN-GAME HUD & CINEMATIC MOVIE DEMO DIRECTOR */}
      {activeMode !== 'menu' && hud && (
        <GameHud
          hud={hud}
          profile={profile}
          dockCollapsed={dockCollapsed}
          onToggleDock={() => setDockCollapsed((v) => !v)}
          onCastSlot={(slotIdx) => engineRef.current?.triggerCastFromUI(slotIdx)}
          onSigilShape={(shape) => engineRef.current?.triggerSigilCast(shape)}
          onUseConsumable={(kind) => engineRef.current?.useConsumable(kind)}
          onFillTrainingAura={() => engineRef.current?.fillTrainingAura()}
          onOpenGrimoire={() => setShowGrimoire(true)}
          onOpenIdeas={() => setShowIdeas(true)}
          onOpenSettings={() => setShowSettings(true)}
          onDemoNextFocus={() => engineRef.current?.cycleDemoFocus()}
          onDemoCataclysm={() => engineRef.current?.triggerDemoCataclysm()}
          onDemoToggleSlowMo={() => engineRef.current?.toggleDemoSlowMo()}
          onPlayNowFromDemo={() => startMode('royale', null)}
          onRematch={() => startMode(activeMode, activeTrial)}
          onReturnMenu={() => startMode('menu', null)}
        />
      )}

      {/* ANCIENT OPEN-PARCHMENT 1,000-SPELL GRIMOIRE MODAL */}
      {showGrimoire && (
        <GrimoireModal
          profile={profile}
          onUpdateProfile={updateProfile}
          onPreviewSpell={(sp) => engineRef.current?.previewSpellAudio(sp)}
          onClose={() => setShowGrimoire(false)}
        />
      )}

      {/* STORY TRIALS MODAL */}
      {showStory && (
        <StoryModal
          profile={profile}
          onStartTrial={(trial) => startMode('story', trial)}
          onClose={() => setShowStory(false)}
        />
      )}

      {/* FREE IDEA & CONCEPT ART STUDIO MODAL */}
      {showIdeas && (
        <ConceptStudioModal onAuditionChant={auditionChant} onClose={() => setShowIdeas(false)} />
      )}

      {/* SIMULATION, SORCERESS APPEARANCE & GRAPHICS SETTINGS MODAL */}
      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080d]/90 p-4">
          <div className="w-full max-w-[560px] max-h-[90vh] overflow-y-auto bg-[#0e1118] border border-[#d6bd92]/22 rounded-md text-[#eae4d7]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#d6bd92]/15">
              <h2 className="font-display text-lg text-[#f4ead7]">Sorceress, Simulation & Graphics</h2>
              <button onClick={() => setShowSettings(false)} className="p-1.5 hover:bg-white/10 rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#a89f90] mb-1.5">Mage Name</label>
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) => updateProfile({ ...profile, name: e.target.value })}
                    className="w-full px-3 py-2 bg-[#141821] border border-[#d6bd92]/18 rounded text-sm text-[#f3ead8] focus:outline-none focus:border-[#d9822b]"
                  />
                </div>
                <div>
                  <div className="text-[#a89f90] mb-1.5">Mage Silhouette & Voice</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['female', 'male'] as MageGender[]).map((g) => (
                      <button
                        key={g}
                        onClick={() => updateProfile({ ...profile, gender: g })}
                        className={`py-2 rounded border cursor-pointer capitalize ${
                          profile.gender === g
                            ? 'bg-[#d9822b] text-[#090b10] border-[#d9822b] font-semibold'
                            : 'bg-[#141821] border-[#d6bd92]/15 text-[#d5cdc0]'
                        }`}
                      >
                        {g === 'female' ? 'Female' : 'Male'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#a89f90] mb-1.5">Heritage / Ethnicity</label>
                  <select
                    value={profile.ethnicity}
                    onChange={(e) => updateProfile({ ...profile, ethnicity: e.target.value as MageEthnicity })}
                    className="w-full px-3 py-2 bg-[#141821] border border-[#d6bd92]/18 rounded text-xs text-[#f3ead8] focus:outline-none focus:border-[#d9822b]"
                  >
                    {ALL_ETHNICITIES.map((eth) => (
                      <option key={eth} value={eth} className="bg-[#0e1118]">
                        {eth}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[#a89f90] mb-1.5">Hairstyle / Crown</label>
                  <select
                    value={profile.hairStyle}
                    onChange={(e) => updateProfile({ ...profile, hairStyle: e.target.value as HairStyle })}
                    className="w-full px-3 py-2 bg-[#141821] border border-[#d6bd92]/18 rounded text-xs text-[#f3ead8] focus:outline-none focus:border-[#d9822b]"
                  >
                    {HAIR_STYLES.map((hs) => (
                      <option key={hs.id} value={hs.id} className="bg-[#0e1118]">
                        {hs.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1.5">
                  <span className="text-[#a89f90]">Physics Realism Slider</span>
                  <span className="font-mono-num text-[#eab308]">
                    {profile.realism <= 0.35
                      ? `Arcade (${profile.realism.toFixed(1)})`
                      : profile.realism >= 0.85
                        ? `Simulation (${profile.realism.toFixed(1)})`
                        : `Standard (${profile.realism.toFixed(1)})`}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  value={profile.realism}
                  onChange={(e) => updateProfile({ ...profile, realism: Number(e.target.value) })}
                  className="w-full accent-[#d9822b]"
                />
                <div className="flex justify-between text-[11px] text-[#8d8578] mt-1">
                  <span>0.3 Arcade</span>
                  <span>0.6 Standard</span>
                  <span>1.0 Simulation</span>
                </div>
              </div>

              <div>
                <div className="text-[#a89f90] mb-1.5">AI Bot Difficulty</div>
                <div className="grid grid-cols-4 gap-2">
                  {(['Novice', 'Adept', 'Veteran', 'Archmage'] as BotDifficulty[]).map((d) => (
                    <button
                      key={d}
                      onClick={() => updateProfile({ ...profile, difficulty: d })}
                      className={`py-2 rounded border cursor-pointer ${
                        profile.difficulty === d
                          ? 'bg-[#d9822b] text-[#090b10] border-[#d9822b] font-semibold'
                          : 'bg-[#141821] border-[#d6bd92]/15 text-[#d5cdc0]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[#a89f90] mb-1.5">1v1 Duel Arena Size</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['Small', 'Medium', 'Large'] as ArenaSize[]).map((sz) => (
                    <button
                      key={sz}
                      onClick={() => updateProfile({ ...profile, arenaSize: sz })}
                      className={`py-2 rounded border cursor-pointer ${
                        profile.arenaSize === sz
                          ? 'bg-[#eae4d7] text-[#090b10] border-[#eae4d7] font-semibold'
                          : 'bg-[#141821] border-[#d6bd92]/15 text-[#d5cdc0]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[#a89f90] mb-1.5">Casting Style</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['Quick', 'Chant', 'Sigil'] as CastingStyle[]).map((st) => (
                    <button
                      key={st}
                      onClick={() => updateProfile({ ...profile, castingStyle: st })}
                      className={`py-2 rounded border cursor-pointer ${
                        profile.castingStyle === st
                          ? 'bg-[#d9822b] text-[#090b10] border-[#d9822b] font-semibold'
                          : 'bg-[#141821] border-[#d6bd92]/15 text-[#d5cdc0]'
                      }`}
                    >
                      {st}-Cast
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[#a89f90] mb-1.5">Graphics Preset</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['Low', 'Medium', 'High', 'Ultra'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        onClick={() => updateProfile({ ...profile, quality: q })}
                        className={`py-1.5 rounded border cursor-pointer ${
                          profile.quality === q
                            ? 'bg-[#eae4d7] text-[#090b10] border-[#eae4d7] font-semibold'
                            : 'bg-[#141821] border-[#d6bd92]/15 text-[#d5cdc0]'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between text-[#a89f90] mb-1.5">
                    <span className="inline-flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" /> Voice & Audio
                    </span>
                    <span className="font-mono-num">{Math.round(profile.volume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={profile.volume}
                    onChange={(e) => updateProfile({ ...profile, volume: Number(e.target.value) })}
                    className="w-full accent-[#d9822b] mt-2"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#d6bd92]/15 flex justify-end">
              <button
                onClick={() => setShowSettings(false)}
                className="px-5 py-2 bg-[#d9822b] hover:bg-[#e5923c] text-[#090b10] text-xs font-semibold rounded cursor-pointer"
              >
                Save & Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
