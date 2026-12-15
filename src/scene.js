import * as THREE from 'three';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const palette = {
  ink: 0x18263a,
  road: 0x344458,
  mint: 0xa6f0cf,
  lime: 0xd3f36b,
  coral: 0xff8c72,
  yellow: 0xffd66b,
  lilac: 0xb5a6ff,
  sky: 0x99d9e8,
};

function standard(color, roughness = 0.7, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
}

function box(width, height, depth, material) {
  return new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
}

function addMesh(parent, geometry, material, position, scale) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (scale) mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeCake() {
  const group = new THREE.Group();
  const icing = standard(0xffe6d7, 0.42);
  const berry = standard(0xf35778, 0.35);
  const cream = standard(0xfff8dd, 0.35);

  const base = addMesh(group, new THREE.CylinderGeometry(0.78, 0.85, 0.44, 32), standard(0xffb48a, 0.43), [0, 0, 0]);
  base.castShadow = true;
  addMesh(group, new THREE.CylinderGeometry(0.64, 0.7, 0.38, 32), icing, [0, 0.4, 0]);
  addMesh(group, new THREE.CylinderGeometry(0.47, 0.52, 0.34, 32), standard(0xb9edcf, 0.4), [0, 0.76, 0]);

  const dollops = new THREE.Group();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2;
    addMesh(dollops, new THREE.SphereGeometry(0.105, 12, 10), i % 2 ? cream : berry, [Math.cos(angle) * 0.48, 0.63, Math.sin(angle) * 0.48]);
  }
  group.add(dollops);
  addMesh(group, new THREE.SphereGeometry(0.13, 16, 12), berry, [0, 1.02, 0]);

  const candle = new THREE.Group();
  addMesh(candle, new THREE.CylinderGeometry(0.045, 0.05, 0.31, 10), standard(0x75b9ff, 0.42), [0, 1.2, 0]);
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffd86b })
  );
  flame.position.set(0, 1.39, 0);
  candle.add(flame);
  group.add(candle);
  group.userData.flame = flame;
  return group;
}

function makeCart() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const chassis = addMesh(body, new THREE.BoxGeometry(1.9, 0.43, 2.45), standard(0x61d6bd, 0.38), [0, 0.7, 0]);
  chassis.castShadow = true;
  const front = addMesh(body, new THREE.BoxGeometry(1.35, 0.33, 0.42), standard(0xffd66b, 0.33), [0, 0.78, -1.12]);
  front.castShadow = true;
  addMesh(body, new THREE.BoxGeometry(0.14, 0.54, 0.14), standard(0x274559, 0.45), [-0.62, 1.04, -0.5]);
  addMesh(body, new THREE.BoxGeometry(0.14, 0.54, 0.14), standard(0x274559, 0.45), [0.62, 1.04, -0.5]);
  addMesh(body, new THREE.BoxGeometry(1.4, 0.12, 0.12), standard(0x274559, 0.45), [0, 1.3, -0.5]);

  const wheelMat = standard(0x233145, 0.6);
  const hubMat = standard(0xfff0cc, 0.38, { metalness: 0.12 });
  const wheels = [];
  for (const x of [-0.91, 0.91]) {
    for (const z of [-0.78, 0.78]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.18, 20), wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.39, z);
      wheel.castShadow = true;
      body.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.195, 16), hubMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.39, z);
      body.add(hub);
      wheels.push(wheel, hub);
    }
  }

  const cake = makeCake();
  cake.position.set(0, 0.97, 0.1);
  body.add(cake);

  // A soft contact shadow is much cheaper than another real-time shadow pass.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 28),
    new THREE.MeshBasicMaterial({ color: 0x102234, transparent: true, opacity: 0.28, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.025, 0);
  root.add(shadow);

  root.userData.body = body;
  root.userData.cake = cake;
  root.userData.wheels = wheels;
  root.userData.shadow = shadow;
  return root;
}

function createObstacle(kind) {
  const group = new THREE.Group();
  if (kind === 'puddle') {
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 24),
      new THREE.MeshStandardMaterial({ color: 0x68cde0, roughness: 0.22, metalness: 0.1, transparent: true, opacity: 0.83 })
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.y = 0.08;
    puddle.scale.set(1, 0.52, 1);
    group.add(puddle);
    const splash = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.045, 6, 24), standard(0xb3f4f4, 0.25));
    splash.rotation.x = Math.PI / 2;
    splash.position.y = 0.1;
    group.add(splash);
  } else if (kind === 'ramp') {
    const ramp = addMesh(group, new THREE.BoxGeometry(1.65, 0.36, 1.4), standard(0xff9a66, 0.52), [0, 0.2, 0]);
    ramp.rotation.x = -0.16;
    addMesh(group, new THREE.BoxGeometry(1.2, 0.07, 0.16), standard(0xffd66b, 0.42), [0, 0.4, -0.32]);
  } else if (kind === 'treat') {
    const donut = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.17, 10, 22), standard(0xf8b6d5, 0.34));
    donut.rotation.x = Math.PI / 2;
    donut.position.y = 0.68;
    donut.castShadow = true;
    group.add(donut);
    addMesh(group, new THREE.SphereGeometry(0.12, 10, 8), standard(0xffd66b, 0.35), [0, 1.12, 0]);
    for (let i = 0; i < 3; i += 1) {
      const sprinkle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.035), standard(i % 2 ? 0x7dc7ff : 0xa6f0cf, 0.45));
      sprinkle.position.set((i - 1) * 0.18, 0.81 + i * 0.04, 0.04);
      group.add(sprinkle);
    }
  } else {
    const cone = addMesh(group, new THREE.ConeGeometry(0.47, 1.1, 8), standard(0xff855f, 0.58), [0, 0.57, 0]);
    cone.rotation.y = Math.PI / 8;
    addMesh(group, new THREE.CylinderGeometry(0.52, 0.52, 0.13, 12), standard(0xf5d58b, 0.66), [0, 0.1, 0]);
    addMesh(group, new THREE.CylinderGeometry(0.32, 0.36, 0.13, 8), standard(0xfff0cc, 0.62), [0, 0.55, 0]);
  }
  group.traverse((child) => {
    if (child.isMesh) child.castShadow = true;
  });
  return group;
}

export function createScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bdce5);
  scene.fog = new THREE.Fog(0x9bdce5, 38, 92);

  const camera = new THREE.PerspectiveCamera(43, 1, 0.1, 180);
  camera.position.set(3.5, 7.5, 9);
  camera.lookAt(0, 1.3, -1.8);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xe4fbff, 0x485167, 2.05));
  const sun = new THREE.DirectionalLight(0xfff2d6, 3.2);
  sun.position.set(-7, 13, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 48;
  sun.shadow.bias = -0.0007;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x9bcaff, 0.75);
  fill.position.set(8, 5, -12);
  scene.add(fill);

  const groundMat = standard(0x7cb99d, 0.96);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 180), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.12, -38);
  ground.receiveShadow = true;
  scene.add(ground);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(8.7, 180), standard(0x465368, 0.9));
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -38);
  road.receiveShadow = true;
  scene.add(road);

  const curbMat = standard(0xffd686, 0.76);
  for (const x of [-4.47, 4.47]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.21, 180), curbMat);
    curb.position.set(x, 0.06, -38);
    curb.receiveShadow = true;
    scene.add(curb);
  }

  const stripeMat = standard(0xd1d8ce, 0.9);
  const stripeGroup = new THREE.Group();
  const stripeInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.075, 0.025, 2.1), stripeMat, 48);
  const instanceHelper = new THREE.Object3D();
  let stripeIndex = 0;
  for (const x of [-1.45, 1.45]) {
    for (let i = 0; i < 24; i += 1) {
      instanceHelper.position.set(x, 0.02, 14 - i * 6.2);
      instanceHelper.updateMatrix();
      stripeInstances.setMatrixAt(stripeIndex++, instanceHelper.matrix);
    }
  }
  stripeInstances.instanceMatrix.needsUpdate = true;
  stripeInstances.castShadow = false;
  stripeGroup.add(stripeInstances);
  scene.add(stripeGroup);

  const curbDots = new THREE.Group();
  const lampMat = standard(0xffffff, 0.25, { emissive: 0x262114, emissiveIntensity: 0.55 });
  const lampInstances = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 8, 6), lampMat, 84);
  let lampIndex = 0;
  for (let i = 0; i < 42; i += 1) {
    const z = 12 - i * 3.8;
    for (const x of [-4.9, 4.9]) {
      instanceHelper.position.set(x, 0.33, z);
      instanceHelper.updateMatrix();
      lampInstances.setMatrixAt(lampIndex, instanceHelper.matrix);
      lampInstances.setColorAt(lampIndex, new THREE.Color(i % 2 ? 0xffa87d : 0xb7f3d9));
      lampIndex += 1;
    }
  }
  lampInstances.instanceMatrix.needsUpdate = true;
  if (lampInstances.instanceColor) lampInstances.instanceColor.needsUpdate = true;
  lampInstances.castShadow = false;
  curbDots.add(lampInstances);
  scene.add(curbDots);

  // Tiny pastel buildings make the road read as a miniature toy town.
  const buildingMats = [0xf8a18e, 0xf2d276, 0x81d0c0, 0xb4a6ed, 0x91c8ed].map((c) => standard(c, 0.82));
  const roofMats = [0x34506b, 0x51465f, 0x425a60].map((c) => standard(c, 0.8));
  const windowMat = standard(0xffe7a2, 0.34, { emissive: 0x4a2d0b, emissiveIntensity: 0.24 });
  const windowInstances = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.34, 0.045), windowMat, 225);
  let windowIndex = 0;
  let seed = 19373;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 25; i += 1) {
    const side = i % 2 ? 1 : -1;
    const z = 9 - i * 4.3;
    const width = 2.1 + random() * 1.8;
    const height = 2.4 + random() * 5.4;
    const depth = 2 + random() * 2.2;
    const x = side * (7.4 + random() * 2.1);
    const building = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), buildingMats[i % buildingMats.length]);
    body.position.y = height / 2 - 0.04;
    body.castShadow = false;
    body.receiveShadow = true;
    building.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.22, depth + 0.14), roofMats[i % roofMats.length]);
    roof.position.y = height + 0.06;
    roof.castShadow = false;
    building.add(roof);

    for (let row = 0; row < Math.min(3, Math.floor(height / 1.4)); row += 1) {
      for (let col = -1; col <= 1; col += 1) {
        instanceHelper.position.set(x + col * 0.48, 0.78 + row * 1.02, z + (side < 0 ? depth / 2 + 0.026 : -depth / 2 - 0.026));
        instanceHelper.updateMatrix();
        windowInstances.setMatrixAt(windowIndex++, instanceHelper.matrix);
      }
    }
    building.position.set(x, 0, z);
    scene.add(building);
  }
  windowInstances.count = windowIndex;
  windowInstances.instanceMatrix.needsUpdate = true;
  windowInstances.castShadow = false;
  scene.add(windowInstances);

  const banner = new THREE.Group();
  const postMat = standard(0x41586c, 0.75);
  for (const x of [-4.1, 4.1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 5.3, 10), postMat);
    post.position.set(x, 2.65, -24);
    banner.add(post);
  }
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.18, 0.18), standard(0xffd66b, 0.55));
  crossbar.position.set(0, 5.25, -24);
  banner.add(crossbar);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1, 0.22), standard(0x1d3d4d, 0.58));
  sign.position.set(0, 4.57, -24);
  banner.add(sign);
  scene.add(banner);

  const cart = makeCart();
  scene.add(cart);
  const obstacleObjects = new Map();
  const confetti = [];
  let lastState = null;

  const resize = () => {
    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize, { passive: true });
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  resizeObserver?.observe(container);

  function update(state, now = performance.now()) {
    if (!state) return;
    lastState = state;
    const distance = state.distance || 0;
    const lane = clamp(state.lane || 0, -2.5, 2.5);
    const speed = state.speed || 0;
    cart.position.set(lane, 0, 0);
    cart.userData.body.rotation.z = clamp(state.wobble || 0, -1.4, 1.4) * 0.12;
    cart.userData.body.rotation.x = Math.sin(now * 0.006) * 0.018 + (state.isBoosting ? -0.045 : 0);
    cart.userData.cake.rotation.z = Math.sin(now * 0.005) * 0.025 + clamp(state.wobble || 0, 0, 1.4) * 0.34;
    cart.userData.cake.rotation.x = Math.sin(now * 0.004 + 1) * 0.025;
    cart.userData.shadow.scale.setScalar(1 + Math.min(speed / 40, 0.18));
    for (const wheel of cart.userData.wheels) wheel.rotation.x = distance * 0.95;
    const flame = cart.userData.cake.userData.flame;
    if (flame) flame.scale.set(0.82 + Math.sin(now * 0.02) * 0.17, 1 + Math.sin(now * 0.018) * 0.28, 0.82 + Math.cos(now * 0.016) * 0.17);

    stripeGroup.position.z = distance % 6.2;
    curbDots.position.z = distance % 3.8;

    const active = new Set();
    for (const obstacle of state.obstacles || []) {
      const relative = obstacle.at - distance;
      if (relative < -6 || relative > 55) continue;
      active.add(obstacle.id);
      let object = obstacleObjects.get(obstacle.id);
      if (!object) {
        object = createObstacle(obstacle.kind);
        obstacleObjects.set(obstacle.id, object);
        scene.add(object);
      }
      object.visible = !obstacle.hit;
      object.position.set(obstacle.lane, 0, -relative);
      if (obstacle.kind === 'puddle') object.rotation.y = Math.sin(now * 0.002 + obstacle.at) * 0.12;
    }
    for (const [id, object] of obstacleObjects) {
      if (!active.has(id)) {
        scene.remove(object);
        object.traverse((child) => {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
            else child.material.dispose();
          }
        });
        obstacleObjects.delete(id);
      }
    }

    if (state.lastEvent?.id && state.lastEvent.id !== update.lastEventId) {
      update.lastEventId = state.lastEvent.id;
      if (state.lastEvent.type === 'hit' || state.lastEvent.type === 'save') spawnConfetti(state.lastEvent.type === 'save' ? 0xa6f0cf : 0xff8c72);
      if (state.lastEvent.type === 'pickup') spawnConfetti(0xffd66b);
    }
    updateConfetti(now);
    renderer.render(scene, camera);
  }

  function spawnConfetti(color) {
    for (let i = 0; i < 11; i += 1) {
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
      const piece = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.045), material);
      piece.position.set(cart.position.x + (Math.random() - 0.5) * 2, 1.2 + Math.random() * 1.5, -Math.random() * 2);
      piece.userData.velocity = new THREE.Vector3((Math.random() - 0.5) * 3, 2 + Math.random() * 2, -Math.random() * 2);
      piece.userData.createdAt = performance.now();
      scene.add(piece);
      confetti.push(piece);
    }
  }

  function updateConfetti(now) {
    for (let i = confetti.length - 1; i >= 0; i -= 1) {
      const piece = confetti[i];
      const age = (now - piece.userData.createdAt) / 1000;
      if (age > 0.85) {
        scene.remove(piece);
        piece.geometry.dispose();
        piece.material.dispose();
        confetti.splice(i, 1);
        continue;
      }
      piece.position.addScaledVector(piece.userData.velocity, 1 / 60);
      piece.userData.velocity.y -= 5 / 60;
      piece.rotation.x += 0.08;
      piece.rotation.y += 0.12;
      piece.material.opacity = 1 - age / 0.85;
    }
  }

  let disposed = false;
  let frame = 0;
  const renderLoop = (now) => {
    if (disposed) return;
    if (lastState) update(lastState, now);
    else renderer.render(scene, camera);
    frame = requestAnimationFrame(renderLoop);
  };
  frame = requestAnimationFrame(renderLoop);

  function dispose() {
    disposed = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', resize);
    resizeObserver?.disconnect();
    renderer.dispose();
    container.replaceChildren();
  }

  function setState(state) {
    if (state) lastState = state;
  }

  return { update, setState, dispose, renderer, scene };
}
