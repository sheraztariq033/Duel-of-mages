import React, { useState } from 'react';
import { X } from 'lucide-react';
import { STORY_TRIALS } from '../data/lore';
import { SPELL_BY_ID } from '../data/spells';
import { PlayerProfile, StoryTrial } from '../types/game';

interface StoryModalProps {
  profile: PlayerProfile;
  onStartTrial: (trial: StoryTrial) => void;
  onClose: () => void;
}

export const StoryModal: React.FC<StoryModalProps> = ({ profile, onStartTrial, onClose }) => {
  const [selected, setSelected] = useState<StoryTrial>(STORY_TRIALS[0]);
  const [endingChoice, setEndingChoice] = useState<'A' | 'B' | 'C' | null>(null);

  const act3Cleared = profile.completedTrialIds.includes('act3_crownbearer');
  const hasAllUltraMax = profile.unlockedUltraMaxIds.length >= 15;
  const reward = SPELL_BY_ID[selected.rewardSpellId];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#06080d]/90 p-4">
      <div className="w-full max-w-[1040px] h-[82vh] bg-[#0e1118] border border-[#d6bd92]/20 rounded-md flex flex-col overflow-hidden text-[#eae4d7]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#d6bd92]/15">
          <div>
            <h2 className="font-display text-xl tracking-wide text-[#f4ead7]">Solo Story Trials — The Seven Wells</h2>
            <p className="text-xs text-[#a9a192] mt-0.5">
              Prologue · Seven Wells Warden Duels · Tournament of Ash · The Crownbearer ({profile.completedTrialIds.length}/
              {STORY_TRIALS.length} cleared)
            </p>
          </div>
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-[#eae4d7] hover:bg-white/10 rounded flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Trial List */}
          <div className="lg:col-span-5 border-r border-[#d6bd92]/10 overflow-y-auto p-4 space-y-2">
            {STORY_TRIALS.map((trial) => {
              const cleared = profile.completedTrialIds.includes(trial.id);
              const active = trial.id === selected.id;
              return (
                <button
                  key={trial.id}
                  onClick={() => setSelected(trial)}
                  className={`w-full text-left p-3 rounded border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1a1f2b] border-[#d9822b]'
                      : 'bg-[#11151e] border-[#d6bd92]/10 hover:border-[#d6bd92]/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-[#9b9384]">
                    <span>
                      {trial.act} · {trial.arenaBiome}
                    </span>
                    <span className={cleared ? 'text-[#4ade80]' : 'text-[#8c8477]'}>
                      {cleared ? 'Cleared' : trial.difficulty}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#f3ead8] mt-0.5">{trial.title}</div>
                  <div className="text-xs text-[#a9a091] mt-0.5">
                    {trial.wardenName} · {trial.school}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Trial Briefing & Act III Endings */}
          <div className="lg:col-span-7 p-6 overflow-y-auto flex flex-col justify-between gap-6 bg-[#0b0e14]">
            <div className="space-y-4">
              <div className="text-xs text-[#a89f90]">
                {selected.act} · {selected.faction} · {selected.arenaSize} Arena · {selected.difficulty} AI
              </div>
              <h3 className="font-display text-2xl text-[#f6eddc]">{selected.title}</h3>
              <div className="text-sm font-medium text-[#d9822b]">
                Opponent: {selected.wardenName} — {selected.wardenTitle}
              </div>
              <p className="text-sm italic text-[#d8cfc0] leading-relaxed py-3 border-y border-[#d6bd92]/12">
                {selected.dialogue}
              </p>

              {reward && (
                <div className="text-xs text-[#c5bdb0] space-y-1">
                  <div className="text-[#8e8679]">Trial Reward Spell</div>
                  <div className="text-sm font-semibold text-[#f3ead8]">
                    {reward.name} ({reward.tier === 'UltraMax' ? 'Ultra-Max God' : reward.tier} · {reward.school})
                  </div>
                  <div className="text-[#a89f90]">{reward.effectText}</div>
                </div>
              )}

              {act3Cleared && (
                <div className="pt-4 border-t border-[#d6bd92]/15 space-y-2.5">
                  <div className="text-xs font-semibold text-[#eab308]">Act III Epilogue — Fate of the Aethercrown</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      onClick={() => setEndingChoice('A')}
                      className="p-2.5 text-left text-xs rounded border border-[#d6bd92]/20 bg-[#141822] hover:border-[#d9822b] cursor-pointer"
                    >
                      <div className="font-semibold text-[#f3ead8]">Ending A: Hold It</div>
                      <div className="text-[#9d9587] mt-0.5">Sacrifice yourself to freeze the falling star.</div>
                    </button>
                    <button
                      onClick={() => setEndingChoice('B')}
                      className="p-2.5 text-left text-xs rounded border border-[#d6bd92]/20 bg-[#141822] hover:border-[#d9822b] cursor-pointer"
                    >
                      <div className="font-semibold text-[#f3ead8]">Ending B: Shatter It</div>
                      <div className="text-[#9d9587] mt-0.5">Break the Crown and let magic die forever.</div>
                    </button>
                    <button
                      disabled={!hasAllUltraMax}
                      onClick={() => setEndingChoice('C')}
                      className="p-2.5 text-left text-xs rounded border border-[#d6bd92]/20 bg-[#141822] disabled:opacity-40 hover:border-[#eab308] cursor-pointer"
                    >
                      <div className="font-semibold text-[#eab308]">Ending C: Become the Sky</div>
                      <div className="text-[#9d9587] mt-0.5">
                        Secret ({profile.unlockedUltraMaxIds.length}/15 Ultra-Max spells).
                      </div>
                    </button>
                  </div>
                  {endingChoice && (
                    <p className="text-xs text-[#e5decb] bg-[#141923] p-3 rounded border border-[#d6bd92]/15">
                      {endingChoice === 'A'
                        ? 'Your Aura Core blazes like a second dawn. The falling Aethercrown halts above Veyrath, held aloft by your eternal vigil.'
                        : endingChoice === 'B'
                          ? 'You strike the final fracture. The crystalline star dissolves into silent rain, freeing Veyrath from the Wells forever.'
                          : 'All fifteen Ultra-Max verses align. You ascend into the cracked firmament and remake the sky of Veyrath.'}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#d6bd92]/15">
              <button
                onClick={() => onStartTrial(selected)}
                className="px-6 py-2.5 bg-[#d9822b] hover:bg-[#e5923c] text-[#090b10] text-sm font-semibold rounded cursor-pointer transition-colors"
              >
                Enter Trial Duel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
