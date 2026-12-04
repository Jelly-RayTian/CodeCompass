import { useEffect, useRef } from 'react';
import {
  AmbientLight,
  BoxGeometry,
  Color,
  ConeGeometry,
  CubicBezierCurve3,
  DirectionalLight,
  GridHelper,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import {
  architectureRoles,
  type ArchitectureLink,
  type ArchitectureModule,
  type ArchitectureRole,
} from '@/lib/architectureModel';

const slots: Record<ArchitectureRole, [number, number]> = {
  interface: [-4.3, -2.7],
  services: [-0.2, 0.55],
  data: [4.7, 2.0],
  tests: [-4.0, 3.6],
  shared: [3.8, -3.8],
};

interface SceneProps {
  modules: ArchitectureModule[];
  links: ArchitectureLink[];
  focused: ArchitectureRole | null;
  zh: boolean;
  onFocus: (role: ArchitectureRole) => void;
  onUnavailable: () => void;
}

export default function ArchitectureScene({
  modules,
  links,
  focused,
  zh,
  onFocus,
  onUnavailable,
}: SceneProps): JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<ArchitectureRole, HTMLButtonElement>());
  const handle = useRef<{
    highlight: (role: ArchitectureRole | null) => void;
    reset: () => void;
    rotate: (direction: number) => void;
  } | null>(null);

  useEffect(() => {
    const surface = host.current;
    if (surface === null) return undefined;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'low-power',
      });
    } catch {
      onUnavailable();
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0x0a121f, 0);
    renderer.domElement.setAttribute('aria-hidden', 'true');
    surface.prepend(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(34, 1, 0.1, 110);
    const start = new Vector3(10, 12.4, 17.2);
    camera.position.copy(start);
    const controls = new OrbitControls(camera, renderer.domElement);
    const target = new Vector3(0.1, 0.05, 0);
    controls.target.copy(target);
    controls.minDistance = 10;
    controls.maxDistance = 43;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minPolarAngle = 0.12;
    controls.enablePan = false;
    controls.zoomSpeed = 0.63;
    controls.update();

    scene.add(new AmbientLight(0x9bb7ff, 2.7));
    const key = new DirectionalLight(0xd7eaff, 3.8);
    key.position.set(-5, 12, 6);
    scene.add(key);
    const rim = new DirectionalLight(0x6b7df0, 2.2);
    rim.position.set(4, 4, -8);
    scene.add(rim);
    const grid = new GridHelper(28, 28, 0x344e6a, 0x243348);
    grid.position.y = -0.23;
    const gridMaterials = Array.isArray(grid.material)
      ? grid.material
      : [grid.material];
    for (const material of gridMaterials) {
      material.transparent = true;
      material.opacity = 0.4;
    }
    scene.add(grid);

    const disposables: Array<{ dispose: () => void }> = [
      grid.geometry,
      ...gridMaterials,
    ];
    const anchors = new Map<ArchitectureRole, Vector3>();
    const ports = new Map<ArchitectureRole, Vector3>();
    const bases = new Map<ArchitectureRole, MeshBasicMaterial>();
    const maximum = Math.max(
      1,
      ...modules.map((module) => module.files.length),
    );
    for (const module of modules) {
      const [x, z] = slots[module.id];
      const height = 0.54 + 1.54 * Math.sqrt(module.files.length / maximum);
      const color = new Color(architectureRoles[module.id].color);
      const cluster = new Group();
      cluster.position.set(x, 0, z);
      scene.add(cluster);

      const floorGeometry = new BoxGeometry(3.12, 0.09, 2.32);
      const floorMaterial = new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.19,
      });
      const floor = new Mesh(floorGeometry, floorMaterial);
      floor.position.y = -0.07;
      cluster.add(floor);
      bases.set(module.id, floorMaterial);
      disposables.push(floorGeometry, floorMaterial);

      const slabGeometry = new BoxGeometry(2.77, height / 4 - 0.02, 1.98);
      const slabMaterial = new MeshStandardMaterial({
        color: color.clone().multiplyScalar(0.39),
        emissive: color,
        emissiveIntensity: 0.13,
        roughness: 0.37,
        metalness: 0.28,
      });
      for (let level = 0; level < 4; level += 1) {
        const slab = new Mesh(slabGeometry, slabMaterial);
        slab.position.y = (height / 4) * (level + 0.5);
        cluster.add(slab);
      }
      disposables.push(slabGeometry, slabMaterial);

      const capGeometry = new BoxGeometry(2.82, 0.05, 2.0);
      const capMaterial = new MeshStandardMaterial({
        color,
        roughness: 0.32,
        metalness: 0.32,
        emissive: color,
        emissiveIntensity: 0.19,
      });
      const cap = new Mesh(capGeometry, capMaterial);
      cap.position.y = height + 0.01;
      cluster.add(cap);
      disposables.push(capGeometry, capMaterial);
      anchors.set(module.id, new Vector3(x, height + 0.62, z));
      ports.set(module.id, new Vector3(x, height + 0.05, z));
    }

    const dotGeometry = new SphereGeometry(0.092, 9, 7);
    const arrow = new ConeGeometry(0.115, 0.28, 8);
    const up = new Vector3(0, 1, 0);
    disposables.push(dotGeometry, arrow);
    const paths = links.flatMap((link) => {
      const startPort = ports.get(link.source);
      const endPort = ports.get(link.target);
      if (startPort === undefined || endPort === undefined) return [];
      const direction = endPort.clone().sub(startPort);
      const tangent = new Vector3(-direction.z, 0, direction.x).normalize();
      const start = startPort.clone().addScaledVector(direction, 0.13);
      const end = endPort.clone().addScaledVector(direction, -0.15);
      const height = 1.2 + Math.min(direction.length() * 0.16, 1.5);
      const curve = new CubicBezierCurve3(
        start,
        start
          .clone()
          .addScaledVector(direction, 0.24)
          .addScaledVector(tangent, 0.69)
          .add(new Vector3(0, height, 0)),
        end
          .clone()
          .addScaledVector(direction, -0.24)
          .addScaledVector(tangent, 0.69)
          .add(new Vector3(0, height, 0)),
        end,
      );
      const tube = new TubeGeometry(
        curve,
        24,
        Math.min(0.018 + link.count * 0.0018, 0.044),
        5,
        false,
      );
      const material = new MeshBasicMaterial({
        color: '#79a6cd',
        transparent: true,
        opacity: 0.47,
        depthWrite: false,
      });
      const light = new MeshBasicMaterial({
        color: '#e9f8ff',
        transparent: true,
        opacity: 0.97,
      });
      const body = new Mesh(tube, material);
      const tip = new Mesh(arrow, material);
      tip.position.copy(curve.getPointAt(0.87));
      tip.quaternion.setFromUnitVectors(
        up,
        curve.getTangentAt(0.87).normalize(),
      );
      const points = [
        new Mesh(dotGeometry, light),
        new Mesh(dotGeometry, light),
      ];
      scene.add(body, tip, ...points);
      disposables.push(tube, material, light);
      return [{ link, curve, material, light, points }];
    });

    let selection: ArchitectureRole | null = null;
    let animation: number | null = null;
    let onScreen = true;
    let width = 0;
    let height = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const projection = new Vector3();
    const labelOrder = [...anchors.keys()];

    const requestFrame = (): void => {
      if (animation === null) animation = requestAnimationFrame(render);
    };

    function render(now: number): void {
      animation = null;
      if (width === 0 || height === 0 || document.hidden || !onScreen) return;
      camera.updateMatrixWorld();
      const occupied: Array<{ x: number; y: number }> = [];
      for (const role of labelOrder) {
        const label = labels.current.get(role);
        const coordinate = anchors.get(role);
        if (label === undefined || coordinate === undefined) continue;
        projection.copy(coordinate).project(camera);
        const x = (0.5 + projection.x / 2) * width;
        const y = (0.5 - projection.y / 2) * height;
        const fits =
          x > 58 &&
          x < width - 58 &&
          y > 21 &&
          y < height - 20 &&
          projection.z < 1 &&
          !occupied.some(
            (position) =>
              Math.abs(position.x - x) < 98 && Math.abs(position.y - y) < 39,
          );
        if (fits) occupied.push({ x, y });
        label.style.visibility = fits ? 'visible' : 'hidden';
        label.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -70%)`;
      }

      let flowing = false;
      for (const { link, curve, points } of paths) {
        const active =
          selection !== null &&
          (link.source === selection || link.target === selection) &&
          !motion.matches;
        flowing ||= active;
        points.forEach((point, index) => {
          point.visible = active;
          if (active)
            point.position.copy(curve.getPointAt((now / 1850 + index / 2) % 1));
        });
      }
      renderer.render(scene, camera);
      if (flowing) requestFrame();
    }

    const highlight = (role: ArchitectureRole | null): void => {
      selection = role;
      if (role !== null) {
        const ordinal = labelOrder.indexOf(role);
        if (ordinal > 0) labelOrder.unshift(...labelOrder.splice(ordinal, 1));
      }
      for (const [id, material] of bases)
        material.opacity = role === id ? 0.62 : 0.19;
      for (const { link, material, light } of paths) {
        const outgoing = role === link.source;
        const incoming = role === link.target;
        const color = outgoing ? '#bfe8ff' : incoming ? '#9df1d5' : '#6f93b5';
        material.color.set(color);
        light.color.set(color);
        material.opacity =
          outgoing || incoming ? 0.97 : role === null ? 0.58 : 0.2;
      }
      requestFrame();
    };

    const reset = (): void => {
      camera.position.copy(start);
      controls.target.copy(target);
      controls.update();
      requestFrame();
    };

    const rotate = (direction: number): void => {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(up, (direction * Math.PI) / 9);
      camera.position.copy(controls.target).add(offset);
      controls.update();
      requestFrame();
    };

    handle.current = { highlight, reset, rotate };
    const fit = (): void => {
      width = surface.clientWidth;
      height = surface.clientHeight;
      if (width === 0 || height === 0) return;
      camera.aspect = width / height;
      camera.fov = width < 560 ? 44 : 34;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      requestFrame();
    };

    const resize = new ResizeObserver(fit);
    resize.observe(surface);
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      requestFrame();
    });
    visibility.observe(surface);
    controls.addEventListener('change', requestFrame);
    motion.addEventListener('change', requestFrame);
    document.addEventListener('visibilitychange', requestFrame);
    const lost = (event: Event): void => {
      event.preventDefault();
      onUnavailable();
    };
    renderer.domElement.addEventListener('webglcontextlost', lost);
    fit();
    highlight(null);

    return () => {
      if (animation !== null) cancelAnimationFrame(animation);
      handle.current = null;
      resize.disconnect();
      visibility.disconnect();
      controls.dispose();
      document.removeEventListener('visibilitychange', requestFrame);
      motion.removeEventListener('change', requestFrame);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      for (const resource of disposables) resource.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [links, modules, onUnavailable]);

  useEffect(() => {
    handle.current?.highlight(focused);
  }, [focused, links, modules]);

  return (
    <div
      ref={host}
      className="architecture-scene"
      aria-label={zh ? '可旋转的三维模块图' : 'Rotatable 3D module map'}
    >
      {modules.map((module) => {
        const style = architectureRoles[module.id];
        return (
          <button
            key={module.id}
            ref={(button) => {
              if (button === null) labels.current.delete(module.id);
              else labels.current.set(module.id, button);
            }}
            className="architecture-pin"
            type="button"
            aria-pressed={focused === module.id}
            onClick={() => onFocus(module.id)}
            style={{ borderColor: style.color }}
          >
            <strong>{zh ? style.zh : style.label}</strong>
            <span>
              {module.files.length}{' '}
              {zh ? '个文件' : module.files.length === 1 ? 'file' : 'files'}
            </span>
          </button>
        );
      })}
      <div className="architecture-camera">
        <button
          type="button"
          onClick={() => handle.current?.rotate(-1)}
          aria-label={zh ? '向左旋转' : 'Rotate left'}
        >
          ↶
        </button>
        <button
          type="button"
          onClick={() => handle.current?.rotate(1)}
          aria-label={zh ? '向右旋转' : 'Rotate right'}
        >
          ↷
        </button>
        <button type="button" onClick={() => handle.current?.reset()}>
          {zh ? '重置视角' : 'Reset view'}
        </button>
      </div>
    </div>
  );
}
