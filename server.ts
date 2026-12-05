import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini clients (free-tier models only; no user API key prompt needed)
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = apiKey
  ? new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// Dedicated v1beta client for Gemini 3.8 TTS (required for speechMetadata & speechConfig)
const ttsAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

// In-memory WAV cache so repeated spell chants play with zero latency
const chantCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 64;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1) Real Multi-Voice Dark Sorceress & Archmage Chanting Voice (free-tier gemini-3.8-flash-tts)
  app.post('/api/voice/chant', async (req, res) => {
    const chantText = String(req.body?.chantText || '').trim().slice(0, 160);
    const tier = String(req.body?.tier || 'Common');
    const school = String(req.body?.school || 'Ember');
    const gender = String(req.body?.gender || 'female') === 'male' ? 'male' : 'female';
    const voiceVariant = Number(req.body?.voiceVariant || 0) % 3;

    if (!chantText) {
      return res.status(400).json({ error: 'chantText is required' });
    }

    const cacheKey = `${gender}:${voiceVariant}:${tier}:${school}:${chantText.toLowerCase()}`;
    const cached = chantCache.get(cacheKey);
    if (cached) {
      return res.json({ audioBase64: cached, mimeType: 'audio/wav', source: 'cache' });
    }

    if (!ttsAi) {
      return res.json({ audioBase64: null, fallback: true });
    }

    try {
      const femaleVoices = ['Aoede', 'Kore', 'Leda'];
      const maleVoices = ['Charon', 'Fenrir', 'Orus'];
      const voiceName = gender === 'female' ? femaleVoices[voiceVariant] : maleVoices[voiceVariant];

      const schoolToneMap: Record<string, string> = {
        Ember: 'smoldering, terrifying wrathful ritual cadence',
        Tide: 'cold, eerie, chilling whispered incantation',
        Storm: 'stern, ominous thunder-calling liturgical command',
        Root: 'primal, hushed, ancient forest curse tone',
        Umbra: 'sinister, ghostly dark cathedral whisper',
        Chrono: 'detached, haunting, hypnotic monotone ritual',
        Gravity: 'heavy, crushing, deep sepulchral authority',
        Spirit: 'spectral, haunting funerary liturgy',
        Sonic: 'resonant, solemn deep bell-like intonation',
        Crystal: 'cold, sharp, austere ancient incantation',
        Iron: 'harsh, relentless dark war-ritual cadence',
        Aether: 'dreadful, otherworldly forbidden invocation',
      };
      const schoolFlavor = schoolToneMap[school] || 'sinister ancient ritual cadence';

      const styleDirection =
        gender === 'female'
          ? tier === 'UltraMax' || tier === 'God'
            ? `Scary, solemn dark-fantasy sorceress intoning a forbidden ancient Latin-like spell incantation slowly with ${schoolFlavor}, low ominous contralto, zero English commentary`
            : `Ominous, hushed dark-fantasy sorceress chanting a brief arcane spell phrase with ${schoolFlavor}, serious low contralto`
          : tier === 'UltraMax' || tier === 'God'
            ? `Terrifying, sepulchral ancient sorcerer chanting a forbidden dead-language incantation slowly with ${schoolFlavor}, deep gravelly bass-baritone`
            : `Dark, grim ancient warlock intoning a brief arcane spell phrase with ${schoolFlavor}, deep grave baritone`;

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: chantText,
                speechMetadata: {
                  style: styleDirection,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.json({ audioBase64: null, fallback: true });
      }

      if (chantCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = chantCache.keys().next().value;
        if (firstKey) chantCache.delete(firstKey);
      }
      chantCache.set(cacheKey, base64Audio);
      return res.json({ audioBase64: base64Audio, mimeType: 'audio/wav', source: 'gemini-tts' });
    } catch {
      return res.json({ audioBase64: null, fallback: true });
    }
  });

  // 2) Free Concept & Spell Idea Generator (free-tier gemini-4-hydrogen + offline fallback)
  app.post('/api/ideas/generate', async (req, res) => {
    const topic = String(req.body?.topic || '').trim().slice(0, 220);
    const category = String(req.body?.category || 'Spell');

    if (!topic) {
      return res.status(400).json({ error: 'topic is required' });
    }

    if (!ai) {
      return res.json(buildOfflineConceptIdea(topic, category));
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Design an original, non-copyright dark-fantasy concept for the 3D open-world magic Battle Royale game AETHERCROWN (world: Veyrath). Category: ${category}. User idea: "${topic}". Return JSON with: title, school (one of Ember, Tide, Storm, Root, Umbra, Chrono, Gravity, Spirit, Sonic, Crystal, Iron, Aether), chantOldVeyric (short rhythmic dark chant), lore (1 evocative sentence), visualDirection (cinematic 2-sentence art direction for lighting, atmosphere, and architecture), imagePrompt (ready-to-paste photorealistic 35mm concept art prompt), and paletteHex (3 hex color codes).`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              school: { type: Type.STRING },
              chantOldVeyric: { type: Type.STRING },
              lore: { type: Type.STRING },
              visualDirection: { type: Type.STRING },
              imagePrompt: { type: Type.STRING },
              paletteHex: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      if (parsed?.title) {
        return res.json({ ...parsed, category, source: 'gemini-4-hydrogen' });
      }
      return res.json(buildOfflineConceptIdea(topic, category));
    } catch {
      return res.json(buildOfflineConceptIdea(topic, category));
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AETHERCROWN server listening on http://localhost:${PORT}`);
  });
}

function buildOfflineConceptIdea(topic: string, category: string) {
  const clean = topic.charAt(0).toUpperCase() + topic.slice(1);
  return {
    title: `${clean} of Veyrath`,
    category,
    school: 'Ember',
    chantOldVeyric: 'Khor-vael, aether-seth morun!',
    lore: `Born beneath the fractured twilight of Veyrath where ${topic.toLowerCase()} first scarred the stone.`,
    visualDirection: `Golden-dusk sunlight pierces drifting mist across weathered limestone ruins and towering ancient oaks, illuminating ${topic.toLowerCase()} with deep ember-gold rim lighting and wet flagstone reflections.`,
    imagePrompt: `Photorealistic 35mm cinematic concept art of ${topic}, lush golden-dusk open world valley with ancient branching oak forest and ruined Gothic stone arches, volumetric god rays, atmospheric mist, PBR detail, no text.`,
    paletteHex: ['#d9822b', '#2e4a2b', '#1b2030'],
    source: 'local',
  };
}

startServer();
