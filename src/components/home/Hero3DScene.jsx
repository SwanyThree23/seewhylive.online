import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

var GOLD = 0xffb800;
var CRIMSON = 0xff1564;

var FRESNEL_VERT = [
  'varying vec3 vNormal;',
  'varying vec3 vView;',
  'void main() {',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  vNormal = normalize(normalMatrix * normal);',
  '  vView = normalize(-mv.xyz);',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

var FRESNEL_FRAG = [
  'uniform vec3 uColor;',
  'uniform float uIntensity;',
  'uniform float uPower;',
  'varying vec3 vNormal;',
  'varying vec3 vView;',
  'void main() {',
  '  float f = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0), uPower);',
  '  gl_FragColor = vec4(uColor * f * uIntensity, f);',
  '}',
].join('\n');

var GLASS_FRAG = [
  'uniform vec3 uWarm;',
  'uniform vec3 uCool;',
  'uniform float uTime;',
  'uniform float uIntensity;',
  'varying vec3 vNormal;',
  'varying vec3 vView;',
  'void main() {',
  '  vec3 n = normalize(vNormal);',
  '  vec3 v = normalize(vView);',
  '  float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.7);',
  '  float band = 0.5 + 0.5 * sin(n.y * 9.0 + uTime * 0.7 + n.x * 4.0);',
  '  float spec = pow(max(dot(reflect(-v, n), normalize(vec3(0.35, 0.8, 0.5))), 0.0), 18.0);',
  '  float a = fres * 0.5 + band * 0.12 + spec * 0.85;',
  '  gl_FragColor = vec4((uWarm * fres + uCool * band * 0.6 + vec3(spec)) * uIntensity, a);',
  '}',
].join('\n');

var DUST_VERT = [
  'attribute float aSize;',
  'attribute float aPhase;',
  'uniform float uTime;',
  'uniform float uPixelRatio;',
  'varying float vAlpha;',
  'void main() {',
  '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
  '  gl_PointSize = aSize * uPixelRatio * (500.0 / max(-mv.z, 0.001));',
  '  vAlpha = 0.4 + 0.6 * (0.5 + 0.5 * sin(uTime * 1.5 + aPhase));',
  '  gl_Position = projectionMatrix * mv;',
  '}',
].join('\n');

var DUST_FRAG = [
  'uniform vec3 uWarm;',
  'uniform vec3 uCool;',
  'uniform float uOpacity;',
  'varying float vAlpha;',
  'void main() {',
  '  float d = length(gl_PointCoord - vec2(0.5));',
  '  if (d > 0.5) discard;',
  '  float core = smoothstep(0.5, 0.0, d);',
  '  vec3 col = mix(uCool, uWarm, core);',
  '  gl_FragColor = vec4(col, core * core * vAlpha * uOpacity);',
  '}',
].join('\n');

function radialTexture(inner, outer) {
  var canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  var ctx = canvas.getContext('2d');
  var grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  var tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Premium hero scene: gold PBR core with a crimson fresnel edge, studio
 * environment reflections, volumetric glow, gold dust, and a slow cinematic
 * camera orbit with drag inertia. Pauses off-screen, honours reduced motion.
 */
export default function Hero3DScene({ onReady, onDragStart, calm }) {
  var mountRef = useRef(null);
  var callbacks = useRef({ onReady: onReady, onDragStart: onDragStart });
  callbacks.current.onReady = onReady;
  callbacks.current.onDragStart = onDragStart;
  var calmRef = useRef(calm);
  calmRef.current = calm;

  useEffect(function() {
    var mount = mountRef.current;
    if (!mount) return;

    var isMobile = window.innerWidth < 640;
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(mount.clientWidth || 360, mount.clientHeight || 420);
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'pan-y';
    mount.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(42, (mount.clientWidth || 360) / (mount.clientHeight || 420), 0.1, 100);

    // ── Studio environment for reflections (procedural, no assets) ──
    var pmrem = new THREE.PMREMGenerator(renderer);
    var envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x120a0c);
    var envGeo = new THREE.PlaneGeometry(5, 5);
    var softboxes = [
      { color: 0xfff0d0, pos: [4, 4, 3] },
      { color: 0xffb800, pos: [-5, 1, 2] },
      { color: 0xff1564, pos: [2, -3, -5] },
    ];
    softboxes.forEach(function(box) {
      var mat = new THREE.MeshBasicMaterial({ color: box.color });
      var mesh = new THREE.Mesh(envGeo, mat);
      mesh.position.set(box.pos[0], box.pos[1], box.pos[2]);
      mesh.lookAt(0, 0, 0);
      envScene.add(mesh);
    });
    var envTarget = pmrem.fromScene(envScene, 0.06);
    scene.environment = envTarget.texture;

    var group = new THREE.Group();
    scene.add(group);

    // Gold core
    var gemGeo = new THREE.IcosahedronGeometry(1.32, 1);
    var gemMat = new THREE.MeshStandardMaterial({
      color: GOLD,
      metalness: 0.95,
      roughness: 0.28,
      flatShading: true,
      envMapIntensity: 1.15,
    });
    group.add(new THREE.Mesh(gemGeo, gemMat));

    // Crimson fresnel edge
    var fresnelGeo = new THREE.IcosahedronGeometry(1.36, 1);
    var fresnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(CRIMSON) },
        uIntensity: { value: 1.15 },
        uPower: { value: 2.4 },
      },
      vertexShader: FRESNEL_VERT,
      fragmentShader: FRESNEL_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    group.add(new THREE.Mesh(fresnelGeo, fresnelMat));

    // Iridescent glass shell — shader refraction bands + specular sparkle
    var shellGeo = new THREE.IcosahedronGeometry(1.54, 2);
    var shellMat = new THREE.ShaderMaterial({
      uniforms: {
        uWarm: { value: new THREE.Color(0xffe9b0) },
        uCool: { value: new THREE.Color(0xff4d7a) },
        uTime: { value: 0 },
        uIntensity: { value: 1.0 },
      },
      vertexShader: FRESNEL_VERT,
      fragmentShader: GLASS_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(shellGeo, shellMat));

    // Gold hairline ring
    var ringGeo = new THREE.TorusGeometry(2.25, 0.008, 6, 96);
    var ringMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.4 });
    var ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2.15;
    group.add(ring);

    // Volumetric crimson glow behind the object
    var glowTex = radialTexture('rgba(255,21,100,0.55)', 'rgba(255,21,100,0)');
    var glowMat = new THREE.SpriteMaterial({
      map: glowTex, blending: THREE.AdditiveBlending, transparent: true,
      depthWrite: false, opacity: 0.85,
    });
    var glow = new THREE.Sprite(glowMat);
    glow.scale.set(6.6, 6.6, 1);
    glow.position.set(0.2, 0.1, -2.2);
    group.add(glow);

    // Gold dust
    var COUNT = isMobile ? 40 : 80;
    var positions = new Float32Array(COUNT * 3);
    var speeds = new Float32Array(COUNT);
    for (var i = 0; i < COUNT; i++) {
      var r = 1.9 + Math.random() * 2.1;
      var theta = Math.random() * Math.PI * 2;
      var phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 0.4;
      speeds[i] = 0.15 + Math.random() * 0.45;
    }
    var sizes = new Float32Array(COUNT);
    var phases = new Float32Array(COUNT);
    for (var s = 0; s < COUNT; s++) {
      sizes[s] = (isMobile ? 0.03 : 0.035) + Math.random() * 0.05;
      phases[s] = Math.random() * Math.PI * 2;
    }
    var pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    pointsGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    pointsGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    var pointsMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2) },
        uWarm: { value: new THREE.Color(0xfff1cf) },
        uCool: { value: new THREE.Color(CRIMSON) },
        uOpacity: { value: 0.85 },
      },
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    var points = new THREE.Points(pointsGeo, pointsMat);
    group.add(points);

    // Lighting: gold key upper-left, crimson rim behind right, low warm ambient
    scene.add(new THREE.AmbientLight(0xfff0e0, 0.38));
    var keyLight = new THREE.DirectionalLight(GOLD, 2.0);
    keyLight.position.set(-4, 5, 4);
    scene.add(keyLight);
    var rimLight = new THREE.DirectionalLight(CRIMSON, 1.6);
    rimLight.position.set(4, 2, -5);
    scene.add(rimLight);
    var warmFill = new THREE.PointLight(0xffd9a0, 0.5, 18);
    warmFill.position.set(0, -3, 3);
    scene.add(warmFill);

    // ── Camera choreography ──
    var BASE_RADIUS = isMobile ? 5.6 : 6.0;
    var DEG = Math.PI / 180;
    var phase = 0;
    var dragging = false;
    var dragYaw = 0;
    var dragPitch = 0;
    var velYaw = 0;
    var velPitch = 0;
    var lastX = 0;
    var lastY = 0;
    var releasedAt = -10;
    var parallaxX = 0;
    var parallaxY = 0;
    var scrollProgress = 0;
    var hinted = false;
    var lastTime = 0;
    var started = false;

    if (!isMobile) group.position.x = 0.85;
    group.position.y = isMobile ? 0.28 : 0;

    var el = renderer.domElement;

    function onDown(e) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      if (!hinted) {
        hinted = true;
        if (callbacks.current.onDragStart) callbacks.current.onDragStart();
      }
    }
    function onMove(e) {
      if (dragging) {
        velYaw = (e.clientX - lastX) * 0.006;
        velPitch = (e.clientY - lastY) * 0.004;
        dragYaw += velYaw;
        dragPitch += velPitch;
        lastX = e.clientX;
        lastY = e.clientY;
      }
      if (!isMobile && !reduce) {
        parallaxX = (e.clientX / window.innerWidth - 0.5) * 3 * DEG;
        parallaxY = (e.clientY / window.innerHeight - 0.5) * 3 * DEG;
      }
    }
    function onUp() {
      if (!dragging) return;
      dragging = false;
      releasedAt = phase;
    }
    function onScroll() {
      if (reduce) return;
      var rect = mount.getBoundingClientRect();
      var height = rect.height || 1;
      scrollProgress = Math.max(0, Math.min(1, -rect.top / height));
    }

    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    var frame = null;
    var visible = true;

    function tick(now) {
      frame = requestAnimationFrame(tick);
      var dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
      lastTime = now;

      if (!visible) return;

      if (!reduce) phase += dt;

      // Idle orbit resumes smoothly 2.5s after the last drag
      var idleWeight = 0;
      if (!dragging) {
        var since = phase - releasedAt;
        idleWeight = Math.max(0, Math.min(1, (since - 2.5) / 2.5));
        velYaw *= 0.92;
        velPitch *= 0.92;
        dragYaw += velYaw;
        dragPitch += velPitch;
        dragYaw *= 0.98;
        dragPitch *= 0.98;
      }

      var idleYaw = reduce ? 0 : Math.sin(phase * (Math.PI * 2 / 14)) * 12 * DEG;
      var breathe = reduce ? 1 : 1 + Math.sin(phase * 0.45) * 0.03;
      var yaw = idleYaw * idleWeight + dragYaw + parallaxX + scrollProgress * 20 * DEG;
      var pitch = Math.max(-15 * DEG, Math.min(15 * DEG, dragPitch + parallaxY));
      // Cinematic dolly: two slow overlapping cycles move the camera through the scene
      var dolly = reduce ? 0 : Math.sin(phase * 0.19) * 0.45 + Math.sin(phase * 0.071 + 1.2) * 0.8;
      var rise = reduce ? 0 : Math.sin(phase * 0.13 + 0.6) * 0.3;
      var radius = BASE_RADIUS * breathe * (1 + scrollProgress * 0.35) + dolly;

      camera.position.set(
        radius * Math.cos(pitch) * Math.sin(yaw),
        radius * Math.sin(pitch) + rise,
        radius * Math.cos(pitch) * Math.cos(yaw)
      );
      camera.lookAt(
        group.position.x * 0.5 + (reduce ? 0 : Math.sin(phase * 0.11) * 0.22),
        group.position.y * 0.5,
        0
      );

      var wantFov = 42 + (reduce ? 0 : Math.sin(phase * 0.09) * 1.6);
      if (Math.abs(camera.fov - wantFov) > 0.01) {
        camera.fov = wantFov;
        camera.updateProjectionMatrix();
      }

      ring.rotation.z += reduce ? 0 : 0.0025;
      shellMat.uniforms.uTime.value = phase;
      pointsMat.uniforms.uTime.value = phase;

      // Slow dust drift
      if (!reduce) {
        var pos = pointsGeo.attributes.position.array;
        for (var p = 0; p < COUNT; p++) {
          pos[p * 3 + 1] += speeds[p] * 0.004;
          if (pos[p * 3 + 1] > 3) pos[p * 3 + 1] = -3;
        }
        pointsGeo.attributes.position.needsUpdate = true;
      }

      var wantCalm = !!calmRef.current;
      var targetGlow = wantCalm ? 0.3 : 0.85;
      var targetRim = wantCalm ? 0.64 : 1.6;
      glowMat.opacity += (targetGlow - glowMat.opacity) * 0.06;
      rimLight.intensity += (targetRim - rimLight.intensity) * 0.06;

      renderer.render(scene, camera);

      if (!started) {
        started = true;
        if (callbacks.current.onReady) callbacks.current.onReady();
      }
    }
    frame = requestAnimationFrame(tick);

    var intersectionObserver = null;
    if (window.IntersectionObserver) {
      intersectionObserver = new window.IntersectionObserver(function(entries) {
        visible = entries[0].isIntersecting;
      }, { threshold: 0.05 });
      intersectionObserver.observe(mount);
    }

    var resizeObserver = null;
    if (window.ResizeObserver) {
      resizeObserver = new window.ResizeObserver(function() {
        var w = mount.clientWidth || 1;
        var h = mount.clientHeight || 1;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      });
      resizeObserver.observe(mount);
    }

    return function() {
      if (frame) cancelAnimationFrame(frame);
      if (intersectionObserver) intersectionObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('scroll', onScroll);
      gemGeo.dispose();
      gemMat.dispose();
      fresnelGeo.dispose();
      fresnelMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      glowTex.dispose();
      glowMat.dispose();
      pointsGeo.dispose();
      pointsMat.dispose();
      envGeo.dispose();
      envScene.children.forEach(function(child) {
        if (child.material) child.material.dispose();
      });
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (el.parentNode) el.parentNode.removeChild(el);
    };
  }, []);

  return <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} aria-hidden="true" />;
}