import * as THREE from 'three';

export interface MaterialLibrary {
  wetFlagstone: THREE.MeshStandardMaterial;
  ashlarStone: THREE.MeshStandardMaterial;
  flutedMarble: THREE.MeshStandardMaterial;
  darkBasalt: THREE.MeshStandardMaterial;
  patinaBronze: THREE.MeshPhysicalMaterial;
  forgedIron: THREE.MeshStandardMaterial;
  slateRoof: THREE.MeshStandardMaterial;
  saltglassIce: THREE.MeshPhysicalMaterial;
  mossyStone: THREE.MeshStandardMaterial;
  timberWood: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  oakCanopy: THREE.MeshStandardMaterial;
  pineCanopy: THREE.MeshStandardMaterial;
  meadowGrass: THREE.MeshStandardMaterial;
  terrainGrassNormal: THREE.DataTexture;
  crownCrystal: THREE.MeshPhysicalMaterial;
  stainedGlass: THREE.MeshStandardMaterial;
  oceanWater: THREE.MeshStandardMaterial;
  riverWater: THREE.MeshStandardMaterial;
  contactShadowTex: THREE.CanvasTexture;
  scorchDecalTex: THREE.CanvasTexture;
  frostDecalTex: THREE.CanvasTexture;
  telegraphTex: THREE.CanvasTexture;
  skyTex: THREE.CanvasTexture;
  dispose: () => void;
}

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const xf = x - x0;
  const yf = y - y0;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const ix0 = ((x0 % freq) + freq) % freq;
  const iy0 = ((y0 % freq) + freq) % freq;
  const ix1 = (ix0 + 1) % freq;
  const iy1 = (iy0 + 1) % freq;

  const a = hash2(ix0, iy0, seed);
  const b = hash2(ix1, iy0, seed);
  const c = hash2(ix0, iy1, seed);
  const d = hash2(ix1, iy1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    val += tileNoise(u, v, freq, seed + i * 19) * amp;
    freq *= 2;
    amp *= 0.5;
  }
  return val;
}

function buildNormalFromHeight(height: Float32Array, size: number, strength: number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makePBRStoneSet(
  size: number,
  maxAniso: number,
  options: {
    rows: number;
    cols: number;
    baseRgb: [number, number, number];
    mortarRgb: [number, number, number];
    wetPuddles?: boolean;
    mossy?: boolean;
    emberVeins?: boolean;
    fluted?: boolean;
    bark?: boolean;
    grassGround?: boolean;
    seed: number;
    repeatX: number;
    repeatY: number;
  },
) {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p4 = idx * 4;

      const n1 = fbmTile(u, v, 8, 4, options.seed);
      const n2 = fbmTile(u, v, 24, 3, options.seed + 77);
      const puddleMask = options.wetPuddles ? fbmTile(u, v, 4, 3, options.seed + 31) : 0;

      let h = 0.65 + (n1 - 0.5) * 0.25 + (n2 - 0.5) * 0.1;
      let isMortar = false;
      let blockTint = 1.0;

      if (options.bark) {
        const ridge = fbmTile(u * 2.5, v * 0.4, 14, 4, options.seed + 5);
        const furrow = Math.sin(u * Math.PI * 2 * 18 + ridge * 5.0);
        h = 0.5 + furrow * 0.28 + (n2 - 0.5) * 0.2;
        blockTint = 0.72 + (furrow * 0.5 + 0.5) * 0.35 + (ridge - 0.5) * 0.2;
      } else if (options.grassGround) {
        const blades = fbmTile(u, v, 32, 3, options.seed + 9);
        h = 0.5 + (n1 - 0.5) * 0.3 + (blades - 0.5) * 0.35;
        blockTint = 0.8 + blades * 0.35;
      } else if (options.fluted) {
        const flute = Math.cos(u * Math.PI * 2 * 16);
        h = 0.55 + flute * 0.32 + (n2 - 0.5) * 0.08;
        blockTint = 0.9 + flute * 0.08 + (n1 - 0.5) * 0.1;
      } else if (options.rows > 0 && options.cols > 0) {
        const row = Math.floor(v * options.rows);
        const offset = (row % 2) * 0.5;
        const colF = (u * options.cols + offset) % options.cols;
        const col = Math.floor(colF);
        const fx = colF - col;
        const fy = v * options.rows - row;
        const borderX = Math.min(fx, 1 - fx);
        const borderY = Math.min(fy, 1 - fy);
        const bevel = Math.min(borderX * options.cols, borderY * options.rows);

        blockTint = 0.88 + hash2(col, row, options.seed + 13) * 0.24;
        if (bevel < 0.08) {
          isMortar = true;
          h = 0.15 + n2 * 0.12;
        } else if (bevel < 0.18) {
          const t = (bevel - 0.08) / 0.1;
          h = 0.25 + t * 0.45 + (n2 - 0.5) * 0.08;
        }
      }

      let r = (isMortar ? options.mortarRgb[0] : options.baseRgb[0] * blockTint) * (0.86 + n1 * 0.28);
      let g = (isMortar ? options.mortarRgb[1] : options.baseRgb[1] * blockTint) * (0.86 + n1 * 0.28);
      let b = (isMortar ? options.mortarRgb[2] : options.baseRgb[2] * blockTint) * (0.86 + n1 * 0.28);
      let roughness = options.bark || options.grassGround ? 0.92 : isMortar ? 0.92 : 0.72 + (n2 - 0.5) * 0.2;

      if (options.mossy && (isMortar || n1 > 0.6)) {
        const mossAmt = isMortar ? 0.65 : (n1 - 0.6) * 2.1;
        r = THREE.MathUtils.lerp(r, 56, mossAmt);
        g = THREE.MathUtils.lerp(g, 92, mossAmt);
        b = THREE.MathUtils.lerp(b, 42, mossAmt);
        roughness = Math.min(0.96, roughness + 0.14);
      }

      if (options.wetPuddles && puddleMask > 0.57) {
        const wet = THREE.MathUtils.clamp((puddleMask - 0.57) / 0.13, 0, 1);
        r *= 1 - wet * 0.28;
        g *= 1 - wet * 0.25;
        b *= 1 - wet * 0.2;
        roughness = THREE.MathUtils.lerp(roughness, 0.08, wet);
        h = THREE.MathUtils.lerp(h, 0.52, wet * 0.7);
      }

      if (options.emberVeins && isMortar && n1 > 0.56) {
        const glow = THREE.MathUtils.clamp((n1 - 0.56) * 4, 0, 1);
        r = THREE.MathUtils.lerp(r, 255, glow);
        g = THREE.MathUtils.lerp(g, 118, glow);
        b = THREE.MathUtils.lerp(b, 28, glow);
        roughness = 0.25;
      }

      height[idx] = h;
      albedo[p4] = THREE.MathUtils.clamp(Math.round(r), 0, 255);
      albedo[p4 + 1] = THREE.MathUtils.clamp(Math.round(g), 0, 255);
      albedo[p4 + 2] = THREE.MathUtils.clamp(Math.round(b), 0, 255);
      albedo[p4 + 3] = 255;

      const rv = THREE.MathUtils.clamp(Math.round(roughness * 255), 0, 255);
      rough[p4] = rv;
      rough[p4 + 1] = rv;
      rough[p4 + 2] = rv;
      rough[p4 + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(options.repeatX, options.repeatY);
  map.anisotropy = maxAniso;
  map.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(rough, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(options.repeatX, options.repeatY);
  roughnessMap.anisotropy = maxAniso;
  roughnessMap.needsUpdate = true;

  const normalMap = buildNormalFromHeight(height, size, options.bark ? 4.2 : options.fluted ? 3.2 : 2.6);
  normalMap.repeat.set(options.repeatX, options.repeatY);
  normalMap.anisotropy = maxAniso;

  return { map, roughnessMap, normalMap };
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  srgb = true,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean): MaterialLibrary {
  const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texSize = 256;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Deep weathered slate-travertine flagstones (rich dark contrast so magic glows crisply)
  const flagstone = makePBRStoneSet(texSize, maxAniso, {
    rows: 6,
    cols: 6,
    baseRgb: [72, 68, 62],
    mortarRgb: [26, 25, 22],
    wetPuddles: true,
    mossy: true,
    seed: 11,
    repeatX: 16,
    repeatY: 16,
  });
  track(flagstone.map);
  track(flagstone.normalMap);
  track(flagstone.roughnessMap);

  const ashlar = makePBRStoneSet(texSize, maxAniso, {
    rows: 8,
    cols: 4,
    baseRgb: [176, 162, 140],
    mortarRgb: [86, 79, 68],
    mossy: true,
    seed: 23,
    repeatX: 3,
    repeatY: 3,
  });
  track(ashlar.map);
  track(ashlar.normalMap);
  track(ashlar.roughnessMap);

  const marble = makePBRStoneSet(texSize, maxAniso, {
    rows: 0,
    cols: 0,
    baseRgb: [212, 200, 182],
    mortarRgb: [148, 138, 124],
    fluted: true,
    seed: 41,
    repeatX: 1,
    repeatY: 1,
  });
  track(marble.map);
  track(marble.normalMap);
  track(marble.roughnessMap);

  const basalt = makePBRStoneSet(texSize, maxAniso, {
    rows: 5,
    cols: 5,
    baseRgb: [68, 64, 68],
    mortarRgb: [30, 24, 24],
    emberVeins: true,
    seed: 67,
    repeatX: 4,
    repeatY: 4,
  });
  track(basalt.map);
  track(basalt.normalMap);
  track(basalt.roughnessMap);

  const mossy = makePBRStoneSet(texSize, maxAniso, {
    rows: 6,
    cols: 4,
    baseRgb: [130, 124, 108],
    mortarRgb: [54, 72, 42],
    mossy: true,
    seed: 91,
    repeatX: 2,
    repeatY: 2,
  });
  track(mossy.map);
  track(mossy.normalMap);
  track(mossy.roughnessMap);

  const barkSet = makePBRStoneSet(texSize, maxAniso, {
    rows: 0,
    cols: 0,
    baseRgb: [94, 72, 52],
    mortarRgb: [46, 34, 24],
    bark: true,
    mossy: true,
    seed: 109,
    repeatX: 2,
    repeatY: 4,
  });
  track(barkSet.map);
  track(barkSet.normalMap);
  track(barkSet.roughnessMap);

  const grassSet = makePBRStoneSet(texSize, maxAniso, {
    rows: 0,
    cols: 0,
    baseRgb: [92, 114, 52],
    mortarRgb: [64, 82, 36],
    grassGround: true,
    seed: 131,
    repeatX: 24,
    repeatY: 24,
  });
  track(grassSet.map);
  track(grassSet.normalMap);
  track(grassSet.roughnessMap);

  // Leaf canopy texture (painted multi-leaf organic cluster for lush real trees)
  const leafTex = track(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#3b5828';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {
        const lx = hash2(i, 1, 88) * w;
        const ly = hash2(i, 2, 88) * h;
        const rx = 6 + hash2(i, 3, 88) * 14;
        const ry = 3 + hash2(i, 4, 88) * 7;
        const rot = hash2(i, 5, 88) * Math.PI * 2;
        const tone = hash2(i, 6, 88);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(rot);
        ctx.fillStyle =
          tone > 0.72
            ? '#92a648' // golden-hour sunlit leaf tip
            : tone > 0.35
              ? '#507232'
              : '#27401e';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }),
  );
  leafTex.wrapS = THREE.RepeatWrapping;
  leafTex.wrapT = THREE.RepeatWrapping;
  leafTex.anisotropy = maxAniso;

  const wetFlagstone = track(
    new THREE.MeshStandardMaterial({
      map: flagstone.map,
      normalMap: flagstone.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: flagstone.roughnessMap,
      roughness: 0.85,
      metalness: 0.14,
    }),
  );

  const ashlarStone = track(
    new THREE.MeshStandardMaterial({
      map: ashlar.map,
      normalMap: ashlar.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: ashlar.roughnessMap,
      roughness: 0.86,
      metalness: 0.05,
    }),
  );

  const flutedMarble = track(
    new THREE.MeshStandardMaterial({
      map: marble.map,
      normalMap: marble.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: marble.roughnessMap,
      roughness: 0.45,
      metalness: 0.06,
    }),
  );

  const darkBasalt = track(
    new THREE.MeshStandardMaterial({
      map: basalt.map,
      normalMap: basalt.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: basalt.roughnessMap,
      roughness: 0.78,
      metalness: 0.14,
    }),
  );

  const patinaBronze = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#b68c52'),
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.35,
      anisotropy: isSoftwareGl ? 0 : 0.6,
    }),
  );

  const forgedIron = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#525861'),
      metalness: 0.85,
      roughness: 0.34,
    }),
  );

  const slateRoof = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#35404d'),
      metalness: 0.2,
      roughness: 0.6,
      normalMap: ashlar.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
    }),
  );

  const saltglassIce = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#9ee0fa'),
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      transmission: isSoftwareGl ? 0 : 0.4,
      transparent: true,
      opacity: isSoftwareGl ? 0.76 : 0.92,
      ior: 1.33,
      thickness: 0.8,
    }),
  );

  const mossyStone = track(
    new THREE.MeshStandardMaterial({
      map: mossy.map,
      normalMap: mossy.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: mossy.roughnessMap,
      roughness: 0.9,
      metalness: 0.04,
    }),
  );

  const timberWood = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6f4d30'),
      roughness: 0.86,
      metalness: 0.04,
      normalMap: barkSet.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
    }),
  );

  const treeBark = track(
    new THREE.MeshStandardMaterial({
      map: barkSet.map,
      normalMap: barkSet.normalMap,
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughnessMap: barkSet.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );

  const oakCanopy = track(
    new THREE.MeshStandardMaterial({
      map: leafTex,
      normalMap: grassSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.78,
      metalness: 0.02,
    }),
  );

  const pineCanopy = track(
    new THREE.MeshStandardMaterial({
      map: leafTex,
      color: new THREE.Color('#b8d4a8'),
      normalMap: grassSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.82,
      metalness: 0.02,
    }),
  );

  const meadowGrass = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8ba848'),
      roughness: 0.82,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );

  const crownCrystal = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fff2c4'),
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 1.7,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      ior: 2.1,
    }),
  );

  const stainedGlass = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fbbf24'),
      emissive: new THREE.Color('#ea580c'),
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.28,
    }),
  );

  const oceanWater = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#2c4356'),
      roughness: 0.12,
      metalness: 0.58,
      normalMap: grassSet.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
    }),
  );

  const riverWater = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#4d6978'),
      roughness: 0.07,
      metalness: 0.65,
      normalMap: grassSet.normalMap,
      normalScale: new THREE.Vector2(0.15, 0.15),
    }),
  );

  const contactShadowTex = track(
    makeCanvasTex(
      128,
      128,
      (ctx, s) => {
        const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
        g.addColorStop(0, 'rgba(0,0,0,0.68)');
        g.addColorStop(0.55, 'rgba(0,0,0,0.32)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, s, s);
      },
      false,
    ),
  );

  const scorchDecalTex = track(
    makeCanvasTex(256, 256, (ctx, s) => {
      const c = s / 2;
      const g = ctx.createRadialGradient(c, c, 6, c, c, c);
      g.addColorStop(0, 'rgba(18, 12, 10, 0.9)');
      g.addColorStop(0.35, 'rgba(38, 22, 14, 0.72)');
      g.addColorStop(0.65, 'rgba(210, 86, 22, 0.35)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );

  const frostDecalTex = track(
    makeCanvasTex(256, 256, (ctx, s) => {
      const c = s / 2;
      const g = ctx.createRadialGradient(c, c, 8, c, c, c);
      g.addColorStop(0, 'rgba(210, 245, 255, 0.76)');
      g.addColorStop(0.5, 'rgba(86, 195, 245, 0.42)');
      g.addColorStop(1, 'rgba(40, 130, 200, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );

  const telegraphTex = track(
    makeCanvasTex(256, 256, (ctx, s) => {
      const c = s / 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(c, c, c * 0.9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(c, c, c * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * c * 0.72, c + Math.sin(a) * c * 0.72);
        ctx.lineTo(c + Math.cos(a) * c * 0.9, c + Math.sin(a) * c * 0.9);
        ctx.stroke();
      }
      const g = ctx.createRadialGradient(c, c, 4, c, c, c * 0.9);
      g.addColorStop(0, 'rgba(255,255,255,0.28)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }),
  );

  // DEEP MOODY TWILIGHT DUSK SKY DOME (Rich dark-fantasy contrast, never blinding white!)
  const skyTex = track(
    makeCanvasTex(1024, 512, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, '#090e1c'); // deep midnight zenith
      grad.addColorStop(0.24, '#141d34');
      grad.addColorStop(0.42, '#2d2538'); // moody dusk plum
      grad.addColorStop(0.51, '#6e3d2a'); // smoldering ember dusk horizon
      grad.addColorStop(0.56, '#965d38'); // restrained warm dusk band
      grad.addColorStop(0.65, '#47302a');
      grad.addColorStop(0.82, '#1a1b24');
      grad.addColorStop(1.0, '#0d0e14');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Restrained low twilight sun glow on western ridge (no whiteout bloom!)
      const sunX = w * 0.28;
      const sunY = h * 0.52;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 130);
      sunGlow.addColorStop(0, 'rgba(220, 152, 92, 0.72)');
      sunGlow.addColorStop(0.22, 'rgba(175, 96, 52, 0.42)');
      sunGlow.addColorStop(0.55, 'rgba(110, 52, 36, 0.16)');
      sunGlow.addColorStop(1, 'rgba(110, 52, 36, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);

      // Storm-lit twilight cloud layers
      for (let i = 0; i < 85; i++) {
        const cx = hash2(i, 1, 21) * w;
        const cy = (0.16 + hash2(i, 2, 21) * 0.36) * h;
        const rx = 55 + hash2(i, 3, 21) * 140;
        const ry = 12 + hash2(i, 4, 21) * 28;
        const nearSun = Math.abs(cx - sunX) < 220;
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
        cg.addColorStop(
          0,
          nearSun
            ? 'rgba(165, 102, 64, 0.26)'
            : i % 2 === 0
              ? 'rgba(72, 54, 72, 0.28)'
              : 'rgba(20, 22, 36, 0.42)',
        );
        cg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle glowing Aethercrown celestial rift high above
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 165, 0.8)';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 18;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.56, h * 0.14);
      ctx.lineTo(w * 0.64, h * 0.2);
      ctx.lineTo(w * 0.72, h * 0.17);
      ctx.lineTo(w * 0.8, h * 0.23);
      ctx.stroke();
      ctx.restore();
    }),
  );

  return {
    wetFlagstone,
    ashlarStone,
    flutedMarble,
    darkBasalt,
    patinaBronze,
    forgedIron,
    slateRoof,
    saltglassIce,
    mossyStone,
    timberWood,
    treeBark,
    oakCanopy,
    pineCanopy,
    meadowGrass,
    terrainGrassNormal: grassSet.normalMap,
    crownCrystal,
    stainedGlass,
    oceanWater,
    riverWater,
    contactShadowTex,
    scorchDecalTex,
    frostDecalTex,
    telegraphTex,
    skyTex,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
