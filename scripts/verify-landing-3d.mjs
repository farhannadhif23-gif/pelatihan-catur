import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const asset = readFileSync("public/models/ssci-chess-draco.glb");
assert.equal(asset.toString("ascii", 0, 4), "glTF");
assert.equal(asset.readUInt32LE(4), 2);
assert.equal(asset.readUInt32LE(8), asset.length);
assert.ok(asset.length < 1_500_000);
const gltf = JSON.parse(asset.toString("utf8", 20, 20 + asset.readUInt32LE(12)));
const nodes = [
  "Board", "Board_Frame", "Board_Inlay", "Piece_King", "Piece_Rook",
  "Piece_Knight_Hero", "Piece_Knight_Ivory", "Piece_Bishop", "Piece_Bishop_Back",
  "Piece_Pawn_Hero", "Piece_Pawn_Terracotta", "Piece_Pawn_Honey",
];
for (const name of nodes) {
  const node = gltf.nodes.find(n => n.name === name);
  assert.ok(node, name);
  const mesh = gltf.meshes[node.mesh];
  assert.equal(mesh.primitives.length, 1, name);
  const primitive = mesh.primitives[0];
  assert.ok(primitive.extensions?.KHR_draco_mesh_compression, name);
  assert.ok(gltf.accessors[primitive.attributes.POSITION].count <= 65535, name);
  assert.ok(gltf.accessors[primitive.attributes.NORMAL], name);
}
assert.ok(gltf.buffers.every(buffer => !buffer.uri));
for (const file of ["draco/draco_decoder.wasm", "draco/draco_wasm_wrapper.js", "models/chess-poster.webp"]) {
  assert.ok(statSync(join("public", file)).size > 0);
}
console.log(`OK — ${nodes.length} objek, ${asset.length} byte, Draco dan poster lokal`);

if (process.argv.includes("--local")) {
  const base = "http://127.0.0.1:3100";
  for (const path of ["/", "/login", "/learn", "/coach", "/admin", "/report/test-invalid", "/models/ssci-chess-draco.glb"]) {
    const res = await fetch(base + path, { redirect: "manual" });
    const content = await res.text();
    if (["/learn","/coach","/admin"].includes(path)) {
      assert.equal(res.status, 307);
      const target = new URL(res.headers.get("location"), base);
      assert.equal(target.pathname, "/login");
      assert.equal(target.searchParams.get("next"), path);
    } else {
      assert.equal(res.status, 200, path);
    }
    if (path === "/") {
      assert.match(content, /ssci-landing-3d/);
      assert.match(res.headers.get("content-security-policy"), /connect-src 'self';/);
      assert.doesNotMatch(content, /student-roster/);
    }
    if (path.startsWith("/report/")) assert.match(content, /Tautan Rapor Tidak Valid/);
    console.log(res.status, path);
  }
}
