"use client";

import { useEffect, useRef, useState } from "react";
import type { Application, Entity } from "playcanvas";
import { RiArrowDownLine as ArrowDown, RiArrowLeftLine as ArrowLeft, RiArrowRightLine as ArrowRight, RiArrowUpLine as ArrowUp, RiExpandDiagonalLine as Expand, RiMap2Line as MapIcon, RiCollapseDiagonalLine as Minimize2 } from "@remixicon/react";
import { mapPose, type World } from "../lib/world";
import { createWalker, parseCollision } from "../lib/walk.mjs";

const movement = [
  { key: "w", label: "Move forward", Icon: ArrowUp },
  { key: "a", label: "Move left", Icon: ArrowLeft },
  { key: "s", label: "Move backward", Icon: ArrowDown },
  { key: "d", label: "Move right", Icon: ArrowRight },
];
// Walk only. With a collision mesh the viewer stays on the floor, climbs stairs and is stopped by walls;
// without one it moves at a fixed height. Either way it cannot fly up or down.
const walkKeys = new Set(["w", "s", "a", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

type Pose = { position: [number, number, number]; yaw: number; pitch: number };
/** Where a planned result (e.g. the heat pump) stands in the scan, in world coordinates. */
export type Placement = {
  position: [number, number, number]; // floor point below the unit's centre
  rotation: number; // degrees around Y; the unit's front faces local +Z
  view: Pose; // camera pose that frames the result
  label: string;
  detail: string;
  models?: { url: string; scale: number; position: [number, number, number]; rotation: [number, number, number] }[];
};

export default function ScanViewer({ world, placement, showResult = false, minimap = true }: {
  world: World; placement?: Placement; showResult?: boolean; minimap?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const keys = useRef(new Set<string>());
  const toggle = useRef<(show: boolean) => void>(() => {});
  const wanted = useRef(showResult);
  const [state, setState] = useState<"loading" | "ready" | "still">("loading");
  const [expanded, setExpanded] = useState(false);
  const yawRad = world.start.yaw * Math.PI / 180;
  const initial = mapPose(world, world.start.position[0], world.start.position[2], -Math.sin(yawRad), -Math.cos(yawRad));

  useEffect(() => {
    wanted.current = showResult;
    toggle.current(showResult);
  }, [showResult]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const held = keys.current;
    const events = new AbortController();
    const options = { signal: events.signal };
    let app: Application;
    let camera: Entity;
    let result: Entity | undefined;
    let resizer: ResizeObserver;
    let yaw = world.start.yaw, pitch = world.start.pitch;
    let drag: { id: number; x: number; y: number } | undefined;
    let active = false;
    let fly: { from: Pose; to: Pose; t: number } | undefined;
    let walker: ReturnType<typeof createWalker> | undefined;
    let onFoot = false; // the walker stands under the camera; reset whenever the camera is posed directly
    setState("loading");

    function updateMarker() {
      const { x, z } = camera.getPosition();
      const forward = camera.forward;
      const pose = mapPose(world, x, z, forward.x, forward.z);
      if (marker.current) {
        marker.current.style.left = pose.x * 100 + "%";
        marker.current.style.top = pose.y * 100 + "%";
        marker.current.style.setProperty("--heading", pose.heading + "deg");
      }
    }
    function setPose(p: Pose) {
      onFoot = false;
      yaw = p.yaw;
      pitch = p.pitch;
      camera.setPosition(...p.position);
      camera.setEulerAngles(pitch, yaw, 0);
      updateMarker();
    }
    function resetPose() {
      held.clear();
      setPose(world.start);
    }
    function fallback() {
      if (!events.signal.aborted) {
        active = false;
        held.clear();
        if (camera) resetPose();
        setState("still");
      }
    }
    function flyTo(to: Pose) {
      const p = camera.getPosition();
      fly = { from: { position: [p.x, p.y, p.z], yaw, pitch }, to, t: 0 };
    }

    async function start() {
      const pc = await import("playcanvas");
      if (events.signal.aborted) return;
      app = new pc.Application(canvas, { graphicsDeviceOptions: { antialias: false, alpha: false, powerPreference: "high-performance" } });
      app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      const resize = () => app.graphicsDevice.resizeCanvas(canvas.clientWidth, canvas.clientHeight);
      resizer = new ResizeObserver(resize);
      resizer.observe(canvas);
      camera = new pc.Entity("Viewer");
      camera.addComponent("camera", { fov: 65, nearClip: 0.025, farClip: 150 });
      app.root.addChild(camera);
      resetPose();

      if (placement) {
        app.scene.ambientLight = new pc.Color(0.62, 0.62, 0.6);
        const sun = new pc.Entity("Light");
        sun.addComponent("light", { type: "directional", color: new pc.Color(1, 0.97, 0.92), intensity: 1.1 });
        sun.setEulerAngles(50, 30, 0);
        app.root.addChild(sun);
        result = await buildResult(pc, app, placement);
        if (events.signal.aborted) return;
        result.enabled = wanted.current;
        toggle.current = (show) => {
          if (!result) return;
          result.enabled = show;
          if (show && active) flyTo(placement.view);
        };
      }

      const asset = new pc.Asset("Scan", "gsplat", { url: world.splat });
      app.assets.add(asset);
      asset.once("error", fallback);
      asset.once("load", () => {
        if (events.signal.aborted) return;
        const scene = new pc.Entity("Scan");
        scene.addComponent("gsplat", { asset });
        app.root.addChild(scene);
        const onFrame = (_camera: unknown, _layer: unknown, ready: boolean) => {
          if (!ready || events.signal.aborted) return;
          app.systems.gsplat.off("frame:ready", onFrame);
          active = true;
          setState("ready");
          if (placement && wanted.current) setPose(placement.view);
        };
        app.systems.gsplat.on("frame:ready", onFrame);
      });

      canvas.addEventListener("webglcontextlost", fallback, options);
      canvas.addEventListener("pointerdown", e => {
        if (!active || drag || e.button !== 0) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        fly = undefined;
      }, options);
      canvas.addEventListener("pointermove", e => {
        if (!active || drag?.id !== e.pointerId) return;
        yaw -= (e.clientX - drag.x) * 0.18;
        pitch = Math.max(-82, Math.min(82, pitch - (e.clientY - drag.y) * 0.18));
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
        camera.setEulerAngles(pitch, yaw, 0);
        updateMarker();
      }, options);
      canvas.addEventListener("lostpointercapture", () => { drag = undefined; }, options);
      window.addEventListener("keydown", e => {
        if (!active || e.altKey || e.ctrlKey || e.metaKey || (e.target !== canvas && e.target !== document.body)) return;
        const key = e.key.toLowerCase();
        if (walkKeys.has(key)) {
          e.preventDefault();
          held.add(key);
          fly = undefined;
        }
      }, options);
      window.addEventListener("keyup", e => held.delete(e.key.toLowerCase()), options);
      window.addEventListener("blur", () => held.clear(), options);
      canvas.addEventListener("blur", () => held.clear(), options);
      document.addEventListener("visibilitychange", () => held.clear(), options);

      const top = new pc.Vec3();
      const screen = new pc.Vec3();
      app.on("update", (dt: number) => {
        if (fly) {
          fly.t = Math.min(1, fly.t + dt / 1.4);
          const k = fly.t < .5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2;
          const { from, to } = fly;
          const dy = ((to.yaw - from.yaw + 540) % 360) - 180;
          setPose({
            position: [0, 1, 2].map((i) => from.position[i] + (to.position[i] - from.position[i]) * k) as Pose["position"],
            yaw: from.yaw + dy * k,
            pitch: from.pitch + (to.pitch - from.pitch) * k,
          });
          if (fly.t >= 1) fly = undefined;
        }
        if (label.current && placement) {
          const visible = !!result?.enabled && active;
          if (visible) {
            top.set(placement.position[0], placement.position[1] + 2.05, placement.position[2]);
            camera.camera!.worldToScreen(top, screen);
            const inFront = screen.z > 0 && screen.x > 0 && screen.x < canvas.clientWidth && screen.y > 0 && screen.y < canvas.clientHeight;
            label.current.style.opacity = inFront ? "1" : "0";
            label.current.style.transform = `translate(${screen.x}px, ${screen.y}px) translate(-50%, -100%)`;
          } else label.current.style.opacity = "0";
        }
        if (!active || fly || !(held.size || onFoot)) return;
        const pressed = (letter: string, arrow: string) => Number(held.has(letter) || held.has(arrow));
        const ahead = pressed("w", "arrowup") - pressed("s", "arrowdown");
        const side = pressed("d", "arrowright") - pressed("a", "arrowleft");
        const seconds = Math.min(dt, .08);
        const distance = seconds * 1.5 / (Math.hypot(ahead, side) || 1);
        const angle = yaw * Math.PI / 180;
        const pos = camera.getPosition();
        let dx = (Math.cos(angle) * side - Math.sin(angle) * ahead) * distance;
        let dz = -(Math.sin(angle) * side + Math.cos(angle) * ahead) * distance;
        const pixel = mapPose(world, pos.x + dx, pos.z + dz, 0, -1);
        if (!(pixel.x >= 0 && pixel.x <= 1 && pixel.y >= 0 && pixel.y <= 1)) dx = dz = 0;
        // On foot the walker also runs while no key is held, so a fall or a step finishes on its own.
        if (walker && !onFoot) onFoot = walker.place(pos.x, pos.y, pos.z);
        if (walker && onFoot) camera.setPosition(...walker.move(dx, dz, seconds));
        else camera.setPosition(pos.x + dx, pos.y, pos.z + dz);
        if (dx || dz) updateMarker();
      });
      app.start();
      resize();
      app.assets.load(asset);
      if (world.collision) {
        // Optional: a missing or damaged collision file leaves the fixed-height movement in place.
        fetch(world.collision, { signal: events.signal })
          .then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error("no collision")))
          .then(buffer => { walker = createWalker(parseCollision(buffer)); })
          .catch(() => {});
      }
    }
    void start().catch(fallback);
    return () => {
      events.abort();
      held.clear();
      toggle.current = () => {};
      resizer?.disconnect();
      app?.destroy();
    };
  }, [world, placement]);

  return <>
    <div className="scan-surface">
      <img className="scan-still" src={world.still} alt={world.title} />
      <canvas ref={canvasRef} tabIndex={state === "ready" ? 0 : -1}
        aria-label="Explore the scan. Drag to look, use WASD or arrow keys to walk."
        className={state === "ready" ? "scan-live" : ""} />
    </div>
    {placement && (
      <div ref={label} className="result-label" aria-hidden={!showResult}>
        <b>{placement.label}</b><span>{placement.detail}</span>
      </div>
    )}
    <span className="scan-status" role="status">{state === "loading" ? "Loading 3D scan…" : state === "still" ? "Still preview · 3D unavailable" : ""}</span>
    {state === "ready" && <div className="walk-pad" aria-label="Movement controls">
      {movement.map(({ key, label, Icon }) => <button key={key} aria-label={label}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); keys.current.add(key); }}
        onLostPointerCapture={() => keys.current.delete(key)}
        onClick={e => { if (e.detail === 0) { keys.current.add(key); setTimeout(() => keys.current.delete(key), 150); } }}>
        <Icon />
      </button>)}
    </div>}
    {minimap && (
      <button className="minimap" aria-label={expanded ? "Collapse floorplan" : "Expand floorplan"}
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <span className="map-label"><MapIcon /> Floorplan {expanded ? <Minimize2 /> : <Expand />}</span>
        <span className="map-image">
          <img src={world.floorplan} width={world.width} height={world.height} alt="Top-down floorplan" />
          {placement && <span className={"map-result" + (showResult ? " on" : "")} style={{
            left: mapPose(world, placement.position[0], placement.position[2], 0, -1).x * 100 + "%",
            top: mapPose(world, placement.position[0], placement.position[2], 0, -1).y * 100 + "%",
          }} />}
          <span ref={marker} aria-label="Viewer position and heading" className="map-marker"
            style={{ left: initial.x * 100 + "%", top: initial.y * 100 + "%", "--heading": initial.heading + "deg" } as React.CSSProperties} />
        </span>
      </button>
    )}
  </>;
}

type PC = typeof import("playcanvas");

/** The planned heat pump: a GLB from /models if present, else a simple indoor unit with a hot-water tank. */
async function buildResult(pc: PC, app: Application, p: Placement): Promise<Entity> {
  const root = new pc.Entity("Result");
  root.setPosition(...p.position);
  root.setEulerAngles(0, p.rotation, 0);
  app.root.addChild(root);

  const material = (hex: string, o: { metal?: number; gloss?: number; opacity?: number; emissive?: string } = {}) => {
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color().fromString(hex);
    m.useMetalness = true;
    m.metalness = o.metal ?? 0;
    m.gloss = o.gloss ?? 0.55;
    if (o.emissive) m.emissive = new pc.Color().fromString(o.emissive);
    if (o.opacity !== undefined) {
      m.opacity = o.opacity;
      m.blendType = pc.BLEND_NORMAL;
      m.depthWrite = false;
    }
    m.update();
    return m;
  };
  const part = (type: "box" | "cylinder", mat: InstanceType<PC["StandardMaterial"]>, pos: number[], scale: number[], rot: number[] = [0, 0, 0]) => {
    const e = new pc.Entity();
    e.addComponent("render", { type, material: mat, castShadows: false });
    e.setLocalPosition(pos[0], pos[1], pos[2]);
    e.setLocalScale(scale[0], scale[1], scale[2]);
    e.setLocalEulerAngles(rot[0], rot[1], rot[2]);
    root.addChild(e);
    return e;
  };

  // Footprint incl. service clearance, always drawn.
  const zone = material("#2fbf7a", { opacity: 0.22, emissive: "#1d7a4d" });
  part("box", zone, [0.1, 0.004, 0.05], [1.7, 0.008, 1.0]);
  const edge = material("#2fbf7a", { emissive: "#2fbf7a" });
  part("box", edge, [0.1, 0.008, 0.55], [1.7, 0.012, 0.025]);
  part("box", edge, [-0.75, 0.008, 0.05], [0.025, 0.012, 1.0]);

  // Real models (CC BY, see public/models/CREDITS.md); the simple shapes below are only a fallback.
  if (p.models?.length) {
    const loaded = await Promise.all(p.models.map((m) => new Promise<boolean>((done) =>
      app.assets.loadFromUrl(m.url, "container", (err, asset) => {
        if (err || !asset) return done(false);
        const e = (asset.resource as { instantiateRenderEntity: () => Entity }).instantiateRenderEntity();
        e.setLocalPosition(...m.position);
        e.setLocalEulerAngles(...m.rotation);
        e.setLocalScale(m.scale, m.scale, m.scale);
        root.addChild(e);
        done(true);
      }))));
    if (loaded.every(Boolean)) return root;
  }

  const white = material("#f3f3ef", { gloss: 0.7 });
  const grey = material("#d9dad5", { gloss: 0.6 });
  const dark = material("#1f2a25", { gloss: 0.8 });
  const green = material("#1c4a37", { gloss: 0.5 });
  const copper = material("#b8733f", { metal: 0.9, gloss: 0.7 });
  // Indoor unit tower with integrated controls: 60 × 65 × 180 cm.
  part("box", material("#3a3f3c"), [0, 0.03, 0], [0.62, 0.06, 0.67]);
  part("box", white, [0, 0.93, 0], [0.6, 1.74, 0.65]);
  part("box", grey, [0, 1.45, 0.326], [0.54, 0.58, 0.01]);
  part("box", dark, [0, 1.56, 0.333], [0.2, 0.11, 0.012]);
  part("box", material("#3ad08a", { emissive: "#3ad08a" }), [0.06, 1.56, 0.34], [0.03, 0.03, 0.005]);
  part("box", green, [0, 1.12, 0.33], [0.6, 0.025, 0.012]);
  // Hot-water tank next to it: Ø 55 cm, 140 cm.
  part("cylinder", white, [0.72, 0.7, 0.02], [0.55, 1.4, 0.55]);
  part("cylinder", grey, [0.72, 1.41, 0.02], [0.56, 0.03, 0.56]);
  // Pipes from both units up and into the wall behind.
  for (const [x, h] of [[-0.14, 1.8], [0.14, 1.8], [0.64, 1.42], [0.8, 1.42]] as const) {
    part("cylinder", copper, [x, h + 0.25, -0.12], [0.03, 0.5, 0.03]);
    part("cylinder", copper, [x, h + 0.5, -0.27], [0.03, 0.3, 0.03], [90, 0, 0]);
  }
  return root;
}
