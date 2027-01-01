import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createFlakeRoughnessMap } from './systems/environment.js';

const MATERIAL_RULES = [
  {
    test: /paint/i,
    make: () => new THREE.MeshPhysicalMaterial({
      name: 'Body Paint - Red Metallic Clearcoat',
      color: 0xc91524,
      metalness: 0.78,
      roughness: 0.12,
      roughnessMap: paintFlakeMap,
      clearcoat: 1.0,
      clearcoatRoughness: 0.025,
      clearcoatMetalness: 0.0,
      envMapIntensity: 1.55,
    }),
  },
  { test: /glass|window|mirror/i, make: () => new THREE.MeshPhysicalMaterial({ color: 0x101c25, metalness: 0.18, roughness: 0.07, transmission: 0.08, transparent: true, opacity: 0.88, clearcoat: 1 }) },
  { test: /mechanical|hardware|panel sides|dashboard|license|interior|floormat/i, make: () => new THREE.MeshStandardMaterial({ color: 0x171a1e, metalness: 0.58, roughness: 0.24 }) },
  { test: /tire|rubber/i, make: () => new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.56, metalness: 0.02 }) },
  { test: /rim|disc|brake/i, make: () => new THREE.MeshStandardMaterial({ color: 0xaeb8bf, metalness: 0.9, roughness: 0.24 }) },
  { test: /headlight/i, make: () => new THREE.MeshPhysicalMaterial({ color: 0xfff1cf, emissive: 0xffd98a, emissiveIntensity: 2.0, roughness: 0.18 }) },
  { test: /brakelight|signallight|taillight/i, make: () => new THREE.MeshPhysicalMaterial({ color: 0xb50920, emissive: 0xff1028, emissiveIntensity: 1.8, roughness: 0.22 }) },
];

const paintFlakeMap = createFlakeRoughnessMap();

function materialFor(name, original) {
  const rule = MATERIAL_RULES.find(r => r.test.test(name || ''));
  return rule ? rule.make() : original;
}

export async function createCar() {
  const gltf = await new GLTFLoader().loadAsync('/car.glb');
  const model = gltf.scene;
  model.name = 'CarConcept GLB';
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  bounds.getSize(size);
  const scale = 4.5 / size.z;

  const wheelNames = ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR'];
  const wheelNodes = wheelNames.map(name => model.getObjectByName(name));
  if (wheelNodes.some(node => !node)) throw new Error('Missing wheel pivot nodes: ' + wheelNames.join(', '));
  const sourceWheelPositions = wheelNodes.map(node => {
    const position = new THREE.Vector3();
    node.getWorldPosition(position);
    return position;
  });
  const wheelBounds = wheelNodes.map(node => new THREE.Box3().setFromObject(node));
  const wheelRadii = wheelBounds.map(box => {
    const wheelSize = new THREE.Vector3();
    box.getSize(wheelSize);
    return (wheelSize.y + wheelSize.z) * 0.25 * scale;
  });

  // Separate the physical vehicle root from the asset-placement transform.
  // The old root's centring offset was overwritten when the route positioned
  // the car, shifting the model relative to its road contact points.
  const vehicleRoot = new THREE.Group();
  vehicleRoot.name = 'Vehicle physics root';
  const placement = new THREE.Group();
  placement.name = 'Ground-centred 4.5m vehicle visual mount';
  placement.scale.setScalar(scale);
  const axleCentreZ = (sourceWheelPositions[0].z + sourceWheelPositions[2].z) * 0.5;
  const centreX = (bounds.min.x + bounds.max.x) * 0.5;
  placement.position.set(0, -bounds.min.y * scale, 0);

  const visualRoot = new THREE.Group();
  visualRoot.position.set(centreX, 0, axleCentreZ);
  visualRoot.rotation.y = Math.PI;
  visualRoot.add(model);
  placement.add(visualRoot);
  vehicleRoot.add(placement);

  model.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const source = Array.isArray(object.material) ? object.material : [object.material];
    const replacement = source.map(mat => materialFor(mat?.name || object.name, mat));
    object.material = Array.isArray(object.material) ? replacement : replacement[0];
  });

  // The four pivots are measured after every visual transform has been
  // applied, so the suspension and tyre model use the same true wheelbase,
  // track and wheel-centre locations as the rendered asset.
  vehicleRoot.updateMatrixWorld(true);
  const wheelPhysicsPositions = wheelNodes.map(pivot => {
    const worldPosition = new THREE.Vector3();
    pivot.getWorldPosition(worldPosition);
    vehicleRoot.worldToLocal(worldPosition);
    return { x: worldPosition.x, y: worldPosition.y, z: worldPosition.z };
  });
  const frontAxleZ = (wheelPhysicsPositions[0].z + wheelPhysicsPositions[1].z) * 0.5;
  const rearAxleZ = (wheelPhysicsPositions[2].z + wheelPhysicsPositions[3].z) * 0.5;
  const track = (
    Math.abs(wheelPhysicsPositions[0].x - wheelPhysicsPositions[1].x)
    + Math.abs(wheelPhysicsPositions[2].x - wheelPhysicsPositions[3].x)
  ) * 0.5;
  const radius = wheelRadii.reduce((sum, value) => sum + value, 0) / wheelRadii.length;
  const wheels = wheelNodes.map((pivot, index) => ({
    pivot,
    front: index < 2,
    wheelRig: pivot,
    basePosition: pivot.position.clone(),
    positionScale: scale,
  }));

  // Forward-facing dusk headlights (the vehicle travels toward negative Z).
  const headlights = new THREE.Group();
  headlights.name = 'Active LED headlight beams';
  for (const x of [-0.72, 0.72]) {
    const beam = new THREE.SpotLight(0xffe8c8, 115, 72, 0.34, 0.62, 1.35);
    beam.position.set(x / scale, 0.78 / scale, 2.05 / scale);
    beam.castShadow = false;
    const target = new THREE.Object3D();
    target.position.set(x * 1.12 / scale, 0.18 / scale, 48 / scale);
    headlights.add(beam, target);
    beam.target = target;
  }
  visualRoot.add(headlights);
  return {
    group: vehicleRoot,
    bodyRig: model,
    wheels,
    model,
    headlights,
    wheelPhysics: {
      positions: wheelPhysicsPositions,
      radiusM: Number.isFinite(radius) && radius > 0 ? radius : 0.365,
      wheelbaseM: Math.abs(rearAxleZ - frontAxleZ),
      trackM: track,
      widthM: size.x * scale,
      visualScale: scale,
    },
  };
}

export function updateCarVisuals(car, _speedMps, _steering, _delta, physicsMotion = {}) {
  const steerAngles = physicsMotion.wheelSteerAngles;
  const wheelRotations = physicsMotion.wheelRotation;
  const suspensionTravel = physicsMotion.suspensionTravel;
  for (let index = 0; index < car.wheels.length; index++) {
    const wheel = car.wheels[index];
    wheel.pivot.rotation.y = index < 2 ? -(steerAngles?.[index] ?? 0) : 0;
    wheel.pivot.rotation.x = -(wheelRotations?.[index] ?? 0);
    if (suspensionTravel && wheel.basePosition) {
      wheel.pivot.position.y = wheel.basePosition.y
        + suspensionTravel[index] / (wheel.positionScale || 1);
    }
  }
}
