import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSaturation: { value: 1.15 },
    uContrast: { value: 1.045 },
    uVignette: { value: 0.16 },
    uGrain: { value: 0.012 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      float luma = luminance(color);

      // Gentle filmic contrast, centred above black to retain shadow detail.
      color = (color - vec3(0.18)) * uContrast + vec3(0.18);
      color = max(color, vec3(0.0));

      // Protect saturated reds (car paint and tail lamps) from hue shifts.
      float redDominance = color.r - max(color.g, color.b);
      float redMask = smoothstep(0.055, 0.22, redDominance) * smoothstep(0.12, 0.34, color.r);

      // Grade shadows blue and highlights warm, while leaving red paint alone.
      float shadowMask = 1.0 - smoothstep(0.16, 0.62, luma);
      float highlightMask = smoothstep(0.48, 0.92, luma);
      float gradeProtection = 1.0 - redMask * 0.94;
      color += vec3(-0.012, 0.006, 0.035) * shadowMask * gradeProtection;
      color += vec3(0.035, 0.014, -0.012) * highlightMask * gradeProtection;

      vec3 graded = color;
      float gray = luminance(graded);
      graded = mix(vec3(gray), graded, uSaturation);
      color = mix(graded, color, redMask * 0.92);

      // Subtle radial vignette; avoid crushing the corners into black.
      vec2 centered = vUv - 0.5;
      float vignette = 1.0 - smoothstep(0.22, 0.92, length(centered * vec2(1.0, 1.08)));
      color *= 1.0 - uVignette * (1.0 - vignette);

      // Very fine, temporally changing grain in display-referred space.
      float grain = (hash(gl_FragCoord.xy + vec2(uTime * 71.0, uTime * 43.0)) - 0.5) * uGrain;
      color += grain;
      gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    }
  `,
};

export class CinematicGradePass extends ShaderPass {
  constructor(settings) {
    super(CinematicGradeShader);
    this.settings = settings;
    this.uniforms.uSaturation.value = settings.saturation;
    this.uniforms.uContrast.value = settings.contrast;
    this.uniforms.uVignette.value = settings.vignette;
    this.uniforms.uGrain.value = settings.grain;
  }

  update(time) {
    this.uniforms.uTime.value = time;
  }
}
