import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Sparkles, Volume2, X } from 'lucide-react';
import { SpellSchool } from '../types/game';
import valleyArtImg from '../assets/images/concept_golden_dusk_valley_1796360784801.jpg';
import sorcererArtImg from '../assets/images/concept_dark_sorcerer_1796360785649.jpg';
import cathedralArtImg from '../assets/images/concept_cathedral_ruins_1796360788886.jpg';
import vortexArtImg from '../assets/images/concept_spell_vortex_1796360788397.jpg';

interface ConceptIdea {
  title: string;
  category: string;
  school: string;
  chantOldVeyric: string;
  lore: string;
  visualDirection: string;
  imagePrompt: string;
  paletteHex: string[];
  source?: string;
}

interface ConceptStudioModalProps {
  onAuditionChant: (chantText: string, school: SpellSchool) => void;
  onClose: () => void;
}

const CURATED_ARTWORKS = [
  {
    id: 'valley',
    title: 'Golden-Dusk Valley of Veyrath',
    category: 'Open World',
    src: valleyArtImg,
    caption: 'Sunlit oak valleys, Roman Colosseum ring, Gothic sanctuary ridge, and drifting Aethercrown.',
  },
  {
    id: 'sorcerer',
    title: 'Ancient Witherborn Sorcerer',
    category: 'Character',
    src: sorcererArtImg,
    caption: 'Weathered runic cloak, iron-tipped staff, and amber arcane sigils in twilight pines.',
  },
  {
    id: 'cathedral',
    title: 'Overgrown Gothic Sanctuary',
    category: 'Landmark',
    src: cathedralArtImg,
    caption: 'Flying buttresses, mossy travertine arches, and volumetric golden-hour shafts.',
  },
  {
    id: 'vortex',
    title: 'Solar-Void Spell Vortex',
    category: 'Spell VFX',
    src: vortexArtImg,
    caption: 'Spiraling golden ember ribbons colliding with violet storm arcs above fractured stone.',
  },
];

const QUICK_PROMPTS = [
  'Sunken cathedral belltower flooded by golden dusk mist',
  'Ancient iron-masked chronomancer summoning shattered sundials',
  'Forbidden gravity spell tearing oak trees from mossy cliffs',
  'Overgrown Roman aqueduct bridge spanning a glowing canyon',
];

const CATEGORIES = ['Spell', 'Arena', 'Mage', 'Landmark'] as const;

const VALID_SCHOOLS: SpellSchool[] = [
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

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function renderProceduralConceptCanvas(canvas: HTMLCanvasElement, idea: ConceptIdea) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const seed = hashString(idea.title + idea.visualDirection);
  const rand = (n: number) => {
    const x = Math.sin(seed * 0.013 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const p0 = idea.paletteHex?.[0] || '#d9822b';
  const p1 = idea.paletteHex?.[1] || '#2e4a2b';
  const p2 = idea.paletteHex?.[2] || '#1b2030';

  // 1. Golden-dusk atmospheric sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  sky.addColorStop(0, p2);
  sky.addColorStop(0.52, '#5c4147');
  sky.addColorStop(0.84, p0);
  sky.addColorStop(1, '#f4d3a1');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // 2. Setting sun & radial atmospheric bloom
  const sunX = w * (0.28 + rand(1) * 0.44);
  const sunY = h * (0.34 + rand(2) * 0.16);
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, w * 0.45);
  sunGlow.addColorStop(0, 'rgba(255, 244, 214, 0.92)');
  sunGlow.addColorStop(0.25, 'rgba(244, 179, 95, 0.45)');
  sunGlow.addColorStop(1, 'rgba(244, 179, 95, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  // 3. Volumetric god rays piercing the horizon
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 6; i++) {
    const angle = -0.35 + i * 0.15 + (rand(i + 10) - 0.5) * 0.06;
    ctx.fillStyle = 'rgba(255, 224, 168, 0.07)';
    ctx.beginPath();
    ctx.moveTo(sunX, sunY);
    ctx.lineTo(sunX + Math.sin(angle - 0.04) * w, h);
    ctx.lineTo(sunX + Math.sin(angle + 0.04) * w, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 4. Layered distant mountains & valleys
  const drawRidge = (yBase: number, amp: number, color: string, stepSeed: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 24) {
      const n =
        Math.sin(x * 0.009 + stepSeed) * amp +
        Math.sin(x * 0.024 + stepSeed * 2.1) * (amp * 0.45);
      ctx.lineTo(x, yBase + n);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };
  drawRidge(h * 0.58, 28, 'rgba(42, 37, 52, 0.72)', rand(3) * 10);
  drawRidge(h * 0.68, 20, p1, rand(4) * 10);
  drawRidge(h * 0.78, 14, '#1b281c', rand(5) * 10);

  // 5. Ancient architectural ruin silhouette (arches / gothic spire / pillars)
  ctx.fillStyle = '#181a20';
  const archX = w * 0.54;
  const archBaseY = h * 0.77;
  for (let i = 0; i < 4; i++) {
    const px = archX + i * 38;
    const ph = 72 + (i % 2) * 26;
    ctx.fillRect(px, archBaseY - ph, 12, ph);
    if (i < 3) {
      ctx.beginPath();
      ctx.arc(px + 25, archBaseY - ph + 16, 18, Math.PI, 0, false);
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#181a20';
      ctx.stroke();
    }
  }

  // 6. Real branching dark oak trees in foreground silhouettes
  const drawTree = (tx: number, ty: number, scale: number, sIdx: number) => {
    ctx.strokeStyle = '#131614';
    ctx.lineWidth = 6 * scale;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + (rand(sIdx) - 0.5) * 8, ty - 56 * scale);
    ctx.stroke();

    // Branch forks & foliage clusters
    ctx.fillStyle = '#172318';
    for (let b = 0; b < 5; b++) {
      const bx = tx + (b - 2) * 18 * scale;
      const by = ty - (46 + rand(sIdx + b) * 34) * scale;
      ctx.lineWidth = 2.5 * scale;
      ctx.beginPath();
      ctx.moveTo(tx, ty - 34 * scale);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(bx, by, (18 + rand(sIdx + b + 9) * 12) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawTree(w * 0.14, h * 0.88, 1.25, 31);
  drawTree(w * 0.25, h * 0.84, 0.85, 42);
  drawTree(w * 0.86, h * 0.89, 1.3, 53);

  // 7. Arcane Spell Sigil / Energy Vortex centerpiece
  ctx.save();
  ctx.translate(sunX, h * 0.54);
  ctx.strokeStyle = p0;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0.3, Math.PI * 1.65);
  ctx.stroke();
  for (let k = 0; k < 28; k++) {
    const a = rand(k + 90) * Math.PI * 2;
    const r = 12 + rand(k + 120) * 68;
    ctx.fillStyle = k % 2 === 0 ? '#fff5dc' : p0;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.4 + rand(k) * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Subtle bottom dark vignette so title caption reads cleanly if saved
  const vig = ctx.createLinearGradient(0, h * 0.72, 0, h);
  vig.addColorStop(0, 'rgba(10, 12, 16, 0)');
  vig.addColorStop(1, 'rgba(10, 12, 16, 0.82)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
}

export const ConceptStudioModal: React.FC<ConceptStudioModalProps> = ({
  onAuditionChant,
  onClose,
}) => {
  const [tab, setTab] = useState<'gallery' | 'forge'>('gallery');
  const [selectedArtworkId, setSelectedArtworkId] = useState(CURATED_ARTWORKS[0].id);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Spell');
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [idea, setIdea] = useState<ConceptIdea>({
    title: 'Cinderveil Cathedral',
    category: 'Arena',
    school: 'Ember',
    chantOldVeyric: 'Khor-vael, sol-aether morun!',
    lore: 'An overgrown limestone abbey where twilight sunlight turns falling ash into floating embers.',
    visualDirection:
      'Low golden-hour sun cuts diagonally through shattered Gothic lancet windows across ancient branching oaks and wet travertine flagstones.',
    imagePrompt:
      'Photorealistic 35mm concept art of an overgrown Gothic cathedral in a lush golden-dusk oak valley, volumetric god rays, atmospheric mist, ancient dark sorcerer silhouette, PBR stone detail.',
    paletteHex: ['#e5933a', '#2c4629', '#232033'],
    source: 'local',
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (tab === 'forge' && canvasRef.current) {
      renderProceduralConceptCanvas(canvasRef.current, idea);
    }
  }, [tab, idea]);

  const handleGenerate = async (customTopic?: string) => {
    const query = (customTopic ?? topic).trim();
    if (!query || loading) return;
    setLoading(true);
    try {
      const res = await fetch('/api/ideas/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: query, category }),
      });
      if (res.ok) {
        const data = (await res.json()) as ConceptIdea;
        if (data?.title) {
          setIdea(data);
        }
      }
    } catch {
      // Fallback handled locally if network unavailable
      setIdea({
        title: `${query.charAt(0).toUpperCase()}${query.slice(1)}`,
        category,
        school: 'Ember',
        chantOldVeyric: 'Veyr-khor, umbra-sol aether!',
        lore: `Forged in the twilight valley of Veyrath around ${query.toLowerCase()}.`,
        visualDirection: `Golden-dusk sunbeams break through ancient oak canopies to illuminate ${query.toLowerCase()} with deep warm shadows and floating dust motes.`,
        imagePrompt: `Photorealistic 35mm dark-fantasy concept art of ${query}, golden-dusk forest ruins, volumetric god rays, high-detail stonework.`,
        paletteHex: ['#d9822b', '#2b4728', '#1d2233'],
        source: 'local',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPrompt = () => {
    navigator.clipboard?.writeText(idea.imagePrompt).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadCanvas = () => {
    if (!canvasRef.current) return;
    const link = document.createElement('a');
    link.download = `${idea.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const selectedArt = CURATED_ARTWORKS.find((a) => a.id === selectedArtworkId) || CURATED_ARTWORKS[0];
  const validSchool: SpellSchool = VALID_SCHOOLS.includes(idea.school as SpellSchool)
    ? (idea.school as SpellSchool)
    : 'Ember';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06080d]/92 p-4">
      <div className="w-full max-w-[960px] max-h-[88vh] flex flex-col bg-[#0e1118] border border-[#d6bd92]/22 rounded-md overflow-hidden text-[#eae4d7]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#d6bd92]/15">
          <div className="flex items-center gap-5">
            <div>
              <h2 className="font-display text-lg text-[#f5ebd8]">Idea & Concept Art Studio</h2>
              <p className="text-xs text-[#9e9688]">Free concept generator, curated world artwork & dark chant audition</p>
            </div>
            <div className="flex items-center gap-1.5 ml-2">
              <button
                onClick={() => setTab('gallery')}
                className={`px-3 py-1.5 text-xs rounded border cursor-pointer ${
                  tab === 'gallery'
                    ? 'bg-[#d9822b] text-[#090b10] border-[#d9822b] font-semibold'
                    : 'bg-[#141821] text-[#cfc7b8] border-[#d6bd92]/18 hover:text-white'
                }`}
              >
                World Concept Gallery
              </button>
              <button
                onClick={() => setTab('forge')}
                className={`px-3 py-1.5 text-xs rounded border cursor-pointer flex items-center gap-1.5 ${
                  tab === 'forge'
                    ? 'bg-[#d9822b] text-[#090b10] border-[#d9822b] font-semibold'
                    : 'bg-[#141821] text-[#cfc7b8] border-[#d6bd92]/18 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Free Concept Forge
              </button>
            </div>
          </div>

          <button onClick={onClose} className="p-1.5 hover:bg-white/10 rounded cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'gallery' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Featured High-Res Concept Art Showcase */}
              <div className="lg:col-span-8 space-y-3">
                <div className="relative aspect-[16/10] w-full bg-[#131722] border border-[#d6bd92]/18 rounded overflow-hidden">
                  <img
                    src={selectedArt.src}
                    alt={selectedArt.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#d9822b] font-medium">{selectedArt.category}</div>
                    <h3 className="font-display text-lg text-[#f6eddc]">{selectedArt.title}</h3>
                    <p className="text-xs text-[#b8b0a1] mt-1">{selectedArt.caption}</p>
                  </div>
                  <button
                    onClick={() => {
                      setTopic(selectedArt.title);
                      setTab('forge');
                    }}
                    className="px-3.5 py-2 bg-[#171c26] hover:bg-[#232a38] border border-[#d6bd92]/25 rounded text-xs text-[#f3ead8] shrink-0 cursor-pointer"
                  >
                    Remix in Concept Forge
                  </button>
                </div>
              </div>

              {/* Thumbnail Selector Rail */}
              <div className="lg:col-span-4 space-y-2.5">
                {CURATED_ARTWORKS.map((art) => (
                  <button
                    key={art.id}
                    onClick={() => setSelectedArtworkId(art.id)}
                    className={`w-full flex items-center gap-3 p-2 rounded border text-left transition-colors cursor-pointer ${
                      selectedArt.id === art.id
                        ? 'bg-[#1a202c] border-[#d9822b]'
                        : 'bg-[#12161f] border-[#d6bd92]/14 hover:border-[#d6bd92]/35'
                    }`}
                  >
                    <img
                      src={art.src}
                      alt={art.title}
                      referrerPolicy="no-referrer"
                      className="w-16 h-12 object-cover rounded shrink-0 bg-[#1a1f2b]"
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#c7b99c]">{art.category}</div>
                      <div className="text-xs font-semibold text-[#f3ead8] truncate">{art.title}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Input Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategory(cat)}
                      className={`px-2.5 py-2 text-xs rounded border cursor-pointer ${
                        category === cat
                          ? 'bg-[#eae4d7] text-[#0b0d12] border-[#eae4d7] font-semibold'
                          : 'bg-[#141821] text-[#c9c0b0] border-[#d6bd92]/18'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleGenerate();
                  }}
                  placeholder="Describe a spell, mage, or golden-dusk arena idea..."
                  className="flex-1 min-w-[220px] px-3 py-2 bg-[#141821] border border-[#d6bd92]/22 rounded text-xs text-[#f3ead8] focus:outline-none focus:border-[#d9822b]"
                />

                <button
                  onClick={() => handleGenerate()}
                  disabled={loading || !topic.trim()}
                  className="px-4 py-2 bg-[#d9822b] hover:bg-[#e5923c] disabled:opacity-50 text-[#090b10] text-xs font-semibold rounded flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {loading ? 'Forging...' : 'Generate Free Idea'}
                </button>
              </div>

              {/* Quick Idea Starters */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    onClick={() => {
                      setTopic(qp);
                      handleGenerate(qp);
                    }}
                    className="px-2.5 py-1 bg-[#141822] hover:bg-[#1e2433] border border-[#d6bd92]/15 rounded text-[11px] text-[#c5bdb0] cursor-pointer"
                  >
                    {qp}
                  </button>
                ))}
              </div>

              {/* Live Procedural Concept Canvas + Concept Blueprint */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-1">
                <div className="lg:col-span-6 space-y-2.5">
                  <canvas
                    ref={canvasRef}
                    width={640}
                    height={400}
                    className="w-full aspect-[16/10] rounded border border-[#d6bd92]/20 bg-[#121620]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(idea.paletteHex || ['#d9822b', '#2c4629', '#232033']).slice(0, 3).map((hex, i) => (
                        <div key={i} className="flex items-center gap-1 text-[11px] font-mono-num text-[#b8b0a1]">
                          <span
                            className="inline-block w-3.5 h-3.5 rounded-sm border border-white/20"
                            style={{ backgroundColor: hex }}
                          />
                          {hex}
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={handleDownloadCanvas}
                      className="px-3 py-1.5 bg-[#171c26] hover:bg-[#232a38] border border-[#d6bd92]/20 rounded text-xs text-[#f3ead8] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save Preview PNG
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6 space-y-3.5 bg-[#12161f] border border-[#d6bd92]/15 rounded p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-[#d9822b] font-mono-num">
                        {idea.category} · {idea.school} School
                      </div>
                      <h3 className="font-display text-lg text-[#f7efe0] mt-0.5">{idea.title}</h3>
                    </div>
                    <button
                      onClick={() => onAuditionChant(idea.chantOldVeyric, validSchool)}
                      className="px-3 py-1.5 bg-[#2a1d0f] hover:bg-[#3a2814] border border-[#eab308]/45 rounded text-xs text-[#fde68a] flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Hear Dark Chant
                    </button>
                  </div>

                  <div className="text-xs italic text-[#e5be75]">“{idea.chantOldVeyric}”</div>
                  <p className="text-xs text-[#d6cec0] leading-relaxed">{idea.lore}</p>

                  <div className="pt-2 border-t border-[#d6bd92]/12">
                    <div className="text-[11px] text-[#9e9688] mb-1">Visual & Lighting Direction</div>
                    <p className="text-xs text-[#c7bfa9] leading-relaxed">{idea.visualDirection}</p>
                  </div>

                  <div className="pt-2 border-t border-[#d6bd92]/12">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] text-[#9e9688]">Ready-to-Use Concept Art Prompt</span>
                      <button
                        onClick={handleCopyPrompt}
                        className="text-[11px] text-[#eab308] hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-[11px] font-mono-num text-[#b8b0a1] bg-[#0c0f16] border border-[#d6bd92]/10 rounded p-2.5 leading-relaxed">
                      {idea.imagePrompt}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
