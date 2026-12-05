import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROYALE_BIOMES } from '../data/lore';
import { ArenaSize, GameMode } from '../types/game';
import { MaterialLibrary } from './textures';

export interface StaticCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface DestructibleProp {
  id: string;
  mesh: THREE.Group;
  ruinMesh?: THREE.Group;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  materialKind: 'wood' | 'brick' | 'stone' | 'ruinStone' | 'crystal';
  destroyed: boolean;
  colorHex: number;
  tiltX: number;
  tiltZ: number;
  shakeTimer: number;
}

export interface WorldObjects {
  root: THREE.Group;
  colliders: StaticCollider[];
  destructibles: DestructibleProp[];
  aethercrownGroup: THREE.Group;
  clockGears: THREE.Object3D[];
  brazierFlames: THREE.Mesh[];
  skyfallRingMesh: THREE.Mesh | null;
  swayingFoliage: THREE.Object3D[];
  playRadius: number;
  groundHeightAt: (x: number, z: number) => number;
  surfaceTypeAt: (x: number, z: number) => 'stone' | 'ice' | 'water' | 'swamp' | 'lava';
}

const MATERIAL_HP: Record<DestructibleProp['materialKind'], number> = {
  wood: 95,
  brick: 155,
  stone: 195,
  ruinStone: 225,
  crystal: 170,
};

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Builds realistic multi-part branching Oak Trunk + Forked Limbs merged geometry
 * so 160+ ancient oaks render in just 2 GPU draw calls (bark InstancedMesh + canopy InstancedMesh)!
 */
function createOakGeometries(): { trunkGeo: THREE.BufferGeometry; canopyGeo: THREE.BufferGeometry } {
  const trunkParts: THREE.BufferGeometry[] = [];
  const canopyParts: THREE.BufferGeometry[] = [];

  // Flared roots + tapered main trunk
  const base = new THREE.CylinderGeometry(0.36, 0.62, 1.8, 8);
  base.translate(0, 0.9, 0);
  trunkParts.push(base);

  const upper = new THREE.CylinderGeometry(0.24, 0.38, 3.2, 8);
  upper.rotateZ(0.06);
  upper.translate(0.1, 3.2, 0);
  trunkParts.push(upper);

  // 4 outward-reaching natural oak boughs
  const limbs: Array<[number, number, number, number, number, number]> = [
    [0.55, 0.3, 0.6, 2.8, 1.35, 3.9],
    [-0.62, 1.8, 0.5, 2.6, -1.25, 4.1],
    [0.52, -1.4, -0.55, 2.5, 0.9, 4.3],
    [-0.48, -2.5, -0.4, 2.4, -0.8, 4.5],
  ];
  limbs.forEach(([rz, ry, rx, len, tx, ty]) => {
    const branch = new THREE.CylinderGeometry(0.1, 0.21, len, 7);
    branch.rotateZ(rz);
    branch.rotateX(rx);
    branch.rotateY(ry);
    branch.translate(tx * 0.72, ty, Math.sin(ry) * 0.7);
    trunkParts.push(branch);
  });

  // 6 organic overlapping billowing foliage puffs forming a natural broad oak crown
  const clusters: Array<[number, number, number, number, number, number]> = [
    [0, 6.2, 0, 2.5, 1.8, 2.4],
    [1.8, 5.1, 0.9, 1.9, 1.4, 1.8],
    [-1.7, 5.3, 1.1, 1.85, 1.35, 1.9],
    [1.3, 5.4, -1.5, 1.8, 1.4, 1.7],
    [-1.5, 5.0, -1.3, 1.75, 1.3, 1.8],
    [0.3, 7.1, -0.3, 1.7, 1.25, 1.65],
  ];
  clusters.forEach(([cx, cy, cz, sx, sy, sz], i) => {
    const puff = new THREE.IcosahedronGeometry(1.0, 1);
    const pos = puff.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const vx = pos.getX(k);
      const vy = pos.getY(k);
      const vz = pos.getZ(k);
      const lump = 0.84 + 0.32 * Math.sin(vx * 4.1 + i) * Math.cos(vz * 3.7 - vy * 2.5);
      pos.setXYZ(k, vx * sx * lump, vy * sy * lump, vz * sz * lump);
    }
    puff.computeVertexNormals();
    puff.translate(cx, cy, cz);
    canopyParts.push(puff);
  });

  const trunkGeo = mergeGeometries(trunkParts, false);
  const canopyGeo = mergeGeometries(canopyParts, false);
  trunkParts.forEach((g) => g.dispose());
  canopyParts.forEach((g) => g.dispose());
  return { trunkGeo, canopyGeo };
}

/**
 * Builds realistic multi-tier Alpine Pine Tree geometry (tall furrowed trunk + 5 serrated organic bough skirts)
 */
function createPineGeometries(): { trunkGeo: THREE.BufferGeometry; canopyGeo: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.12, 0.36, 9.5, 7);
  trunk.translate(0, 4.75, 0);

  const tiers: THREE.BufferGeometry[] = [];
  const tierSpecs: Array<[number, number, number]> = [
    [3.4, 2.75, 2.7],
    [5.2, 2.35, 2.5],
    [6.9, 1.9, 2.3],
    [8.4, 1.4, 2.1],
    [9.8, 0.9, 2.0],
  ];
  tierSpecs.forEach(([y, r, h], i) => {
    const cone = new THREE.ConeGeometry(r, h, 9, 2);
    const pos = cone.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const vx = pos.getX(k);
      const vy = pos.getY(k);
      const vz = pos.getZ(k);
      // Organic bough droop & serrated needle fringe
      const angle = Math.atan2(vz, vx);
      const fringe = 0.86 + 0.22 * Math.sin(angle * 7 + i * 1.4);
      pos.setXYZ(k, vx * fringe, vy - (Math.hypot(vx, vz) / r) * 0.22, vz * fringe);
    }
    cone.computeVertexNormals();
    cone.translate(0, y, 0);
    tiers.push(cone);
  });

  const canopyGeo = mergeGeometries(tiers, false);
  tiers.forEach((g) => g.dispose());
  return { trunkGeo: trunk, canopyGeo };
}

/**
 * Crossed meadow grass tuft cluster for swaying instanced open-world fields
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const plane = new THREE.PlaneGeometry(0.28, 0.72, 1, 2);
    const pos = plane.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const py = pos.getY(k);
      if (py > 0.2) {
        pos.setX(k, pos.getX(k) * 0.22); // taper tip to grass blade point
        pos.setZ(k, 0.14); // natural curved bend
      }
    }
    plane.translate(0, 0.36, 0);
    plane.rotateY((i / 4) * Math.PI + (i % 2) * 0.25);
    plane.translate((i - 1.5) * 0.12, 0, ((i % 2) - 0.5) * 0.14);
    blades.push(plane);
  }
  const merged = mergeGeometries(blades, false);
  blades.forEach((g) => g.dispose());
  return merged;
}

function createCorinthianPillar(mats: MaterialLibrary, height: number, broken = false): THREE.Group {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 1.5), mats.ashlarStone);
  plinth.position.y = 0.225;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const torus = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.28, 16), mats.flutedMarble);
  torus.position.y = 0.59;
  torus.castShadow = true;
  g.add(torus);

  const shaftH = broken ? height * 0.62 : height - 1.35;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, shaftH, 16), mats.flutedMarble);
  shaft.position.y = 0.73 + shaftH / 2;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  if (!broken) {
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.48, 0.38, 16), mats.patinaBronze);
    neck.position.y = 0.73 + shaftH + 0.19;
    g.add(neck);

    const abacus = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.26, 1.42), mats.ashlarStone);
    abacus.position.y = 0.73 + shaftH + 0.51;
    abacus.castShadow = true;
    g.add(abacus);
  } else {
    const frac = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mats.flutedMarble);
    frac.scale.set(1.1, 0.55, 1.1);
    frac.position.y = 0.73 + shaftH + 0.1;
    g.add(frac);
  }
  return g;
}

function createBrazier(mats: MaterialLibrary, flameList: THREE.Mesh[]): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.68, 0.9, 8), mats.forgedIron);
  base.position.y = 0.45;
  base.castShadow = true;
  g.add(base);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.4, 0.5, 8), mats.patinaBronze);
  bowl.position.y = 1.15;
  bowl.castShadow = true;
  g.add(bowl);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.44, 1.25, 7),
    new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.88 }),
  );
  flame.position.y = 1.95;
  g.add(flame);
  flameList.push(flame);
  return g;
}

function buildColosseumRotunda(
  mats: MaterialLibrary,
  radius: number,
  colliders: StaticCollider[],
  flameList: THREE.Mesh[],
): THREE.Group {
  const group = new THREE.Group();
  const bayCount = Math.max(18, Math.round((radius * Math.PI * 2) / 9.2));
  const arcStep = (Math.PI * 2) / bayCount;

  const curb = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.4, 0.55, 8, 64), mats.ashlarStone);
  curb.rotation.x = Math.PI / 2;
  curb.position.y = 0.25;
  curb.receiveShadow = true;
  group.add(curb);

  const bronzeRing = new THREE.Mesh(new THREE.RingGeometry(radius * 0.44, radius * 0.465, 64), mats.patinaBronze);
  bronzeRing.rotation.x = -Math.PI / 2;
  bronzeRing.position.y = 0.03;
  group.add(bronzeRing);

  for (let i = 0; i < bayCount; i++) {
    const angle = i * arcStep;
    // Open scenic ruined vistas so the sunlit forested hills & cathedral shine right through the arches!
    const isWideVista = i % 5 === 2 || i % 7 === 4;
    const isUpperCollapsed = i % 2 === 1;

    const px = Math.cos(angle) * (radius + 2.2);
    const pz = Math.sin(angle) * (radius + 2.2);

    const bay = new THREE.Group();
    bay.position.set(px, 0, pz);
    bay.rotation.y = -angle + Math.PI / 2;

    if (!isWideVista) {
      const pierL = new THREE.Mesh(new THREE.BoxGeometry(1.7, 6.2, 2.2), mats.ashlarStone);
      pierL.position.set(-2.6, 3.1, 0);
      pierL.castShadow = true;
      pierL.receiveShadow = true;
      bay.add(pierL);

      const engagedCol = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 5.8, 12), mats.flutedMarble);
      engagedCol.position.set(-2.6, 3.0, 1.1);
      bay.add(engagedCol);

      const archSpan = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.35, 2.35), mats.ashlarStone);
      archSpan.position.set(0, 6.65, 0);
      archSpan.castShadow = true;
      archSpan.receiveShadow = true;
      bay.add(archSpan);

      const archRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.42, 8, 16, Math.PI), mats.flutedMarble);
      archRing.position.set(0, 4.4, 0.15);
      bay.add(archRing);

      if (!isUpperCollapsed) {
        const upperPier = new THREE.Mesh(new THREE.BoxGeometry(1.45, 5.2, 1.85), mats.ashlarStone);
        upperPier.position.set(-2.6, 9.9, -0.15);
        upperPier.castShadow = true;
        bay.add(upperPier);

        const cornice = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.9, 2.5), mats.flutedMarble);
        cornice.position.set(0, 12.85, 0);
        cornice.castShadow = true;
        bay.add(cornice);

        const upperArch = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.34, 8, 14, Math.PI), mats.ashlarStone);
        upperArch.position.set(0, 9.2, 0.1);
        bay.add(upperArch);
      }

      colliders.push({ x: px, z: pz, radius: 2.2, height: 10 });
    }

    if (i % 5 === 0) {
      const brazier = createBrazier(mats, flameList);
      brazier.position.set(Math.cos(angle) * (radius - 1.5), 0, Math.sin(angle) * (radius - 1.5));
      group.add(brazier);
    }

    group.add(bay);
  }
  return group;
}

function buildGothicCathedral(mats: MaterialLibrary, x: number, y: number, z: number, rotY: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.5, z);
  g.rotation.y = rotY;
  g.scale.setScalar(scale);

  const base = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 34), mats.ashlarStone);
  base.position.y = 1.1;
  base.receiveShadow = true;
  g.add(base);

  const nave = new THREE.Mesh(new THREE.BoxGeometry(14, 15, 28), mats.ashlarStone);
  nave.position.set(0, 9.2, -1);
  nave.castShadow = true;
  nave.receiveShadow = true;
  g.add(nave);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(10.2, 7.5, 4), mats.slateRoof);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.0, 1.0, 1.95);
  roof.position.set(0, 20.3, -1);
  roof.castShadow = true;
  g.add(roof);

  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5.2, 23, 5.2), mats.ashlarStone);
    tower.position.set(side * 6.8, 13.2, 12.2);
    tower.castShadow = true;
    g.add(tower);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.5, 11.5, 8), mats.slateRoof);
    spire.position.set(side * 6.8, 30.8, 12.2);
    spire.castShadow = true;
    g.add(spire);
  }

  const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.42, 8, 24), mats.flutedMarble);
  roseFrame.position.set(0, 12.7, 13.1);
  g.add(roseFrame);

  const roseGlass = new THREE.Mesh(new THREE.CircleGeometry(2.9, 24), mats.stainedGlass);
  roseGlass.position.set(0, 12.7, 13.05);
  g.add(roseGlass);

  for (let i = 0; i < 4; i++) {
    const bz = -10 + i * 6.4;
    for (const side of [-1, 1]) {
      const outerPier = new THREE.Mesh(new THREE.BoxGeometry(1.6, 12.5, 2.2), mats.ashlarStone);
      outerPier.position.set(side * 10.2, 7.3, bz);
      outerPier.castShadow = true;
      g.add(outerPier);

      const flyer = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 1.0), mats.flutedMarble);
      flyer.position.set(side * 8.4, 11.9, bz);
      flyer.rotation.z = side * 0.45;
      g.add(flyer);
    }
  }
  return g;
}

function buildAcropolisTemple(mats: MaterialLibrary, x: number, y: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.5, z);
  g.rotation.y = rotY;

  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(20 - s * 1.1, 0.65, 28 - s * 1.1), mats.ashlarStone);
    step.position.y = 0.32 + s * 0.65;
    step.receiveShadow = true;
    g.add(step);
  }
  for (let i = -3; i <= 3; i++) {
    const c1 = createCorinthianPillar(mats, 9.0, i === 1);
    c1.position.set(i * 2.5, 1.95, 11.5);
    g.add(c1);
    const c2 = createCorinthianPillar(mats, 9.0, i === -2);
    c2.position.set(i * 2.5, 1.95, -11.5);
    g.add(c2);
  }
  const entablature = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.4, 25.5), mats.flutedMarble);
  entablature.position.y = 11.6;
  entablature.castShadow = true;
  g.add(entablature);

  const pedimentShape = new THREE.Shape();
  pedimentShape.moveTo(-8.8, 0);
  pedimentShape.lineTo(8.8, 0);
  pedimentShape.lineTo(0, 3.6);
  pedimentShape.closePath();
  const pedGeo = new THREE.ExtrudeGeometry(pedimentShape, { depth: 24.8, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15 });
  const pediment = new THREE.Mesh(pedGeo, mats.ashlarStone);
  pediment.position.set(0, 12.3, -12.4);
  pediment.castShadow = true;
  g.add(pediment);
  return g;
}

function buildAqueductCitadel(mats: MaterialLibrary, x: number, y: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.6, z);
  g.rotation.y = rotY;

  for (let i = -2; i <= 2; i++) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 13.5, 3.4), mats.darkBasalt);
    pier.position.set(i * 7.2, 6.75, 0);
    pier.castShadow = true;
    g.add(pier);
    if (i < 2) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.65, 8, 16, Math.PI), mats.darkBasalt);
      arch.position.set(i * 7.2 + 3.6, 9.5, 0);
      g.add(arch);
    }
  }
  const channel = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 4.0), mats.darkBasalt);
  channel.position.y = 14.2;
  channel.castShadow = true;
  g.add(channel);

  const keep = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 22, 8), mats.darkBasalt);
  keep.position.set(-18, 11, 0);
  keep.castShadow = true;
  g.add(keep);
  return g;
}

function buildAstronomicalClocktower(mats: MaterialLibrary, x: number, y: number, z: number, gears: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.5, z);

  const tower = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 6.4, 19, 8), mats.ashlarStone);
  tower.position.y = 9.5;
  tower.castShadow = true;
  g.add(tower);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.6, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.patinaBronze);
  dome.position.y = 19;
  g.add(dome);

  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.32, 8, 36), mats.patinaBronze);
  ring1.position.y = 22.5;
  g.add(ring1);
  gears.push(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(6.5, 0.25, 8, 32), mats.crownCrystal);
  ring2.position.y = 22.5;
  ring2.rotation.x = Math.PI / 3;
  g.add(ring2);
  gears.push(ring2);
  return g;
}

function buildHarborLighthouse(mats: MaterialLibrary, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.4, z);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 4.0, 21, 8), mats.flutedMarble);
  shaft.position.y = 10.5;
  shaft.castShadow = true;
  g.add(shaft);

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 3.2, 8), mats.stainedGlass);
  lantern.position.y = 22.6;
  g.add(lantern);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 3.8, 8), mats.patinaBronze);
  roof.position.y = 26.0;
  g.add(roof);
  return g;
}

function buildAngkorSanctuary(mats: MaterialLibrary, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.5, z);
  for (let tier = 0; tier < 3; tier++) {
    const w = 18 - tier * 4.5;
    const block = new THREE.Mesh(new THREE.BoxGeometry(w, 2.8, w), mats.mossyStone);
    block.position.y = 1.4 + tier * 2.8;
    block.castShadow = true;
    block.receiveShadow = true;
    g.add(block);
  }
  const prang = new THREE.Mesh(new THREE.ConeGeometry(2.9, 12, 8), mats.mossyStone);
  prang.position.y = 14.4;
  prang.castShadow = true;
  g.add(prang);
  return g;
}

function buildMausoleumOrMonoliths(mats: MaterialLibrary, x: number, y: number, z: number, monoliths: boolean): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y - 0.4, z);
  const count = monoliths ? 7 : 6;
  const r = monoliths ? 11 : 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const mx = Math.cos(a) * r;
    const mz = Math.sin(a) * r;
    const stone = new THREE.Mesh(
      new THREE.BoxGeometry(monoliths ? 2.4 : 1.8, monoliths ? 9.5 : 8.5, 1.8),
      monoliths ? mats.darkBasalt : mats.ashlarStone,
    );
    stone.position.set(mx, 4.5, mz);
    stone.rotation.y = -a;
    stone.castShadow = true;
    g.add(stone);
  }
  return g;
}

function buildAethercrownSkyObject(mats: MaterialLibrary): THREE.Group {
  const crown = new THREE.Group();
  crown.position.set(22, 82, -108);

  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(11, 1), mats.crownCrystal);
  core.scale.set(1.25, 0.9, 1.1);
  crown.add(core);

  const halo1 = new THREE.Mesh(
    new THREE.TorusGeometry(18, 0.48, 8, 48),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78 }),
  );
  halo1.rotation.x = Math.PI * 0.38;
  crown.add(halo1);

  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(1.3 + (i % 3) * 0.6, 0), mats.crownCrystal);
    shard.position.set(Math.cos(a) * (17 + (i % 4) * 3.2), Math.sin(a * 2) * 4.5, Math.sin(a) * (15 + (i % 3) * 3.5));
    crown.add(shard);
  }

  // Subtle atmospheric twilight shafts (low opacity so sky stays rich & high-contrast)
  for (let i = 0; i < 4; i++) {
    const ray = new THREE.Mesh(
      new THREE.ConeGeometry(16 + i * 5, 115, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xd99b52,
        transparent: true,
        opacity: 0.016,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    ray.position.set(-60 + i * 24, -36, 20 + i * 8);
    ray.rotation.x = 0.42;
    ray.rotation.z = -0.35 + i * 0.1;
    crown.add(ray);
  }
  return crown;
}

export function buildWorld(
  mode: GameMode,
  arenaSize: ArenaSize,
  mats: MaterialLibrary,
): WorldObjects {
  const root = new THREE.Group();
  const colliders: StaticCollider[] = [];
  const destructibles: DestructibleProp[] = [];
  const clockGears: THREE.Object3D[] = [];
  const brazierFlames: THREE.Mesh[] = [];
  const swayingFoliage: THREE.Object3D[] = [];

  const isRoyale = mode === 'royale';
  const playRadius = isRoyale ? 132 : arenaSize === 'Small' ? 24 : arenaSize === 'Medium' ? 34 : 48;

  // Radiant Golden-Dusk Sky Dome
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(480, 36, 24),
    new THREE.MeshBasicMaterial({ map: mats.skyTex, side: THREE.BackSide, fog: false }),
  );
  root.add(skyDome);

  const aethercrownGroup = buildAethercrownSkyObject(mats);
  root.add(aethercrownGroup);

  // Shimmering Golden-Dusk Ocean surrounding the island coast
  const ocean = new THREE.Mesh(new THREE.CircleGeometry(480, 56), mats.oceanWater);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -2.4;
  root.add(ocean);

  // Winding Golden-Dusk Valley River function
  const riverCenterX = (z: number) => Math.sin(z * 0.022) * 26 - 38;

  // Continuous Lush Rolling Open-World Terrain Heightfield (380m × 380m)
  const groundHeightAt = (x: number, z: number): number => {
    const r = Math.hypot(x, z);
    // Central Colosseum plateau stays flat for crisp dueling & Crown Core endgame
    if (r < 32) return 0;

    // Gentle transition into lush rolling valley hills & wooded ridges
    const blend = THREE.MathUtils.smoothstep(r, 32, 54);
    const hills =
      Math.sin(x * 0.024) * Math.cos(z * 0.021) * 6.5 +
      Math.sin(x * 0.055 + 1.2) * Math.sin(z * 0.048) * 2.4 +
      Math.cos((x + z) * 0.015) * 3.8;

    // Carve winding river channel through western meadows
    const distToRiver = Math.abs(x - riverCenterX(z));
    const riverCarve = distToRiver < 12 && r > 44 && r < 145 ? -THREE.MathUtils.smoothstep(12 - distToRiver, 0, 12) * 3.4 : 0;

    // Outer coastal drop-off & distant alpine ridges beyond play zone
    let edge = 0;
    if (r > 136 && r < 168) {
      edge = -(r - 136) * 0.14;
    } else if (r >= 168) {
      // Distant scenic golden-dusk mountains framing the horizon
      edge = Math.max(0, (r - 168) * 0.65) + Math.abs(Math.sin(Math.atan2(z, x) * 7)) * 22 - 4;
    }

    return blend * (hills + 2.5) + riverCarve + edge;
  };

  const surfaceTypeAt = (x: number, z: number): 'stone' | 'ice' | 'water' | 'swamp' | 'lava' => {
    const r = Math.hypot(x, z);
    if (r < 32) return 'stone';
    const distToRiver = Math.abs(x - riverCenterX(z));
    if (distToRiver < 7 && r > 44 && r < 140) return 'water';
    if (!isRoyale) return 'stone';
    if (Math.hypot(x - 64, z + 56) < 32) return 'ice';
    if (Math.hypot(x - 56, z - 72) < 30) return 'swamp';
    if (Math.hypot(x, z + 78) < 26) return 'lava';
    if (r > 134) return 'water';
    return 'stone';
  };

  // Sculpted 380m × 380m Open-World Terrain Mesh with lush meadow/forest/cobble/biome vertex coloring
  const terrainGeo = new THREE.PlaneGeometry(380, 380, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const colArr = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = groundHeightAt(vx, vz);
    posAttr.setY(i, vy);

    const r = Math.hypot(vx, vz);
    const distToRiver = Math.abs(vx - riverCenterX(vz));
    const n = seededRand(vx * 0.17 + vz * 0.31);

    if (r < 33) {
      tmpColor.set('#7a7262'); // warm courtyard earth beneath flagstone
    } else if (distToRiver < 10 && r > 44 && r < 142) {
      tmpColor.set('#5a5343'); // sandy river bank
    } else if (r > 158) {
      tmpColor.set(vy > 18 ? '#4c525c' : '#35482c'); // distant forested alpine slopes
    } else if (isRoyale && Math.hypot(vx - 64, vz + 56) < 32) {
      tmpColor.set('#6f96ab'); // Saltglass frost coast
    } else if (isRoyale && Math.hypot(vx, vz + 78) < 28) {
      tmpColor.set('#47352c'); // Cinder volcanic basalt
    } else if (Math.abs(vx) < 5.5 || Math.abs(vz) < 5.5) {
      tmpColor.set('#8f8066'); // sunlit cobblestone imperial roads connecting biomes
    } else {
      // Lush golden-dusk sunlit grass & woodland moss variation
      if (vy > 6.5) {
        tmpColor.set(n > 0.5 ? '#5b6c39' : '#6f7c42'); // sunlit hilltop meadow
      } else {
        tmpColor.set(n > 0.5 ? '#425e2a' : '#567532'); // lush emerald valley grass
      }
    }

    colArr[i * 3] = tmpColor.r;
    colArr[i * 3 + 1] = tmpColor.g;
    colArr[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    normalMap: mats.terrainGrassNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // Shimmering Valley River Water Surface
  const riverPlane = new THREE.Mesh(new THREE.PlaneGeometry(160, 260), mats.riverWater);
  riverPlane.rotation.x = -Math.PI / 2;
  riverPlane.position.set(-38, -0.45, 0);
  root.add(riverPlane);

  // Central Wet Flagstone Colosseum Floor (offset cleanly above terrain)
  const centralFloorRadius = isRoyale ? 31 : Math.min(31, playRadius + 2);
  const coreFloor = new THREE.Mesh(new THREE.CylinderGeometry(centralFloorRadius, centralFloorRadius + 2, 0.55, 64), mats.wetFlagstone);
  coreFloor.position.y = -0.22;
  coreFloor.receiveShadow = true;
  root.add(coreFloor);

  // Monumental Roman Colosseum Rotunda framing the central valley plateau
  root.add(buildColosseumRotunda(mats, isRoyale ? 30 : Math.min(30, playRadius), colliders, brazierFlames));

  // REAL-WORLD MONUMENTAL LANDMARKS perched organically across the lush open-world valley!
  const landmarkSpots: Array<[number, number]> = [
    [-56, -70], // Gothic Cathedral on forested ridge
    [82, 10], // Parthenon Acropolis on eastern cliff
    [0, -78], // Roman Aqueduct & Citadel
    [-74, 54], // Astronomical Clocktower
    [64, -56], // Venetian Harbor Lighthouse
    [56, 72], // Angkor Stepped Sanctuary
    [-12, 82], // Mausoleum Crypt
    [-82, -16], // Megalithic Gravity Monoliths
  ];

  root.add(buildGothicCathedral(mats, -56, groundHeightAt(-56, -70), -70, 0.72, 0.95));
  root.add(buildAcropolisTemple(mats, 82, groundHeightAt(82, 10), 10, -Math.PI / 2));
  root.add(buildAqueductCitadel(mats, 0, groundHeightAt(0, -78), -78, 0.08));
  root.add(buildAstronomicalClocktower(mats, -74, groundHeightAt(-74, 54), 54, clockGears));
  root.add(buildHarborLighthouse(mats, 64, groundHeightAt(64, -56), -56));
  root.add(buildAngkorSanctuary(mats, 56, groundHeightAt(56, 72), 72));
  root.add(buildMausoleumOrMonoliths(mats, -12, groundHeightAt(-12, 82), 82, false));
  root.add(buildMausoleumOrMonoliths(mats, -82, groundHeightAt(-82, -16), -16, true));

  // Saltglass Ice Shelf over the northeastern coastal cove
  const icePatch = new THREE.Mesh(new THREE.CircleGeometry(28, 32), mats.saltglassIce);
  icePatch.rotation.x = -Math.PI / 2;
  icePatch.position.set(64, groundHeightAt(64, -56) + 0.14, -56);
  root.add(icePatch);

  // =========================================================================
  // REAL MULTI-BRANCH FORESTS (150 Ancient Oaks + 130 Tall Alpine Pines!)
  // =========================================================================
  const oakGeos = createOakGeometries();
  const pineGeos = createPineGeometries();

  const oakPositions: Array<{ x: number; y: number; z: number; scale: number; rot: number; tint: number }> = [];
  const pinePositions: Array<{ x: number; y: number; z: number; scale: number; rot: number; tint: number }> = [];

  for (let i = 0; i < 420; i++) {
    const a = seededRand(i * 3.1 + 1) * Math.PI * 2;
    const dist = 36 + seededRand(i * 7.3 + 2) * 116;
    const tx = Math.cos(a) * dist;
    const tz = Math.sin(a) * dist;

    // Keep cobblestone roads, river water, and landmark footprints clear
    if (Math.abs(tx) < 6.5 || Math.abs(tz) < 6.5) continue;
    if (Math.abs(tx - riverCenterX(tz)) < 9.5) continue;
    let tooCloseLandmark = false;
    for (const [lx, lz] of landmarkSpots) {
      if (Math.hypot(tx - lx, tz - lz) < 20) {
        tooCloseLandmark = true;
        break;
      }
    }
    if (tooCloseLandmark) continue;

    const ty = groundHeightAt(tx, tz);
    if (ty < -0.5) continue;

    const scale = 0.82 + seededRand(i * 5.7 + 3) * 0.62;
    const rot = seededRand(i * 9.1 + 4) * Math.PI * 2;
    const tint = seededRand(i * 11.3 + 5);

    if (i % 2 === 0 && oakPositions.length < 155) {
      oakPositions.push({ x: tx, y: ty - 0.15, z: tz, scale, rot, tint });
      if (dist < 126) colliders.push({ x: tx, z: tz, radius: 0.75 * scale, height: 6 * scale });
    } else if (pinePositions.length < 135) {
      pinePositions.push({ x: tx, y: ty - 0.15, z: tz, scale: scale * 1.12, rot, tint });
      if (dist < 126) colliders.push({ x: tx, z: tz, radius: 0.6 * scale, height: 9 * scale });
    }
  }

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  // Instanced Ancient Oaks (Trunks + Organic Billowing Leaf Canopies)
  const oakTrunks = new THREE.InstancedMesh(oakGeos.trunkGeo, mats.treeBark, oakPositions.length);
  const oakCrowns = new THREE.InstancedMesh(oakGeos.canopyGeo, mats.oakCanopy, oakPositions.length);
  oakTrunks.castShadow = true;
  oakTrunks.receiveShadow = true;
  oakCrowns.castShadow = true;
  oakCrowns.receiveShadow = true;

  oakPositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    oakTrunks.setMatrixAt(idx, dummy.matrix);
    oakCrowns.setMatrixAt(idx, dummy.matrix);

    // Rich golden-dusk sunlit oak leaf palette (warm olive gold -> deep forest green)
    cTmp.setHSL(0.22 + p.tint * 0.08, 0.42 + p.tint * 0.14, 0.34 + p.tint * 0.18);
    oakCrowns.setColorAt(idx, cTmp);
  });
  oakTrunks.instanceMatrix.needsUpdate = true;
  oakCrowns.instanceMatrix.needsUpdate = true;
  if (oakCrowns.instanceColor) oakCrowns.instanceColor.needsUpdate = true;
  oakTrunks.computeBoundingSphere();
  oakCrowns.computeBoundingSphere();
  root.add(oakTrunks);
  root.add(oakCrowns);
  swayingFoliage.push(oakCrowns);

  // Instanced Tall Alpine Pines
  const pineTrunks = new THREE.InstancedMesh(pineGeos.trunkGeo, mats.treeBark, pinePositions.length);
  const pineCrowns = new THREE.InstancedMesh(pineGeos.canopyGeo, mats.pineCanopy, pinePositions.length);
  pineTrunks.castShadow = true;
  pineCrowns.castShadow = true;
  pineCrowns.receiveShadow = true;

  pinePositions.forEach((p, idx) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.setScalar(p.scale);
    dummy.updateMatrix();
    pineTrunks.setMatrixAt(idx, dummy.matrix);
    pineCrowns.setMatrixAt(idx, dummy.matrix);

    cTmp.setHSL(0.3 + p.tint * 0.07, 0.34 + p.tint * 0.1, 0.24 + p.tint * 0.14);
    pineCrowns.setColorAt(idx, cTmp);
  });
  pineTrunks.instanceMatrix.needsUpdate = true;
  pineCrowns.instanceMatrix.needsUpdate = true;
  if (pineCrowns.instanceColor) pineCrowns.instanceColor.needsUpdate = true;
  pineTrunks.computeBoundingSphere();
  pineCrowns.computeBoundingSphere();
  root.add(pineTrunks);
  root.add(pineCrowns);
  swayingFoliage.push(pineCrowns);

  // =========================================================================
  // 2,600 INSTANCED SWAYING MEADOW GRASS TUFTS & 90 MOSSY BOULDERS
  // =========================================================================
  const grassGeo = createGrassTuftGeometry();
  const grassCount = 2600;
  const grassMesh = new THREE.InstancedMesh(grassGeo, mats.meadowGrass, grassCount);
  grassMesh.receiveShadow = true;
  let gIdx = 0;
  for (let i = 0; i < grassCount * 2 && gIdx < grassCount; i++) {
    const a = seededRand(i * 4.7 + 19) * Math.PI * 2;
    const dist = 33 + seededRand(i * 6.3 + 23) * 98;
    const gx = Math.cos(a) * dist;
    const gz = Math.sin(a) * dist;
    if (Math.abs(gx) < 5 || Math.abs(gz) < 5) continue;
    if (Math.abs(gx - riverCenterX(gz)) < 8) continue;
    const gy = groundHeightAt(gx, gz);
    if (gy < -0.2) continue;

    const sc = 0.8 + seededRand(i * 2.9) * 1.1;
    dummy.position.set(gx, gy - 0.05, gz);
    dummy.rotation.set(0, seededRand(i * 8.1) * Math.PI * 2, 0);
    dummy.scale.set(sc, sc * (0.85 + seededRand(i) * 0.5), sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gIdx, dummy.matrix);

    const gt = seededRand(i * 3.7);
    cTmp.setHSL(0.18 + gt * 0.11, 0.45, 0.34 + gt * 0.22);
    grassMesh.setColorAt(gIdx, cTmp);
    gIdx++;
  }
  grassMesh.count = gIdx;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  root.add(grassMesh);
  swayingFoliage.push(grassMesh);

  // Mossy Boulders across meadows & ridges
  const boulderGeo = new THREE.DodecahedronGeometry(1.15, 1);
  const boulderMesh = new THREE.InstancedMesh(boulderGeo, mats.mossyStone, 85);
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  for (let i = 0; i < 85; i++) {
    const a = seededRand(i * 13.7 + 3) * Math.PI * 2;
    const d = 35 + seededRand(i * 17.1 + 9) * 95;
    const bx = Math.cos(a) * d;
    const bz = Math.sin(a) * d;
    const by = groundHeightAt(bx, bz);
    dummy.position.set(bx, by + 0.2, bz);
    dummy.rotation.set(seededRand(i) * 2, seededRand(i + 4) * 3, seededRand(i + 8));
    dummy.scale.set(0.8 + seededRand(i + 1) * 1.6, 0.55 + seededRand(i + 2) * 0.9, 0.8 + seededRand(i + 3) * 1.4);
    dummy.updateMatrix();
    boulderMesh.setMatrixAt(i, dummy.matrix);
  }
  boulderMesh.instanceMatrix.needsUpdate = true;
  boulderMesh.computeBoundingSphere();
  root.add(boulderMesh);

  // =========================================================================
  // DENSE DESTRUCTIBLE BATTLEFIELD OBJECTS (Pillars, Ruin Walls, Trees, Crystals, Barricades!)
  // =========================================================================
  const buildRuinStump = (kind: DestructibleProp['materialKind']): THREE.Group => {
    const rg = new THREE.Group();
    if (kind === 'wood') {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 0.72, 8), mats.treeBark);
      stump.position.y = 0.36;
      stump.castShadow = true;
      rg.add(stump);
    } else {
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.42, 1.5),
        kind === 'crystal' ? mats.darkBasalt : mats.ashlarStone,
      );
      base.position.y = 0.21;
      base.receiveShadow = true;
      rg.add(base);
      for (let r = 0; r < 4; r++) {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.32 + (r % 2) * 0.14, 0),
          kind === 'crystal' ? mats.crownCrystal : mats.flutedMarble,
        );
        rock.position.set((r - 1.5) * 0.42, 0.28, (r % 2 === 0 ? 0.35 : -0.35));
        rock.rotation.set(r, r * 1.4, 0.4);
        rg.add(rock);
      }
    }
    rg.visible = false;
    return rg;
  };

  const propCount = isRoyale ? 42 : arenaSize === 'Small' ? 14 : arenaSize === 'Medium' ? 20 : 26;
  for (let i = 0; i < propCount; i++) {
    const ringTier = i % 3;
    const a = (i / propCount) * Math.PI * 2 + ringTier * 0.27;
    const dist = isRoyale
      ? i < 14
        ? 8.5 + (i % 3) * 6.5
        : 34 + (i % 5) * 19
      : ringTier === 0
        ? Math.min(11, playRadius * 0.32)
        : ringTier === 1
          ? Math.min(18, playRadius * 0.54)
          : Math.min(25, playRadius * 0.74);

    const px = Math.cos(a) * dist;
    const pz = Math.sin(a) * dist;
    const py = groundHeightAt(px, pz);

    const mod = i % 5;
    let kind: DestructibleProp['materialKind'] = 'stone';
    let radius = 1.15;
    let height = 5.4;
    let colorHex = 0x9c9282;
    let propGroup: THREE.Group;

    if (mod === 0) {
      // Destructible Arcane Crystal Monolith (detonates in secondary AoE when shattered!)
      kind = 'crystal';
      radius = 1.25;
      height = 4.6;
      colorHex = 0xf59e0b;
      propGroup = new THREE.Group();
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), mats.crownCrystal);
      shard.scale.set(0.85, 2.5, 0.85);
      shard.position.y = 2.4;
      shard.castShadow = true;
      propGroup.add(shard);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.35, 0.65, 8), mats.darkBasalt);
      base.position.y = 0.32;
      propGroup.add(base);
    } else if (mod === 1) {
      // Destructible Ruined Masonry Wall segment
      kind = 'brick';
      radius = 1.65;
      height = 3.2;
      colorHex = 0x7a7165;
      propGroup = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.6, 0.95), mats.ashlarStone);
      wall.position.y = 1.3;
      wall.castShadow = true;
      wall.receiveShadow = true;
      propGroup.add(wall);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.7, 1.05), mats.mossyStone);
      cap.position.set(-0.4, 2.9, 0);
      cap.castShadow = true;
      propGroup.add(cap);
      propGroup.rotation.y = a + Math.PI / 2;
    } else if (mod === 2) {
      // Destructible Battlefield Ancient Oak Tree (splinters & collapses!)
      kind = 'wood';
      radius = 1.1;
      height = 6.5;
      colorHex = 0x5c4329;
      propGroup = new THREE.Group();
      const tMesh = new THREE.Mesh(oakGeos.trunkGeo, mats.treeBark);
      const cMesh = new THREE.Mesh(oakGeos.canopyGeo, mats.oakCanopy);
      tMesh.castShadow = true;
      cMesh.castShadow = true;
      tMesh.scale.setScalar(0.82);
      cMesh.scale.setScalar(0.82);
      propGroup.add(tMesh, cMesh);
    } else if (mod === 3) {
      // Destructible Siege Timber Barricade & Supply Crates
      kind = 'wood';
      radius = 1.35;
      height = 2.2;
      colorHex = 0x6e4f30;
      propGroup = new THREE.Group();
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.35, 0.85), mats.timberWood);
      beam.position.y = 0.68;
      beam.castShadow = true;
      propGroup.add(beam);
      const crate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.0), mats.timberWood);
      crate.position.set(0.6, 1.75, 0.05);
      crate.rotation.y = 0.35;
      crate.castShadow = true;
      propGroup.add(crate);
      propGroup.rotation.y = a + Math.PI / 2;
    } else {
      // Destructible Corinthian Marble Pillar
      kind = i % 2 === 0 ? 'stone' : 'ruinStone';
      radius = 1.1;
      height = 5.8;
      colorHex = 0xa89f90;
      propGroup = createCorinthianPillar(mats, 5.8, i % 4 === 3);
    }

    propGroup.position.set(px, py, pz);
    root.add(propGroup);

    const ruinMesh = buildRuinStump(kind);
    ruinMesh.position.set(px, py, pz);
    root.add(ruinMesh);

    destructibles.push({
      id: `dest_obj_${i}`,
      mesh: propGroup,
      ruinMesh,
      x: px,
      y: py,
      z: pz,
      radius,
      height,
      hp: MATERIAL_HP[kind],
      maxHp: MATERIAL_HP[kind],
      materialKind: kind,
      destroyed: false,
      colorHex,
      tiltX: 0,
      tiltZ: 0,
      shakeTimer: 0,
    });
  }

  // Skyfall Collapsing Ring Wall (Battle Royale only)
  let skyfallRingMesh: THREE.Mesh | null = null;
  if (isRoyale) {
    const ringGeo = new THREE.CylinderGeometry(122, 122, 60, 64, 1, true);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    skyfallRingMesh = new THREE.Mesh(ringGeo, ringMat);
    skyfallRingMesh.position.y = 28;
    root.add(skyfallRingMesh);
  }

  // Keep biome names referenced for linting/metadata consistency
  void ROYALE_BIOMES.length;

  return {
    root,
    colliders,
    destructibles,
    aethercrownGroup,
    clockGears,
    brazierFlames,
    skyfallRingMesh,
    swayingFoliage,
    playRadius,
    groundHeightAt,
    surfaceTypeAt,
  };
}
