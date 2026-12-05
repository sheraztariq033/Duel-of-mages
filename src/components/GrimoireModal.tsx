import React, { useMemo, useState } from 'react';
import { BookOpen, Flame, Search, Sparkles, Volume2, X } from 'lucide-react';
import { ALL_SPELLS, getMasteryLevel, GOD_SPELLS, SCHOOL_COLORS, ULTRAMAX_SPELLS } from '../data/spells';
import { PlayerProfile, SpellData, SpellSchool, SpellTier } from '../types/game';

interface GrimoireModalProps {
  profile: PlayerProfile;
  onUpdateProfile: (next: PlayerProfile) => void;
  onPreviewSpell: (spell: SpellData) => void;
  onClose: () => void;
}

const SCHOOLS: Array<'All' | SpellSchool> = [
  'All',
  'Ember',
  'Tide',
  'Storm',
  'Root',
  'Umbra',
  'Chrono',
  'Gravity',
  'Spirit',
  'Sonic',
  'Crystal',
  'Iron',
  'Aether',
];

const TIERS: Array<'All' | SpellTier> = ['All', 'UltraMax', 'God', 'Devastating', 'Common'];

const ArcaneSigilIllustration: React.FC<{ spell: SpellData }> = ({ spell }) => {
  const col = SCHOOL_COLORS[spell.school]?.hex || '#a64d17';
  const points = spell.tier === 'UltraMax' ? 9 : spell.tier === 'God' ? 7 : spell.tier === 'Devastating' ? 5 : 4;
  const r = 38;
  const polyPts = Array.from({ length: points }, (_, i) => {
    const a = (i * 2 * Math.PI * 2) / points - Math.PI / 2;
    return `${(50 + Math.cos(a) * r).toFixed(1)},${(50 + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');

  return (
    <svg viewBox="0 0 100 100" className="w-24 h-24 shrink-0">
      <circle cx="50" cy="50" r="46" fill="none" stroke="#6b4c2d" strokeWidth="1" strokeDasharray="3 2" />
      <circle cx="50" cy="50" r="40" fill="none" stroke={col} strokeWidth="1.5" opacity="0.85" />
      <polygon points={polyPts} fill="none" stroke="#3c2614" strokeWidth="1.2" opacity="0.8" />
      <circle cx="50" cy="50" r="14" fill={col} opacity="0.16" />
      <circle cx="50" cy="50" r="5" fill={col} />
    </svg>
  );
};

export const GrimoireModal: React.FC<GrimoireModalProps> = ({
  profile,
  onUpdateProfile,
  onPreviewSpell,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [schoolFilter, setSchoolFilter] = useState<'All' | SpellSchool>('All');
  const [tierFilter, setTierFilter] = useState<'All' | SpellTier>('All');
  const [selectedSpell, setSelectedSpell] = useState<SpellData>(ULTRAMAX_SPELLS[0] || ALL_SPELLS[0]);
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_SPELLS.filter((s) => {
      if (schoolFilter !== 'All' && s.school !== schoolFilter) return false;
      if (tierFilter !== 'All' && s.tier !== tierFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.effectText.toLowerCase().includes(q) &&
        !s.school.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [query, schoolFilter, tierFilter]);

  const pageSize = 24;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleSpells = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);

  // ANY spell (Common, Devastating, God, or Ultra-Max) can be equipped in ANY of Slots 1-6 OR Ultimate [R]!
  const equipToSlot = (slotIdx: number, spell: SpellData) => {
    if (slotIdx === 6) {
      onUpdateProfile({ ...profile, ultimateId: spell.id });
    } else {
      const nextLoadout = [...profile.loadoutIds];
      while (nextLoadout.length < 6) nextLoadout.push(ALL_SPELLS[0].id);
      nextLoadout[slotIdx] = spell.id;
      onUpdateProfile({ ...profile, loadoutIds: nextLoadout });
    }
  };

  const equipAllHighLevelArchmagePreset = () => {
    const highSlots = [
      GOD_SPELLS[0]?.id || 'god_1',
      GOD_SPELLS[10]?.id || 'god_11',
      GOD_SPELLS[5]?.id || 'god_6',
      GOD_SPELLS[20]?.id || 'god_21',
      GOD_SPELLS[30]?.id || 'god_31',
      ULTRAMAX_SPELLS[1]?.id || 'ultra_2',
    ];
    onUpdateProfile({
      ...profile,
      loadoutIds: highSlots,
      ultimateId: ULTRAMAX_SPELLS[0]?.id || 'ultra_1',
    });
  };

  const mastery = getMasteryLevel(profile.masteryCounts[selectedSpell.id] || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060508]/88 p-3 md:p-5">
      {/* Outer Ancient Tooled-Leather Book Cover with Brass Corner Clasps */}
      <div className="relative w-full max-w-[1180px] h-[88vh] bg-[#2a1b12] border-4 border-[#6c4b27] rounded-md p-2.5 shadow-[0_24px_80px_rgba(0,0,0,0.85)] flex flex-col">
        {/* Embossed Brass Corner Brackets */}
        <div className="pointer-events-none absolute top-1 left-1 w-6 h-6 border-t-2 border-l-2 border-[#d4a857]" />
        <div className="pointer-events-none absolute top-1 right-1 w-6 h-6 border-t-2 border-r-2 border-[#d4a857]" />
        <div className="pointer-events-none absolute bottom-1 left-1 w-6 h-6 border-b-2 border-l-2 border-[#d4a857]" />
        <div className="pointer-events-none absolute bottom-1 right-1 w-6 h-6 border-b-2 border-r-2 border-[#d4a857]" />

        {/* Leather Top Ribbon Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#1e130c] border-b border-[#8a6538]/40 rounded-t text-[#f3e3c3]">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-[#e0b25c]" />
            <div>
              <h2 className="font-display text-lg tracking-wider text-[#f8ead0]">
                THE ANCIENT GRIMOIRE OF VEYRATH
              </h2>
              <p className="text-[11px] text-[#bfa986]">
                1,000 Ancient Incantations · All Devastating, God &amp; Ultra-Max Spells Unlocked for Any Slot
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={equipAllHighLevelArchmagePreset}
              className="px-3 py-1.5 bg-[#9e3f19] hover:bg-[#b84c1f] border border-[#f2c472]/50 text-[#fff6e4] text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 text-[#fde047]" />
              Equip All High-Level God Loadout
            </button>
            <button
              onClick={onClose}
              className="px-2.5 py-1.5 bg-[#2e1e14] hover:bg-[#3f291c] border border-[#8a6538]/50 text-[#f3e3c3] text-xs rounded flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Close Tome
            </button>
          </div>
        </div>

        {/* Open Two-Page Aged Parchment Book Spread */}
        <div
          className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 rounded-b overflow-hidden border border-[#7c5a33]/50"
          style={{
            background:
              'linear-gradient(90deg, #ead8b8 0%, #f3e6cc 47%, #c9af83 50%, #f3e6cc 53%, #e6d2ad 100%)',
          }}
        >
          {/* LEFT PARCHMENT PAGE: Index, Filters & Illustrated Spell Ledger */}
          <div className="lg:col-span-6 flex flex-col min-h-0 border-r border-[#8d6b41]/35 text-[#261a10]">
            <div className="px-4 py-3 border-b border-[#8d6b41]/28 space-y-2 bg-[#e5d1ad]/55">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-[#6e5234] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(0);
                    }}
                    placeholder="Search 1,000 ancient spells..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-[#fbf4e4] border border-[#8d6b41]/45 rounded text-[#23170d] placeholder-[#82694c] focus:outline-none focus:border-[#9c3e18]"
                  />
                </div>
                <div className="flex items-center gap-1">
                  {TIERS.map((t) => (
                    <button
                      key={t}
                      onClick={() => {
                        setTierFilter(t);
                        setPage(0);
                      }}
                      className={`px-2 py-1 text-[11px] rounded border cursor-pointer ${
                        tierFilter === t
                          ? 'bg-[#7c2614] text-[#fdf4e3] border-[#7c2614] font-semibold'
                          : 'bg-[#f6ebd5] text-[#4c3621] border-[#8d6b41]/35 hover:bg-[#ecdab8]'
                      }`}
                    >
                      {t === 'UltraMax' ? 'Ultra-Max' : t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {SCHOOLS.map((sc) => (
                  <button
                    key={sc}
                    onClick={() => {
                      setSchoolFilter(sc);
                      setPage(0);
                    }}
                    className={`px-2 py-0.5 text-[11px] rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                      schoolFilter === sc
                        ? 'bg-[#2c1d11] text-[#f7e9cc] border-[#2c1d11] font-semibold'
                        : 'bg-[#f5ead4]/80 text-[#594028] border-[#8d6b41]/30 hover:bg-[#e7d4b2]'
                    }`}
                  >
                    {sc}
                  </button>
                ))}
              </div>
            </div>

            {/* Folio Page Bar */}
            <div className="flex items-center justify-between px-4 py-1.5 text-[11px] font-mono-num text-[#684d31] border-b border-[#8d6b41]/25">
              <span>
                Folio {safePage + 1} of {totalPages} · {filtered.length} Invocations
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-2 py-0.5 rounded bg-[#e2cda6] disabled:opacity-40 hover:bg-[#d5ba8b] text-[#2c1d11] cursor-pointer"
                >
                  Prev Folio
                </button>
                <button
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-2 py-0.5 rounded bg-[#e2cda6] disabled:opacity-40 hover:bg-[#d5ba8b] text-[#2c1d11] cursor-pointer"
                >
                  Next Folio
                </button>
              </div>
            </div>

            {/* Parchment Ink Ledger */}
            <div className="flex-1 overflow-y-auto p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2 content-start">
              {visibleSpells.map((sp) => {
                const isSelected = sp.id === selectedSpell.id;
                const equippedSlot = profile.loadoutIds.indexOf(sp.id);
                const isUlt = profile.ultimateId === sp.id;
                const tierColor =
                  sp.tier === 'UltraMax'
                    ? '#8a1c14'
                    : sp.tier === 'God'
                      ? '#9a4d0f'
                      : sp.tier === 'Devastating'
                        ? '#5b3486'
                        : '#5c462e';
                return (
                  <button
                    key={sp.id}
                    onClick={() => setSelectedSpell(sp)}
                    className={`text-left px-3 py-2 rounded border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#fbf2df] border-[#8b2b15] shadow-sm'
                        : 'bg-[#f4e6ca]/75 border-[#8d6b41]/30 hover:bg-[#faf0db]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-xs font-semibold text-[#23150b] truncate">{sp.name}</span>
                      {(equippedSlot >= 0 || isUlt) && (
                        <span className="text-[10px] font-mono-num font-bold text-[#8b2613] shrink-0">
                          {isUlt ? 'ULT' : `S${equippedSlot + 1}`}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono-num mt-0.5 flex items-center gap-1.5 text-[#5b432b]">
                      <span style={{ color: tierColor }} className="font-semibold">
                        {sp.tier === 'UltraMax' ? 'Ultra-Max' : sp.tier}
                      </span>
                      <span>·</span>
                      <span>{sp.school}</span>
                      <span>·</span>
                      <span>{sp.baseDamage} dmg</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT PARCHMENT PAGE: Illuminated Spell Diagram, Chant Audition & Unrestricted Slot Binding */}
          <div className="lg:col-span-6 p-6 overflow-y-auto flex flex-col justify-between gap-5 text-[#24170c]">
            <div className="space-y-4">
              {/* Illuminated Heading + Procedural Arcane Sigil */}
              <div className="flex items-start justify-between gap-4 pb-3 border-b border-[#8d6b41]/35">
                <div className="space-y-1">
                  <div className="text-[11px] font-mono-num uppercase tracking-wider text-[#7c2b14] font-semibold">
                    Folio #{selectedSpell.index} · {selectedSpell.school} ·{' '}
                    {selectedSpell.tier === 'UltraMax' ? 'Tier VI Ultra-Max' : selectedSpell.tier} ·{' '}
                    {selectedSpell.delivery}
                  </div>
                  <h3 className="font-display text-2xl md:text-3xl font-semibold text-[#1f1309]">
                    {selectedSpell.name}
                  </h3>
                  <p className="text-xs italic text-[#5c432b] leading-relaxed">“{selectedSpell.lore}”</p>
                </div>
                <ArcaneSigilIllustration spell={selectedSpell} />
              </div>

              {/* Effect & Incantation Box */}
              <div className="space-y-2.5">
                <p className="text-sm text-[#2a1c10] leading-relaxed">{selectedSpell.effectText}</p>
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-[#e6d3b0]/75 border border-[#8d6b41]/40 rounded">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-[#6e5132] font-semibold">
                      Ancient Veyric Chant
                    </div>
                    <div className="font-display text-sm italic text-[#6e1f10] mt-0.5">
                      “{selectedSpell.chantText}”
                    </div>
                  </div>
                  <button
                    onClick={() => onPreviewSpell(selectedSpell)}
                    className="px-3 py-1.5 bg-[#7c2614] hover:bg-[#96311b] text-[#fdf4e3] text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    Hear Chant &amp; SFX
                  </button>
                </div>
              </div>

              {/* Arcane Physics Ledger */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 py-3 border-y border-[#8d6b41]/30 text-xs font-mono-num">
                <div>
                  <div className="text-[10px] text-[#6d5235]">Base Damage</div>
                  <div className="font-bold text-[#7c2614]">{selectedSpell.baseDamage}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6d5235]">Mana / Cooldown</div>
                  <div className="font-semibold text-[#23150b]">
                    {selectedSpell.manaCost} MP · {selectedSpell.cooldown}s
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6d5235]">Blast Radius</div>
                  <div className="font-semibold text-[#23150b]">{selectedSpell.physics.blastRadius}m</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6d5235]">Projectile Speed</div>
                  <div className="font-semibold text-[#23150b]">{selectedSpell.physics.speed} m/s</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6d5235]">Kinetic Impulse</div>
                  <div className="font-semibold text-[#23150b]">{selectedSpell.physics.impulseNs} N·s</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6d5235]">Mastery</div>
                  <div className="font-semibold text-[#7c2614]">
                    Rank {mastery.level} ({profile.masteryCounts[selectedSpell.id] || 0})
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#4f3923]">
                <span className="font-semibold text-[#26180c]">Counter-Play: </span>
                {selectedSpell.counterNote}
              </div>
            </div>

            {/* Bind Spell to ANY Slot (Slots 1-6 + Ultimate R) — High-level spells unrestricted! */}
            <div className="pt-3 border-t border-[#8d6b41]/35 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-semibold uppercase tracking-wider text-[#4d351e]">
                  Inscribe Spell Into Active Loadout (Any Tier Allowed)
                </span>
                <span className="text-[11px] text-[#7c2614] font-medium inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> All High-Tier Unlocked
                </span>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {[0, 1, 2, 3, 4, 5].map((slot) => {
                  const bound = profile.loadoutIds[slot] === selectedSpell.id;
                  return (
                    <button
                      key={slot}
                      onClick={() => equipToSlot(slot, selectedSpell)}
                      className={`py-2 px-2 text-xs rounded border font-semibold cursor-pointer transition-colors ${
                        bound
                          ? 'bg-[#7c2614] text-[#fdf4e3] border-[#7c2614]'
                          : 'bg-[#f8eedb] text-[#2b1c10] border-[#8d6b41]/45 hover:bg-[#e5cfa6]'
                      }`}
                    >
                      Slot {slot + 1}
                    </button>
                  );
                })}
                <button
                  onClick={() => equipToSlot(6, selectedSpell)}
                  className={`py-2 px-2 text-xs rounded border font-semibold cursor-pointer transition-colors ${
                    profile.ultimateId === selectedSpell.id
                      ? 'bg-[#b55a16] text-[#fff8eb] border-[#7c2614]'
                      : 'bg-[#e6c993] text-[#2b1c10] border-[#8d6b41]/60 hover:bg-[#dbb774]'
                  }`}
                >
                  ULT [R]
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
