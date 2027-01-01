import * as THREE from 'three';
import { SETTINGS } from '../settings.js';

// Lightweight GPU-instanced rain. Instances are recycled in a camera-centred volume,
// so the storm remains dense without allocating particles while driving.
export function createRain(scene, count = 5000) {
  const geometry = new THREE.BoxGeometry(0.018, 0.78, 0.018);
  const material = new THREE.MeshStandardMaterial({
    color: 0x9ebed0,
    emissive: 0x1b2c3a,
    emissiveIntensity: 0.28,
    metalness: 0.12,
    roughness: 0.2,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const streaks = new THREE.InstancedMesh(geometry, material, count);
  streaks.name = `${count} wind-slanted rain streaks`;
  streaks.frustumCulled = false;
  streaks.renderOrder = 2;
  scene.add(streaks);

  const particles = Array.from({ length: count }, () => ({
    x: (Math.random() - 0.5) * 58,
    y: Math.random() * 27,
    z: (Math.random() - 0.5) * 68,
    speed: SETTINGS.weather.rainMinSpeed + Math.random() * (SETTINGS.weather.rainMaxSpeed - SETTINGS.weather.rainMinSpeed),
    phase: Math.random() * Math.PI * 2,
  }));
  const dummy = new THREE.Object3D();
  const windX = SETTINGS.weather.windX;
  const windZ = SETTINGS.weather.windZ;

  let activeCount = count;
  function setQualityScale(scale) {
    activeCount = Math.max(Math.min(900, count), Math.min(count, Math.floor(count * scale)));
    streaks.count = activeCount;
  }

  function update(camera, delta, elapsed) {
    for (let i = 0; i < activeCount; i++) {
      const p = particles[i];
      // Particle coordinates are camera-relative, so the whole rain volume follows the car.
      p.y -= p.speed * delta;
      p.x += windX * delta;
      p.z += windZ * delta;

      if (p.y < -5 || p.x > 31 || p.x < -31 || p.z > 36 || p.z < -36) {
        p.x = (Math.random() - 0.5) * 58 - windX * 0.6;
        p.y = 17 + Math.random() * 28;
        p.z = (Math.random() - 0.5) * 68 - windZ * 0.6;
        p.speed = SETTINGS.weather.rainMinSpeed + Math.random() * (SETTINGS.weather.rainMaxSpeed - SETTINGS.weather.rainMinSpeed);
      }

      dummy.position.set(camera.position.x + p.x, camera.position.y + p.y, camera.position.z + p.z);
      // Rain falls down (-Y) and is pushed sideways by the wind (+X).
      dummy.rotation.set(0, 0, -0.19);
      const pulse = 0.88 + Math.sin(elapsed * 8 + p.phase) * 0.08;
      dummy.scale.set(1, pulse, 1);
      dummy.updateMatrix();
      streaks.setMatrixAt(i, dummy.matrix);
    }
    streaks.instanceMatrix.needsUpdate = true;
  }

  return {
    mesh: streaks,
    update,
    setQualityScale,
    dispose() {
      scene.remove(streaks);
      geometry.dispose();
      material.dispose();
    },
  };
}
