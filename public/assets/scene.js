/* Lightweight particle hero. Stays cheap: low count, capped DPR, throttles on
   scroll, dims under the tool workspace, pauses when the tab is hidden. */
(() => {
  const canvas = document.getElementById('bg');
  const THREE = window.THREE;
  if (!canvas || !THREE) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  } catch (e) { return; }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.z = 15;

  const small = innerWidth < 760;
  const N = small ? 1100 : 1900;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const palette = [new THREE.Color('#8a74ff'), new THREE.Color('#5ad1c5'), new THREE.Color('#ff7a59'), new THREE.Color('#c0b6ff')];
  for (let i = 0; i < N; i++) {
    const r = 6.5 + Math.pow(Math.random(), 1.5) * 4;
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th) * 0.82;
    pos[i * 3 + 2] = r * Math.cos(ph);
    const c = palette[(Math.random() * palette.length) | 0];
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  // soft round sprite
  const dc = document.createElement('canvas'); dc.width = dc.height = 64;
  const dx = dc.getContext('2d');
  const g = dx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  dx.fillStyle = g; dx.fillRect(0, 0, 64, 64);
  const mat = new THREE.PointsMaterial({
    size: small ? 0.16 : 0.14, map: new THREE.CanvasTexture(dc), vertexColors: true,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95,
  });
  const points = new THREE.Points(geo, mat);
  scene.add(points);

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize, { passive: true }); resize();

  let tx = 0, ty = 0, mx = 0, my = 0;
  addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });

  document.documentElement.classList.add('scene-ready');

  if (reduced) { points.rotation.set(0.1, 0.4, 0); renderer.render(scene, camera); return; }

  let lastScroll = -1e9, lastRender = 0;
  addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true });

  function frame(t) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const now = performance.now();
    const open = document.body.classList.contains('tool-open');
    const gap = (now - lastScroll < 140 || open) ? 55 : 0;
    if (now - lastRender < gap) return;
    lastRender = now;
    mx += (tx - mx) * 0.045; my += (ty - my) * 0.045;
    points.rotation.y = t * 0.00004 + mx * 0.5;
    points.rotation.x = my * 0.35 + Math.sin(t * 0.0002) * 0.05;
    mat.opacity += ((open ? 0.22 : 0.95) - mat.opacity) * 0.08;
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
})();
