// Post-processing pipeline: SSAO + subtle bloom, tone-mapped by OutputPass.
// Disabled entirely with ?nopost=1 (main.js falls back to a direct render).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { POST } from './config.js';

export function createPostPipeline(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(window.innerWidth, window.innerHeight);

  // SSAOPass (r184) only computes AO and multiply-blends it onto the read
  // buffer — the beauty image must come from a RenderPass in front of it.
  composer.addPass(new RenderPass(scene, camera));

  const ssao = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
  ssao.kernelRadius = POST.ssao.kernelRadius;
  ssao.minDistance = POST.ssao.minDistance;
  ssao.maxDistance = POST.ssao.maxDistance;
  composer.addPass(ssao);

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    POST.bloom.strength,
    POST.bloom.radius,
    POST.bloom.threshold
  );
  composer.addPass(bloom);

  composer.addPass(new OutputPass());

  return {
    composer,
    ssao,
    bloom,
    render() {
      composer.render();
    },
    setSize(w, h) {
      composer.setSize(w, h);
      ssao.setSize(w, h);
      bloom.setSize(w, h);
    },
  };
}
