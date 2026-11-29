export type World = {
  title: string;
  splat: string;
  floorplan: string;
  still: string;
  /** Collision mesh for walking (scripts/collision-mesh.mjs). Without it the viewer moves at a fixed height. */
  collision?: string;
  video?: string;
  width: number;
  height: number;
  pixelFromWorld: number[][];
  start: { position: [number, number, number]; yaw: number; pitch: number };
};

export function mapPose(world: World, x: number, z: number, forwardX: number, forwardZ: number) {
  const [[a, b, tx], [c, d, ty]] = world.pixelFromWorld;
  return {
    x: (a * x + b * z + tx) / world.width,
    y: (c * x + d * z + ty) / world.height,
    heading: Math.atan2(a * forwardX + b * forwardZ, -(c * forwardX + d * forwardZ)) * 180 / Math.PI,
  };
}
