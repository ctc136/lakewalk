// Mixamo character: mesh + skeleton from the idle FBX, with walk/run/jump
// clips pulled from sibling FBX files onto the same AnimationMixer.
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const CHARACTER_FBX = `${import.meta.env.BASE_URL}models/Old Man Idle.fbx`;
const CLIP_FILES = {
  walk: `${import.meta.env.BASE_URL}models/Walking.fbx`,
  run: `${import.meta.env.BASE_URL}models/Running.fbx`,
  jump: `${import.meta.env.BASE_URL}models/Jumping.fbx`,
  // Mixamo clips share bone names across rigs, so the npc-1 attack binds
  // to the player skeleton too.
  attack: `${import.meta.env.BASE_URL}models/npc-1/Attack.fbx`,
};
const TARGET_HEIGHT = 1.8; // Mixamo exports in centimeters; rescale to ~1.8 units

// Freeze the hips' horizontal translation so locomotion clips play in place —
// the controller owns world movement. Vertical bounce is kept.
function stripRootMotion(clip) {
  for (const track of clip.tracks) {
    if (!track.name.endsWith('Hips.position')) continue;
    const v = track.values;
    const x0 = v[0];
    const z0 = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0;
      v[i + 2] = z0;
    }
  }
  return clip;
}

function fixMaterials(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = false;
    // Skinned bounds lag the pose; never let the mesh get culled mid-animation.
    obj.frustumCulled = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      // Mixamo FBX phong materials come in glossy; matte them down.
      if ('shininess' in m) m.shininess = 4;
      if ('specular' in m && m.specular) m.specular.setScalar(0.05);
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
    }
  });
}

// Some Mixamo exports (both villager rigs) carry duplicate bone chains: a
// sub-mesh like the shirt or body skins to its own copy of e.g. LeftArm. The
// mixer only animates the first bone it finds by name, so those parts stay
// frozen in the T-pose bind pose. Rebind every skinned mesh to that bone.
function unifySkeletons(root) {
  root.traverse((obj) => {
    if (!obj.isSkinnedMesh) return;
    const old = obj.skeleton.bones;
    const bones = old.map((b) => THREE.PropertyBinding.findNode(root, b.name) || b);
    if (bones.every((b, i) => b === old[i])) return;
    obj.bind(new THREE.Skeleton(bones, obj.skeleton.boneInverses), obj.bindMatrix);
  });
}

// Generic Mixamo rig loader: mesh + skeleton + first clip from meshUrl,
// extra clips (renamed) from sibling FBX files. Returns the scaled base and
// the clip list — callers build mixers/actions (NPCs clone the base first).
export async function loadRig(meshUrl, clipUrls, targetHeight) {
  const loader = new FBXLoader();
  const base = await loader.loadAsync(encodeURI(meshUrl));
  unifySkeletons(base);
  const scale = targetHeight / new THREE.Box3().setFromObject(base).getSize(new THREE.Vector3()).y;
  base.scale.setScalar(scale);
  fixMaterials(base);

  const idleClip = base.animations[0];
  idleClip.name = 'idle';
  const clips = { idle: stripRootMotion(idleClip) };

  const entries = Object.entries(clipUrls);
  const loaded = await Promise.all(entries.map(([, url]) => loader.loadAsync(encodeURI(url))));
  entries.forEach(([name], i) => {
    const clip = loaded[i].animations[0];
    clip.name = name;
    clips[name] = stripRootMotion(clip);
  });

  return { base, clips };
}

export async function loadCharacter() {
  const { base, clips } = await loadRig(CHARACTER_FBX, CLIP_FILES, TARGET_HEIGHT);

  const mixer = new THREE.AnimationMixer(base);
  const actions = {};
  for (const [name, clip] of Object.entries(clips)) {
    actions[name] = mixer.clipAction(clip);
  }

  // Container so controller code can move/rotate the character without
  // touching the scaled FBX root.
  const root = new THREE.Group();
  root.name = 'character';
  root.add(base);

  return { root, mixer, actions };
}
