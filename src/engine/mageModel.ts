import * as THREE from 'three';
import { SCHOOL_COLORS } from '../data/spells';
import { MageAppearance, SpellDelivery, SpellSchool, SpellTier } from '../types/game';
import { MaterialLibrary } from './textures';

export interface MageRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  robeSkirt: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  staffPivot: THREE.Group;
  staffCrystal: THREE.Mesh;
  auraCoreMesh: THREE.Mesh;
  auraShell: THREE.Mesh;
  auraRing: THREE.Mesh;
  wardDome: THREE.Mesh;
  setSchoolColor: (school: SpellSchool) => void;
  triggerHitFlash: (intensity?: number) => void;
  triggerReleaseAnim: (delivery: SpellDelivery, tier: SpellTier) => void;
  updateVisuals: (params: {
    dt: number;
    time: number;
    speed: number;
    aura: number;
    mpRatio: number;
    isChanting: boolean;
    chantProgress: number;
    chantTier?: SpellTier | null;
    chantDelivery?: SpellDelivery | null;
    isBlocking: boolean;
    isKnockedDown: boolean;
    isDead: boolean;
    eclipseHidden: boolean;
  }) => void;
}

export function createMageRig(
  robeColorHex: string,
  school: SpellSchool,
  mats: MaterialLibrary,
  isPlayer: boolean,
  appearance?: MageAppearance,
): MageRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const isFemale = (appearance?.gender ?? (isPlayer ? 'female' : 'male')) === 'female';
  const skinHex = appearance?.skinHex ?? '#8d5a3b';
  const hairHex = appearance?.hairHex ?? '#171412';
  const hairStyle = appearance?.hairStyle ?? (isFemale ? 'flowing' : 'hood');
  const trimHex = appearance?.accentTrimHex ?? (isPlayer ? '#eab308' : '#b8965d');
  const schoolCol = SCHOOL_COLORS[school] || SCHOOL_COLORS.Ember;

  // Ground contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.85),
    new THREE.MeshBasicMaterial({
      map: mats.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.04;
  root.add(shadowPlane);

  const robeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(robeColorHex),
    roughness: 0.78,
    metalness: 0.1,
  });

  const cloakTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(trimHex),
    roughness: 0.34,
    metalness: 0.74,
  });

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skinHex),
    roughness: 0.62,
    metalness: 0.04,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hairHex),
    roughness: 0.55,
    metalness: 0.14,
  });

  const runeEmissiveMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(schoolCol.hex),
    emissive: new THREE.Color(schoolCol.hex),
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.15,
  });

  // 1. Sculpted Lower Robe Skirt + Flowing Rear Cape (distinct feminine flare vs broad male cloak)
  const skirtTop = isFemale ? 0.19 : 0.25;
  const skirtBot = isFemale ? 0.52 : 0.44;
  const robeSkirt = new THREE.Mesh(new THREE.CylinderGeometry(skirtTop, skirtBot, 0.94, 14), robeMat);
  robeSkirt.position.y = 0.47;
  robeSkirt.castShadow = true;
  robeSkirt.receiveShadow = true;
  bodyPivot.add(robeSkirt);

  // Ornamental gold hem ring around skirt bottom
  const hemRing = new THREE.Mesh(new THREE.TorusGeometry(skirtBot - 0.02, 0.022, 6, 18), cloakTrimMat);
  hemRing.rotation.x = Math.PI / 2;
  hemRing.position.y = 0.08;
  robeSkirt.add(hemRing);

  // Draped Rear Sorcerer Cape
  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(isFemale ? 0.52 : 0.62, 1.12, 0.045),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(robeColorHex).multiplyScalar(0.82),
      roughness: 0.82,
      metalness: 0.08,
    }),
  );
  cape.position.set(0, 0.88, -0.22);
  cape.rotation.x = 0.14;
  cape.castShadow = true;
  bodyPivot.add(cape);

  // 2. Sculpted Torso / Fitted Female Bodice vs Broad Male Tunic
  if (isFemale) {
    // Lower waist corset
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.24, 12), cloakTrimMat);
    waist.position.y = 0.98;
    waist.castShadow = true;
    bodyPivot.add(waist);

    // Sculpted upper bodice
    const upperTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.34, 12), robeMat);
    upperTorso.position.y = 1.24;
    upperTorso.castShadow = true;
    bodyPivot.add(upperTorso);

    // Sculpted chest contour for clear feminine silhouette
    const chestContour = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), robeMat);
    chestContour.scale.set(1.16, 0.72, 0.85);
    chestContour.position.set(0, 1.24, 0.085);
    bodyPivot.add(chestContour);

    // Sculpted neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.082, 0.14, 10), skinMat);
    neck.position.y = 1.44;
    bodyPivot.add(neck);
  } else {
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.23, 0.58, 12), robeMat);
    torso.position.y = 1.17;
    torso.castShadow = true;
    bodyPivot.add(torso);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.105, 0.14, 10), skinMat);
    neck.position.y = 1.47;
    bodyPivot.add(neck);
  }

  // Ornate belt sash
  const sash = new THREE.Mesh(new THREE.TorusGeometry(isFemale ? 0.21 : 0.25, 0.036, 8, 18), cloakTrimMat);
  sash.rotation.x = Math.PI / 2;
  sash.position.y = 0.93;
  bodyPivot.add(sash);

  // 3. Chest Aura Core (Witherborn living ember)
  const auraCoreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), runeEmissiveMat);
  auraCoreMesh.position.set(0, 1.24, isFemale ? 0.24 : 0.26);
  bodyPivot.add(auraCoreMesh);

  // 4. Layered Shoulder Pauldrons
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(isFemale ? 0.115 : 0.155, 10, 8),
      cloakTrimMat,
    );
    pauldron.scale.set(1.18, 0.68, 1.0);
    pauldron.position.set(side * (isFemale ? 0.27 : 0.34), 1.38, 0);
    pauldron.castShadow = true;
    bodyPivot.add(pauldron);
  }

  // 5. Sculpted Head, Authentic Diverse Skin Tone, Eyes, Circlet & Cultural Hairstyles
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.59, 0.01);
  bodyPivot.add(headGroup);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(isFemale ? 0.142 : 0.152, 14, 12), skinMat);
  headMesh.scale.set(0.95, 1.06, 0.98);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Glowing arcane eyes
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), runeEmissiveMat);
    eye.position.set(side * 0.052, 0.015, 0.128);
    headGroup.add(eye);
  }

  // Female gilded sorceress tiara / circlet or male rune brow-band
  if (isFemale) {
    const circlet = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 6, 18), cloakTrimMat);
    circlet.rotation.x = Math.PI / 2 - 0.18;
    circlet.position.set(0, 0.068, 0.01);
    headGroup.add(circlet);

    const crownGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), runeEmissiveMat);
    crownGem.position.set(0, 0.088, 0.138);
    headGroup.add(crownGem);
  }

  // Distinct Cultural Hairstyles & Headwear
  if (hairStyle === 'flowing') {
    const crownHair = new THREE.Mesh(new THREE.SphereGeometry(0.152, 12, 10), hairMat);
    crownHair.position.set(0, 0.03, -0.025);
    headGroup.add(crownHair);

    // Long flowing back cascade
    const cascade = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, isFemale ? 0.56 : 0.32, 10), hairMat);
    cascade.position.set(0, isFemale ? -0.22 : -0.1, -0.11);
    cascade.rotation.x = 0.22;
    cascade.castShadow = true;
    headGroup.add(cascade);
  } else if (hairStyle === 'braids') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), hairMat);
    cap.position.set(0, 0.025, -0.018);
    headGroup.add(cap);

    // Sculpted braided crown + twin hanging braids with gold cuffs
    const braidHalo = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.03, 7, 16), hairMat);
    braidHalo.rotation.x = Math.PI / 2;
    braidHalo.position.set(0, 0.075, -0.01);
    headGroup.add(braidHalo);

    for (const side of [-1, 1]) {
      const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.02, 0.44, 7), hairMat);
      braid.position.set(side * 0.13, -0.18, -0.04);
      braid.rotation.z = side * 0.12;
      headGroup.add(braid);

      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.009, 6, 10), cloakTrimMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(side * 0.14, -0.32, -0.04);
      headGroup.add(cuff);
    }
  } else if (hairStyle === 'locs') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.152, 12, 10), hairMat);
    cap.position.set(0, 0.03, -0.02);
    headGroup.add(cap);
    for (let k = 0; k < 7; k++) {
      const ang = -1.1 + (k / 6) * 2.2;
      const loc = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.42, 6), hairMat);
      loc.position.set(Math.sin(ang) * 0.14, -0.15, -Math.cos(ang) * 0.12 - 0.03);
      loc.rotation.x = 0.22;
      headGroup.add(loc);
    }
  } else if (hairStyle === 'bun') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 10), hairMat);
    cap.position.set(0, 0.025, -0.02);
    headGroup.add(cap);

    const topBun = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 10), hairMat);
    topBun.position.set(0, 0.175, -0.05);
    headGroup.add(topBun);

    // Ornate golden hairpin
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.28, 6), cloakTrimMat);
    pin.rotation.z = Math.PI / 2 - 0.25;
    pin.position.set(0, 0.175, -0.05);
    headGroup.add(pin);
  } else if (hairStyle === 'turban') {
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.178, 12, 10), robeMat);
    wrap.scale.set(1.06, 0.88, 1.06);
    wrap.position.set(0, 0.08, -0.01);
    headGroup.add(wrap);

    const wrapBand = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.026, 7, 16), cloakTrimMat);
    wrapBand.rotation.x = Math.PI / 2 - 0.2;
    wrapBand.position.set(0, 0.06, 0.01);
    headGroup.add(wrapBand);

    const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), runeEmissiveMat);
    jewel.position.set(0, 0.09, 0.17);
    headGroup.add(jewel);
  } else {
    // Classic arched Sorcerer Hood
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.44, 10), robeMat);
    hood.position.set(0, 0.08, -0.03);
    hood.rotation.x = -0.18;
    hood.castShadow = true;
    headGroup.add(hood);
  }

  // 6. Articulated Arms with Hands & Glowing Forearm Rune-Scars
  const makeArm = (side: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * (isFemale ? 0.29 : 0.36), 1.35, 0);

    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(isFemale ? 0.068 : 0.088, isFemale ? 0.098 : 0.115, 0.44, 8),
      robeMat,
    );
    sleeve.position.y = -0.21;
    sleeve.castShadow = true;
    armGroup.add(sleeve);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skinMat);
    hand.position.y = -0.45;
    armGroup.add(hand);

    const runeBand = new THREE.Mesh(new THREE.TorusGeometry(0.074, 0.014, 6, 12), runeEmissiveMat);
    runeBand.rotation.x = Math.PI / 2;
    runeBand.position.y = -0.36;
    armGroup.add(runeBand);

    return armGroup;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyPivot.add(leftArm);
  bodyPivot.add(rightArm);

  // 7. Ornate Crystalline Focus Staff attached to right hand
  const staffPivot = new THREE.Group();
  staffPivot.position.set(0.02, -0.44, 0.12);

  const staffShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 1.78, 8), mats.forgedIron);
  staffShaft.position.y = 0.25;
  staffPivot.add(staffShaft);

  const staffCollar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 6, 12), cloakTrimMat);
  staffCollar.position.y = 1.08;
  staffPivot.add(staffCollar);

  const staffCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.125, 0), runeEmissiveMat);
  staffCrystal.position.y = 1.28;
  staffPivot.add(staffCrystal);

  rightArm.add(staffPivot);

  // 8. Visible Aura Field (Corona shell + orbiting rune ring + levitation spell circle)
  const auraShellMat = new THREE.MeshBasicMaterial({
    color: schoolCol.num,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const auraShell = new THREE.Mesh(new THREE.SphereGeometry(0.98, 16, 14), auraShellMat);
  auraShell.scale.set(0.75, 1.15, 0.75);
  auraShell.position.y = 0.98;
  bodyPivot.add(auraShell);

  const auraRingMat = new THREE.MeshBasicMaterial({
    color: schoolCol.num,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const auraRing = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.92, 32), auraRingMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.07;
  root.add(auraRing);

  // 9. Translucent Ward Barrier Dome
  const wardDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.22, 18, 14),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  wardDome.position.y = 0.96;
  wardDome.visible = false;
  bodyPivot.add(wardDome);

  const setSchoolColor = (newSchool: SpellSchool) => {
    const col = SCHOOL_COLORS[newSchool] || SCHOOL_COLORS.Ember;
    runeEmissiveMat.color.set(col.hex);
    runeEmissiveMat.emissive.set(col.hex);
    auraShellMat.color.setHex(col.num);
    auraRingMat.color.setHex(col.num);
  };

  let tumbleAngle = 0;
  let hitFlashTimer = 0;
  let releaseAnimTimer = 0;
  let releaseAnimKind: 'slam' | 'beam' | 'whirl' | 'skycall' = 'whirl';
  let levitateHeight = 0;

  const triggerHitFlash = (intensity = 1.0) => {
    hitFlashTimer = Math.min(0.45, 0.25 + intensity * 0.15);
  };

  const triggerReleaseAnim = (delivery: SpellDelivery, tier: SpellTier) => {
    releaseAnimTimer = tier === 'UltraMax' ? 0.85 : tier === 'God' ? 0.65 : 0.4;
    if (tier === 'UltraMax' || tier === 'God') {
      releaseAnimKind = 'skycall';
    } else if (delivery === 'Area' || delivery === 'Field' || delivery === 'Wall') {
      releaseAnimKind = 'slam';
    } else if (delivery === 'Beam') {
      releaseAnimKind = 'beam';
    } else {
      releaseAnimKind = 'whirl';
    }
  };

  const updateVisuals: MageRig['updateVisuals'] = ({
    dt,
    time,
    speed,
    aura,
    mpRatio,
    isChanting,
    chantProgress,
    chantTier,
    chantDelivery,
    isBlocking,
    isKnockedDown,
    isDead,
    eclipseHidden,
  }) => {
    // Damage hit-flash & stagger recoil
    if (hitFlashTimer > 0) {
      hitFlashTimer = Math.max(0, hitFlashTimer - dt);
      const pulse = hitFlashTimer * 3.0;
      robeMat.emissive.setHex(0xff5533);
      robeMat.emissiveIntensity = Math.min(1.4, pulse);
    } else {
      robeMat.emissive.setHex(0x000000);
      robeMat.emissiveIntensity = 0;
    }

    if (releaseAnimTimer > 0) {
      releaseAnimTimer = Math.max(0, releaseAnimTimer - dt);
    }

    // Dramatic levitation during God / Ultra-Max chants or skycall release!
    const wantsLevitate =
      !isDead &&
      !isKnockedDown &&
      ((isChanting && (chantTier === 'God' || chantTier === 'UltraMax')) ||
        (releaseAnimTimer > 0 && releaseAnimKind === 'skycall'));
    const targetLev = wantsLevitate ? 1.15 + Math.sin(time * 5.5) * 0.16 : 0;
    levitateHeight = THREE.MathUtils.damp(levitateHeight, targetLev, 5.5, dt);

    // Body tilt (death, knockdown, hit recoil, or dramatic cast lean)
    let targetTilt = isDead ? -Math.PI * 0.48 : isKnockedDown ? -Math.PI * 0.42 : 0;
    if (!isDead && !isKnockedDown && hitFlashTimer > 0) {
      targetTilt = -0.26 * (hitFlashTimer / 0.35);
    } else if (releaseAnimTimer > 0 && releaseAnimKind === 'slam') {
      targetTilt = 0.34;
    } else if (releaseAnimTimer > 0 && releaseAnimKind === 'beam') {
      targetTilt = -0.18;
    }

    tumbleAngle = THREE.MathUtils.damp(tumbleAngle, targetTilt, 11, dt);
    bodyPivot.rotation.x = tumbleAngle;
    bodyPivot.rotation.y =
      releaseAnimTimer > 0 && releaseAnimKind === 'whirl'
        ? Math.sin(releaseAnimTimer * 14) * 0.55
        : THREE.MathUtils.damp(bodyPivot.rotation.y, 0, 10, dt);

    bodyPivot.position.y =
      isDead || isKnockedDown
        ? 0.28
        : levitateHeight + Math.sin(time * 2.8) * 0.025 + Math.min(0.06, speed * 0.008);

    // Flowing robe & cape motion
    robeSkirt.rotation.x = THREE.MathUtils.clamp(speed * 0.025 + levitateHeight * 0.08, 0, 0.26);
    robeSkirt.rotation.z = Math.sin(time * (4 + speed * 0.8)) * Math.min(0.09, speed * 0.014);
    cape.rotation.x = 0.14 + Math.min(0.45, speed * 0.05 + levitateHeight * 0.22 + (isChanting ? 0.18 : 0));

    // Distinct dramatic arm & staff casting choreography per spell!
    if (isChanting) {
      if (chantTier === 'UltraMax' || chantTier === 'God') {
        // Dramatic sky-call: both arms raised wide to the heavens as crystal blazes
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -2.65, 10, dt);
        rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.52, 10, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -2.55, 10, dt);
        leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.52, 10, dt);
        staffCrystal.rotation.y += dt * 14;
        staffCrystal.scale.setScalar(1.45 + chantProgress * 1.15);
      } else if (chantDelivery === 'Area' || chantDelivery === 'Field') {
        // Raising staff high for an earth-shattering slam
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -2.35, 12, dt);
        rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.15, 12, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.25, 12, dt);
        leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.2, 12, dt);
        staffCrystal.rotation.y += dt * 9;
        staffCrystal.scale.setScalar(1.25 + chantProgress * 0.7);
      } else {
        // Focused arcane weave
        const lift = -1.35 - chantProgress * 0.7;
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, lift, 12, dt);
        rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, -0.1, 12, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.1 - Math.sin(time * 10) * 0.18, 12, dt);
        leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.16, 12, dt);
        staffCrystal.rotation.y += dt * 8.5;
        staffCrystal.scale.setScalar(1.1 + chantProgress * 0.75);
      }
    } else if (releaseAnimTimer > 0) {
      if (releaseAnimKind === 'slam') {
        // Dramatic downward staff smash!
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, 0.35, 18, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.6, 14, dt);
        staffCrystal.scale.setScalar(1.8);
      } else if (releaseAnimKind === 'beam') {
        // Both hands thrust forward channeling beam
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -1.55, 18, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.5, 18, dt);
        staffCrystal.scale.setScalar(1.7);
      } else {
        // Whipping forward spell thrust
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -1.65, 18, dt);
        leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, 0.45, 16, dt);
        staffCrystal.scale.setScalar(1.5);
      }
      staffCrystal.rotation.y += dt * 16;
    } else if (isBlocking) {
      rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.78, 14, dt);
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0, 12, dt);
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -1.15, 14, dt);
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0.12, 12, dt);
      staffCrystal.scale.setScalar(1.12);
    } else {
      const walkSwing = Math.sin(time * 8) * Math.min(0.45, speed * 0.06);
      rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.3 + walkSwing, 10, dt);
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0, 10, dt);
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -walkSwing, 10, dt);
      leftArm.rotation.z = THREE.MathUtils.damp(leftArm.rotation.z, 0, 10, dt);
      staffCrystal.rotation.y += dt * 2.0;
      staffCrystal.scale.setScalar(1.0);
    }

    // Aura reading system
    const auraNorm = THREE.MathUtils.clamp(aura / 100, 0, 1);
    const lowMpFlicker = mpRatio < 0.22 ? 0.45 + 0.55 * Math.abs(Math.sin(time * 22)) : 1.0;
    const chantPulse = isChanting ? 1.0 + Math.sin(time * 14) * 0.35 + chantProgress * 0.75 : 1.0;

    if (eclipseHidden || isDead) {
      auraShell.visible = false;
      auraRing.visible = false;
    } else {
      auraShell.visible = auraNorm > 0.08 || isChanting || releaseAnimTimer > 0;
      auraRing.visible = true;
      const scale = (0.78 + auraNorm * 0.58) * (isChanting ? 1.24 : 1.0);
      auraShell.scale.set(0.76 * scale, 1.18 * scale, 0.76 * scale);
      auraShellMat.opacity = Math.min(0.46, (0.04 + auraNorm * 0.22) * lowMpFlicker * chantPulse);
      auraRing.scale.setScalar(0.88 + auraNorm * 0.7 + (wantsLevitate ? 0.5 : 0));
      auraRing.rotation.z = time * (0.9 + auraNorm * 2.5 + (wantsLevitate ? 2.0 : 0));
      auraRingMat.opacity = Math.min(0.82, (0.18 + auraNorm * 0.48) * lowMpFlicker);
    }

    auraCoreMesh.rotation.y += dt * (2.2 + auraNorm * 5.5);
    wardDome.visible = isBlocking && !isDead;
    if (wardDome.visible) {
      wardDome.rotation.y += dt * 2.0;
    }
  };

  return {
    root,
    bodyPivot,
    robeSkirt,
    leftArm,
    rightArm,
    staffPivot,
    staffCrystal,
    auraCoreMesh,
    auraShell,
    auraRing,
    wardDome,
    setSchoolColor,
    triggerHitFlash,
    triggerReleaseAnim,
    updateVisuals,
  };
}
