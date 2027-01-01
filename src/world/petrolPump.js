import * as THREE from 'three';
import { roadPoseAtDistance, roadFrameQuaternion } from './roadPath.js';
import { SETTINGS } from '../settings.js';

function makeSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1280; canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 1280, 320);
  g.addColorStop(0, '#101923'); g.addColorStop(0.5, '#263b49'); g.addColorStop(1, '#101923');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 320);
  ctx.strokeStyle = '#e13b40'; ctx.lineWidth = 13; ctx.strokeRect(8, 8, 1264, 304);
  ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 18;
  ctx.fillStyle = '#fff8ed'; ctx.font = '900 142px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('PETROL PUMP', 640, 158);
  ctx.shadowBlur = 0; ctx.fillStyle = '#ffcf80'; ctx.font = 'bold 35px Arial, sans-serif';
  ctx.fillText('MOUNTAIN PASS  •  OPEN 24 HOURS', 640, 267);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function addBox(group, size, position, material, castShadow = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position); mesh.castShadow = castShadow; mesh.receiveShadow = true; group.add(mesh); return mesh;
}

export function buildPetrolPump(scene) {
  const group = new THREE.Group();
  const stationLights = [];
  const addStationLight = (light) => {
    light.visible = false;
    stationLights.push(light);
    group.add(light);
  };
  const x = 0, z = 0;
  const dark = new THREE.MeshStandardMaterial({ color: 0x17232b, roughness: 0.42, metalness: 0.42 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x555e61, roughness: 0.28, metalness: 0.12 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb51f2b, roughness: 0.36, metalness: 0.25 });
  const redGlow = new THREE.MeshStandardMaterial({ color: 0xff343b, emissive: 0xff101c, emissiveIntensity: 3.2, roughness: 0.25 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf1f3ef, roughness: 0.48 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x8fb7c5, roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.32, transmission: 0.22 });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d7, emissiveIntensity: 5.8, roughness: 0.25 });
  const shelfGlow = new THREE.MeshStandardMaterial({ color: 0xffd995, emissive: 0xffa52e, emissiveIntensity: 2.3, roughness: 0.55 });

  // Wet concrete forecourt with reflective puddle patches.
  const forecourt = addBox(group, [23, 0.18, 30], [x, -0.03, z], concrete);
  forecourt.receiveShadow = true;
  const puddleMat = new THREE.MeshPhysicalMaterial({ color: 0x52636b, roughness: 0.075, metalness: 0.28, clearcoat: 1, clearcoatRoughness: 0.045, transparent: true, opacity: 0.76 });
  const puddles = [
    [-6.8, -0.025, 5.5, 3.2, 1.5], [-1.6, -0.024, 8.0, 4.2, 1.1],
    [4.8, -0.023, 4.2, 3.5, 1.4], [7.0, -0.022, -4.5, 2.8, 1.2],
    [-4.8, -0.022, -7.0, 3.5, 1.3], [1.6, -0.021, -9.0, 4.4, 1.4],
  ];
  for (const [dx, py, dz, w, d] of puddles) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(1, 40), puddleMat);
    p.rotation.x = -Math.PI / 2; p.scale.set(w / 2, d / 2, 1); p.position.set(x + dx, py, z + dz); p.receiveShadow = true; group.add(p);
  }

  // Broad canopy, red illuminated perimeter and individual white light panels.
  addBox(group, [17.5, 0.68, 11.8], [x, 5.3, z], red, true);
  addBox(group, [17.2, 0.12, 11.5], [x, 5.69, z], white);
  addBox(group, [17.65, 0.13, 0.16], [x, 4.91, z - 5.92], redGlow);
  addBox(group, [17.65, 0.13, 0.16], [x, 4.91, z + 5.92], redGlow);
  addBox(group, [0.16, 0.13, 11.8], [x - 8.72, 4.91, z], redGlow);
  addBox(group, [0.16, 0.13, 11.8], [x + 8.72, 4.91, z], redGlow);
  addBox(group, [15.9, 0.07, 10.2], [x, 4.91, z], dark);
  // Eight bright rectangular LED panels on the canopy underside.
  for (let row = 0; row < 2; row++) for (let col = 0; col < 4; col++) {
    const px = x - 5.95 + col * 3.97, pz = z - 2.75 + row * 5.5;
    addBox(group, [2.8, 0.055, 2.05], [px, 4.86, pz], panelMat);
  }
  // A few broader pools of light illuminate the whole canopy without adding
  // eight separate point lights to the scene's global light list.
  for (const dz of [-2.75, 2.75]) {
    const canopyLight = new THREE.PointLight(0xffedcf, 48, 22, 2);
    canopyLight.position.set(x, 4.55, z + dz);
    addStationLight(canopyLight);
  }
  // Four structural columns with protective bases.
  for (const dx of [-7.45, 7.45]) for (const dz of [-4.8, 4.8]) {
    addBox(group, [0.42, 4.75, 0.42], [x + dx, 2.38, z + dz], white, true);
    addBox(group, [0.72, 0.28, 0.72], [x + dx, 0.16, z + dz], dark);
    addBox(group, [0.5, 0.16, 0.5], [x + dx, 0.39, z + dz], red);
  }

  // Large illuminated fascia sign facing the approaching car.
  addBox(group, [12.5, 2.35, 0.22], [x, 6.45, z - 6.04], dark);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.9, 2.12), new THREE.MeshBasicMaterial({ map: makeSignTexture(), toneMapped: false }));
  sign.position.set(x, 6.45, z - 6.17); group.add(sign);

  // Three detailed fuel dispensers, islands, digital displays, buttons and hoses.
  for (let i = 0; i < 3; i++) {
    const px = x - 5.2 + i * 5.2, pz = z - 0.2;
    addBox(group, [2.45, 0.2, 1.9], [px, 0.12, pz], white, true);
    addBox(group, [1.0, 1.95, 0.76], [px, 1.16, pz], white, true);
    addBox(group, [1.04, 0.34, 0.8], [px, 2.08, pz], red, true);
    addBox(group, [0.7, 0.47, 0.035], [px, 1.52, pz - 0.4], dark);
    addBox(group, [0.55, 0.035, 0.025], [px, 1.55, pz - 0.425], panelMat);
    for (let b = 0; b < 3; b++) addBox(group, [0.1, 0.1, 0.03], [px - 0.2 + b * 0.2, 1.08, pz - 0.405], b === 0 ? redGlow : dark);
    const hose = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.045, 8, 18, Math.PI * 1.42), dark);
    hose.position.set(px + 0.57, 1.03, pz - 0.05); hose.rotation.y = Math.PI / 2; group.add(hose);
    addBox(group, [0.13, 0.36, 0.14], [px + 0.83, 0.92, pz - 0.08], dark);
    addBox(group, [0.18, 0.09, 0.2], [px + 0.83, 1.13, pz - 0.08], red);
  }

  // Shop behind the forecourt: framed glass frontage and visibly stocked lit shelves.
  const shopX = x + 8.0, shopZ = z + 9.5;
  addBox(group, [9.7, 4.0, 6.8], [shopX, 2.0, shopZ], white, true);
  addBox(group, [10.0, 0.28, 7.05], [shopX, 4.08, shopZ], red, true);
  addBox(group, [9.3, 2.65, 0.12], [shopX, 1.95, shopZ - 3.46], dark);
  // Transparent glass pane, mullions and door.
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(8.85, 2.35), glass);
  pane.position.set(shopX, 2.0, shopZ - 3.535); group.add(pane);
  for (const dx of [-4.45, -1.45, 1.5, 4.45]) addBox(group, [0.09, 2.55, 0.1], [shopX + dx, 1.96, shopZ - 3.61], dark);
  addBox(group, [0.08, 2.5, 0.12], [shopX + 2.9, 1.96, shopZ - 3.65], white);
  // Three stocked shelves with colourful product blocks visible through glass.
  const productMats = [0xe84b43, 0xf0bd42, 0x4b9fbd, 0x71a66a, 0xd8dce0].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, emissive: c, emissiveIntensity: 0.12 }));
  for (let level = 0; level < 3; level++) {
    const sy = 0.92 + level * 0.72;
    addBox(group, [7.7, 0.08, 0.55], [shopX - 0.25, sy, shopZ - 2.95], dark);
    for (let item = 0; item < 13; item++) {
      const mat = productMats[(item + level * 2) % productMats.length];
      addBox(group, [0.34, 0.43, 0.34], [shopX - 3.85 + item * 0.6, sy + 0.25, shopZ - 3.0], mat);
    }
  }
  const shopLight = new THREE.PointLight(0xffd79b, 42, 15, 2);
  shopLight.position.set(shopX, 3.25, shopZ - 1.8); addStationLight(shopLight);
  const shopSign = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 0.65), new THREE.MeshBasicMaterial({ color: 0x172b37 }));
  shopSign.position.set(shopX, 4.48, shopZ - 3.57); group.add(shopSign);

  // Broad warm light pools make the canopy illuminate the car and wet forecourt.
  const canopyFill = new THREE.PointLight(0xffe4bd, 105, 42, 1.65);
  canopyFill.position.set(x, 4.35, z + 1.0); addStationLight(canopyFill);
  const frontFill = new THREE.PointLight(0xfff0d7, 65, 34, 1.8);
  frontFill.position.set(x - 1.5, 4.1, z + 7.0); addStationLight(frontFill);
  const redBounce = new THREE.PointLight(0xff2635, 18, 22, 2);
  redBounce.position.set(x, 4.7, z - 5.0); addStationLight(redBounce);

  const finishPose = roadPoseAtDistance(SETTINGS.mission.distanceMetres);
  group.position.copy(finishPose.position).addScaledVector(finishPose.right, 8.5);
  group.quaternion.copy(roadFrameQuaternion(finishPose));
  scene.add(group);
  let stationLightsActive = false;
  function updateForPosition(routeDistance) {
    const nearStation = routeDistance >= SETTINGS.mission.distanceMetres - 280;
    if (nearStation === stationLightsActive) return;
    stationLightsActive = nearStation;
    for (const light of stationLights) light.visible = nearStation;
  }
  return { group, updateForPosition };
}
