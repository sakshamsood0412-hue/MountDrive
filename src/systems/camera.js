import * as THREE from 'three';

const CAMERA_MODES = [
  { label: 'CHASE CAMERA', key: 'chase' },
  { label: 'FRONT CAMERA', key: 'front' },
  { label: 'LOW WHEEL VIEW', key: 'wheel' },
];

export function createGameCamera() {
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 1800);
  camera.position.set(0, 4, 9);
  const desiredPosition = new THREE.Vector3();
  const target = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  return {
    camera,
    modeIndex: 0,
    getModeLabel() { return CAMERA_MODES[this.modeIndex].label; },
    cycle() { this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length; },
    update(car, speed, delta) {
      const p = car.group.position;
      forward.set(0, 0, -1).applyQuaternion(car.group.quaternion).normalize();
      right.set(1, 0, 0).applyQuaternion(car.group.quaternion).normalize();
      up.set(0, 1, 0).applyQuaternion(car.group.quaternion).normalize();
      const speedAbs = Math.abs(speed);
      if (this.modeIndex === 0) {
        desiredPosition.copy(p)
          .addScaledVector(forward, -(7.8 + Math.min(speedAbs * 0.085, 5.4)))
          .addScaledVector(up, 3.05 + Math.min(speedAbs * 0.012, 0.75));
        target.copy(p).addScaledVector(forward, 5.0).addScaledVector(up, 0.9);
      } else if (this.modeIndex === 1) {
        desiredPosition.copy(p).addScaledVector(forward, 6.4).addScaledVector(up, 1.48);
        target.copy(p).addScaledVector(forward, -0.8).addScaledVector(up, 0.78);
      } else {
        desiredPosition.copy(p).addScaledVector(right, 1.22).addScaledVector(forward, 0.8).addScaledVector(up, 0.62);
        target.copy(p).addScaledVector(forward, 8.0).addScaledVector(up, 0.82);
      }
      const smoothing = this.modeIndex === 0 ? 4.6 : 7.2;
      camera.position.lerp(desiredPosition, 1 - Math.exp(-smoothing * delta));
      camera.up.copy(up);
      camera.lookAt(target);
    },
  };
}
