import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

function createBuildingMesh(b, shared) {
  const group = new THREE.Group();
  const { width, depth, floors } = b.dimensions;
  const floorHeight = 1.65;
  const totalHeight = floors * floorHeight;

  // Plinth base
  const plinthGeo = new THREE.BoxGeometry(width + 1.1, 0.55, depth + 1.1);
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x263140, roughness: 0.85 });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.275;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // Main facade body
  const bodyGeo = new THREE.BoxGeometry(width, totalHeight, depth);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(b.facadeColor),
    roughness: 0.72,
    metalness: 0.05,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.55 + totalHeight / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Floor slab bands & balconies (reuse shared window geometry & materials)
  const trimMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(b.trimColor), roughness: 0.65 });
  const slabGeo = new THREE.BoxGeometry(width + 0.35, 0.16, depth + 0.35);
  const balGeo = new THREE.BoxGeometry(width * 0.45, 0.35, 0.65);

  const cols = Math.max(3, Math.floor(width / 2.1));
  for (let f = 0; f < floors; f++) {
    const floorY = 0.55 + f * floorHeight;

    // Slab band
    const slab = new THREE.Mesh(slabGeo, trimMat);
    slab.position.y = floorY + floorHeight;
    slab.castShadow = true;
    group.add(slab);

    // Front & back windows (shared geometry + materials)
    for (let c = 0; c < cols; c++) {
      const wx = -width / 2 + 1.15 + c * ((width - 2.3) / Math.max(1, cols - 1));
      const isLit = (f + c + b.code.charCodeAt(0)) % 3 !== 0;
      const wMat = isLit ? shared.windowLitMat : shared.windowDarkMat;

      const frontWin = new THREE.Mesh(shared.windowGeo, wMat);
      frontWin.position.set(wx, floorY + 0.9, depth / 2 + 0.03);
      group.add(frontWin);

      const backWin = new THREE.Mesh(shared.windowGeo, wMat);
      backWin.position.set(wx, floorY + 0.9, -depth / 2 - 0.03);
      group.add(backWin);
    }

    // Balcony ledge on upper floors
    if (f > 0) {
      const bal = new THREE.Mesh(balGeo, trimMat);
      bal.position.set(0, floorY + 0.32, depth / 2 + 0.32);
      bal.castShadow = true;
      group.add(bal);
    }
  }

  // Entrance portico
  const porticoGeo = new THREE.BoxGeometry(3.2, 1.5, 1.5);
  const portico = new THREE.Mesh(porticoGeo, trimMat);
  portico.position.set(0, 1.3, depth / 2 + 0.75);
  portico.castShadow = true;
  group.add(portico);

  const door = new THREE.Mesh(shared.doorGeo, shared.doorMat);
  door.position.set(0, 1.1, depth / 2 + 1.48);
  group.add(door);

  // Rooftop parapet & utility tank
  const roofGeo = new THREE.BoxGeometry(width + 0.4, 0.35, depth + 0.4);
  const roof = new THREE.Mesh(roofGeo, trimMat);
  roof.position.y = 0.55 + totalHeight + 0.18;
  group.add(roof);

  const tank = new THREE.Mesh(shared.tankGeo, plinthMat);
  tank.position.set(width * 0.22, 0.55 + totalHeight + 0.8, 0);
  tank.castShadow = true;
  group.add(tank);

  // Lime highlight ring on ground (hidden unless hovered or selected)
  const ringGeo = new THREE.RingGeometry(Math.max(width, depth) * 0.68, Math.max(width, depth) * 0.74, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xc5f467,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  group.position.set(b.position[0], 0, b.position[1]);
  group.rotation.y = b.rotationY || 0;
  group.userData = {
    buildingCode: b.code,
    bodyMat,
    ringMat,
    labelAnchor: new THREE.Vector3(0, 0.55 + totalHeight + 2.1, 0),
  };

  return group;
}

function createTree(x, z, scale, shared) {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(shared.trunkGeo, shared.trunkMat);
  trunk.scale.setScalar(scale);
  trunk.position.y = 0.65 * scale;
  trunk.castShadow = true;
  tree.add(trunk);

  const crown = new THREE.Mesh(shared.crownGeo, shared.foliageMat);
  crown.scale.setScalar(scale);
  crown.position.y = 1.85 * scale;
  crown.castShadow = true;
  tree.add(crown);

  tree.position.set(x, 0, z);
  return tree;
}

function createStreetlight(x, z, shared) {
  const lamp = new THREE.Group();
  const pole = new THREE.Mesh(shared.poleGeo, shared.poleMat);
  pole.position.y = 1.4;
  lamp.add(pole);

  const bulb = new THREE.Mesh(shared.bulbGeo, shared.bulbMat);
  bulb.position.y = 2.85;
  lamp.add(bulb);

  lamp.position.set(x, 0, z);
  return lamp;
}

export default function HostelCampus3D({ buildings, selectedCode, onSelectBuilding, hostelStatsByName }) {
  const mountRef = useRef(null);
  const wrapRef = useRef(null);
  const labelRefs = useRef(new Map());
  const [hoveredCode, setHoveredCode] = useState(null);
  const [liteMode, setLiteMode] = useState(() => !supportsWebGL());
  const selectedRef = useRef(selectedCode);
  const hoveredRef = useRef(null);
  const zoomRef = useRef(null);

  useEffect(() => {
    selectedRef.current = selectedCode;
  }, [selectedCode]);

  useEffect(() => {
    if (liteMode || !mountRef.current) return;
    const container = mountRef.current;
    const width = container.clientWidth || 960;
    const height = container.clientHeight || 580;
    const isMobile = width < 640;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101820);
    scene.fog = new THREE.FogExp2(0x101820, 0.0085);

    const defaultCamPos = new THREE.Vector3(0, isMobile ? 40 : 32, isMobile ? 64 : 46);
    const defaultTarget = new THREE.Vector3(0, 2, 0);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 220);
    camera.position.copy(defaultCamPos);

    const renderer = new THREE.WebGLRenderer({ antialias: !isMobile, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enableZoom = false; // Allow page wheel scroll without trapping the user on the 3D canvas
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.minDistance = 16;
    controls.maxDistance = 80;
    controls.target.copy(defaultTarget);
    renderer.domElement.style.touchAction = 'pan-y';

    // Shared geometries & materials (vastly reduces GPU allocations & shader compilations)
    const shared = {
      windowGeo: new THREE.BoxGeometry(0.95, 0.82, 0.12),
      windowLitMat: new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 0.45, roughness: 0.2 }),
      windowDarkMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.5 }),
      doorGeo: new THREE.BoxGeometry(1.4, 1.1, 0.15),
      doorMat: new THREE.MeshStandardMaterial({ color: 0xc5f467, emissive: 0xc5f467, emissiveIntensity: 0.4 }),
      tankGeo: new THREE.BoxGeometry(2.2, 0.9, 1.6),
      trunkGeo: new THREE.CylinderGeometry(0.16, 0.24, 1.3, 7),
      trunkMat: new THREE.MeshStandardMaterial({ color: 0x4a3728, roughness: 0.9 }),
      crownGeo: new THREE.DodecahedronGeometry(1.05, 1),
      foliageMat: new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85 }),
      poleGeo: new THREE.CylinderGeometry(0.06, 0.08, 2.8, 6),
      poleMat: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6 }),
      bulbGeo: new THREE.SphereGeometry(0.18, 8, 8),
      bulbMat: new THREE.MeshBasicMaterial({ color: 0xc5f467 }),
    };

    // Lighting
    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.7);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sun.position.set(28, 42, 24);
    sun.castShadow = true;
    const shadowSize = isMobile ? 1024 : 2048;
    sun.shadow.mapSize.width = shadowSize;
    sun.shadow.mapSize.height = shadowSize;
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 120;
    const d = 42;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0xc5f467, 0.25);
    rim.position.set(-30, 18, -28);
    scene.add(rim);

    // Ground & central lawn
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(130, 130),
      new THREE.MeshStandardMaterial({ color: 0x131d27, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(24, 0.06, 20),
      new THREE.MeshStandardMaterial({ color: 0x16382b, roughness: 0.9 })
    );
    lawn.position.y = 0.03;
    lawn.receiveShadow = true;
    scene.add(lawn);

    // Paved pathways connecting buildings
    const pathMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.88 });
    const mainWalkNS = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 46), pathMat);
    mainWalkNS.position.y = 0.04;
    mainWalkNS.receiveShadow = true;
    scene.add(mainWalkNS);

    const mainWalkEW = new THREE.Mesh(new THREE.BoxGeometry(54, 0.08, 3.4), pathMat);
    mainWalkEW.position.y = 0.04;
    mainWalkEW.receiveShadow = true;
    scene.add(mainWalkEW);

    // Trees & streetlights
    const treeCoords = [
      [-11, -9], [11, -9], [-11, 9], [11, 9],
      [-31, -6], [-31, 4], [31, -6], [31, 4],
      [-13, -24], [13, -24], [-13, 24], [13, 24],
    ];
    treeCoords.forEach(([x, z], idx) => scene.add(createTree(x, z, 0.85 + (idx % 3) * 0.18, shared)));

    [[-3, -12], [3, -12], [-3, 12], [3, 12], [-15, 2.5], [15, -2.5]].forEach(([x, z]) => {
      scene.add(createStreetlight(x, z, shared));
    });

    // Floating ambient lime particles
    const particleCount = isMobile ? 60 : 110;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 70;
      pPositions[i * 3 + 1] = 1.5 + Math.random() * 16;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({ color: 0xc5f467, size: 0.28, transparent: true, opacity: 0.55 });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // 6 Hostel buildings
    const buildingGroups = buildings.map(b => {
      const grp = createBuildingMesh(b, shared);
      scene.add(grp);
      return grp;
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e) => {
      isDragging = false;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e) => {
      if (Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) > 5) {
        isDragging = true;
      }
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(buildingGroups, true);
      let found = null;
      if (hits.length) {
        let obj = hits[0].object;
        while (obj && !obj.userData?.buildingCode) obj = obj.parent;
        found = obj?.userData?.buildingCode || null;
      }
      // Guard setState so React only re-renders when hover actually changes
      if (found !== hoveredRef.current) {
        hoveredRef.current = found;
        setHoveredCode(found);
        renderer.domElement.style.cursor = found ? 'pointer' : 'grab';
      }
    };

    const onClick = (e) => {
      if (isDragging) return;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(buildingGroups, true);
      if (hits.length) {
        let obj = hits[0].object;
        while (obj && !obj.userData?.buildingCode) obj = obj.parent;
        if (obj?.userData?.buildingCode) {
          onSelectBuilding(obj.userData.buildingCode);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 580;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Camera animation state
    const desiredCamPos = new THREE.Vector3().copy(defaultCamPos);
    const desiredTarget = new THREE.Vector3().copy(defaultTarget);
    const projVec = new THREE.Vector3();
    const lastLabelCoords = new Map();
    let lastSyncedSelected = undefined;
    let isTransitioning = false;
    let isInViewport = true;
    let isTabVisible = !document.hidden;
    let animId = 0;
    let disposed = false;
    const startTime = performance.now();

    const onControlsStart = () => {
      isTransitioning = false;
    };
    controls.addEventListener('start', onControlsStart);

    zoomRef.current = (factor) => {
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextLen);
      camera.position.copy(controls.target).add(offset);
      desiredCamPos.copy(camera.position);
      controls.update();
    };

    const projectLabelsToDom = () => {
      const cw = container.clientWidth || 960;
      const ch = container.clientHeight || 580;
      for (const grp of buildingGroups) {
        const code = grp.userData.buildingCode;
        const el = labelRefs.current.get(code);
        if (!el) continue;

        projVec.copy(grp.userData.labelAnchor);
        grp.localToWorld(projVec);
        projVec.project(camera);

        const visible = projVec.z < 1;
        const x = Math.round(Math.min(Math.max((projVec.x * 0.5 + 0.5) * cw, 50), Math.max(50, cw - 50)) * 2) / 2;
        const y = Math.round(((-projVec.y * 0.5 + 0.5) * ch) * 2) / 2;

        const prev = lastLabelCoords.get(code);
        if (!prev || prev.visible !== visible) {
          el.style.display = visible ? 'inline-flex' : 'none';
        }
        if (visible && (!prev || prev.x !== x || prev.y !== y)) {
          el.style.left = `${x}px`;
          el.style.top = `${y}px`;
        }
        lastLabelCoords.set(code, { x, y, visible });
      }
    };

    const animate = () => {
      if (disposed || !isInViewport || !isTabVisible) {
        animId = 0;
        return;
      }
      animId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) * 0.001;

      // Gentle particle drift
      particles.rotation.y = elapsed * 0.025;

      // Update camera fly-to target when selection changes
      const curSel = selectedRef.current;
      if (curSel !== lastSyncedSelected) {
        lastSyncedSelected = curSel;
        isTransitioning = true;
        if (curSel) {
          const targetGrp = buildingGroups.find(g => g.userData.buildingCode === curSel);
          if (targetGrp) {
            const p = targetGrp.position;
            desiredTarget.set(p.x, 3.2, p.z);
            desiredCamPos.set(p.x + (p.x >= 0 ? 12 : -12), 14, p.z + 18);
          }
        } else {
          desiredTarget.copy(defaultTarget);
          desiredCamPos.copy(defaultCamPos);
        }
      }

      // Smooth damped camera transition when transitioning or resetting
      if (isTransitioning) {
        camera.position.lerp(desiredCamPos, 0.06);
        controls.target.lerp(desiredTarget, 0.07);
        if (camera.position.distanceTo(desiredCamPos) <= 0.25) {
          isTransitioning = false;
        }
      }

      // Highlight hovered/selected buildings
      for (const grp of buildingGroups) {
        const code = grp.userData.buildingCode;
        const active = code === curSel || code === hoveredRef.current;
        const targetY = active ? 0.35 : 0;
        grp.position.y += (targetY - grp.position.y) * 0.14;
        grp.userData.ringMat.opacity += ((active ? 0.85 : 0) - grp.userData.ringMat.opacity) * 0.14;
        grp.userData.bodyMat.emissive.setHex(active ? 0xc5f467 : 0x000000);
        grp.userData.bodyMat.emissiveIntensity += ((active ? 0.16 : 0) - grp.userData.bodyMat.emissiveIntensity) * 0.14;
      }

      controls.update();
      renderer.render(scene, camera);

      // Update projected pin labels directly on DOM (ZERO React re-renders per frame!)
      projectLabelsToDom();
    };

    const resumeLoop = () => {
      if (!disposed && !animId && isInViewport && isTabVisible) {
        animate();
      }
    };

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) {
        resumeLoop();
      } else if (animId) {
        cancelAnimationFrame(animId);
        animId = 0;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    let observer = null;
    if ('IntersectionObserver' in window && wrapRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          isInViewport = entries[0]?.isIntersecting ?? true;
          if (isInViewport) {
            resumeLoop();
          } else if (animId) {
            cancelAnimationFrame(animId);
            animId = 0;
          }
        },
        { threshold: 0.05 }
      );
      observer.observe(wrapRef.current);
    }

    animate();

    return () => {
      disposed = true;
      if (animId) cancelAnimationFrame(animId);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      zoomRef.current = null;
      controls.removeEventListener('start', onControlsStart);
      controls.dispose();
      // Dispose scene geometries & materials to free GPU memory
      const disposedGeos = new Set();
      const disposedMats = new Set();
      scene.traverse(obj => {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          disposedGeos.add(obj.geometry);
          obj.geometry.dispose();
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(m => {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          });
        }
      });
      renderer.dispose();
    };
  }, [buildings, liteMode, onSelectBuilding]);

  if (liteMode) {
    return (
      <div className="campus-fallback">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Interactive Campus Map (Lite Mode)</div>
            <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Select any VJTI hostel block to inspect facilities, capacity, and history.</div>
          </div>
          {supportsWebGL() && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setLiteMode(false)}>
              Switch to 3D View
            </button>
          )}
        </div>
        <div className="grid-3">
          {buildings.map(b => {
            const db = b.dbName ? hostelStatsByName.get(b.dbName) : null;
            return (
              <button
                key={b.code}
                type="button"
                className={`campus-fallback-card ${selectedCode === b.code ? 'active' : ''}`}
                onClick={() => onSelectBuilding(b.code)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 16, color: '#f4f5f0' }}>{b.title}</strong>
                  <span className="badge badge-purple">Block {b.code}</span>
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{b.subtitle}</div>
                <div style={{ fontSize: 12, color: '#c5f467', marginTop: 10 }}>
                  {db ? `${db.room_count} rooms • ${db.total_capacity} capacity` : `${b.demoRooms} rooms • ${b.demoCapacity} capacity`}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="campus-3d-wrap">
      <div ref={mountRef} className="campus-3d-canvas" />

      {/* Projected 3D Building Labels (positioned directly via refs in rAF — zero React re-renders) */}
      {buildings.map(b => (
        <button
          key={b.code}
          ref={el => {
            if (el) labelRefs.current.set(b.code, el);
            else labelRefs.current.delete(b.code);
          }}
          type="button"
          className={`campus-pin-label ${selectedCode === b.code || hoveredCode === b.code ? 'active' : ''}`}
          style={{ display: 'none' }}
          onClick={() => onSelectBuilding(b.code)}
        >
          <span className="campus-pin-dot" />
          {b.code === 'PG' ? 'PG Hostel' : `Block ${b.code}`}
        </button>
      ))}

      <div className="campus-3d-controls">
        <span style={{ fontSize: 11.5, color: '#cbd5e1' }}>Drag to orbit · Use +/- to zoom · Click any building</span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn-outline btn-sm" aria-label="Zoom in 3D view" onClick={() => zoomRef.current?.(0.82)}>
            +
          </button>
          <button type="button" className="btn btn-outline btn-sm" aria-label="Zoom out 3D view" onClick={() => zoomRef.current?.(1.22)}>
            −
          </button>
          {selectedCode && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onSelectBuilding(null)}>
              Reset Camera
            </button>
          )}
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setLiteMode(true)}>
            Lite View
          </button>
        </div>
      </div>
    </div>
  );
}
