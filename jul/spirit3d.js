/**
 * Levande procedurell 3D-Swish-ande i Three.js (ORDER #012, 0 externa .glb-filer).
 * Dynamisk import av Three.js via jsDelivr (~2,5 s timeout) med 100 % automatisk
 * fallback till 4-posiga jul/spirit.js om WebGL saknas, tappas eller CDN inte svarar.
 */
import { createSpiritActor } from './spirit.js';

const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
const LOAD_TIMEOUT_MS = 2500;
let threePromise = null;

function hasWebGL() {
  try {
    if (typeof document === 'undefined' || typeof window === 'undefined') return false;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function loadThree() {
  if (threePromise) return threePromise;
  if (!hasWebGL()) return Promise.reject(new Error('No WebGL'));
  threePromise = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('Three.js load timeout'));
    }, LOAD_TIMEOUT_MS);
    import(THREE_CDN)
      .then((mod) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(mod);
      })
      .catch((err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
  });
  return threePromise;
}

/**
 * Skapar en levande 3D-ande i `container` (med omedelbar, sömlös 2D-fallback tills Three.js är redo
 * eller permanent om WebGL/CDN saknas).
 */
export function createSpirit3D(container, opts = {}) {
  const state = {
    mood: opts.mood || 'idle',
    nx: 0.5,
    ny: 0.46,
    depth: 1,
    px: null,
    py: null,
    visible: true,
    alpha: 1,
    scale: 1,
    disposed: false,
    is3D: false,
    reactType: null,
    reactTimer: 0,
    facingVelX: 0,
    lastNx: 0.5,
    lastNy: 0.46,
    blinkTimer: 2.2,
    blinkAmt: 0,
  };

  // Starta med 2D-fallback så scenen aldrig visar tomt under laddning eller i miljöer utan WebGL
  let fallback = createSpiritActor(container, {
    mood: state.mood,
    audio: opts.audio,
    size: opts.size || 124,
    className: 'spirit3d-fallback' + (opts.className ? ' ' + opts.className : ''),
  });
  fallback.el.style.zIndex = '8';

  let canvas = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let raf = 0;
  let resizeHandler = null;
  let ctxLostHandler = null;

  function syncFallback() {
    if (!fallback) return;
    fallback.el.style.display = state.visible && !state.is3D ? '' : 'none';
    fallback.el.style.opacity = String(Math.max(0, Math.min(1, state.alpha)));
    const w = (container?.clientWidth) || (typeof innerWidth === 'number' ? innerWidth : 390);
    const h = (container?.clientHeight) || (typeof innerHeight === 'number' ? innerHeight : 844);
    const x = state.px !== null ? state.px : state.nx * w;
    const y = state.py !== null ? state.py : state.ny * h;
    fallback.setPosition(x, y);
    const baseSize = (opts.size || 124) * state.scale * Math.max(0.45, Math.min(2.4, state.depth));
    fallback.el.style.setProperty('--sp-size', `${baseSize.toFixed(1)}px`);
  }
  syncFallback();

  function enableFallbackFrom3D() {
    state.is3D = false;
    if (canvas) {
      canvas.style.display = 'none';
    }
    if (!fallback && !state.disposed && container) {
      fallback = createSpiritActor(container, {
        mood: state.mood === 'struggle' ? 'shock' : state.mood,
        audio: opts.audio,
        size: opts.size || 124,
        className: 'spirit3d-fallback' + (opts.className ? ' ' + opts.className : ''),
      });
      fallback.el.style.zIndex = '8';
    }
    syncFallback();
  }

  function buildProceduralSpirit(THREE) {
    const root = new THREE.Group();

    // 1. Droppformad självlysande smaragd-turkos 3D-kropp (LatheGeometry)
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18; // 0 = botten, 1 = topp
      const y = (u - 0.45) * 1.35;
      const r = Math.sin(u * Math.PI) * (0.58 - 0.16 * u) * (u < 0.25 ? 0.72 + u * 1.12 : 1);
      pts.push(new THREE.Vector2(Math.max(0.01, r), y));
    }
    const bodyGeo = new THREE.LatheGeometry(pts, 28);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x26e8a6,
      emissive: 0x0b7a5a,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.08,
      transmission: 0.32,
      thickness: 0.7,
      transparent: true,
      opacity: 0.88,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    root.add(bodyMesh);

    // Yttre rim-glow-aura
    const auraGeo = new THREE.LatheGeometry(pts, 20);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0x7dffcf,
      transparent: true,
      opacity: 0.18,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    auraMesh.scale.setScalar(1.13);
    root.add(auraMesh);

    // 2. Roterande 3D-guldsnurra (Swish-spiral) inne i magen
    const spiralPts = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 3.6;
      const rad = 0.06 + (i / 40) * 0.22;
      spiralPts.push(new THREE.Vector3(Math.cos(a) * rad, (i / 40 - 0.5) * 0.36, Math.sin(a) * rad));
    }
    const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
    const spiralGeo = new THREE.TubeGeometry(spiralCurve, 36, 0.032, 8, false);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd25a,
      emissive: 0xc97b12,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.2,
    });
    const spiralMesh = new THREE.Mesh(spiralGeo, goldMat);
    spiralMesh.position.set(0, -0.04, 0.08);
    root.add(spiralMesh);

    // 3. Fysikstyrd flersegments 3D-svans (5 leder)
    const tailSegments = [];
    let parentJoint = root;
    for (let i = 0; i < 5; i++) {
      const joint = new THREE.Group();
      joint.position.set(0, i === 0 ? -0.58 : -0.19, i === 0 ? -0.05 : -0.03);
      const rTop = 0.22 * (1 - i * 0.16);
      const rBot = Math.max(0.02, 0.18 * (1 - (i + 1) * 0.16));
      const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 0.22, 12), bodyMat);
      segMesh.position.y = -0.1;
      joint.add(segMesh);
      parentJoint.add(joint);
      tailSegments.push({ joint, rx: 0, rz: 0, vx: 0, vz: 0 });
      parentJoint = joint;
    }

    // 4. Stora blanka 3D-ögon med blinkande ögonlock & pupiller som följer kameran
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(0, 0.17, 0.42);
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.05 });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0b1622, roughness: 0.05, metalness: 0.2 });
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x1ac78d, roughness: 0.3 });
    const eyes = [];
    for (const side of [-1, 1]) {
      const socket = new THREE.Group();
      socket.position.set(side * 0.17, 0, 0);
      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), whiteMat);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), pupilMat);
      pupil.position.set(0, 0, 0.088);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(0.025, 0.03, 0.13);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), lidMat);
      lid.rotation.x = -Math.PI * 0.55;
      socket.add(eyeball, pupil, glint, lid);
      eyeGroup.add(socket);
      eyes.push({ socket, pupil, lid, side });
    }
    root.add(eyeGroup);

    // 5. Röd sammets-tomteluva med fluffig vit bräm & fysikstyrd dinglande guldklocka
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 0.58, -0.02);
    const brim = new THREE.Mesh(
      new THREE.TorusGeometry(0.36, 0.11, 12, 24),
      new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.85, metalness: 0.02 })
    );
    brim.rotation.x = Math.PI / 2;
    hatGroup.add(brim);

    const redMat = new THREE.MeshStandardMaterial({ color: 0xd9232e, roughness: 0.72, metalness: 0.04 });
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.72, 20), redMat);
    hatCone.position.set(0.06, 0.34, -0.04);
    hatCone.rotation.z = -0.22;
    hatGroup.add(hatCone);

    const bellPivot = new THREE.Group();
    bellPivot.position.set(0.18, 0.68, -0.05);
    const bellStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 8), redMat);
    bellStem.position.y = -0.06;
    const bellBall = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), goldMat);
    bellBall.position.y = -0.15;
    bellPivot.add(bellStem, bellBall);
    hatGroup.add(bellPivot);
    root.add(hatGroup);

    // 6. Små flytande 3D-händer
    const handGeo = new THREE.SphereGeometry(0.11, 14, 12);
    handGeo.scale(1.15, 0.85, 0.9);
    const leftHand = new THREE.Mesh(handGeo, bodyMat);
    const rightHand = new THREE.Mesh(handGeo, bodyMat);
    leftHand.position.set(-0.62, -0.02, 0.18);
    rightHand.position.set(0.62, -0.02, 0.18);
    root.add(leftHand, rightHand);

    // 7. Kretsande 3D-guldstjärnor + dizzy-stjärngloria ovanför luvan
    const starGeo = new THREE.OctahedronGeometry(0.065, 0);
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffe484,
      emissive: 0xffb72b,
      emissiveIntensity: 0.8,
      metalness: 0.7,
      roughness: 0.15,
    });
    const orbitStars = [];
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(starGeo, starMat);
      root.add(s);
      orbitStars.push({ mesh: s, phase: (i / 4) * Math.PI * 2, rad: 0.76 + (i % 2) * 0.14 });
    }

    const dizzyHalo = new THREE.Group();
    dizzyHalo.position.set(0, 1.08, 0);
    dizzyHalo.visible = false;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), starMat);
      s.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
      dizzyHalo.add(s);
    }
    root.add(dizzyHalo);

    // Gnistor vid shock-reaktion
    const sparks = [];
    const sparkGeo = new THREE.OctahedronGeometry(0.045, 0);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(sparkGeo, starMat);
      m.visible = false;
      root.add(m);
      sparks.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    return {
      root,
      bodyMat,
      auraMat,
      spiralMesh,
      tailSegments,
      eyes,
      hatGroup,
      bellPivot,
      leftHand,
      rightHand,
      orbitStars,
      dizzyHalo,
      sparks,
      bellAngleZ: 0,
      bellVelZ: 0,
      hatHop: 0,
      recoilZ: 0,
    };
  }

  let rig = null;

  function triggerSparks() {
    if (!rig) return;
    for (const sp of rig.sparks) {
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.3) * 2.2;
      const speed = 1.6 + Math.random() * 1.8;
      sp.mesh.position.set(0, 0.1, 0.2);
      sp.vx = Math.cos(a) * speed;
      sp.vy = elev * speed * 0.65;
      sp.vz = Math.sin(a) * speed * 0.7;
      sp.life = 0.55;
      sp.mesh.visible = true;
    }
  }

  loadThree()
    .then((THREE) => {
      if (state.disposed || !container) return;
      canvas = document.createElement('canvas');
      canvas.className = 'spirit3d-canvas';
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:8;display:block';
      container.appendChild(canvas);

      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
      camera.position.set(0, 0, 7.2);

      // Mjuk, varm julbelysning + kall rim-light
      scene.add(new THREE.AmbientLight(0xd9fff0, 0.85));
      const keyLight = new THREE.DirectionalLight(0xffe7b8, 1.5);
      keyLight.position.set(2.5, 3.8, 4.5);
      scene.add(keyLight);
      const rimLight = new THREE.PointLight(0x4effc2, 2.2, 12);
      rimLight.position.set(-2.5, 1.4, -2.5);
      scene.add(rimLight);

      rig = buildProceduralSpirit(THREE);
      scene.add(rig.root);

      const fit = () => {
        if (!renderer || !camera || !container) return;
        const w = Math.max(1, container.clientWidth || innerWidth || 390);
        const h = Math.max(1, container.clientHeight || innerHeight || 844);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      fit();
      resizeHandler = fit;
      window.addEventListener('resize', fit);

      ctxLostHandler = (e) => {
        e.preventDefault();
        enableFallbackFrom3D();
      };
      canvas.addEventListener('webglcontextlost', ctxLostHandler);

      // Byt sömlöst till 3D-läge
      state.is3D = true;
      if (fallback) fallback.el.style.display = 'none';

      let last = performance.now();
      let elapsed = 0;

      const tick = (now) => {
        if (state.disposed) return;
        raf = requestAnimationFrame(tick);
        if (!state.is3D || !renderer || !rig) return;

        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        elapsed += dt;

        rig.root.visible = state.visible && state.alpha > 0.01;
        if (!rig.root.visible) {
          renderer.clear();
          return;
        }

        const w = Math.max(1, container.clientWidth || innerWidth || 390);
        const h = Math.max(1, container.clientHeight || innerHeight || 844);
        const nx = state.px !== null ? state.px / w : state.nx;
        const ny = state.py !== null ? state.py / h : state.ny;

        // Hastighet för svans-, klock- & svängfysik
        const vx = (nx - state.lastNx) / Math.max(0.016, dt);
        const vy = (ny - state.lastNy) / Math.max(0.016, dt);
        state.lastNx = nx;
        state.lastNy = ny;
        state.facingVelX += (Math.max(-2.5, Math.min(2.5, vx)) - state.facingVelX) * Math.min(1, dt * 8);

        // Skärmkoordinater -> 3D-värld vid z=0
        const visH = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
        const visW = visH * camera.aspect;
        const worldX = (nx - 0.5) * visW;
        const worldY = (0.5 - ny) * visH;

        const mood = state.mood;
        const bobAmp = mood === 'laugh' ? 0.14 : mood === 'struggle' ? 0.09 : 0.075;
        const bobFreq = mood === 'laugh' ? 9.5 : mood === 'struggle' ? 14 : 3.2;
        const bobY = Math.sin(elapsed * bobFreq) * bobAmp;
        const struggleX = mood === 'struggle' ? Math.sin(elapsed * 16) * 0.18 : 0;

        rig.recoilZ *= Math.pow(0.04, dt);
        rig.hatHop *= Math.pow(0.03, dt);

        rig.root.position.set(worldX + struggleX, worldY + bobY, -rig.recoilZ);
        const targetScale = 0.72 * state.scale * Math.max(0.35, Math.min(2.4, state.depth));
        rig.root.scale.setScalar(targetScale);

        // Vänd in i rörelseriktningen + vackla vid dizzy/struggle
        const yawTarget = Math.max(-0.55, Math.min(0.55, state.facingVelX * 0.35)) + (mood === 'struggle' ? Math.sin(elapsed * 12) * 0.32 : 0);
        const rollTarget = -state.facingVelX * 0.18 + (mood === 'dizzy' ? Math.sin(elapsed * 5.2) * 0.24 : 0);
        rig.root.rotation.y += (yawTarget - rig.root.rotation.y) * Math.min(1, dt * 9);
        rig.root.rotation.z += (rollTarget - rig.root.rotation.z) * Math.min(1, dt * 9);
        rig.root.rotation.x = mood === 'shock' ? -0.22 : Math.sin(elapsed * 2.4) * 0.06;

        // Swish-spiral inne i magen
        rig.spiralMesh.rotation.y += dt * (mood === 'struggle' ? 6.5 : mood === 'laugh' ? 4.2 : 2.1);
        rig.spiralMesh.rotation.z = Math.sin(elapsed * 2.5) * 0.22;

        // Opacitet / färgton efter humör
        rig.bodyMat.opacity = 0.88 * state.alpha;
        rig.auraMat.opacity = (mood === 'shock' ? 0.36 : 0.18) * state.alpha;
        rig.bodyMat.emissive.setHex(mood === 'shock' ? 0xc29818 : mood === 'dizzy' ? 0x1b6ea8 : 0x0b7a5a);

        // Fysikstyrd flersegmentssvans (fjäderfysik)
        let prevX = -state.facingVelX * 0.35;
        let prevZ = Math.sin(elapsed * 4.2) * 0.14 + Math.max(-0.4, Math.min(0.4, vy * 0.15));
        for (let i = 0; i < rig.tailSegments.length; i++) {
          const seg = rig.tailSegments[i];
          const k = 28 - i * 3;
          const damp = 0.84;
          const targetZ = prevX * (0.45 + i * 0.12) + Math.sin(elapsed * 5.2 - i * 0.7) * 0.12;
          const targetX = prevZ * (0.35 + i * 0.1);
          seg.vz = (seg.vz + (targetZ - seg.rz) * k * dt) * damp;
          seg.vx = (seg.vx + (targetX - seg.rx) * k * dt) * damp;
          seg.rz = Math.max(-0.7, Math.min(0.7, seg.rz + seg.vz * dt));
          seg.rx = Math.max(-0.6, Math.min(0.6, seg.rx + seg.vx * dt));
          seg.joint.rotation.z = seg.rz;
          seg.joint.rotation.x = seg.rx;
          prevX = seg.rz;
          prevZ = seg.rx;
        }

        // Ögon som följer kameran + naturligt blinkande + humör-kisning
        state.blinkTimer -= dt;
        if (state.blinkTimer <= 0) {
          state.blinkAmt = 1;
          state.blinkTimer = 2.4 + Math.random() * 2.8;
        } else if (state.blinkAmt > 0) {
          state.blinkAmt = Math.max(0, state.blinkAmt - dt * 7);
        }
        const squint = mood === 'laugh' ? 0.45 : mood === 'shock' ? -0.15 : 0;
        const lidClose = Math.max(0, Math.min(1, state.blinkAmt + squint));
        const lookX = Math.max(-0.045, Math.min(0.045, -worldX * 0.015));
        const lookY = Math.max(-0.04, Math.min(0.04, -worldY * 0.015));
        for (const e of rig.eyes) {
          if (mood === 'dizzy') {
            e.pupil.position.x = Math.cos(elapsed * 9 + e.side) * 0.042;
            e.pupil.position.y = Math.sin(elapsed * 9 + e.side) * 0.042;
          } else {
            e.pupil.position.x = lookX;
            e.pupil.position.y = lookY;
          }
          e.lid.rotation.x = -Math.PI * 0.58 + lidClose * Math.PI * 0.52;
        }

        // Luva & fjäderfysik för dinglande guldklocka
        rig.hatGroup.position.y = 0.58 + rig.hatHop;
        const bellForce = -state.facingVelX * 1.4 - rig.bellAngleZ * 26 + (mood === 'shock' ? Math.sin(elapsed * 32) * 8 : 0);
        rig.bellVelZ = (rig.bellVelZ + bellForce * dt) * 0.9;
        rig.bellAngleZ = Math.max(-1.0, Math.min(1.0, rig.bellAngleZ + rig.bellVelZ * dt));
        rig.bellPivot.rotation.z = rig.bellAngleZ;

        // Små flytande 3D-händer efter humör
        if (mood === 'laugh') {
          rig.leftHand.position.set(-0.62, 0.06 + Math.sin(elapsed * 12) * 0.14, 0.28);
          rig.rightHand.position.set(0.62, 0.16 + Math.cos(elapsed * 12) * 0.16, 0.32);
        } else if (mood === 'shock') {
          rig.leftHand.position.set(-0.56, 0.42, 0.24);
          rig.rightHand.position.set(0.56, 0.42, 0.24);
        } else if (mood === 'dizzy') {
          rig.leftHand.position.set(-0.44 + Math.sin(elapsed * 18) * 0.05, 0.14, 0.34);
          rig.rightHand.position.set(0.44 - Math.sin(elapsed * 18) * 0.05, 0.14, 0.34);
        } else if (mood === 'struggle') {
          rig.leftHand.position.set(-0.74, -0.08 + Math.sin(elapsed * 16) * 0.12, 0.22);
          rig.rightHand.position.set(0.74, -0.08 - Math.sin(elapsed * 16) * 0.12, 0.22);
        } else {
          rig.leftHand.position.set(-0.62, -0.02 + Math.sin(elapsed * 3.4) * 0.07, 0.2);
          rig.rightHand.position.set(0.62, -0.02 + Math.cos(elapsed * 3.4) * 0.07, 0.2);
        }

        // Kretsande 3D-guldstjärnor & dizzy-gloria
        for (const st of rig.orbitStars) {
          const a = elapsed * 1.8 + st.phase;
          st.mesh.position.set(Math.cos(a) * st.rad, Math.sin(a * 1.5) * 0.25, Math.sin(a) * st.rad);
          st.mesh.rotation.y += dt * 3;
          st.mesh.rotation.x += dt * 2;
        }
        rig.dizzyHalo.visible = mood === 'dizzy';
        if (rig.dizzyHalo.visible) rig.dizzyHalo.rotation.y += dt * 4.5;

        // Gnistor
        for (const sp of rig.sparks) {
          if (sp.life <= 0) continue;
          sp.life -= dt;
          sp.mesh.position.x += sp.vx * dt;
          sp.mesh.position.y += sp.vy * dt;
          sp.mesh.position.z += sp.vz * dt;
          sp.vy -= 2.4 * dt;
          sp.mesh.scale.setScalar(Math.max(0.01, sp.life / 0.55));
          if (sp.life <= 0) sp.mesh.visible = false;
        }

        renderer.render(scene, camera);
      };
      raf = requestAnimationFrame(tick);
    })
    .catch(() => {
      // Tyst, skottsäker fallback — jul/spirit.js kör redan
      state.is3D = false;
      syncFallback();
    });

  const api = {
    get is3D() { return state.is3D; },
    get mood() { return state.mood; },
    setMood(nextMood = 'idle') {
      state.mood = nextMood;
      if (fallback) fallback.setMood(nextMood === 'struggle' ? 'shock' : nextMood);
    },
    react(type = 'shock') {
      const normalized = type === 'hit' ? 'shock' : type;
      state.reactType = normalized;
      if (rig) {
        if (normalized === 'shock') {
          rig.recoilZ = 0.75;
          rig.hatHop = 0.24;
          rig.bellVelZ += (Math.random() < 0.5 ? -1 : 1) * 9;
          triggerSparks();
        } else if (normalized === 'laugh') {
          rig.hatHop = 0.1;
        }
      }
      if (fallback && !state.is3D) {
        fallback.react(normalized === 'struggle' ? 'shock' : normalized);
      }
    },
    setPosition(nx = 0.5, ny = 0.46, depth = 1) {
      state.px = null;
      state.py = null;
      state.nx = nx;
      state.ny = ny;
      state.depth = depth;
      syncFallback();
    },
    setScreenTarget(px, py, targetOpts = {}) {
      state.px = px;
      state.py = py;
      if (typeof targetOpts.visible === 'boolean') state.visible = targetOpts.visible;
      if (typeof targetOpts.alpha === 'number') state.alpha = targetOpts.alpha;
      if (typeof targetOpts.scale === 'number') state.scale = targetOpts.scale;
      if (typeof targetOpts.depth === 'number') state.depth = targetOpts.depth;
      syncFallback();
    },
    dispose() {
      if (state.disposed) return;
      state.disposed = true;
      cancelAnimationFrame(raf);
      if (resizeHandler) window.removeEventListener('resize', resizeHandler);
      if (canvas && ctxLostHandler) canvas.removeEventListener('webglcontextlost', ctxLostHandler);
      fallback?.destroy?.();
      fallback = null;
      if (renderer) {
        try { renderer.dispose(); } catch { /* ignore */ }
        renderer = null;
      }
      canvas?.remove();
      canvas = null;
    },
    destroy() {
      api.dispose();
    },
  };

  return api;
}
