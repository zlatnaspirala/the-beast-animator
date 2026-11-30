import * as THREE from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import {
  MIXAMO_BONES,
  type MixamoBoneName,
  type PoseFrame,
} from '../types/mocap';
import type { ActiveMixamoRig } from './mixamoSkeleton';

export interface ParsedBvhResult {
  frames: PoseFrame[];
  fps: 24 | 30 | 60;
  rawFps: number;
  matchedBones: number;
  totalSourceBones: number;
}

const MIXAMO_PARENT: Record<MixamoBoneName, MixamoBoneName | null> = {
  Hips: null,
  Spine: 'Hips',
  Spine1: 'Spine',
  Spine2: 'Spine1',
  Neck: 'Spine2',
  Head: 'Neck',
  LeftShoulder: 'Spine2',
  LeftArm: 'LeftShoulder',
  LeftForeArm: 'LeftArm',
  LeftHand: 'LeftForeArm',
  RightShoulder: 'Spine2',
  RightArm: 'RightShoulder',
  RightForeArm: 'RightArm',
  RightHand: 'RightForeArm',
  LeftUpLeg: 'Hips',
  LeftLeg: 'LeftUpLeg',
  LeftFoot: 'LeftLeg',
  LeftToeBase: 'LeftFoot',
  RightUpLeg: 'Hips',
  RightLeg: 'RightUpLeg',
  RightFoot: 'RightLeg',
  RightToeBase: 'RightFoot',
};

const BVH_BONE_ALIASES: Record<string, MixamoBoneName> = {
  hips: 'Hips',
  pelvis: 'Hips',
  root: 'Hips',
  hip: 'Hips',
  spine: 'Spine',
  lowerback: 'Spine',
  waist: 'Spine',
  spine1: 'Spine1',
  torso: 'Spine1',
  spine2: 'Spine2',
  chest: 'Spine2',
  upperchest: 'Spine2',
  neck: 'Neck',
  neck1: 'Neck',
  head: 'Head',
  leftshoulder: 'LeftShoulder',
  lshoulder: 'LeftShoulder',
  lclavicle: 'LeftShoulder',
  leftclavicle: 'LeftShoulder',
  leftcollar: 'LeftShoulder',
  lcollar: 'LeftShoulder',
  leftarm: 'LeftArm',
  larm: 'LeftArm',
  leftupperarm: 'LeftArm',
  lupperarm: 'LeftArm',
  leftforearm: 'LeftForeArm',
  lforearm: 'LeftForeArm',
  leftlowerarm: 'LeftForeArm',
  llowerarm: 'LeftForeArm',
  lefthand: 'LeftHand',
  lhand: 'LeftHand',
  leftwrist: 'LeftHand',
  rightshoulder: 'RightShoulder',
  rshoulder: 'RightShoulder',
  rclavicle: 'RightShoulder',
  rightclavicle: 'RightShoulder',
  rightcollar: 'RightShoulder',
  rcollar: 'RightShoulder',
  rightarm: 'RightArm',
  rarm: 'RightArm',
  rightupperarm: 'RightArm',
  rupperarm: 'RightArm',
  rightforearm: 'RightForeArm',
  rforearm: 'RightForeArm',
  rightlowerarm: 'RightForeArm',
  rlowerarm: 'RightForeArm',
  righthand: 'RightHand',
  rhand: 'RightHand',
  rightwrist: 'RightHand',
  leftupleg: 'LeftUpLeg',
  lupleg: 'LeftUpLeg',
  leftthigh: 'LeftUpLeg',
  lthigh: 'LeftUpLeg',
  lhipjoint: 'LeftUpLeg',
  leftleg: 'LeftLeg',
  lleg: 'LeftLeg',
  leftshin: 'LeftLeg',
  lshin: 'LeftLeg',
  leftcalf: 'LeftLeg',
  lcalf: 'LeftLeg',
  leftlowerleg: 'LeftLeg',
  leftfoot: 'LeftFoot',
  lfoot: 'LeftFoot',
  leftankle: 'LeftFoot',
  lefttoebase: 'LeftToeBase',
  ltoebase: 'LeftToeBase',
  lefttoe: 'LeftToeBase',
  ltoe: 'LeftToeBase',
  rightupleg: 'RightUpLeg',
  rupleg: 'RightUpLeg',
  rightthigh: 'RightUpLeg',
  rthigh: 'RightUpLeg',
  rhipjoint: 'RightUpLeg',
  rightleg: 'RightLeg',
  rleg: 'RightLeg',
  rightshin: 'RightLeg',
  rshin: 'RightLeg',
  rightcalf: 'RightLeg',
  rcalf: 'RightLeg',
  rightlowerleg: 'RightLeg',
  rightfoot: 'RightFoot',
  rfoot: 'RightFoot',
  rightankle: 'RightFoot',
  righttoebase: 'RightToeBase',
  rtoebase: 'RightToeBase',
  righttoe: 'RightToeBase',
  rtoe: 'RightToeBase',
};

function normalizeBvhBoneName(rawName: string): string {
  let clean = rawName
    .toLowerCase()
    .replace(/^mixamorig\d*[:_]?/, '')
    .replace(/^armature[:_.]?/, '')
    .replace(/^bip\d+[:_\s]?/, '')
    .replace(/^valvebiped[:_.]/, '');

  // Convert suffix side tags like "thigh_l" or "thigh.r" -> "lthigh" / "rthigh"
  const suffixMatch = clean.match(/^(.*?)[._-](l|r|left|right)$/);
  if (suffixMatch) {
    const side = suffixMatch[2].startsWith('l') ? 'left' : 'right';
    clean = `${side}${suffixMatch[1]}`;
  }

  return clean.replace(/[^a-z0-9]/g, '');
}

function snapSupportedFps(rawFps: number): 24 | 30 | 60 {
  if (rawFps <= 27) return 24;
  if (rawFps <= 45) return 30;
  return 60;
}

function extractFrameTime(bvhText: string): number {
  const match = bvhText.match(/Frame\s+Time:\s*([0-9.eE+-]+)/i);
  if (match) {
    const parsed = Number.parseFloat(match[1]);
    if (Number.isFinite(parsed) && parsed > 1e-4 && parsed < 1) {
      return parsed;
    }
  }
  return 1 / 30;
}

function measureRigHipsToFootHeight(rig: ActiveMixamoRig): number {
  const hipsBone = rig.bones.Hips;
  if (!hipsBone) return rig.hipsRestHeight;

  const hipsPos = new THREE.Vector3();
  hipsBone.getWorldPosition(hipsPos);

  const footCandidates: MixamoBoneName[] = [
    'LeftToeBase',
    'RightToeBase',
    'LeftFoot',
    'RightFoot',
  ];
  let minFootY = Infinity;
  const v = new THREE.Vector3();
  for (const name of footCandidates) {
    const b = rig.bones[name];
    if (b) {
      b.getWorldPosition(v);
      if (v.y < minFootY) minFootY = v.y;
    }
  }

  if (Number.isFinite(minFootY) && hipsPos.y - minFootY > 0.1) {
    return hipsPos.y - minFootY;
  }
  return rig.hipsRestHeight;
}

/**
 * Parses an ASCII .BVH motion file via Three.js BVHLoader and retargets
 * its animated skeleton & root translation onto the active Mixamo rig.
 */
export function parseBvhToPoseFrames(
  bvhText: string,
  rig: ActiveMixamoRig,
): ParsedBvhResult {
  const loader = new BVHLoader();
  const parsed = loader.parse(bvhText);

  const bones = parsed.skeleton.bones;
  if (!bones || bones.length === 0) {
    throw new Error('BVH skeleton contains no joints.');
  }

  const rootBone = bones[0];
  const tempRoot = new THREE.Group();
  tempRoot.add(rootBone);
  tempRoot.updateMatrixWorld(true);

  // Match BVH bones to canonical 22 Mixamo joints
  const matchedSource = {} as Record<MixamoBoneName, THREE.Bone | null>;
  for (const m of MIXAMO_BONES) {
    matchedSource[m] = null;
  }

  let matchedCount = 0;
  for (const b of bones) {
    const key = normalizeBvhBoneName(b.name);
    const mapped = BVH_BONE_ALIASES[key];
    if (mapped && !matchedSource[mapped]) {
      matchedSource[mapped] = b;
      matchedCount++;
    }
  }

  // Fallback: if root joint has a custom name (e.g., "Center" or "Character1"),
  // always bind rootBone as Hips.
  if (!matchedSource.Hips) {
    matchedSource.Hips = rootBone;
    matchedCount++;
  }

  // Measure source skeleton bind height & rest world quaternions
  const srcHipsRestOffset = rootBone.position.clone();
  const srcHipsWorldPos = new THREE.Vector3();
  rootBone.getWorldPosition(srcHipsWorldPos);

  let minRestBoneY = srcHipsWorldPos.y;
  const tmpVec = new THREE.Vector3();
  for (const b of bones) {
    if (b.name.toUpperCase() === 'ENDSITE') continue;
    b.getWorldPosition(tmpVec);
    if (tmpVec.y < minRestBoneY) {
      minRestBoneY = tmpVec.y;
    }
  }

  const srcRestWorldQuat = {} as Record<MixamoBoneName, THREE.Quaternion>;
  const srcRestWorldQuatInv = {} as Record<MixamoBoneName, THREE.Quaternion>;
  for (const name of MIXAMO_BONES) {
    const b = matchedSource[name];
    const wq = new THREE.Quaternion();
    if (b) {
      b.getWorldQuaternion(wq);
    }
    srcRestWorldQuat[name] = wq;
    srcRestWorldQuatInv[name] = wq.clone().invert();
  }

  const frameTime = extractFrameTime(bvhText);
  const rawFps = Math.max(1, Math.round(1 / frameTime));
  const fps = snapSupportedFps(rawFps);

  const clip = parsed.clip;
  const firstTimes = clip.tracks[0]?.times;
  const frameCount =
    firstTimes && firstTimes.length > 0
      ? firstTimes.length
      : Math.max(1, Math.round(clip.duration / frameTime) + 1);

  // Inspect root track Y values to determine scale (cm vs meters) and offset convention
  const posTrack = clip.tracks.find((tr) => tr.name.endsWith('.position'));
  let meanTrackY = 0;
  if (posTrack && posTrack.values.length >= 3) {
    const sampleCount = Math.floor(posTrack.values.length / 3);
    for (let i = 0; i < sampleCount; i++) {
      meanTrackY += posTrack.values[i * 3 + 1];
    }
    meanTrackY /= sampleCount;
  }

  const restHipToFoot = srcHipsWorldPos.y - minRestBoneY;
  const srcHipHeightBasis =
    restHipToFoot > 0.05
      ? restHipToFoot
      : Math.max(Math.abs(srcHipsRestOffset.y), Math.abs(meanTrackY), 0.05);

  const rigHipToFoot = measureRigHipsToFootHeight(rig);
  const posScale = rigHipToFoot / srcHipHeightBasis;

  // Assign AnimationMixer-safe unique bone IDs so characters like ':' (mixamorig:Hips),
  // '.', '/', or spaces never get misparsed by THREE.PropertyBinding.parseTrackName.
  const boneSafeNameMap = new Map<string, string>();
  bones.forEach((b, idx) => {
    const safeName = `__bvh_${idx}`;
    if (!boneSafeNameMap.has(b.name)) {
      boneSafeNameMap.set(b.name, safeName);
    }
    b.name = boneSafeNameMap.get(b.name)!;
  });
  for (const tr of parsed.clip.tracks) {
    const lastDot = tr.name.lastIndexOf('.');
    if (lastDot > 0) {
      const rawBone = tr.name.slice(0, lastDot);
      const prop = tr.name.slice(lastDot);
      const safeName = boneSafeNameMap.get(rawBone);
      if (safeName) {
        tr.name = `${safeName}${prop}`;
      }
    }
  }

  const subtractRestOffsetFromRootPos =
    Boolean(posTrack) &&
    restHipToFoot > 0.05 &&
    Math.abs(meanTrackY - srcHipsRestOffset.y) > srcHipHeightBasis * 0.35;

  // Set up AnimationMixer cleanly with LoopOnce + clampWhenFinished so final frame doesn't wrap to 0
  const mixer = new THREE.AnimationMixer(tempRoot);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();

  const frames: PoseFrame[] = [];
  const qSrcWorld = new THREE.Quaternion();
  const qParentInv = new THREE.Quaternion();
  const deltaWorld = {} as Record<MixamoBoneName, THREE.Quaternion>;
  const targetWorld = {} as Record<MixamoBoneName, THREE.Quaternion>;
  for (const name of MIXAMO_BONES) {
    deltaWorld[name] = new THREE.Quaternion();
    targetWorld[name] = new THREE.Quaternion();
  }

  for (let i = 0; i < frameCount; i++) {
    const t =
      firstTimes && i < firstTimes.length ? firstTimes[i] : i * frameTime;
    mixer.setTime(t);
    tempRoot.updateMatrixWorld(true);

    // THREE.BVHLoader adds rootBone's rest OFFSET onto every MOTION position sample.
    // When MOTION already stores absolute world Hips coords (Beast/Mixamo), subtract the extra OFFSET.
    const rawHipsX = subtractRestOffsetFromRootPos
      ? rootBone.position.x - srcHipsRestOffset.x
      : rootBone.position.x;
    const rawHipsY = subtractRestOffsetFromRootPos
      ? rootBone.position.y - srcHipsRestOffset.y
      : rootBone.position.y;
    const rawHipsZ = subtractRestOffsetFromRootPos
      ? rootBone.position.z - srcHipsRestOffset.z
      : rootBone.position.z;

    const hipsPosition: [number, number, number] = [
      rawHipsX * posScale,
      rawHipsY * posScale,
      rawHipsZ * posScale,
    ];

    const rotations = {} as Record<MixamoBoneName, [number, number, number, number]>;

    for (const name of MIXAMO_BONES) {
      const srcBone = matchedSource[name];
      const parentName = MIXAMO_PARENT[name];

      if (srcBone) {
        srcBone.getWorldQuaternion(qSrcWorld);
        deltaWorld[name]
          .copy(qSrcWorld)
          .multiply(srcRestWorldQuatInv[name])
          .normalize();
      } else if (parentName) {
        deltaWorld[name].copy(deltaWorld[parentName]);
      } else {
        deltaWorld[name].identity();
      }

      targetWorld[name]
        .copy(deltaWorld[name])
        .multiply(rig.restWorldQuaternions[name])
        .normalize();

      if (!parentName) {
        const q = targetWorld[name];
        rotations[name] = [q.x, q.y, q.z, q.w];
      } else {
        qParentInv.copy(targetWorld[parentName]).invert();
        const qLocal = qParentInv.multiply(targetWorld[name]).normalize();
        rotations[name] = [qLocal.x, qLocal.y, qLocal.z, qLocal.w];
      }
    }

    frames.push({
      time: +(i * frameTime).toFixed(6),
      hipsPosition,
      rotations,
    });
  }

  mixer.stopAllAction();
  tempRoot.clear();

  if (frames.length === 1) {
    frames.push({
      time: +frameTime.toFixed(6),
      hipsPosition: [...frames[0].hipsPosition] as [number, number, number],
      rotations: { ...frames[0].rotations },
    });
  }

  return {
    frames,
    fps,
    rawFps,
    matchedBones: matchedCount,
    totalSourceBones: bones.length,
  };
}
