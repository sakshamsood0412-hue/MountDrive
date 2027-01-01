import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CinematicGradePass } from './cinematicGrade.js';
import { VolumetricFogPass } from './volumetricFog.js';
import { DepthOfFieldPass } from './depthOfField.js';
import { SETTINGS } from '../settings.js';

export function createPostProcessing(renderer, scene, camera, options = {}) {
  if (!SETTINGS.postProcessing.enabled) {
    return { render: () => renderer.render(scene, camera), setSize: (w, h) => renderer.setSize(w, h), setQualityTier: () => {}, setHeadlights: () => {}, setFocus: () => {}, dispose: () => {} };
  }

  const composer = new EffectComposer(renderer);
  // Keep a real depth texture on both ping-pong targets for depth-aware fog occlusion.
  composer.renderTarget1.depthTexture = new THREE.DepthTexture(window.innerWidth, window.innerHeight);
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));

  let ssaoPass = null;
  let bloomPass = null;
  // SSAOPass was removed in Three.js r188. SSAO is temporarily disabled.
    const volumetricFog = new VolumetricFogPass(camera, window.innerWidth, window.innerHeight);
  composer.addPass(volumetricFog);

  const depthOfField = options.lowPower
    ? null
    : new DepthOfFieldPass(camera, window.innerWidth, window.innerHeight, SETTINGS.postProcessing.depthOfField);
  if (depthOfField) composer.addPass(depthOfField);

  if (SETTINGS.postProcessing.bloom) {
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      SETTINGS.postProcessing.bloomStrength,
      SETTINGS.postProcessing.bloomRadius,
      SETTINGS.postProcessing.bloomThreshold,
    );
    composer.addPass(bloom);
    bloomPass = bloom;
  }
  // OutputPass performs ACES tone mapping and output colour-space conversion.
  // The cinematic grade deliberately runs afterwards in display-referred space.
  composer.addPass(new OutputPass());
  const cinematicGrade = new CinematicGradePass(SETTINGS.postProcessing.cinematicGrade);
  composer.addPass(cinematicGrade);
  return {
    render: (time = 0) => { cinematicGrade.update(time); composer.render(); },
    setHeadlights: (group, time) => volumetricFog.setHeadlights(group, time),
    setQualityTier: (tier) => {
      const level = Math.max(0, Math.min(3, Math.round(tier)));
      if (ssaoPass) ssaoPass.enabled = level >= 3;
      if (depthOfField) depthOfField.enabled = level >= 3;
      if (bloomPass) bloomPass.enabled = level >= 2;
      volumetricFog.enabled = level >= 1;
    },
    setFocus: (car, camera, cameraMode, speed) => depthOfField?.setFocus(car, camera, cameraMode, speed),
    setSize: (width, height) => {
      composer.setSize(width, height);
      composer.renderTarget1.depthTexture.image.width = width;
      composer.renderTarget1.depthTexture.image.height = height;
      composer.renderTarget2.depthTexture.image.width = width;
      composer.renderTarget2.depthTexture.image.height = height;
      composer.renderTarget1.depthTexture.needsUpdate = true;
      composer.renderTarget2.depthTexture.needsUpdate = true;
      volumetricFog.setSize(width, height);
      depthOfField?.setSize(width, height);
    },
    dispose: () => { volumetricFog.dispose(); depthOfField?.dispose(); composer.dispose(); },
  };
}
