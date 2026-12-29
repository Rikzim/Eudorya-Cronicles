import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { gsap } from 'gsap';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Swap this local GLB to replace the hero asset without changing the animation scene.
const bookModelUrl = new URL('./assets/models/eudorya_book_closed.glb', import.meta.url).href;

type AnimatedBook = {
  root: THREE.Group;
  baseRotation: THREE.Euler;
  baseScale: number;
};

type ParticleField = {
  points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  positions: Float32Array;
  orbit: Float32Array;
  radius: Float32Array;
  height: Float32Array;
  spin: Float32Array;
  rise: Float32Array;
};

function prepareBook(root: THREE.Group): AnimatedBook {
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  root.position.sub(center);
  root.scale.setScalar(1.82 / Math.max(size.x, size.y, size.z));
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return { root, baseRotation: root.rotation.clone(), baseScale: root.scale.x };
}

function createGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível preparar a luz do livro.');
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,235,180,0.82)');
  gradient.addColorStop(0.18, 'rgba(226,176,83,0.36)');
  gradient.addColorStop(0.48, 'rgba(163,116,48,0.12)');
  gradient.addColorStop(1, 'rgba(125,87,38,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createParticleField(count: number, size: number, opacity: number): ParticleField {
  const positions = new Float32Array(count * 3);
  const orbit = new Float32Array(count);
  const radius = new Float32Array(count);
  const height = new Float32Array(count);
  const spin = new Float32Array(count);
  const rise = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    orbit[index] = Math.random() * Math.PI * 2;
    radius[index] = 0.9 + Math.random() * 0.7;
    height[index] = -1.35 + Math.random() * 2.7;
    spin[index] = (0.13 + Math.random() * 0.24) * (Math.random() > 0.5 ? 1 : -1);
    rise[index] = 0.1 + Math.random() * 0.22;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xe2bd70,
    size,
    sizeAttenuation: true,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const field = { points, positions, orbit, radius, height, spin, rise };
  updateParticles(field, 0, 1);
  return field;
}

function updateParticles(field: ParticleField, seconds: number, acceleration: number) {
  for (let index = 0; index < field.orbit.length; index += 1) {
    const angle = field.orbit[index] + seconds * field.spin[index] * acceleration;
    const wrappedY = ((field.height[index] + seconds * field.rise[index] * acceleration + 1.5) % 3 + 3) % 3 - 1.5;
    const offset = index * 3;
    field.positions[offset] = Math.cos(angle) * field.radius[index];
    field.positions[offset + 1] = wrappedY;
    field.positions[offset + 2] = Math.sin(angle) * field.radius[index] * 0.48 - 0.18;
  }
  field.points.geometry.attributes.position.needsUpdate = true;
}

export function BookOpening3D({ onOpened }: { onOpened: () => void }) {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const transitionOverlayRef = useRef<HTMLDivElement>(null);
  const pointerMotion = useRef({ x: 0, y: 0, hover: 0 });
  const startOpeningRef = useRef<(() => void) | null>(null);
  const onOpenedRef = useRef(onOpened);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  useEffect(() => { onOpenedRef.current = onOpened; }, [onOpened]);

  useEffect(() => {
    const host = canvasHostRef.current;
    const transitionOverlay = transitionOverlayRef.current;
    if (!host) return;

    let disposed = false;
    let book: AnimatedBook | null = null;
    let lastTime = 0;
    let renderer: THREE.WebGLRenderer;
    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let resizeObserver: ResizeObserver | null = null;
    let idleTimeline: gsap.core.Timeline | null = null;
    let openingTimeline: gsap.core.Timeline | null = null;
    let glowTexture: THREE.CanvasTexture | null = null;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ambient = { lift: 0, sway: 0, tilt: 0 };
    const clickMotion = { lift: 0, turn: 0, tilt: 0, scale: 1, glow: 0, particleBoost: 1 };
    const particleFields: ParticleField[] = [];

    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, window.innerWidth < 760 ? 1.5 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = 'book3d-canvas';
      host.replaceChildren(renderer.domElement);

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
      camera.position.set(0, 0.05, 4.25);
      camera.lookAt(0, 0, 0);

      scene.add(new THREE.HemisphereLight(0xfff0ce, 0x141812, 1.5));
      const keyLight = new THREE.DirectionalLight(0xffe6b5, 3.15);
      keyLight.position.set(-2.2, 3.3, 4.2);
      scene.add(keyLight);
      const fillLight = new THREE.DirectionalLight(0x81907a, 0.75);
      fillLight.position.set(3.2, 0.7, 2.4);
      scene.add(fillLight);
      const rimLight = new THREE.DirectionalLight(0xd0a04e, 1.15);
      rimLight.position.set(-1.6, 1.8, -2.7);
      scene.add(rimLight);
      const bookLight = new THREE.PointLight(0xc89142, 0.65, 4.4, 2);
      bookLight.position.set(0.15, -0.15, 1.45);
      scene.add(bookLight);

      glowTexture = createGlowTexture();
      const auraMaterial = new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xc99545,
        transparent: true,
        opacity: reduceMotion ? 0.15 : 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const aura = new THREE.Sprite(auraMaterial);
      aura.position.set(0, 0.03, -0.42);
      aura.scale.set(3.15, 3.5, 1);
      scene.add(aura);

      const burstMaterial = new THREE.SpriteMaterial({
        map: glowTexture,
        color: 0xffd57a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const burst = new THREE.Sprite(burstMaterial);
      burst.position.set(0, 0.02, 0.9);
      burst.scale.set(0.7, 0.7, 1);
      scene.add(burst);

      const particleCount = reduceMotion ? 22 : window.innerWidth < 760 ? 58 : 104;
      const dust = createParticleField(particleCount, 0.035, 0.46);
      const sparks = createParticleField(reduceMotion ? 5 : 16, 0.064, 0.65);
      particleFields.push(dust, sparks);
      scene.add(dust.points, sparks.points);

      new GLTFLoader().loadAsync(bookModelUrl).then((gltf) => {
        if (disposed) return;
        book = prepareBook(gltf.scene);
        book.root.rotation.set(-0.02, -0.2, -0.025);
        book.baseRotation.copy(book.root.rotation);
        scene.add(book.root);
        setReady(true);
      }).catch(() => {
        if (!disposed) setFailed(true);
      });

      if (!reduceMotion) {
        idleTimeline = gsap.timeline({ repeat: -1, yoyo: true, defaults: { ease: 'sine.inOut' } });
        idleTimeline.to(ambient, { lift: 0.045, duration: 2.9 }, 0)
          .to(ambient, { sway: 0.034, duration: 3.8 }, 0.25)
          .to(ambient, { tilt: 0.014, duration: 3.3 }, 0.5)
          .to(auraMaterial, { opacity: 0.29, duration: 3.6 }, 0.2)
          .to(aura.scale, { x: 3.42, y: 3.74, duration: 4.2 }, 0.1);
      }

      startOpeningRef.current = () => {
        if (disposed || openingTimeline) return;
        idleTimeline?.pause();
        gsap.killTweensOf(ambient);
        openingTimeline = gsap.timeline({
          defaults: { ease: 'power2.inOut' },
          onComplete: () => onOpenedRef.current(),
        });
        const transitionTime = reduceMotion ? 0.42 : 1.6;
        openingTimeline.to(pointerMotion.current, { x: 0, y: 0, hover: 0, duration: 0.3, ease: 'sine.out' }, 0)
          .to(clickMotion, { lift: 0.1, turn: 0.15, tilt: -0.055, scale: 1.085, glow: 1, duration: transitionTime, ease: 'power2.inOut' }, 0)
          .to(clickMotion, { particleBoost: reduceMotion ? 1 : 4.2, duration: reduceMotion ? 0.25 : 0.8, ease: 'power2.in' }, 0.05)
          .to(bookLight, { distance: 7, duration: reduceMotion ? 0.3 : 1.05, ease: 'power2.in' }, 0.05)
          .to(auraMaterial, { opacity: 0.95, duration: reduceMotion ? 0.25 : 0.78, ease: 'sine.in' }, 0.08)
          .to(aura.scale, { x: 5.8, y: 6.3, duration: reduceMotion ? 0.35 : 1.25, ease: 'power3.in' }, 0.08)
          .to(burst.scale, { x: 5.8, y: 5.8, duration: reduceMotion ? 0.28 : 1.02, ease: 'power3.in' }, 0.15)
          .to(burstMaterial, { opacity: 0.96, duration: reduceMotion ? 0.25 : 0.55, ease: 'sine.in' }, 0.15);
        if (transitionOverlay) {
          openingTimeline.fromTo(transitionOverlay,
            { opacity: 0, clipPath: 'circle(0% at 50% 50%)' },
            { opacity: 0.98, clipPath: 'circle(150% at 50% 50%)', duration: reduceMotion ? 0.34 : 1.03, ease: 'power3.in' },
            reduceMotion ? 0.08 : 0.58,
          );
        }
      };

      const resize = () => {
        const width = Math.max(1, host.clientWidth);
        const height = Math.max(1, host.clientHeight);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      };
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
      resize();

      renderer.setAnimationLoop((time) => {
        const elapsed = lastTime ? Math.min(60, time - lastTime) : 16;
        lastTime = time;
        const seconds = time * 0.001;

        if (book) {
          book.root.rotation.set(
            book.baseRotation.x + pointerMotion.current.y * 0.065 + ambient.tilt + clickMotion.tilt,
            book.baseRotation.y + pointerMotion.current.x * 0.105 + ambient.sway + clickMotion.turn,
            book.baseRotation.z - pointerMotion.current.x * 0.026,
          );
          book.root.position.set(pointerMotion.current.x * -0.025, ambient.lift + clickMotion.lift, 0.11 * clickMotion.glow);
          book.root.scale.setScalar(book.baseScale * clickMotion.scale);
          keyLight.intensity = 3.15 + pointerMotion.current.hover * 0.48 + clickMotion.glow * 3.55;
          bookLight.intensity = 0.65 + pointerMotion.current.hover * 0.28 + clickMotion.glow * 4.55;
        }

        if (!reduceMotion) {
          const acceleration = clickMotion.particleBoost;
          particleFields.forEach((field, index) => updateParticles(field, seconds * (index ? 1.25 : 1), acceleration));
          dust.points.material.opacity = 0.39 + pointerMotion.current.hover * 0.08 + clickMotion.glow * 0.2;
          sparks.points.material.opacity = 0.52 + clickMotion.glow * 0.36;
        } else {
          dust.points.material.opacity = 0.26;
          sparks.points.material.opacity = 0.38;
        }

        camera.position.z += ((4.25 - clickMotion.glow * 0.31) - camera.position.z) * Math.min(1, elapsed * 0.003);
        camera.position.y += ((0.05 + clickMotion.lift * 0.28) - camera.position.y) * Math.min(1, elapsed * 0.003);
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
      });
    } catch {
      setFailed(true);
    }

    return () => {
      disposed = true;
      startOpeningRef.current = null;
      idleTimeline?.kill();
      openingTimeline?.kill();
      gsap.killTweensOf(pointerMotion.current);
      resizeObserver?.disconnect();
      renderer?.setAnimationLoop(null);
      scene?.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) object.geometry.dispose();
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      glowTexture?.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    gsap.to(pointerMotion.current, { x, y, hover: 1, duration: 0.48, ease: 'power2.out', overwrite: 'auto' });
  };

  const handlePointerLeave = () => {
    gsap.to(pointerMotion.current, { x: 0, y: 0, hover: 0, duration: 0.7, ease: 'power2.out', overwrite: 'auto' });
  };

  const beginOpening = () => {
    if (!ready || opening || failed || !startOpeningRef.current) return;
    setOpening(true);
    startOpeningRef.current();
  };

  return <div className={`book3d-stage ${opening ? 'is-opening' : ''}`}>
    <div className="book3d-aura" aria-hidden="true" />
    <div className="book3d-shadow" aria-hidden="true" />
    <div className="book3d-renderer" ref={canvasHostRef} />
    {failed && <button className="book3d-fallback" onClick={onOpened} aria-label="Abrir The World Chronicle"><span>Eudorya</span><small>THE WORLD CHRONICLE</small></button>}
    <button className="book3d-hit-area" onClick={beginOpening} disabled={!ready || opening || failed} aria-label={opening ? 'A abrir The World Chronicle' : 'Abrir The World Chronicle'} onPointerMove={handlePointerMove} onPointerLeave={handlePointerLeave} />
    <div className="book3d-instruction" aria-live="polite">{opening ? 'A crónica desperta…' : ready ? 'ABRIR A CRÓNICA' : failed ? '' : 'A preparar o livro…'}{ready && !opening && <span>Enter ↵</span>}</div>
    <div ref={transitionOverlayRef} className="book3d-transition-overlay" aria-hidden="true" />
  </div>;
}
