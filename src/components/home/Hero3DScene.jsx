import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

var GOLD = '#FFB800';

/**
 * Lightweight three.js hero scene for the home feed.
 * Drag (mouse or touch) to rotate; it eases back into a slow idle spin.
 * Rendering pauses while off-screen, and the whole scene can be switched
 * off from Settings for low-end devices.
 */
export default function Hero3DScene() {
  var mountRef = useRef(null);

  useEffect(function() {
    var mount = mountRef.current;
    if (!mount) return;

    var width = mount.clientWidth || 360;
    var height = mount.clientHeight || 176;

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.cursor = 'grab';
    mount.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 6.2);

    var group = new THREE.Group();
    scene.add(group);

    // Faceted core
    var gemGeo = new THREE.IcosahedronGeometry(1.32, 1);
    var gemMat = new THREE.MeshStandardMaterial({
      color: 0xffb800, metalness: 0.9, roughness: 0.25,
      flatShading: true, emissive: 0x3d0010, emissiveIntensity: 0.55,
    });
    group.add(new THREE.Mesh(gemGeo, gemMat));

    // Wireframe shell
    var shellGeo = new THREE.IcosahedronGeometry(1.9, 1);
    var shellMat = new THREE.MeshBasicMaterial({ color: 0xff1564, wireframe: true, transparent: true, opacity: 0.3 });
    group.add(new THREE.Mesh(shellGeo, shellMat));

    // Signal ring
    var ringGeo = new THREE.TorusGeometry(2.4, 0.011, 6, 90);
    var ringMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff, transparent: true, opacity: 0.55 });
    var ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2.15;
    group.add(ring);

    // Orbiting dust
    var COUNT = 80;
    var positions = new Float32Array(COUNT * 3);
    for (var i = 0; i < COUNT; i++) {
      var r = 2.5 + Math.random() * 1.5;
      var theta = Math.random() * Math.PI * 2;
      var phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.7;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    var pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    var pointsMat = new THREE.PointsMaterial({ color: 0xf0e8d4, size: 0.05, transparent: true, opacity: 0.7, depthWrite: false });
    var points = new THREE.Points(pointsGeo, pointsMat);
    group.add(points);

    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    var keyLight = new THREE.DirectionalLight(0xffb800, 1.7);
    keyLight.position.set(3, 4, 5);
    scene.add(keyLight);
    var rimLight = new THREE.DirectionalLight(0xff1564, 1.3);
    rimLight.position.set(-4, -2, -3);
    scene.add(rimLight);
    var fillLight = new THREE.PointLight(0x00f5ff, 1.2, 20);
    fillLight.position.set(0, 3, 4);
    scene.add(fillLight);

    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var IDLE_SPIN = reduce ? 0 : 0.0035;

    var el = renderer.domElement;
    var dragging = false;
    var lastX = 0;
    var lastY = 0;
    var velX = 0;
    var velY = IDLE_SPIN;

    function onDown(e) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      el.style.cursor = 'grabbing';
    }
    function onMove(e) {
      if (!dragging) return;
      velY = (e.clientX - lastX) * 0.006;
      velX = (e.clientY - lastY) * 0.004;
      lastX = e.clientX;
      lastY = e.clientY;
      if (e.cancelable) e.preventDefault();
    }
    function onUp() {
      dragging = false;
      el.style.cursor = 'grab';
    }

    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    var frame = null;
    var visible = true;

    function tick() {
      frame = requestAnimationFrame(tick);
      if (!visible) return;
      if (!dragging) {
        velY += (IDLE_SPIN - velY) * 0.03;
        velX += (0 - velX) * 0.05;
      }
      group.rotation.y += velY;
      group.rotation.x = Math.max(-0.75, Math.min(0.75, group.rotation.x + velX));
      ring.rotation.z += 0.0025;
      points.rotation.y -= 0.0008;
      renderer.render(scene, camera);
    }
    tick();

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
        var w = mount.clientWidth || width;
        var h = mount.clientHeight || height;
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
      gemGeo.dispose();
      gemMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      pointsGeo.dispose();
      pointsMat.dispose();
      renderer.dispose();
      if (el.parentNode) el.parentNode.removeChild(el);
    };
  }, []);

  return (
    <div style={{
      margin: '12px 16px 4px',
      borderRadius: 18,
      position: 'relative',
      overflow: 'hidden',
      border: '1px solid rgba(255,184,0,0.14)',
      background: 'radial-gradient(circle at 28% 18%, rgba(255,184,0,0.12), transparent 58%), radial-gradient(circle at 82% 84%, rgba(255,21,100,0.14), transparent 58%), #03030A',
    }}>
      <div ref={mountRef} style={{ width: '100%', height: 176 }} aria-label="Interactive 3D SeeWhy LIVE hero" role="img" />

      <div style={{ position: 'absolute', left: 14, top: 12, pointerEvents: 'none' }}>
        <p style={{
          fontFamily: 'Barlow Condensed, sans-serif', fontWeight: 900, fontSize: 10,
          letterSpacing: '0.16em', color: GOLD, margin: 0, textTransform: 'uppercase',
        }}>
          SeeWhy Live
        </p>
        <p style={{ fontFamily: 'DM Mono, monospace', fontSize: 9, color: 'rgba(255,255,255,0.32)', margin: '2px 0 0' }}>
          drag to rotate
        </p>
      </div>

      <div style={{
        position: 'absolute', right: 14, bottom: 12, pointerEvents: 'none',
        fontFamily: 'DM Mono, monospace', fontSize: 9, letterSpacing: '0.14em',
        color: 'rgba(255,255,255,0.22)',
      }}>
        3D
      </div>
    </div>
  );
}