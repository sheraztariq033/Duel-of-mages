import * as THREE from 'three';
import { SCHOOL_COLORS } from '../data/spells';
import { SpellDelivery, SpellSchool, SpellTier } from '../types/game';
import { MaterialLibrary } from './textures';

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  spin: number;
  scale0: number;
}

interface ShockwaveItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface BeamItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface TelegraphItem {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface DebrisItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

interface DramaticConstruct {
  mesh: THREE.Object3D;
  vel: THREE.Vector3;
  rotSpeed: number;
  life: number;
  maxLife: number;
  scaleStart: number;
  scaleEnd: number;
}

export class VfxManager {
  private root = new THREE.Group();
  private particles: ParticleItem[] = [];
  private shockwaves: ShockwaveItem[] = [];
  private beams: BeamItem[] = [];
  private telegraphs: TelegraphItem[] = [];
  private debris: DebrisItem[] = [];
  private constructs: DramaticConstruct[] = [];
  private decals: THREE.Mesh[] = [];
  private emberPoints: THREE.Points;
  private flashLight: THREE.PointLight;
  private flashIntensity = 0;

  private sharedSphereGeo = new THREE.SphereGeometry(0.18, 6, 6);
  private sharedDebrisGeo = new THREE.DodecahedronGeometry(0.38, 0);
  private sharedRingGeo = new THREE.RingGeometry(0.72, 1.0, 32);
  private sharedSpikeGeo = new THREE.ConeGeometry(0.45, 3.8, 6);
  private mats: MaterialLibrary;

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
    scene.add(this.root);

    this.flashLight = new THREE.PointLight(0xffaa44, 0, 52, 1.6);
    this.flashLight.position.set(0, 4, 0);
    this.root.add(this.flashLight);

    // Ambient golden-dusk sunlit pollen & drifting embers
    const count = 360;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 62;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.5 + Math.random() * 24;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xffc36e,
      size: 0.24,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.emberPoints = new THREE.Points(geo, pMat);
    this.root.add(this.emberPoints);
  }

  get activeDebrisCount(): number {
    return this.debris.length;
  }

  /**
   * Dramatic cinematic spell-specific signature VFX so every school & high-tier spell
   * looks like a distinct fantasy movie set-piece!
   */
  spawnSpellSignatureVfx(
    casterPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    school: SpellSchool,
    delivery: SpellDelivery,
    tier: SpellTier,
  ): void {
    const col = SCHOOL_COLORS[school]?.num ?? 0xf97316;
    const isMassive = tier === 'UltraMax' || tier === 'God';
    const powerScale = tier === 'UltraMax' ? 2.1 : tier === 'God' ? 1.55 : tier === 'Devastating' ? 1.2 : 0.85;

    // 1. Storm: Forked Sky-to-Ground Jagged Lightning Bolt!
    if (school === 'Storm') {
      const bolts = isMassive ? 4 : 2;
      for (let b = 0; b < bolts; b++) {
        const ox = targetPos.x + (b === 0 ? 0 : (Math.random() - 0.5) * 6);
        const oz = targetPos.z + (b === 0 ? 0 : (Math.random() - 0.5) * 6);
        let prev = new THREE.Vector3(ox + (Math.random() - 0.5) * 4, 34, oz + (Math.random() - 0.5) * 4);
        const segs = 7;
        for (let s = 1; s <= segs; s++) {
          const frac = s / segs;
          const next = new THREE.Vector3(
            THREE.MathUtils.lerp(prev.x, ox, 0.5) + (s < segs ? (Math.random() - 0.5) * 2.8 : 0),
            34 * (1 - frac) + targetPos.y * frac,
            THREE.MathUtils.lerp(prev.z, oz, 0.5) + (s < segs ? (Math.random() - 0.5) * 2.8 : 0),
          );
          this.spawnBeam(prev, next, 'Storm', isMassive ? 0.34 : 0.2);
          prev = next;
        }
      }
      return;
    }

    // 2. Ember: Descending Meteor Fireball & Towering Flame Pillar!
    if (school === 'Ember' && (isMassive || delivery === 'Area' || delivery === 'Field')) {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1 * powerScale, 2.2 * powerScale, 16 * powerScale, 12, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff6b1a,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      pillar.position.set(targetPos.x, targetPos.y + 7.5 * powerScale, targetPos.z);
      this.root.add(pillar);
      this.constructs.push({
        mesh: pillar,
        vel: new THREE.Vector3(0, 1.5, 0),
        rotSpeed: 4.5,
        life: 0,
        maxLife: 0.95,
        scaleStart: 0.5,
        scaleEnd: 1.5,
      });
      return;
    }

    // 3. Tide & Crystal & Root: Erupting Monolith Ice/Crystal/Thorn Spires from the ground!
    if (school === 'Tide' || school === 'Crystal' || school === 'Root') {
      const spireCount = isMassive ? 9 : 5;
      for (let i = 0; i < spireCount; i++) {
        const ang = (i / spireCount) * Math.PI * 2 + Math.random() * 0.4;
        const dist = i === 0 ? 0.3 : 1.4 + Math.random() * 2.6 * powerScale;
        const spire = new THREE.Mesh(
          this.sharedSpikeGeo,
          new THREE.MeshStandardMaterial({
            color: col,
            emissive: col,
            emissiveIntensity: school === 'Root' ? 0.4 : 1.1,
            roughness: school === 'Root' ? 0.82 : 0.14,
            metalness: school === 'Crystal' ? 0.4 : 0.1,
            transparent: true,
            opacity: 0.9,
          }),
        );
        spire.position.set(targetPos.x + Math.cos(ang) * dist, targetPos.y - 1.2, targetPos.z + Math.sin(ang) * dist);
        spire.rotation.set((Math.random() - 0.5) * 0.4, ang, (Math.random() - 0.5) * 0.4);
        spire.scale.setScalar((0.7 + Math.random() * 0.8) * powerScale);
        this.root.add(spire);
        this.constructs.push({
          mesh: spire,
          vel: new THREE.Vector3(0, 4.2, 0),
          rotSpeed: 0.2,
          life: 0,
          maxLife: 1.15,
          scaleStart: 0.35,
          scaleEnd: 1.15,
        });
      }
      return;
    }

    // 4. Gravity & Umbra: Imploding Dark Singularity Core + Tilted Accretion Rings!
    if (school === 'Gravity' || school === 'Umbra') {
      const orbGroup = new THREE.Group();
      orbGroup.position.set(targetPos.x, targetPos.y + 2.4, targetPos.z);
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(1.05 * powerScale, 14, 14),
        new THREE.MeshBasicMaterial({ color: 0x090514 }),
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.9 * powerScale, 0.14, 8, 28),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI * 0.38;
      orbGroup.add(core);
      orbGroup.add(ring);
      this.root.add(orbGroup);
      this.constructs.push({
        mesh: orbGroup,
        vel: new THREE.Vector3(0, 0.3, 0),
        rotSpeed: 6.5,
        life: 0,
        maxLife: 1.1,
        scaleStart: 1.6,
        scaleEnd: 0.2,
      });
      return;
    }

    // 5. Chrono, Sonic, Iron, Spirit, Aether: Majestic Floating Arcane Halo / Starfall Beam!
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(2.4 * powerScale, 0.14, 8, 36),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.set(targetPos.x, targetPos.y + 1.2, targetPos.z);
    this.root.add(halo);
    this.constructs.push({
      mesh: halo,
      vel: new THREE.Vector3(0, 3.8, 0),
      rotSpeed: 5.0,
      life: 0,
      maxLife: 0.95,
      scaleStart: 0.4,
      scaleEnd: 2.3,
    });

    if (isMassive) {
      this.spawnBeam(
        new THREE.Vector3(targetPos.x, targetPos.y + 36, targetPos.z),
        new THREE.Vector3(targetPos.x, targetPos.y, targetPos.z),
        school,
        0.95,
      );
    } else if (casterPos.distanceTo(targetPos) > 2) {
      this.spawnBeam(casterPos.clone().add(new THREE.Vector3(0, 1.3, 0)), targetPos, school, 0.18);
    }
  }

  /**
   * Falling sky-to-ground meteor / anvil / ice comet / iron spear strike for Skyfall & Barrage spells!
   */
  spawnSkyfallDrop(targetPos: THREE.Vector3, school: SpellSchool, scale = 1.0): void {
    const col = SCHOOL_COLORS[school]?.num ?? 0xf97316;
    const startPos = new THREE.Vector3(
      targetPos.x + (Math.random() - 0.5) * 6,
      targetPos.y + 22 + Math.random() * 8,
      targetPos.z + (Math.random() - 0.5) * 6,
    );
    const fallTime = 0.34;
    const vel = targetPos.clone().sub(startPos).divideScalar(fallTime);

    const dropGeo =
      school === 'Iron' || school === 'Tide' || school === 'Crystal'
        ? new THREE.ConeGeometry(0.42 * scale, 2.8 * scale, 6)
        : new THREE.DodecahedronGeometry(0.85 * scale, 0);
    if (school === 'Iron' || school === 'Tide' || school === 'Crystal') {
      dropGeo.rotateX(Math.PI); // point downward
    }
    const dropMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.5,
      roughness: 0.35,
      metalness: school === 'Iron' ? 0.7 : 0.15,
    });
    const mesh = new THREE.Mesh(dropGeo, dropMat);
    mesh.position.copy(startPos);
    mesh.castShadow = true;
    this.root.add(mesh);

    this.constructs.push({
      mesh,
      vel,
      rotSpeed: school === 'Iron' ? 1.2 : 6.0,
      life: 0,
      maxLife: fallTime,
      scaleStart: 0.9,
      scaleEnd: 1.15,
    });
    this.spawnBeam(startPos, targetPos, school, 0.16 * scale);
  }

  /**
   * Jagged multi-segment chain lightning / arcane arc connecting chained targets!
   */
  spawnChainArc(from: THREE.Vector3, to: THREE.Vector3, school: SpellSchool): void {
    const segs = 4;
    let prev = from.clone();
    for (let s = 1; s <= segs; s++) {
      const frac = s / segs;
      const next = new THREE.Vector3().lerpVectors(from, to, frac);
      if (s < segs) {
        next.x += (Math.random() - 0.5) * 1.4;
        next.y += (Math.random() - 0.5) * 1.1;
        next.z += (Math.random() - 0.5) * 1.4;
      }
      this.spawnBeam(prev, next, school, 0.18);
      prev = next;
    }
  }

  /**
   * Sinister rising dark rune bands encircling a cursed victim!
   */
  spawnCurseSigil(targetPos: THREE.Vector3, school: SpellSchool): void {
    const col = SCHOOL_COLORS[school]?.num ?? 0x9333ea;
    const group = new THREE.Group();
    group.position.set(targetPos.x, targetPos.y + 0.9, targetPos.z);

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95 + i * 0.25, 0.06, 6, 24),
        new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI / 2 + (i === 0 ? 0.22 : -0.22);
      ring.position.y = (i - 0.5) * 0.65;
      group.add(ring);
    }

    this.root.add(group);
    this.constructs.push({
      mesh: group,
      vel: new THREE.Vector3(0, 1.35, 0),
      rotSpeed: 5.2,
      life: 0,
      maxLife: 1.05,
      scaleStart: 1.25,
      scaleEnd: 0.72,
    });
  }

  spawnExplosion(pos: THREE.Vector3, school: SpellSchool, radius: number, isHeavy = false): void {
    const col = SCHOOL_COLORS[school]?.num ?? 0xf97316;

    // Restrained local illumination so spells look fiery & crisp without blowing out the screen white!
    this.flashLight.color.setHex(col);
    this.flashLight.position.copy(pos).add(new THREE.Vector3(0, 2.0, 0));
    this.flashIntensity = isHeavy ? 11 : 4.5;

    // Double shockwave rings on heavy blasts
    const ringCount = isHeavy ? 2 : 1;
    for (let r = 0; r < ringCount; r++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: r === 1 ? 0xffe8c2 : col,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(this.sharedRingGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, pos.y + 0.14 + r * 0.2, pos.z);
      this.root.add(ring);
      this.shockwaves.push({
        mesh: ring,
        life: 0,
        maxLife: isHeavy ? 0.78 - r * 0.16 : 0.42,
        maxScale: Math.max(2.6, radius * (1.2 + r * 0.35)),
      });
    }

    // Fiery / elemental burst particles
    const count = isHeavy ? 36 : 16;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? 0xffefd6 : col,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(this.sharedSphereGeo, mat);
      m.position.copy(pos);
      const scale0 = (isHeavy ? 1.75 : 0.95) * (0.55 + Math.random());
      m.scale.setScalar(scale0);
      this.root.add(m);

      const theta = Math.random() * Math.PI * 2;
      const spd = (3.8 + Math.random() * (isHeavy ? 16 : 9)) * Math.max(0.75, radius * 0.22);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(theta) * spd, 3.2 + Math.random() * (isHeavy ? 13 : 6.5), Math.sin(theta) * spd),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.6,
        gravity: school === 'Ember' || school === 'Spirit' ? -2.2 : 9.81,
        spin: (Math.random() - 0.5) * 8,
        scale0,
      });
    }

    // Persistent scorch / frost blast crater seated cleanly on actual ground elevation!
    if (radius >= 1.8) {
      this.spawnDecal(pos.x, pos.y, pos.z, Math.min(15, radius * 1.45), school === 'Tide' ? 'frost' : 'scorch');
      if (isHeavy || radius >= 3.2) {
        this.spawnBlastCraterRim(pos, Math.min(7.5, radius * 0.72), school);
      }
      this.applyBlastImpulseToDebris(pos, radius * 1.6, isHeavy ? 18 : 10);
    }
  }

  private spawnBlastCraterRim(pos: THREE.Vector3, radius: number, school: SpellSchool): void {
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.72, Math.min(0.45, radius * 0.11), 6, 18),
      new THREE.MeshStandardMaterial({
        color: school === 'Tide' ? 0x6ba7c9 : 0x26201c,
        roughness: 0.92,
        metalness: 0.06,
      }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1, 1, 0.38);
    rim.position.set(pos.x, pos.y + 0.08, pos.z);
    rim.receiveShadow = true;
    this.root.add(rim);
    this.decals.push(rim);
    if (this.decals.length > 64) {
      const oldest = this.decals.shift()!;
      this.root.remove(oldest);
      oldest.geometry.dispose();
      (oldest.material as THREE.Material).dispose();
    }
  }

  applyBlastImpulseToDebris(center: THREE.Vector3, radius: number, force: number): void {
    for (const d of this.debris) {
      const dx = d.mesh.position.x - center.x;
      const dz = d.mesh.position.z - center.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius && dist > 0.05) {
        const falloff = 1 - dist / radius;
        d.vel.x += (dx / dist) * force * falloff;
        d.vel.z += (dz / dist) * force * falloff;
        d.vel.y += (4.5 + force * 0.45) * falloff;
        d.rotVel.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11);
      }
    }
  }

  spawnDecal(x: number, y: number, z: number, diameter: number, kind: 'scorch' | 'frost'): void {
    const tex = kind === 'frost' ? this.mats.frostDecalTex : this.mats.scorchDecalTex;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(diameter, diameter), mat);
    decal.rotation.x = -Math.PI / 2;
    decal.rotation.z = Math.random() * Math.PI * 2;
    decal.position.set(x, y + 0.08, z);
    this.root.add(decal);
    this.decals.push(decal);
    if (this.decals.length > 64) {
      const oldest = this.decals.shift()!;
      this.root.remove(oldest);
      oldest.geometry.dispose();
      (oldest.material as THREE.Material).dispose();
    }
  }

  spawnBeam(start: THREE.Vector3, end: THREE.Vector3, school: SpellSchool, thickness = 0.24): void {
    const col = SCHOOL_COLORS[school]?.num ?? 0xf97316;
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;

    const geo = new THREE.CylinderGeometry(thickness, thickness * 1.25, dist, 8, 1, true);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.root.add(mesh);
    this.beams.push({ mesh, life: 0, maxLife: 0.36 });
  }

  spawnTelegraph(pos: THREE.Vector3, radius: number, school: SpellSchool, duration: number): void {
    const col = SCHOOL_COLORS[school]?.num ?? 0xf97316;
    const mat = new THREE.MeshBasicMaterial({
      map: this.mats.telegraphTex,
      color: col,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, pos.y + 0.09, pos.z);
    this.root.add(mesh);
    this.telegraphs.push({ mesh, life: 0, maxLife: Math.max(0.35, duration) });
  }

  spawnFractureDebris(origin: THREE.Vector3, colorHex: number, impulseDir: THREE.Vector3, count = 24): void {
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.85,
      metalness: 0.1,
    });
    for (let i = 0; i < count; i++) {
      const chunk = new THREE.Mesh(this.sharedDebrisGeo, mat);
      chunk.scale.set(0.8 + Math.random() * 1.8, 0.65 + Math.random() * 1.4, 0.8 + Math.random() * 1.7);
      chunk.position.set(
        origin.x + (Math.random() - 0.5) * 2.1,
        origin.y + 0.5 + Math.random() * 3.8,
        origin.z + (Math.random() - 0.5) * 2.1,
      );
      chunk.castShadow = true;
      this.root.add(chunk);

      const dirNorm = impulseDir.lengthSq() > 0.01 ? impulseDir.clone().normalize() : new THREE.Vector3(0, 1, 0);
      const vel = dirNorm
        .multiplyScalar(7.5 + Math.random() * 14)
        .add(new THREE.Vector3((Math.random() - 0.5) * 11, 5.5 + Math.random() * 12.5, (Math.random() - 0.5) * 11));

      this.debris.push({
        mesh: chunk,
        vel,
        rotVel: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
        life: 11.5,
      });
    }
  }

  update(dt: number, elapsed: number, gravityMs2: number, groundHeightAt: (x: number, z: number) => number): void {
    if (this.flashIntensity > 0.05) {
      this.flashIntensity = THREE.MathUtils.damp(this.flashIntensity, 0, 11, dt);
      this.flashLight.intensity = this.flashIntensity;
    } else {
      this.flashLight.intensity = 0;
    }

    const posAttr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      let y = posAttr.getY(i) + dt * (0.9 + (i % 5) * 0.25);
      if (y > 26) y = 0.4;
      const x = posAttr.getX(i) + Math.sin(elapsed * 0.8 + i) * dt * 0.35;
      posAttr.setXYZ(i, x, y, posAttr.getZ(i));
    }
    posAttr.needsUpdate = true;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.root.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(p.scale0 * t);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = t * 0.9;
    }

    for (let i = this.constructs.length - 1; i >= 0; i--) {
      const c = this.constructs[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.disposeConstruct(c.mesh);
        this.constructs.splice(i, 1);
        continue;
      }
      const p = c.life / c.maxLife;
      c.mesh.position.addScaledVector(c.vel, dt * Math.max(0.25, 1 - p * 0.5));
      c.mesh.rotation.y += c.rotSpeed * dt;
      const sc = THREE.MathUtils.lerp(c.scaleStart, c.scaleEnd, Math.min(1, p * 1.4));
      c.mesh.scale.setScalar(sc);
      if (c.mesh instanceof THREE.Mesh && 'opacity' in c.mesh.material) {
        (c.mesh.material as THREE.Material & { opacity: number }).opacity = (1 - p) * 0.88;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.root.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = s.life / s.maxLife;
      const ease = 1 - Math.pow(1 - p, 3);
      s.mesh.scale.setScalar(0.3 + ease * s.maxScale);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.88;
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.root.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
        continue;
      }
      const t = 1 - b.life / b.maxLife;
      b.mesh.scale.set(t, t, 1);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = t * 0.92;
    }

    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const g = this.telegraphs[i];
      g.life += dt;
      if (g.life >= g.maxLife) {
        this.root.remove(g.mesh);
        g.mesh.geometry.dispose();
        (g.mesh.material as THREE.Material).dispose();
        this.telegraphs.splice(i, 1);
        continue;
      }
      const p = g.life / g.maxLife;
      g.mesh.rotation.z += dt * (1.4 + p * 3.4);
      (g.mesh.material as THREE.MeshBasicMaterial).opacity = 0.38 + Math.sin(p * Math.PI) * 0.6;
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.root.remove(d.mesh);
        this.debris.splice(i, 1);
        continue;
      }
      d.vel.y -= gravityMs2 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      d.mesh.rotation.z += d.rotVel.z * dt;

      const gy = groundHeightAt(d.mesh.position.x, d.mesh.position.z) + 0.25;
      if (d.mesh.position.y < gy) {
        d.mesh.position.y = gy;
        d.vel.y = -d.vel.y * 0.42;
        d.vel.x *= 0.75;
        d.vel.z *= 0.75;
        d.rotVel.multiplyScalar(0.72);
      }
      if (d.life < 1.2) {
        d.mesh.scale.multiplyScalar(0.95);
      }
    }
  }

  private disposeConstruct(obj: THREE.Object3D): void {
    this.root.remove(obj);
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (
          child.geometry &&
          child.geometry !== this.sharedSpikeGeo &&
          child.geometry !== this.sharedSphereGeo &&
          child.geometry !== this.sharedRingGeo &&
          child.geometry !== this.sharedDebrisGeo
        ) {
          child.geometry.dispose();
        }
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else if (child.material) {
          (child.material as THREE.Material).dispose();
        }
      }
    });
  }

  clear(): void {
    this.particles.forEach((p) => {
      this.root.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    });
    this.particles = [];
    this.constructs.forEach((c) => this.disposeConstruct(c.mesh));
    this.constructs = [];
    this.shockwaves.forEach((s) => {
      this.root.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    });
    this.shockwaves = [];
    this.beams.forEach((b) => {
      this.root.remove(b.mesh);
      b.mesh.geometry.dispose();
      (b.mesh.material as THREE.Material).dispose();
    });
    this.beams = [];
    this.telegraphs.forEach((g) => {
      this.root.remove(g.mesh);
      g.mesh.geometry.dispose();
      (g.mesh.material as THREE.Material).dispose();
    });
    this.telegraphs = [];
    this.debris.forEach((d) => this.root.remove(d.mesh));
    this.debris = [];
    this.decals.forEach((d) => {
      this.root.remove(d);
      d.geometry.dispose();
      (d.material as THREE.Material).dispose();
    });
    this.decals = [];
  }

  dispose(): void {
    this.clear();
    this.sharedSphereGeo.dispose();
    this.sharedDebrisGeo.dispose();
    this.sharedRingGeo.dispose();
    this.sharedSpikeGeo.dispose();
    this.emberPoints.geometry.dispose();
    (this.emberPoints.material as THREE.Material).dispose();
  }
}
