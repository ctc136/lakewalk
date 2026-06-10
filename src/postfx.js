// Post-processing pipeline: SSAO + subtle bloom, tone-mapped by OutputPass.
// Disabled entirely with ?nopost=1 (main.js falls back to a direct render).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { POST } from './config.js';

// Danger vignette: red edges that close in as the Hunter approaches.
const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uIntensity: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uIntensity;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(0.5));
      float vig = smoothstep(0.28, 0.78, d) * uIntensity;
      color.rgb = mix(color.rgb, vec3(0.45, 0.015, 0.015), vig * 0.9);
      gl_FragColor = color;
    }
  `,
};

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

  const vignette = new ShaderPass(VignetteShader);
  composer.addPass(vignette);

  composer.addPass(new OutputPass());

  return {
    composer,
    ssao,
    bloom,
    vignette,
    setDanger(k) {
      vignette.uniforms.uIntensity.value = k;
    },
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
