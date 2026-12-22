// 線がキャラクターのどこに当たるかを、軽く調べる（立体視の「見つめて反応」用。2026-12-22）
// three の当たりの計算（Raycaster）は、体が動く模型（SkinnedMesh）では三角形ごとに頂点を骨で動かし直すので重い
// （約 4.7 万三角形で、画面 2 枚を描くのと同じくらい）。1 秒に何回も調べるとカクカクした → 次の 3 つで軽くする：
//   ① 読み込んだときに一度だけ、三角形を「いちばん重い骨」ごとに分け、さらに元の姿勢で CELL m の升目ごとの小さなかたまりにする
//   ② 調べるときは、かたまりの中心をその骨の今の動きで動かし、線がかたまりの球（半径＋ゆとり MARGIN）を通るものだけを調べる
//   ③ 頂点を骨で動かすのは 1 回の調べで 1 頂点 1 回だけ（となりの三角形と分け合う）
// 返す当たりは three と同じ形（object・face{a,b,c,materialIndex}・point・distance）なので、touch.js の regionFromSkin にそのまま渡せる
import * as THREE from 'three';

const CELL = 0.08, MARGIN = 0.06;   // かたまりの升目の大きさ・球のゆとり（m。いくつかの骨で動く頂点のずれの分）

export function createGazePick(vrm) {
  const meshes = [];
  vrm.scene.traverse((o) => { if (o.isSkinnedMesh && o.geometry && o.geometry.index && o.geometry.attributes.skinIndex) meshes.push(o); });
  const data = meshes.map((m) => {
    const g = m.geometry, idx = g.index.array, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const pos = g.attributes.position;
    const byKey = new Map();   // 「骨・升目」→ 三角形
    for (let t = 0, n = idx.length / 3; t < n; t++) {
      const v = idx[t * 3];
      let bi = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(v, k); if (w > bw) { bw = w; bi = si.getComponent(v, k); } }
      const cx = (pos.getX(idx[t * 3]) + pos.getX(idx[t * 3 + 1]) + pos.getX(idx[t * 3 + 2])) / 3;
      const cy = (pos.getY(idx[t * 3]) + pos.getY(idx[t * 3 + 1]) + pos.getY(idx[t * 3 + 2])) / 3;
      const cz = (pos.getZ(idx[t * 3]) + pos.getZ(idx[t * 3 + 1]) + pos.getZ(idx[t * 3 + 2])) / 3;
      const key = bi + ':' + Math.floor(cx / CELL) + ',' + Math.floor(cy / CELL) + ',' + Math.floor(cz / CELL);
      let a = byKey.get(key); if (!a) byKey.set(key, a = { bi, tris: [] }); a.tris.push(t);
    }
    const bones = new Map();   // 骨 → { bone, inv, chunks }
    for (const { bi, tris } of byKey.values()) {
      const bone = m.skeleton.bones[bi]; if (!bone) continue;
      // かたまりの中心と半径（元の姿勢の模型の中で）
      const c = new THREE.Vector3(), q = new THREE.Vector3(); let n = 0;
      for (const t of tris) for (let k = 0; k < 3; k++) { c.add(q.fromBufferAttribute(pos, idx[t * 3 + k])); n++; }
      c.divideScalar(n);
      let r = 0;
      for (const t of tris) for (let k = 0; k < 3; k++) r = Math.max(r, q.fromBufferAttribute(pos, idx[t * 3 + k]).distanceTo(c));
      let e = bones.get(bi); if (!e) bones.set(bi, e = { bone, inv: m.skeleton.boneInverses[bi], chunks: [] });
      e.chunks.push({ c, r: r + MARGIN, tris: Uint32Array.from(tris) });
    }
    const count = pos.count;
    return { m, idx, groups: g.groups || [], bones: [...bones.values()], cache: new Float32Array(count * 3), stamp: new Uint32Array(count) };
  });

  let gen = 0;
  const wRay = new THREE.Ray(), lRay = new THREE.Ray(), inv = new THREE.Matrix4();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), P = new THREE.Vector3(), cw = new THREE.Vector3(), M = new THREE.Matrix4();
  function vtx(d, i, out) {
    if (d.stamp[i] === gen) return out.fromArray(d.cache, i * 3);
    d.m.getVertexPosition(i, out);   // 形の変化（表情）と骨での動きを入れた、模型の中の位置
    out.toArray(d.cache, i * 3); d.stamp[i] = gen;
    return out;
  }
  const visible = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

  let lastTested = 0;
  function pick(origin, dir, far = 20) {
    gen = (gen + 1) >>> 0 || 1;
    wRay.set(origin, dir);
    let best = null; lastTested = 0;
    for (const d of data) {
      if (!visible(d.m)) continue;
      inv.copy(d.m.matrixWorld).invert();
      lRay.copy(wRay).applyMatrix4(inv);
      for (const b of d.bones) {
        // 元の姿勢 → 今の世界の位置（その骨だけで動かす近似）：模型の世界 × bindMatrixInverse × 骨の世界 × 骨の逆 × bindMatrix
        M.copy(d.m.matrixWorld).multiply(d.m.bindMatrixInverse).multiply(b.bone.matrixWorld).multiply(b.inv).multiply(d.m.bindMatrix);
        for (const ch of b.chunks) {
        cw.copy(ch.c).applyMatrix4(M);
        if (wRay.distanceSqToPoint(cw) > ch.r * ch.r) continue;
        const tris = ch.tris, idx = d.idx;
        lastTested += tris.length;
        for (let j = 0; j < tris.length; j++) {
          const t = tris[j], ia = idx[t * 3], ib = idx[t * 3 + 1], ic = idx[t * 3 + 2];
          vtx(d, ia, A); vtx(d, ib, B); vtx(d, ic, C);
          if (!lRay.intersectTriangle(A, B, C, false, P)) continue;
          P.applyMatrix4(d.m.matrixWorld);
          const dist = P.distanceTo(origin);
          if (dist > far || (best && dist >= best.distance)) continue;
          let mi = 0;
          for (const gr of d.groups) if (t * 3 >= gr.start && t * 3 < gr.start + gr.count) { mi = gr.materialIndex || 0; break; }
          best = { object: d.m, face: { a: ia, b: ib, c: ic, materialIndex: mi }, point: P.clone(), distance: dist };
        }
        }
      }
    }
    return best;
  }
  return { pick, get lastTested() { return lastTested; }, get triangles() { return data.reduce((s, d) => s + d.idx.length / 3, 0); } };
}
