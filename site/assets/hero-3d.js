/* A small, locally hosted 3D study of the gateway's routing layers.
   The HTML/SVG fallback remains visible if WebGL or module loading fails. */
const stage = document.querySelector('.route-stage');
if (stage) {
  const canvas = stage.querySelector('canvas');
  const button = stage.querySelector('[data-scene-toggle]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let renderer, observer, resizeObserver, scene, camera, assembly, layers = [];
  let visible = true, raf = 0, expanded = false, pointerX = 0, pointerY = 0;
  let disposed = false, start = performance.now(), lastFrame = 0;

  const renderOnce = () => {
    if (!renderer || disposed) return;
    const elapsed = motion.matches ? 0 : (performance.now() - start) / 1000;
    const factor = motion.matches ? 1 : 0.13;
    layers.forEach(({ group, y, offset }) => {
      const desired = y + (expanded ? offset : 0);
      group.position.y += (desired - group.position.y) * factor;
    });
    const targetY = -0.30 + pointerX * 0.12 + (motion.matches ? 0 : Math.sin(elapsed * .24) * .035);
    const targetX = pointerY * 0.06;
    assembly.rotation.y += (targetY - assembly.rotation.y) * (motion.matches ? 1 : .055);
    assembly.rotation.x += (targetX - assembly.rotation.x) * (motion.matches ? 1 : .055);
    renderer.render(scene, camera);
  };
  const tick = (now) => {
    raf = 0;
    if (!visible || document.hidden || disposed) return;
    if (motion.matches || now - lastFrame >= 33) { renderOnce(); lastFrame = now; }
    if (!motion.matches) raf = requestAnimationFrame(tick);
  };
  const wake = () => { if (!raf && visible && !document.hidden && !disposed) raf = requestAnimationFrame(tick); };

  async function init() {
    try {
      const THREE = await import('./vendor/three/three.module.min.js');
      if (disposed) return;
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.35));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearColor(0x000000, 0);
      scene = new THREE.Scene();
      camera = new THREE.OrthographicCamera(-3.6, 3.6, 3.6, -3.6, .1, 50);
      camera.position.set(7, 6.8, 8); camera.lookAt(0, .3, 0);
      scene.add(new THREE.HemisphereLight(0xf8fff5, 0x60786d, 2.2));
      const light = new THREE.DirectionalLight(0xffefdf, 2.8);
      light.position.set(-5, 9, 7); scene.add(light);
      const fill = new THREE.DirectionalLight(0xb8dbce, .8);
      fill.position.set(7, 2, -5); scene.add(fill);
      assembly = new THREE.Group(); scene.add(assembly);
      assembly.rotation.y = -.3;

      function material(hex) { return new THREE.MeshStandardMaterial({ color: hex, roughness: .76, metalness: .06 }); }
      const dark = material(0x193832), pale = material(0xf5f1e5), mint = material(0x73bda7);
      const sand = material(0xd8c596), coral = material(0xb75237), edge = material(0x253c35);
      function box(parent, x, y, z, w, h, d, mat) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x,y,z); parent.add(m); return m;
      }
      function label(parent, text, y, z, color = '#213b34') {
        const c = document.createElement('canvas'); c.width = 768; c.height = 128;
        const ctx = c.getContext('2d'); ctx.clearRect(0,0,c.width,c.height);
        ctx.fillStyle = color; ctx.font = '600 49px Arial, sans-serif'; ctx.fillText(text, 24, 83);
        const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2.65,.44), new THREE.MeshBasicMaterial({map:tex, transparent:true, depthWrite:false}));
        m.rotation.x = -Math.PI/2; m.position.set(-.36,y,z); parent.add(m);
      }
      // Five individually mounted layers: the animation is an exploded diagram, not a model of the real product.
      const definitions = [
        { y:-1.05, offset:-.45, mat:dark, text:'LOCAL  /  ARA', ink:'#e4f7eb' },
        { y:-.65, offset:-.16, mat:coral, text:'ROUTE  /  04', ink:'#fff5e8' },
        { y:-.25, offset:.1, mat:sand, text:'GUARDS  /  03', ink:'#31483f' },
        { y:.15, offset:.36, mat:mint, text:'MODELS  /  02', ink:'#173c34' },
        { y:.55, offset:.62, mat:pale, text:'ANTIGRAVITY  /  01', ink:'#243d34' },
      ];
      definitions.forEach((d, i) => {
        const group = new THREE.Group(); group.position.y = d.y; assembly.add(group);
        box(group, 0, 0, 0, 3.85, .19, 2.36, d.mat);
        box(group, -1.55, .11, -.87, .18, .035, .18, i === 0 ? mint : dark);
        box(group, 1.50, .11, -.87, .44, .035, .08, i === 0 ? mint : edge);
        box(group, 1.50, .11, -.68, .44, .035, .08, i === 0 ? mint : edge);
        label(group, d.text, .102, .48, d.ink);
        layers.push({group, y:d.y, offset:d.offset});
      });
      // Discrete hardware feet keep the base grounded visually.
      for (const x of [-1.47, 1.47]) for (const z of [-.82,.82])
        box(assembly,x,-1.2,z,.30,.16,.3,dark);

      function resize() {
        if (!renderer || disposed) return;
        const r = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
        renderer.setSize(w,h,false);
        const aspect = w/h, half = aspect < .9 ? 3.65 : 3.2;
        camera.left = -half*aspect; camera.right = half*aspect;
        camera.top = half; camera.bottom = -half;
        camera.updateProjectionMatrix();
        renderOnce(); wake();
      }
      button.addEventListener('click', () => {
        expanded = !expanded;
        button.setAttribute('aria-pressed', expanded ? 'true' : 'false');
        stage.classList.toggle('is-expanded', expanded);
        renderOnce(); wake();
      });
      stage.addEventListener('pointermove', e => {
        if (motion.matches || e.pointerType === 'touch') return;
        const r=stage.getBoundingClientRect(); pointerX=((e.clientX-r.left)/r.width-.5)*2; pointerY=((e.clientY-r.top)/r.height-.5)*2; wake();
      });
      stage.addEventListener('pointerleave', () => { pointerX=0; pointerY=0; wake(); });
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stage.dataset.scene='fallback'; if(raf) cancelAnimationFrame(raf); raf=0; });
      canvas.addEventListener('webglcontextrestored', () => { stage.dataset.scene='ready'; resize(); });
      if ('ResizeObserver' in window) { resizeObserver = new ResizeObserver(resize); resizeObserver.observe(canvas); }
      else window.addEventListener('resize',resize);
      if ('IntersectionObserver' in window) {
        observer = new IntersectionObserver(entries => { visible=entries[0].isIntersecting; if (visible) wake(); else if (raf) {cancelAnimationFrame(raf);raf=0;} });
        observer.observe(stage);
      }
      document.addEventListener('visibilitychange',wake);
      motion.addEventListener?.('change', () => { renderOnce(); wake(); });
      resize(); stage.dataset.scene='ready'; wake();
      window.addEventListener('pagehide', (event) => {
        if (event.persisted) return;
        disposed=true; if (raf) cancelAnimationFrame(raf); observer?.disconnect(); resizeObserver?.disconnect();
        scene.traverse(o => { o.geometry?.dispose(); if(o.material) { const mats=Array.isArray(o.material)?o.material:[o.material]; mats.forEach(m=>{m.map?.dispose();m.dispose();}); } });
        renderer.dispose();
      });
      window.addEventListener('pageshow', wake);
    } catch (error) {
      stage.dataset.scene='fallback';
      console.warn('3D preview unavailable; using static illustration.');
    }
  }
  init();
}
