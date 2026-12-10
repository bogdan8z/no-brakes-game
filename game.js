(() => {
  'use strict';

  const host = document.getElementById('gameCanvas');
  if (!host || !window.THREE) return;

  const $ = (id) => document.getElementById(id);
  const scoreEl = $('score');
  const bestEl = $('bestScore');
  const bottomBestEl = $('bottomBest');
  const speedValueEl = $('speedValue');
  const speedBarEl = $('speedBar');
  const pickupCountEl = $('pickupCount');
  const topSpeedEl = $('topSpeed');
  const timerValueEl = $('timerValue');
  const weaponStatusEl = $('weaponStatus');
  const fireButton = $('fireButton');
  const frame = $('gameFrame');

  let best = Number(localStorage.getItem('neon-drift-best') || 0);
  let running = false;
  let paused = false;
  let ended = false;
  let score = 0;
  let pickups = 0;
  let worldSpeed = 0;
  let topSpeed = 0;
  let lane = 0;
  let targetLane = 0;
  let spawnClock = 0;
  let pickupClock = 0;
  let audioEnabled = true;
  let audioContext = null;
  let lastTime = 0;
  let elapsed = 0;
  let weaponCooldown = 0;
  let flameTime = 0;
  let animationId = 0;
  const obstacles = [];
  const collectibles = [];
  const projectiles = [];
  const roadSegments = [];
  const particles = [];

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090d19);
  scene.fog = new THREE.FogExp2(0x090d19, 0.026);
  const camera = new THREE.PerspectiveCamera(53, 1, 0.1, 220);
  camera.position.set(0, 6.25, 12.6);
  camera.lookAt(0, 1, -4.7);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  host.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0x9fb8ff, 0x17101f, 1.2));
  const keyLight = new THREE.DirectionalLight(0xd9d5ff, 2.4);
  keyLight.position.set(-4, 11, 7);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);
  const pinkGlow = new THREE.PointLight(0xff378f, 13, 28);
  pinkGlow.position.set(-6, 4, -16);
  scene.add(pinkGlow);
  const blueGlow = new THREE.PointLight(0x536dff, 15, 30);
  blueGlow.position.set(7, 6, -19);
  scene.add(blueGlow);
  const playerGlow = new THREE.PointLight(0x9a62ff, 7, 13);
  playerGlow.position.set(0, 2, 3);
  scene.add(playerGlow);

  const material = (color, roughness = 0.6, metalness = 0.05, extra = {}) => new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...extra
  });
  const roadMat = material(0x171b2b, 0.8, 0.16);
  const shoulderMat = material(0x111526, 0.85, 0.08);
  const railMat = material(0x302242, 0.38, 0.45, {
    emissive: 0x11091c,
    emissiveIntensity: 0.5
  });
  const laneMat = new THREE.MeshBasicMaterial({
    color: 0x9e8ac8,
    transparent: true,
    opacity: 0.29
  });
  const pinkMat = new THREE.MeshBasicMaterial({
    color: 0xff4d9d
  });
  const cyanMat = new THREE.MeshBasicMaterial({
    color: 0x58f4d0
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 220), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.14, -82);
  road.receiveShadow = true;
  scene.add(road);
  const shoulders = new THREE.Mesh(new THREE.PlaneGeometry(48, 220), shoulderMat);
  shoulders.rotation.x = -Math.PI / 2;
  shoulders.position.set(0, -0.17, -82);
  scene.add(shoulders);

  for (let side = -1; side <= 1; side += 2) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.3, 220), railMat);
    rail.position.set(side * 5.83, 0.08, -82);
    scene.add(rail);
    const glowRail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 220), new THREE.MeshBasicMaterial({
      color: side < 0 ? 0x9b59ed : 0x3f82ff
    }));
    glowRail.position.set(side * 5.83, 0.27, -82);
    scene.add(glowRail);
  }

  // Dashed lane markers and roadside lights are recycled to create an endless road.
  for (let i = 0; i < 20; i++) {
    const z = -i * 10 + 4;
    for (const x of [-1.93, 1.93]) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 3.8), laneMat);
      dash.position.set(x, -0.115, z);
      scene.add(dash);
      roadSegments.push({
        mesh: dash,
        length: 200
      });
    }
    for (const side of [-1, 1]) {
      const pole = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.25, 0.08), material(0x27233a, 0.5, 0.4));
      post.position.y = 0.55;
      pole.add(post);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.07, 0.1), new THREE.MeshBasicMaterial({
        color: side < 0 ? 0xc37aff : 0x5c8dff
      }));
      lamp.position.y = 1.2;
      pole.add(lamp);
      const glow = new THREE.PointLight(side < 0 ? 0xb36aff : 0x557dff, 2.1, 6);
      glow.position.y = 1.15;
      pole.add(glow);
      pole.position.set(side * 7.5, 0, z);
      scene.add(pole);
      roadSegments.push({
        mesh: pole,
        length: 200
      });
    }
  }

  // Distant neon skyline silhouettes.
  const cityMat = material(0x13172a, 0.9, 0.08, {
    emissive: 0x090c20,
    emissiveIntensity: 0.9
  });
  const windowMats = [0x482567, 0x1a5367, 0x563150, 0x293e75].map(c => new THREE.MeshBasicMaterial({
    color: c
  }));
  const windowGeometry = new THREE.BoxGeometry(0.24, 0.34, 0.045);
  const cityBuildings = [];
  for (let side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const height = 3 + Math.random() * 10;
      const width = 2 + Math.random() * 3.3;
      const depth = 4 + Math.random() * 5;
      const buildingGroup = new THREE.Group();
      const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), cityMat);
      building.position.y = height / 2 - 0.1;
      buildingGroup.add(building);
      buildingGroup.position.set(side * (9.5 + Math.random() * 5.5), 0, -8 - i * 10 - Math.random() * 5);
      scene.add(buildingGroup);
      cityBuildings.push(buildingGroup);

      // Keep the windows attached to the building as the skyline scrolls past.
      const rows = Math.max(2, Math.floor(height / 0.9));
      const addWindows = (columns, positionForWindow, sideFace = false) => {
        for (let row = 0; row < rows; row++) {
          for (let column = 0; column < columns; column++) {
            if (Math.random() < 0.3) continue;
            const windowMesh = new THREE.Mesh(windowGeometry, windowMats[Math.floor(Math.random() * windowMats.length)]);
            windowMesh.position.copy(positionForWindow(column, row, columns));
            if (sideFace) windowMesh.rotation.y = Math.PI / 2;
            buildingGroup.add(windowMesh);
          }
        }
      };
      const frontColumns = Math.max(2, Math.floor(width / 0.85));
      const sideColumns = Math.max(2, Math.floor(depth / 0.85));
      const windowY = row => 0.35 + row * ((height - 0.7) / Math.max(1, rows - 1));

      // Front and rear facades.
      for (const face of [-1, 1]) {
        addWindows(frontColumns, (column, row, columns) => new THREE.Vector3(
          -width / 2 + ((column + 1) * width) / (columns + 1),
          windowY(row),
          face * (depth / 2 + 0.025)
        ));
      }
      // Left and right facades; rotate each window to sit flat against the wall.
      for (const face of [-1, 1]) {
        addWindows(sideColumns, (column, row, columns) => new THREE.Vector3(
          face * (width / 2 + 0.025),
          windowY(row),
          -depth / 2 + ((column + 1) * depth) / (columns + 1)
        ), true);
      }
    }
  }

  // Glowing horizon haze.
  const horizonMaterial = new THREE.MeshBasicMaterial({
    color: 0x592b88,
    transparent: true,
    opacity: 0.23,
    side: THREE.DoubleSide
  });
  const horizon = new THREE.Mesh(new THREE.PlaneGeometry(45, 12), horizonMaterial);
  horizon.position.set(0, 3, -42);
  scene.add(horizon);

  function createCar(color, emissiveColor, player = false) {
    const group = new THREE.Group();
    const bodyMat = material(color, 0.27, 0.56, {
      emissive: emissiveColor,
      emissiveIntensity: player ? 0.2 : 0.08
    });
    const darkMat = material(0x101521, 0.2, 0.22);
    const glassMat = material(player ? 0x312d53 : 0x263c53, 0.15, 0.38, {
      emissive: player ? 0x1d103c : 0x101c2b,
      emissiveIntensity: 0.5
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.44, 2.35), bodyMat);
    body.position.y = 0.48;
    body.castShadow = true;
    group.add(body);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.17, 0.68), bodyMat);
    hood.position.set(0, 0.76, -0.69);
    group.add(hood);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.91, 0.48, 1.03), glassMat);
    cabin.position.set(0, 0.86, 0.14);
    group.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.08, 0.75), bodyMat);
    roof.position.set(0, 1.11, 0.14);
    group.add(roof);
    for (const x of [-0.68, 0.68]) {
      for (const z of [-0.72, 0.78]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.16, 12), darkMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.3, z);
        group.add(wheel);
      }
    }
    const headlightMat = new THREE.MeshBasicMaterial({
      color: player ? 0xe1dcff : 0xffedbe
    });
    for (const x of [-0.46, 0.46]) {
      const light = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.08, 0.05), headlightMat);
      light.position.set(x, 0.52, -1.19);
      group.add(light);
      if (player) {
        const beam = new THREE.SpotLight(0xd3c7ff, 9, 25, 0.42, 0.7, 1.5);
        beam.position.set(x, 0.7, -1.05);
        beam.target.position.set(x, 0, -12);
        group.add(beam, beam.target);
      }
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.05), new THREE.MeshBasicMaterial({
        color: player ? 0xff3f9b : 0xff574f
      }));
      tail.position.set(x, 0.54, 1.2);
      group.add(tail);
    }
    if (player) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.48, 10), new THREE.MeshBasicMaterial({
        color: 0xff2418,
        transparent: true,
        opacity: 0.95
      }));
      flame.rotation.x = Math.PI / 2;
      flame.position.set(0, 0.55, 1.46);
      flame.visible = false;
      group.add(flame);
      const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.3, 8), new THREE.MeshBasicMaterial({
        color: 0xffaa35,
        transparent: true,
        opacity: 0.95
      }));
      flameCore.rotation.x = Math.PI / 2;
      flameCore.position.set(0, 0.55, 1.43);
      flameCore.visible = false;
      group.add(flameCore);
      group.userData.exhaustFlames = [flame];
      group.userData.exhaustCores = [flameCore];
      if (player) {
        group.remove(flame, flameCore);
        group.userData.exhaustFlames = [];
        group.userData.exhaustCores = [];
        for (const x of [-0.42, 0.42]) {
          const frontFlame = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.3, 8), new THREE.MeshBasicMaterial({
            color: 0xff2418,
            transparent: true,
            opacity: 0.95
          }));
          frontFlame.rotation.x = -Math.PI / 2;
          frontFlame.position.set(x, 0.57, -1.36);
          frontFlame.visible = false;
          group.add(frontFlame);
          const frontCore = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.19, 7), new THREE.MeshBasicMaterial({
            color: 0xffaa35,
            transparent: true,
            opacity: 0.95
          }));
          frontCore.rotation.x = -Math.PI / 2;
          frontCore.position.set(x, 0.57, -1.32);
          frontCore.visible = false;
          group.add(frontCore);
          group.userData.exhaustFlames.push(frontFlame);
          group.userData.exhaustCores.push(frontCore);
        }
      }
      group.userData.bodyMaterial = bodyMat;
      const underglow = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.025, 1.8), new THREE.MeshBasicMaterial({
        color: 0x9e54ff,
        transparent: true,
        opacity: 0.7
      }));
      underglow.position.set(0, 0.19, 0);
      group.add(underglow);
      const glow = new THREE.PointLight(0xa853ff, 4, 5);
      glow.position.set(0, 0.45, 0.25);
      group.add(glow);
    }
    return group;
  }

  const player = createCar(0x9b61ed, 0x4b177d, true);
  player.position.set(0, 0.02, 3.3);
  scene.add(player);

  function createObstacle(laneIndex) {
    const palette = [
      [0xff4a79, 0x6e142c],
      [0xffa847, 0x693616],
      [0x58c9ee, 0x113f66],
      [0xa975ff, 0x3c1a70]
    ];
    const colors = palette[Math.floor(Math.random() * palette.length)];
    const car = createCar(colors[0], colors[1]);
    car.position.set(laneIndex * 1.93, 0, -96);
    scene.add(car);
    const hitFlame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.3, 8), new THREE.MeshBasicMaterial({
      color: 0xff321e,
      transparent: true,
      opacity: 0.95
    }));
    hitFlame.rotation.x = -Math.PI / 2;
    hitFlame.position.set(0, 0.58, -1.35);
    hitFlame.visible = false;
    car.add(hitFlame);
    obstacles.push({
      mesh: car,
      lane: laneIndex,
      hit: false,
      hitFlame,
      hitTimer: 0
    });
  }

  function createPickup(laneIndex) {
    const group = new THREE.Group();
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x62f4d5,
      emissive: 0x1bf2c8,
      emissiveIntensity: 2.1,
      metalness: 0.5,
      roughness: 0.18
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.075, 10, 24), ringMat);
    group.add(ring);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.19, 0), new THREE.MeshBasicMaterial({
      color: 0xe4fff7
    }));
    group.add(core);
    const glow = new THREE.PointLight(0x3fffd0, 2.8, 5);
    group.add(glow);
    group.position.set(laneIndex * 1.93, 1.05, -96);
    scene.add(group);
    collectibles.push({
      mesh: group,
      collected: false
    });
  }

  function resize() {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = width < 500 ? 57 : 53;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  const formatScore = (n) => String(Math.floor(n)).padStart(6, '0').slice(-6);

  function updateBest() {
    bestEl.textContent = formatScore(best);
    bottomBestEl.textContent = formatScore(best);
  }
  updateBest();

  function playTone(frequency, duration = 0.11, type = 'sine', volume = 0.045) {
    if (!audioEnabled) return;
    try {
      audioContext ||= new(window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
      gain.gain.setValueAtTime(volume, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (_) {
      /* Sound is optional when browser audio is unavailable. */ }
  }

  function updateLaneIndicator() {
    document.querySelectorAll('.lane-indicator i').forEach((dot, index) => dot.classList.toggle('active', index === lane + 1));
  }
  updateLaneIndicator();

  function setLane(delta) {
    if (!running || paused) return;
    const next = Math.max(-1, Math.min(1, targetLane + delta));
    if (next !== targetLane) {
      targetLane = next;
      lane = next;
      updateLaneIndicator();
      playTone(280 + (next + 1) * 55, 0.07, 'triangle', 0.025);
    }
  }

  function clearWorld() {
    for (const item of obstacles) scene.remove(item.mesh);
    for (const item of collectibles) scene.remove(item.mesh);
    for (const item of projectiles) scene.remove(item.mesh);
    obstacles.length = 0;
    collectibles.length = 0;
    projectiles.length = 0;
  }

  function showOnly(id) {
    ['startOverlay', 'pauseOverlay', 'gameOverOverlay'].forEach(name => $(name).classList.toggle('hidden', name !== id));
  }

  function updateWeaponHud() {
    const ready = weaponCooldown <= 0;
    timerValueEl.textContent = ready ? 'READY' : `${Math.ceil(weaponCooldown)}s`;
    weaponStatusEl.textContent = ready ? 'SPACE TO FIRE' : 'RECHARGING';
    fireButton.disabled = !ready;
  }

  function fireBall() {
    if (!running || paused || weaponCooldown > 0) return;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x07080b,
        emissive: 0x10131a,
        emissiveIntensity: 0.3,
        metalness: 0.38,
        roughness: 0.22
      })
    );
    mesh.position.set(player.position.x, 1.05, player.position.z - 1.45);
    scene.add(mesh);
    projectiles.push({ mesh });
    weaponCooldown = 10;
    flameTime = 0.24;
    player.userData.exhaustFlames.forEach(flame => { flame.visible = true; });
    player.userData.exhaustCores.forEach(flame => { flame.visible = true; });
    updateWeaponHud();
    playTone(640, 0.16, 'triangle', 0.04);
  }

  function startGame() {
    clearWorld();
    score = 0;
    pickups = 0;
    topSpeed = 0;
    worldSpeed = 0;
    lane = 0;
    targetLane = 0;
    spawnClock = 0.7;
    pickupClock = 2.3;
    elapsed = 0;
    weaponCooldown = 0;
    flameTime = 0;
    player.userData.exhaustFlames.forEach(flame => { flame.visible = false; });
    player.userData.exhaustCores.forEach(flame => { flame.visible = false; });
    updateWeaponHud();
    running = true;
    paused = false;
    ended = false;
    player.position.x = 0;
    player.rotation.z = 0;
    scoreEl.textContent = formatScore(0);
    pickupCountEl.textContent = '00';
    topSpeedEl.innerHTML = '0 <small>km/h</small>';
    speedValueEl.textContent = '00';
    speedBarEl.style.width = '9%';
    $('pauseButton').classList.remove('hidden');
    showOnly(null);
    updateLaneIndicator();
    playTone(520, 0.15, 'sine', 0.035);
    lastTime = performance.now();
  }

  function pauseGame() {
    if (!running || ended) return;
    paused = !paused;
    showOnly(paused ? 'pauseOverlay' : null);
    $('pauseButton').classList.toggle('hidden', paused);
    if (!paused) lastTime = performance.now();
  }

  function endGame() {
    if (ended) return;
    running = false;
    paused = false;
    ended = true;
    $('pauseButton').classList.add('hidden');
    $('finalScore').textContent = formatScore(score);
    if (score > best) {
      best = score;
      localStorage.setItem('neon-drift-best', String(best));
      updateBest();
      $('newBestMessage').innerHTML = '✦ NEW PERSONAL BEST <span>·</span> PRESS <span>ENTER</span> TO GO AGAIN';
    } else {
      $('newBestMessage').innerHTML = 'PRESS <span>ENTER</span> TO TRY AGAIN';
    }
    showOnly('gameOverOverlay');
    playTone(105, 0.48, 'sawtooth', 0.035);
  }

  function burst(position) {
    for (let i = 0; i < 11; i++) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045 + Math.random() * 0.045, 6, 6), new THREE.MeshBasicMaterial({
        color: i % 2 ? 0x64ffda : 0xb68cff,
        transparent: true
      }));
      dot.position.copy(position);
      scene.add(dot);
      particles.push({
        mesh: dot,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3),
        life: 0.6 + Math.random() * 0.3
      });
    }
  }

  function tick(now) {
    animationId = requestAnimationFrame(tick);
    const dt = Math.min((now - (lastTime || now)) / 1000, 0.045);
    lastTime = now;
    if (running && !paused) {
      elapsed += dt;
      if (weaponCooldown > 0) {
        weaponCooldown = Math.max(0, weaponCooldown - dt);
        updateWeaponHud();
      }
      worldSpeed = Math.min(31, 15 + elapsed * 0.24);
      score += worldSpeed * dt * 1.45;
      const shownScore = Math.floor(score);
      scoreEl.textContent = formatScore(shownScore);
      topSpeed = Math.max(topSpeed, Math.round(worldSpeed * 5.2));
      speedValueEl.textContent = String(Math.round(worldSpeed * 3.1)).padStart(2, '0');
      topSpeedEl.innerHTML = `${topSpeed} <small>km/h</small>`;
      speedBarEl.style.width = `${Math.min(100, 13 + (worldSpeed - 15) * 4.3)}%`;

      player.position.x += (targetLane * 1.93 - player.position.x) * Math.min(1, dt * 10);
      player.rotation.z += ((targetLane * -0.12) - player.rotation.z) * Math.min(1, dt * 8);
      player.position.y = 0.02 + Math.sin(elapsed * 9) * 0.018;
      if (flameTime > 0) {
        flameTime = Math.max(0, flameTime - dt);
        const flameVisible = flameTime > 0;
        const flicker = 0.82 + Math.random() * 0.45;
        player.userData.exhaustFlames.forEach(flame => {
          flame.visible = flameVisible;
          flame.scale.set(flicker, flicker, flicker);
        });
        player.userData.exhaustCores.forEach(flame => {
          flame.visible = flameVisible;
          flame.scale.set(flicker, flicker, flicker);
        });
      }
      camera.position.x += (player.position.x * 0.12 - camera.position.x) * dt * 2;
      pinkGlow.intensity = 11 + Math.sin(elapsed * 3) * 2;
      playerGlow.intensity = 6 + Math.sin(elapsed * 8) * 1.3;

      for (const segment of roadSegments) {
        segment.mesh.position.z += worldSpeed * dt;
        if (segment.mesh.position.z > 9) segment.mesh.position.z -= segment.length;
      }
      for (const building of cityBuildings) {
        building.position.z += worldSpeed * dt;
        if (building.position.z > 20) building.position.z -= 200;
      }

      spawnClock -= dt;
      const spawnDelay = Math.max(0.72, 1.47 - elapsed * 0.006);
      if (spawnClock <= 0) {
        const laneIndex = Math.floor(Math.random() * 3) - 1;
        createObstacle(laneIndex);
        if (Math.random() < 0.21 && elapsed > 9) {
          const free = [-1, 0, 1].filter(value => value !== laneIndex);
          createObstacle(free[Math.floor(Math.random() * free.length)]);
        }
        spawnClock = spawnDelay * (0.76 + Math.random() * 0.47);
      }
      pickupClock -= dt;
      if (pickupClock <= 0) {
        createPickup(Math.floor(Math.random() * 3) - 1);
        pickupClock = 2.1 + Math.random() * 2;
      }

      for (let i = projectiles.length - 1; i >= 0; i--) {
        const projectile = projectiles[i];
        projectile.previousZ = projectile.mesh.position.z;
        projectile.mesh.position.z -= 58 * dt;
        if (projectile.mesh.position.z < -112) {
          scene.remove(projectile.mesh);
          projectile.mesh.geometry.dispose();
          projectile.mesh.material.dispose();
          projectiles.splice(i, 1);
        }
      }

      for (const item of obstacles) {
        item.previousZ = item.mesh.position.z;
        item.mesh.position.z += worldSpeed * dt;
      }

      // Find the first car intersected by each shot's full movement this frame.
      // Removing the projectile at contact keeps fast shots from appearing to pass through.
      for (let p = projectiles.length - 1; p >= 0; p--) {
        const projectile = projectiles[p];
        let target = null;
        let firstContact = Infinity;
        let nearestAtStart = -Infinity;
        const hitRadius = 1.45;

        for (const item of obstacles) {
          if (item.hit || Math.abs(projectile.mesh.position.x - item.mesh.position.x) >= 1.05) continue;

          const relativeStart = item.previousZ - projectile.previousZ;
          const relativeEnd = item.mesh.position.z - projectile.mesh.position.z;
          const relativeTravel = relativeEnd - relativeStart;
          let contact = null;

          if (Math.abs(relativeStart) <= hitRadius) {
            contact = 0;
          } else if (relativeStart < -hitRadius && relativeEnd >= -hitRadius && relativeTravel > 0) {
            contact = (-hitRadius - relativeStart) / relativeTravel;
          } else if (relativeStart > hitRadius && relativeEnd <= hitRadius && relativeTravel < 0) {
            contact = (hitRadius - relativeStart) / relativeTravel;
          }

          if (contact === null || contact < 0 || contact > 1) continue;
          const isEarlier = contact < firstContact - 1e-8;
          const isCloserTie = Math.abs(contact - firstContact) <= 1e-8 && relativeStart > nearestAtStart;
          if (isEarlier || isCloserTie) {
            firstContact = contact;
            nearestAtStart = relativeStart;
            target = item;
          }
        }

        if (!target) continue;
        // Remove the ball and the first car it reaches so the lane is clear.
        scene.remove(projectile.mesh);
        projectile.mesh.geometry.dispose();
        projectile.mesh.material.dispose();
        projectiles.splice(p, 1);
        scene.remove(target.mesh);
        const targetIndex = obstacles.indexOf(target);
        if (targetIndex !== -1) obstacles.splice(targetIndex, 1);
      }

      for (let i = obstacles.length - 1; i >= 0; i--) {
        const item = obstacles[i];
        if (item.hit) {
          item.hitTimer -= dt;
          if (item.hitTimer <= 0) {
            scene.remove(item.mesh);
            obstacles.splice(i, 1);
            score += 250;
          }
          continue;
        }
        if (item.mesh.position.z > 1.9 && item.mesh.position.z < 5 && Math.abs(item.mesh.position.x - player.position.x) < 1.24) {
          item.hit = true;
          endGame();
        }
        if (item.mesh.position.z > 11) {
          scene.remove(item.mesh);
          obstacles.splice(i, 1);
        }
      }
      for (let i = collectibles.length - 1; i >= 0; i--) {
        const item = collectibles[i];
        item.mesh.position.z += worldSpeed * dt;
        item.mesh.rotation.y += dt * 2.8;
        item.mesh.rotation.z = Math.sin(elapsed * 2 + i) * 0.17;
        if (!item.collected && Math.abs(item.mesh.position.z - 3.2) < 1.4 && Math.abs(item.mesh.position.x - player.position.x) < 1.18) {
          item.collected = true;
          pickups++;
          pickupCountEl.textContent = String(pickups).padStart(2, '0');
          score += 125;
          burst(item.mesh.position);
          playTone(770, 0.12, 'sine', 0.05);
        }
        if (item.collected || item.mesh.position.z > 10) {
          scene.remove(item.mesh);
          collectibles.splice(i, 1);
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const particle = particles[i];
      particle.life -= dt;
      particle.mesh.position.addScaledVector(particle.velocity, dt);
      particle.mesh.material.opacity = Math.max(0, particle.life);
      if (particle.life <= 0) {
        scene.remove(particle.mesh);
        particle.mesh.geometry.dispose();
        particle.mesh.material.dispose();
        particles.splice(i, 1);
      }
    }
    renderer.render(scene, camera);
  }

  $('playButton').addEventListener('click', startGame);
  $('retryButton').addEventListener('click', startGame);
  $('resumeButton').addEventListener('click', pauseGame);
  $('pauseButton').addEventListener('click', pauseGame);
  $('leftButton').addEventListener('pointerdown', (event) => {
    event.preventDefault();
    setLane(-1);
  });
  $('rightButton').addEventListener('pointerdown', (event) => {
    event.preventDefault();
    setLane(1);
  });
  fireButton.addEventListener('click', fireBall);
  $('soundButton').addEventListener('click', () => {
    audioEnabled = !audioEnabled;
    $('soundLabel').textContent = audioEnabled ? 'SOUND ON' : 'SOUND OFF';
    $('soundButton').setAttribute('aria-label', audioEnabled ? 'Turn sound off' : 'Turn sound on');
  });
  window.addEventListener('keydown', (event) => {
    if (['ArrowLeft', 'ArrowRight', ' ', 'Enter'].includes(event.key)) event.preventDefault();
    if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') setLane(-1);
    if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') setLane(1);
    if (event.code === 'Space') {
      event.preventDefault();
      fireBall();
    }
    if (event.key.toLowerCase() === 'p' || event.key === 'Escape') pauseGame();
    if (event.key === 'Enter' && !running && !paused) startGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running && !paused) pauseGame();
  });
  window.addEventListener('beforeunload', () => cancelAnimationFrame(animationId));
  requestAnimationFrame(tick);
})();
