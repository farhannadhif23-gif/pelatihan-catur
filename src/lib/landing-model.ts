import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Mesh } from "three";

// Blender exports local geometry only. The WebGL stage owns the animation and materials.
export async function loadStudioMeshes(names: string[], signal: AbortSignal) {
  const decoder = new DRACOLoader().setDecoderPath("/draco/").setWorkerLimit(2);
  try {
    const response = await fetch("/models/ssci-chess-draco.glb", { signal });
    if (!response.ok) throw new Error("Model SSCI tidak tersedia");
    const bytes = await response.arrayBuffer();
    signal.throwIfAborted();
    const { scene } = await new GLTFLoader().setDRACOLoader(decoder).parseAsync(bytes, "");
    return new Map(names.map(name => {
      const mesh = scene.getObjectByName(name) as Mesh | undefined;
      const geo = mesh?.geometry;
      if (!geo?.index || !geo.attributes.normal || geo.attributes.position.count > 65535) {
        throw new Error(`Geometri tidak sesuai untuk ${name}`);
      }
      return [name, {
        positions: new Float32Array(geo.attributes.position.array),
        normals: new Float32Array(geo.attributes.normal.array),
        indices: new Uint16Array(geo.index.array),
      }];
    }));
  } finally {
    decoder.dispose();
  }
}
