import * as THREE from 'three';
import { SETTINGS } from '../settings.js';

// GPU-driven tyre spray. Particle trajectories are evaluated in the vertex shader;
// JavaScript only updates four wheel origins and the car speed/time uniforms.
export function createWheelSpray(scene, car, count = SETTINGS.weather.wheelSprayCount) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const wheels = new Float32Array(count);
  const sizes = new Float32Array(count);
  const mist = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    seeds[i] = Math.random();
    wheels[i] = i % 4;
    sizes[i] = 0.65 + Math.random() * 1.15;
    mist[i] = Math.random() > 0.68 ? 1 : 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aWheel', new THREE.BufferAttribute(wheels, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aMist', new THREE.BufferAttribute(mist, 1));

  const wheelPositions = Array.from({ length: 4 }, () => new THREE.Vector3());
  const carRight = new THREE.Vector3(1, 0, 0);
  const carUp = new THREE.Vector3(0, 1, 0);
  const carBackward = new THREE.Vector3(0, 0, 1);
  const _carQuaternion = new THREE.Quaternion();
  const uniforms = {
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uWheelPositions: { value: wheelPositions },
    uCarRight: { value: carRight },
    uCarUp: { value: carUp },
    uCarBackward: { value: carBackward },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, SETTINGS.renderer.maxPixelRatio) },
    uMinLifetime: { value: SETTINGS.weather.wheelSprayMinLifetime },
    uMaxLifetime: { value: SETTINGS.weather.wheelSprayMaxLifetime },
    uMaxSpeed: { value: SETTINGS.weather.wheelSprayMaxSpeed },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: `
      attribute float aSeed;
      attribute float aWheel;
      attribute float aSize;
      attribute float aMist;
      uniform float uTime;
      uniform float uSpeed;
      uniform vec3 uWheelPositions[4];
      uniform vec3 uCarRight;
      uniform vec3 uCarUp;
      uniform vec3 uCarBackward;
      uniform float uPixelRatio;
      uniform float uMinLifetime;
      uniform float uMaxLifetime;
      uniform float uMaxSpeed;
      varying float vAlpha;
      varying float vMist;
      varying float vRear;
      varying float vFade;

      void main() {
        float speed01 = clamp(abs(uSpeed) / uMaxSpeed, 0.0, 1.0);
        float lifetime = mix(uMinLifetime, uMaxLifetime, fract(aSeed * 17.31));
        float phase = mod(uTime * (0.9 + speed01 * 0.65) + aSeed * lifetime * 2.0, lifetime);
        float age = phase / lifetime;
        float active = smoothstep(0.015, 0.12, speed01);
        float side = (fract(aSeed * 91.7) - 0.5) * (0.16 + speed01 * 0.52);
        float backward = age * (0.7 + speed01 * 2.4);
        float upward = age * (0.45 + speed01 * 1.05) - 2.8 * age * age;
        vec3 origin = uWheelPositions[int(aWheel + 0.5)];
        vec3 p = origin
          + uCarRight * side
          + uCarUp * upward
          + uCarBackward * backward;
        p += uCarRight * (sin(aSeed * 83.0 + uTime * 2.1) * age * 0.10);
        p += uCarBackward * (cos(aSeed * 57.0 + uTime * 1.7) * age * 0.08);
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float perspective = 300.0 / max(1.0, -mvPosition.z);
        gl_PointSize = clamp(aSize * (aMist > 0.5 ? 7.0 : 3.0) * perspective * uPixelRatio, 1.0, 18.0);
        vMist = aMist;
        vRear = step(1.5, aWheel);
        vFade = smoothstep(0.0, 0.10, age) * (1.0 - smoothstep(0.78, 1.0, age));
        vAlpha = active * (1.0 - age) * (0.22 + speed01 * 0.62);
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying float vMist;
      varying float vRear;
      varying float vFade;
      void main() {
        vec2 q = gl_PointCoord - vec2(0.5);
        float d = length(q);
        float sharpDrop = 1.0 - smoothstep(0.22, 0.50, d);
        float softMist = 1.0 - smoothstep(0.12, 0.50, d);
        float shape = mix(sharpDrop, softMist * 0.48, vMist);
        if (shape < 0.015) discard;
        vec3 coolWater = vec3(0.72, 0.86, 0.94);
        vec3 tailTint = vec3(1.0, 0.16, 0.20);
        vec3 colour = mix(coolWater, tailTint, vRear * 0.58);
        gl_FragColor = vec4(colour, shape * vAlpha * vFade);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 5;
  scene.add(points);

  function setQualityScale(scale) {
    geometry.setDrawRange(0, Math.max(240, Math.min(count, Math.floor(count * scale))));
  }

  function update(time, speed) {
    uniforms.uTime.value = time;
    uniforms.uSpeed.value = speed;
    car.group.getWorldQuaternion(_carQuaternion);
    carRight.set(1, 0, 0).applyQuaternion(_carQuaternion).normalize();
    carUp.set(0, 1, 0).applyQuaternion(_carQuaternion).normalize();
    carBackward.set(0, 0, 1).applyQuaternion(_carQuaternion).normalize();
    for (let i = 0; i < 4; i++) {
      car.wheels[i].pivot.getWorldPosition(wheelPositions[i]);
      // Spawn spray at the tyre contact patch, following route elevation, bank
      // and chassis attitude instead of pinning every wheel to world Y=0.13.
      wheelPositions[i].addScaledVector(carUp, -(car.wheelPhysics?.radiusM ?? 0.365));
    }
  }

  function dispose() {
    scene.remove(points);
    geometry.dispose();
    material.dispose();
  }

  return { update, setQualityScale, dispose };
}
