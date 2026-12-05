import React from 'react';
import {
  BookOpen,
  Camera,
  Eye,
  EyeOff,
  Film,
  Flame,
  Gauge,
  Home,
  Image as ImageIcon,
  Settings,
  Sparkles,
  Swords,
} from 'lucide-react';
import { SCHOOL_COLORS, SPELL_BY_ID, ULTRAMAX_SPELLS } from '../data/spells';
import { HudSnapshot, PlayerProfile } from '../types/game';
import { SigilPad } from './SigilPad';

interface GameHudProps {
  hud: HudSnapshot;
  profile: PlayerProfile;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  onCastSlot: (slotIdx: number) => void;
  onSigilShape: (shape: 'triangle' | 'circle' | 'zigzag' | 'spiral') => void;
  onUseConsumable: (kind: 'hp' | 'mp' | 'ward') => void;
  onFillTrainingAura: () => void;
  onOpenGrimoire: () => void;
  onOpenIdeas: () => void;
  onOpenSettings: () => void;
  onDemoNextFocus: () => void;
  onDemoCataclysm: () => void;
  onDemoToggleSlowMo: () => void;
  onPlayNowFromDemo: () => void;
  onRematch: () => void;
  onReturnMenu: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  profile,
  dockCollapsed,
  onToggleDock,
  onCastSlot,
  onSigilShape,
  onUseConsumable,
  onFillTrainingAura,
  onOpenGrimoire,
  onOpenIdeas,
  onOpenSettings,
  onDemoNextFocus,
  onDemoCataclysm,
  onDemoToggleSlowMo,
  onPlayNowFromDemo,
  onRematch,
  onReturnMenu,
}) => {
  const { player, target, royale, demo, damagePopups } = hud;
  const activeSpells = profile.loadoutIds.map((id) => SPELL_BY_ID[id]).filter(Boolean);
  const ultSpell = SPELL_BY_ID[profile.ultimateId] || ULTRAMAX_SPELLS[0];

  const showTarget = !!target && (hud.mode !== 'royale' || target.distance < 48);
  const vignetteOpacity = hud.tensionLevel >= 4 ? 0.34 : hud.tensionLevel === 3 ? 0.18 : 0;

  // Compact Floating 3D Damage Popups (never inside center crosshair)
  const renderDamagePopups = () => (
    <div className="fixed inset-0 pointer-events-none z-10 overflow-hidden">
      {damagePopups.map((pop) => (
        <div
          key={pop.id}
          className="absolute -translate-x-1/2 -translate-y-1/2 font-mono-num font-bold tracking-tight whitespace-nowrap drop-shadow-[0_2px_5px_rgba(0,0,0,0.95)]"
          style={{
            left: `${pop.xPct}%`,
            top: `${pop.yPct}%`,
            opacity: pop.alpha,
            color: pop.colorHex,
            fontSize: pop.isCrit ? '17px' : '13px',
          }}
        >
          {pop.amount > 0 ? `-${pop.amount}` : ''}
          {pop.label && (
            <span className="ml-1 text-[10px] uppercase tracking-wider text-[#fff6dc]">{pop.label}</span>
          )}
        </div>
      ))}
    </div>
  );

  // =========================================================================
  // CINEMATIC AI-VS-AI MOVIE DEMO OVERLAY (100% Clear Center Viewport!)
  // =========================================================================
  if (hud.mode === 'demo') {
    const focusCol = SCHOOL_COLORS[demo.focusMageSchool]?.hex || '#eab308';
    return (
      <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between">
        {renderDamagePopups()}

        {/* Sleek Cinema Top Edge Bar */}
        <div className="relative z-10 bg-[#05060a]/84 border-b border-[#f0dfc0]/14 px-5 py-2 flex items-center justify-between pointer-events-auto">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-[#eab308]" />
            <div className="text-xs text-[#f3ead8] font-medium">
              <span className="text-[#eab308] font-mono-num uppercase tracking-wider mr-2">CINEMA DEMO</span>
              {demo.cameraShotLabel}
              {demo.slowMoActive ? ' · SLOW-MO' : ''}
            </div>
          </div>

          <div className="hidden md:flex items-center gap-5 text-[11px] font-mono-num text-[#d8cfbe]">
            <div>
              Spells: <span className="text-[#fde047] font-semibold">{demo.spellsUnleashed}</span>
            </div>
            <div>
              Objects Destroyed: <span className="text-[#fb923c] font-semibold">{demo.structuresBroken}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onOpenGrimoire}
              className="px-2.5 py-1 bg-[#121621] hover:bg-[#1c2233] border border-[#f0dfc0]/20 rounded text-xs text-[#f3ead8] flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#eab308]" />
              Spellbook
            </button>
            <button
              onClick={onReturnMenu}
              className="px-2.5 py-1 bg-[#121621] hover:bg-[#1c2233] border border-[#f0dfc0]/20 rounded text-xs text-[#f3ead8] flex items-center gap-1 cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              Menu
            </button>
          </div>
        </div>

        {/* Sleek Cinema Bottom Edge Bar */}
        <div className="relative z-10 bg-[#05060a]/84 border-t border-[#f0dfc0]/14 px-5 py-2 flex flex-wrap items-center justify-between gap-3 pointer-events-auto">
          <div className="flex items-center gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: focusCol }} />
            <div className="text-xs font-semibold text-[#fff5dc]">
              {demo.focusMageName}{' '}
              <span className="text-[11px] font-normal text-[#c5bdb0]">
                ({demo.focusMageEthnicity} · {demo.focusMageSchool})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onDemoNextFocus}
              className="px-3 py-1.5 bg-[#131824] hover:bg-[#1f2738] border border-[#f0dfc0]/22 rounded text-xs text-[#f3ead8] flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#7dd3fc]" />
              Next Archmage
            </button>
            <button
              onClick={onDemoCataclysm}
              className="px-3 py-1.5 bg-[#3b1c0e] hover:bg-[#522612] border border-[#f97316]/65 rounded text-xs text-[#fde68a] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-[#fb923c]" />
              Unleash Cataclysm
            </button>
            <button
              onClick={onDemoToggleSlowMo}
              className={`px-3 py-1.5 border rounded text-xs flex items-center gap-1.5 cursor-pointer ${
                demo.slowMoActive
                  ? 'bg-[#eab308] text-[#090b10] border-[#eab308] font-semibold'
                  : 'bg-[#131824] hover:bg-[#1f2738] border-[#f0dfc0]/22 text-[#f3ead8]'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              Slow-Mo
            </button>
            <button
              onClick={onPlayNowFromDemo}
              className="px-3.5 py-1.5 bg-[#d9822b] hover:bg-[#e5923c] text-[#090b10] text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Swords className="w-3.5 h-3.5" />
              Play Now
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ULTRA-MINIMAL ACTIVE GAMEPLAY HUD (ZERO CENTER-SCREEN TEXT!)
  // =========================================================================
  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between">
      {renderDamagePopups()}

      {/* Subtle Tension Director edge darkening during God/Ultra-Max climax */}
      {vignetteOpacity > 0 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            opacity: vignetteOpacity,
            background:
              hud.tensionLevel >= 4
                ? 'radial-gradient(circle at center, transparent 60%, rgba(120, 38, 12, 0.65) 100%)'
                : 'radial-gradient(circle at center, transparent 64%, rgba(8, 10, 16, 0.72) 100%)',
          }}
        />
      )}

      {/* Minimal Aim Dot Only (zero text near center) */}
      {!hud.matchResult && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-1.5 h-1.5 rounded-full bg-[#fff5dc]/80 shadow-[0_0_5px_rgba(0,0,0,0.95)]" />
        </div>
      )}

      {/* TOP EDGE: Quiet corner icons + slim top-edge match info + compact radar */}
      <div className="relative z-10 flex items-start justify-between px-4 pt-3">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            onClick={onReturnMenu}
            title="Main Menu"
            className="p-2 bg-[#090c12]/66 hover:bg-[#141925]/88 border border-[#f0dfc0]/16 rounded text-[#ece4d4] cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onOpenGrimoire}
            title="Ancient 1,000-Spell Grimoire"
            className="p-2 bg-[#090c12]/66 hover:bg-[#141925]/88 border border-[#f0dfc0]/16 rounded text-[#ece4d4] cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onOpenIdeas}
            title="Idea & Concept Studio"
            className="p-2 bg-[#090c12]/66 hover:bg-[#141925]/88 border border-[#f0dfc0]/16 rounded text-[#ece4d4] cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onOpenSettings}
            title="Settings"
            className="p-2 bg-[#090c12]/66 hover:bg-[#141925]/88 border border-[#f0dfc0]/16 rounded text-[#ece4d4] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onToggleDock}
            title="Toggle Spell Bar (H)"
            className="p-2 bg-[#090c12]/66 hover:bg-[#141925]/88 border border-[#f0dfc0]/16 rounded text-[#ece4d4] cursor-pointer"
          >
            {dockCollapsed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Top-Edge Match Status */}
        <div className="text-center text-[11px] font-mono-num text-[#f7eedc] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] pt-1">
          {hud.mode === 'royale' ? (
            <div>
              <span className="text-[#facc15] font-semibold">{royale.aliveCount}</span>/{royale.totalCount} Alive ·{' '}
              {player.biomeName} · Ring {royale.safeRadius}m ({royale.phaseTimer}s)
              {!royale.inSafeZone && (
                <span className="ml-2 text-[#fca5a5] font-semibold">OUTSIDE RING (-{royale.damageOutside}/s)</span>
              )}
            </div>
          ) : hud.mode === 'training' ? (
            <span>Training Grounds · {player.biomeName}</span>
          ) : (
            <span>
              {hud.activeStoryTrial ? hud.activeStoryTrial.title : `Round ${hud.round}`} · {hud.playerWins}—
              {hud.enemyWins} · {hud.suddenDeath ? 'SUDDEN DEATH' : `${hud.roundTimer}s`}
            </span>
          )}
        </div>

        {/* Top-Right: Slim Target Strip + Compact 84px Radar (Royale only) */}
        <div className="flex items-start gap-2.5">
          {showTarget && target && (
            <div className="w-[172px] pt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              <div className="flex items-center justify-between text-[11px] text-[#f5ebd8]">
                <span className="font-semibold truncate">{target.name}</span>
                <span className="font-mono-num text-[#d8cfbe] ml-1 shrink-0">{target.distance}m</span>
              </div>
              <div className="h-1 bg-[#090c12]/70 rounded-sm overflow-hidden mt-1">
                <div
                  className="h-full bg-[#dc4c3e]"
                  style={{ width: `${Math.max(0, Math.min(100, (target.hp / target.maxHp) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {hud.mode === 'royale' && (
            <div className="w-[84px] h-[84px] bg-[#090c12]/65 border border-[#f0dfc0]/22 rounded relative overflow-hidden shrink-0">
              <div
                className="absolute border border-[#f97316]/85 rounded-full"
                style={{
                  width: `${(royale.safeRadius / 130) * 100}%`,
                  height: `${(royale.safeRadius / 130) * 100}%`,
                  left: `${50 - (royale.safeRadius / 260) * 100}%`,
                  top: `${50 - (royale.safeRadius / 260) * 100}%`,
                }}
              />
              {royale.minimapPoints.map((pt, i) => {
                const lx = 50 + (pt.x / 260) * 100;
                const ly = 50 + (pt.z / 260) * 100;
                const color =
                  pt.kind === 'player'
                    ? '#4ade80'
                    : pt.kind === 'vault'
                      ? '#f43f5e'
                      : pt.kind === 'airdrop'
                        ? '#facc15'
                        : pt.kind === 'bot'
                          ? '#f87171'
                          : '#94a3b8';
                const sz = pt.kind === 'player' || pt.kind === 'vault' ? 5 : 3;
                return (
                  <div
                    key={i}
                    style={{
                      left: `${lx}%`,
                      top: `${ly}%`,
                      width: sz,
                      height: sz,
                      backgroundColor: color,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="absolute rounded-full"
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM EDGE ONLY: Vitals & Pure Arcane Chant Progress (Left) + Spell Bar (Center) + Actions (Right) */}
      <div className="relative z-10 flex items-end justify-between gap-4 px-4 pb-3.5">
        {/* Bottom-Left: Minimal 184px Floating Vital Hairlines + Tucked Pure Arcane Chant Bar */}
        <div className="w-[184px] space-y-1.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
          {player.isChanting && (
            <div className="pb-0.5">
              <div className="text-[10px] italic text-[#fde68a] truncate">{player.chantText}</div>
              <div className="h-0.5 bg-[#090c12]/75 rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#eab308]"
                  style={{ width: `${Math.min(100, player.chantProgress * 100)}%` }}
                />
              </div>
            </div>
          )}

          <div>
            <div className="flex justify-between text-[10px] font-mono-num text-[#f3ead8]">
              <span>HP</span>
              <span>
                {player.hp}/{player.maxHp}
              </span>
            </div>
            <div className="h-1.5 bg-[#090c12]/75 rounded-sm overflow-hidden mt-0.5">
              <div
                className="h-full bg-[#dc4c3e] transition-all duration-100"
                style={{ width: `${Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-[10px] font-mono-num text-[#bae6fd]">
                <span>MP</span>
                <span>{player.mp}</span>
              </div>
              <div className="h-1 bg-[#090c12]/75 rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#3898ec]"
                  style={{ width: `${Math.max(0, Math.min(100, (player.mp / player.maxMp) * 100))}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[10px] font-mono-num text-[#fde047]">
                <span>AURA</span>
                <span>{player.aura}</span>
              </div>
              <div className="h-1 bg-[#090c12]/75 rounded-sm overflow-hidden mt-0.5">
                <div
                  className="h-full bg-[#eab308]"
                  style={{ width: `${Math.max(0, Math.min(100, player.aura))}%` }}
                />
              </div>
            </div>
          </div>

          {player.statuses.length > 0 && (
            <div className="text-[10px] font-mono-num text-[#fde68a] truncate">
              {player.statuses.map((s) => `${s.type} ${s.remaining.toFixed(0)}s`).join(' · ')}
            </div>
          )}
        </div>

        {/* Bottom-Center: Compact Single-Row High-Power Spell Strip (Hideable with H) */}
        {!dockCollapsed && (
          <div className="flex items-center gap-1 pointer-events-auto">
            {activeSpells.slice(0, 6).map((sp, idx) => {
              const cd = player.cooldowns[idx] || 0;
              const reqAura = Math.min(30, Math.round(sp.auraRequired * 0.4));
              const ready = cd <= 0 && player.mp >= sp.manaCost && (hud.mode === 'training' || player.aura >= reqAura);
              const col = SCHOOL_COLORS[sp.school]?.hex || '#d9822b';
              const isHighTier = sp.tier === 'God' || sp.tier === 'UltraMax';
              return (
                <button
                  key={`${sp.id}_${idx}`}
                  onClick={() => onCastSlot(idx)}
                  className={`w-[86px] text-left px-2 py-1.5 rounded border transition-colors cursor-pointer ${
                    ready
                      ? isHighTier
                        ? 'bg-[#22160c]/84 border-[#eab308]/75 hover:border-[#fde047]'
                        : 'bg-[#090c12]/74 border-[#f0dfc0]/22 hover:border-[#eab308]'
                      : 'bg-[#090c12]/48 border-[#f0dfc0]/10 opacity-50'
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-mono-num">
                    <span className={isHighTier ? 'text-[#fde047] font-semibold' : 'text-[#c5bdb0]'}>
                      {idx + 1}
                      {isHighTier ? '★' : ''}
                    </span>
                    <span style={{ color: col }}>{cd > 0 ? `${cd.toFixed(1)}s` : `${sp.manaCost}`}</span>
                  </div>
                  <div className="text-[10px] font-medium text-[#f5ebd8] truncate mt-0.5">{sp.name}</div>
                </button>
              );
            })}

            <button
              onClick={() => onCastSlot(6)}
              className={`w-[96px] text-left px-2 py-1.5 rounded border transition-colors cursor-pointer ${
                player.aura >= ultSpell.auraRequired && !player.ultimateUsed && (player.cooldowns[6] || 0) <= 0
                  ? 'bg-[#2a1c0d]/85 border-[#eab308] hover:bg-[#3a2611]'
                  : 'bg-[#090c12]/58 border-[#f0dfc0]/14 opacity-55'
              }`}
            >
              <div className="flex items-center justify-between text-[9px] font-mono-num">
                <span className="text-[#eab308] font-semibold">R · ULT</span>
                <span className="text-[#e2c275]">{player.ultimateUsed ? 'USED' : `${ultSpell.auraRequired}`}</span>
              </div>
              <div className="text-[10px] font-semibold text-[#fff5dc] truncate mt-0.5">{ultSpell.name}</div>
            </button>
          </div>
        )}

        {/* Bottom-Right: Tucked Hints + Royale Potions / Training Max Aura / Sigil Pad */}
        <div className="flex flex-col items-end justify-end gap-1.5 min-w-[140px] pointer-events-auto">
          {hud.nearbyPrompt && (
            <div className="px-2.5 py-1 bg-[#090c12]/78 border border-[#eab308]/45 rounded text-[11px] text-[#fef08a]">
              {hud.nearbyPrompt}
            </div>
          )}
          {player.isKnockedDown && (
            <div className="text-[11px] text-[#f7eedc] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
              [Space] Recover (-20 MP)
            </div>
          )}

          <div className="flex items-end justify-end gap-1.5">
            {!dockCollapsed && profile.castingStyle === 'Sigil' && <SigilPad onCastShape={onSigilShape} />}
            {hud.mode === 'royale' && !dockCollapsed && (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onUseConsumable('hp')}
                  className="px-2 py-1 text-[10px] font-mono-num bg-[#090c12]/70 hover:bg-[#171d2a] border border-[#f0dfc0]/16 rounded text-[#fca5a5] cursor-pointer"
                >
                  7·HP {player.consumables.hpPotions}
                </button>
                <button
                  onClick={() => onUseConsumable('mp')}
                  className="px-2 py-1 text-[10px] font-mono-num bg-[#090c12]/70 hover:bg-[#171d2a] border border-[#f0dfc0]/16 rounded text-[#7dd3fc] cursor-pointer"
                >
                  8·MP {player.consumables.mpPotions}
                </button>
                <button
                  onClick={() => onUseConsumable('ward')}
                  className="px-2 py-1 text-[10px] font-mono-num bg-[#090c12]/70 hover:bg-[#171d2a] border border-[#f0dfc0]/16 rounded text-[#fde047] cursor-pointer"
                >
                  9·W {player.consumables.wardCharms}
                </button>
              </div>
            )}
            {hud.mode === 'training' && !dockCollapsed && (
              <button
                onClick={onFillTrainingAura}
                className="px-2.5 py-1.5 text-[11px] bg-[#2a1c0d]/85 hover:bg-[#3a2611] border border-[#eab308]/50 rounded text-[#fde047] flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Max Aura
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Match Result Overlay */}
      {hud.matchResult && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080d]/86 pointer-events-auto p-4">
          <div className="w-full max-w-[480px] bg-[#0e1118] border border-[#d6bd92]/25 rounded-md p-6 text-center space-y-5">
            <div>
              <div
                className={`text-xs font-mono-num tracking-widest uppercase ${
                  hud.matchResult.outcome === 'victory' ? 'text-[#eab308]' : 'text-[#ef4444]'
                }`}
              >
                {hud.matchResult.outcome === 'victory' ? 'Match Concluded' : 'Fallen Mage'}
              </div>
              <h2 className="font-display text-2xl text-[#f6eddc] mt-1">{hud.matchResult.title}</h2>
              <p className="text-sm text-[#c5bdb0] mt-1.5">{hud.matchResult.subtitle}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 py-3 border-y border-[#d6bd92]/15 text-xs font-mono-num">
              <div>
                <div className="text-[#8d8578]">Damage Dealt</div>
                <div className="text-base text-[#f3ead8] mt-0.5">{hud.matchResult.stats.damageDealt}</div>
              </div>
              <div>
                <div className="text-[#8d8578]">Spells Cast</div>
                <div className="text-base text-[#f3ead8] mt-0.5">{hud.matchResult.stats.spellsCast}</div>
              </div>
              <div>
                <div className="text-[#8d8578]">Elemental Combos</div>
                <div className="text-base text-[#f3ead8] mt-0.5">{hud.matchResult.stats.combosTriggered}</div>
              </div>
              <div>
                <div className="text-[#8d8578]">Objects Destroyed</div>
                <div className="text-base text-[#f3ead8] mt-0.5">{hud.matchResult.stats.structuresBroken}</div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={onRematch}
                className="px-5 py-2.5 bg-[#d9822b] hover:bg-[#e5923c] text-[#090b10] text-sm font-semibold rounded cursor-pointer"
              >
                Play Again
              </button>
              <button
                onClick={onReturnMenu}
                className="px-5 py-2.5 bg-[#171c26] hover:bg-[#222938] border border-[#d6bd92]/20 text-[#eae4d7] text-sm font-medium rounded cursor-pointer"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
