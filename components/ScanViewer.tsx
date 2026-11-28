"use client";

import { useEffect, useRef, useState } from "react";
import type { Application, Entity } from "playcanvas";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Expand, Map as MapIcon, Minimize2, RotateCcw } from "lucide-react";
import { mapPose, type World } from "../lib/world";

const movement = [
  { key: "w", label: "Move forward", Icon: ArrowUp },
  { key: "a", label: "Move left", Icon: ArrowLeft },
  { key: "s", label: "Move backward", Icon: ArrowDown },
  { key: "d", label: "Move right", Icon: ArrowRight },
];
const walkKeys = new Set(["w", "s", "a", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);

export default function ScanViewer({ world }: { world: World }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const reset = useRef<() => void>(null);
  const keys = useRef(new Set<string>());
  const [state, setState] = useState<"loading" | "ready" | "still">("loading");
  const [expanded, setExpanded] = useState(false);
  const yawRad = world.start.yaw * Math.PI / 180;
  const initial = mapPose(world, world.start.position[0], world.start.position[2], -Math.sin(yawRad), -Math.cos(yawRad));

  useEffect(() => {
    const canvas = canvasRef.current!;
    const held = keys.current;
    const events = new AbortController();
    const options = { signal: events.signal };
    let app: Application;
    let camera: Entity;
    let resizer: ResizeObserver;
    let yaw = world.start.yaw, pitch = world.start.pitch;
    let drag: { id: number; x: number; y: number } | undefined;
    let active = false;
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
    function resetPose() {
      held.clear();
      yaw = world.start.yaw;
      pitch = world.start.pitch;
      camera.setPosition(...world.start.position);
      camera.setEulerAngles(pitch, yaw, 0);
      updateMarker();
    }
    function fallback() {
      if (!events.signal.aborted) {
        active = false;
        held.clear();
        if (camera) resetPose();
        setState("still");
      }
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
      reset.current = resetPose;
      const asset = new pc.Asset("Scan", "gsplat", { url: world.splat });
      app.assets.add(asset);
      asset.once("error", fallback);
      asset.once("load", () => {
        if (events.signal.aborted) return;
        const scene = new pc.Entity("Office scan");
        scene.addComponent("gsplat", { asset });
        app.root.addChild(scene);
        const onFrame = (_camera: unknown, _layer: unknown, ready: boolean) => {
          if (!ready || events.signal.aborted) return;
          app.systems.gsplat.off("frame:ready", onFrame);
          active = true;
          setState("ready");
        };
        app.systems.gsplat.on("frame:ready", onFrame);
      });

      canvas.addEventListener("webglcontextlost", fallback, options);
      canvas.addEventListener("pointerdown", e => {
        if (!active || drag || e.button !== 0) return;
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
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
        }
      }, options);
      window.addEventListener("keyup", e => held.delete(e.key.toLowerCase()), options);
      window.addEventListener("blur", () => held.clear(), options);
      canvas.addEventListener("blur", () => held.clear(), options);
      document.addEventListener("visibilitychange", () => held.clear(), options);

      app.on("update", (dt: number) => {
        if (!active || !held.size) return;
        const pressed = (letter: string, arrow: string) => Number(held.has(letter) || held.has(arrow));
        const ahead = pressed("w", "arrowup") - pressed("s", "arrowdown");
        const side = pressed("d", "arrowright") - pressed("a", "arrowleft");
        const distance = Math.min(dt, .08) * 1.5 / (Math.hypot(ahead, side) || 1);
        const angle = yaw * Math.PI / 180;
        const pos = camera.getPosition();
        const x = pos.x + (Math.cos(angle) * side - Math.sin(angle) * ahead) * distance;
        const z = pos.z - (Math.sin(angle) * side + Math.cos(angle) * ahead) * distance;
        const pixel = mapPose(world, x, z, 0, -1);
        if (pixel.x >= 0 && pixel.x <= 1 && pixel.y >= 0 && pixel.y <= 1) {
          camera.setPosition(x, pos.y, z);
          updateMarker();
        }
      });
      app.start();
      resize();
      app.assets.load(asset);
    }
    void start().catch(fallback);
    return () => {
      events.abort();
      held.clear();
      reset.current = null;
      resizer?.disconnect();
      app?.destroy();
    };
  }, [world]);

  return <>
    <div className="scan-surface">
      <img className="scan-still" src={world.still} alt={world.title} />
      <canvas ref={canvasRef} tabIndex={state === "ready" ? 0 : -1}
        aria-label="Explore the scan. Drag to look and use WASD or arrow keys to move."
        className={state === "ready" ? "scan-live" : ""} />
    </div>
    <div className="viewer-tools">
      <div className="scan-hint" role="status">{state === "loading" ? "Loading 3D scan…" :
        state === "still" ? "Still preview · 3D unavailable" : <><span className="desktop-hint">Drag to look · WASD to move</span><span className="touch-hint">Drag to look</span></>}</div>
      {state === "ready" && <button className="view-reset" aria-label="Reset view" title="Reset view" onClick={() => reset.current?.()}><RotateCcw /></button>}
    </div>
    {state === "ready" && <div className="walk-pad" aria-label="Movement controls">
      {movement.map(({ key, label, Icon }) => <button key={key} aria-label={label}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); keys.current.add(key); }}
        onLostPointerCapture={() => keys.current.delete(key)}
        onClick={e => { if (e.detail === 0) { keys.current.add(key); setTimeout(() => keys.current.delete(key), 150); } }}>
        <Icon />
      </button>)}
    </div>}
    <button className="minimap" aria-label={expanded ? "Collapse floorplan" : "Expand floorplan"}
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      <span className="map-label"><MapIcon /> Floorplan {expanded ? <Minimize2 /> : <Expand />}</span>
      <span className="map-image">
        <img src={world.floorplan} width={world.width} height={world.height} alt="Top-down floorplan" />
        <span ref={marker} aria-label="Viewer position and heading" className="map-marker"
          style={{ left: initial.x * 100 + "%", top: initial.y * 100 + "%", "--heading": initial.heading + "deg" } as React.CSSProperties} />
      </span>
    </button>
  </>;
}
