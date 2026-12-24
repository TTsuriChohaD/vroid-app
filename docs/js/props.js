// 手に持つ小物（コードで作る簡単な形）。2026-12-24 先生：ひざ立ちでアイスをなめる（円筒形の棒のバニラアイス）
// 小物は手の骨（正規化した骨）の向きで置く：右手は 指先 −X・親指 +Z・手のひら −Y（左手は X が逆）。
// 握りこぶしの穴に棒を通し、親指の側（+Z）にアイスが出る
import * as THREE from 'three';

export const ICE_PROP = {
  grip: [-0.068, -0.03, 0],   // こぶしの穴（棒が通る所）：手の骨から 指先の方・手のひらの方（右手。左手は X を反転。m）
  stick: { r: 0.0035, from: -0.03, to: 0.06, color: '#d9b98a' },    // 棒（木）：太さ・こぶしの穴から下・上の端（m、親指の向きが＋）。
                                                                     // 2026-12-24 先生：手に隠れるくらい短く（下の端 −0.075 → −0.03＝小指の側の手の中）
  body: { r: 0.017, from: 0.045, to: 0.125, color: '#fbf3dc' },     // アイス（バニラ）：太さ・下の端・上の端（上は丸める）
};

// 小物を作る（vrm.scene の子にする＝モデルを替えると一緒に消える。体の部位の当たり判定には入れない）
function makeIce() {
  const g = new THREE.Group();
  g.name = 'prop-ice';
  const P = ICE_PROP;
  const stickLen = P.stick.to - P.stick.from;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(P.stick.r, P.stick.r, stickLen, 10),
    new THREE.MeshStandardMaterial({ color: P.stick.color, roughness: 0.8 }));
  stick.position.y = (P.stick.from + P.stick.to) / 2;
  // アイス：円筒の上を半球で丸める（カプセル）。three の CapsuleGeometry は長さ＝円筒の部分
  const len = P.body.to - P.body.from - P.body.r;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(P.body.r, len, 6, 16),
    new THREE.MeshStandardMaterial({ color: P.body.color, roughness: 0.55 }));
  body.position.y = P.body.from + P.body.r / 2 + len / 2;   // 下の丸みはこぶしの中に隠れる程度
  for (const m of [stick, body]) { m.raycast = () => {}; m.frustumCulled = false; }
  // 骨の +Z（親指の向き）に、形の +Y を合わせる
  const inner = new THREE.Group();
  inner.add(stick, body);
  inner.rotation.x = Math.PI / 2;
  g.add(inner);
  g.visible = false;
  return g;
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _inv = new THREE.Matrix4();

// 毎フレーム：持つ重み w（0＝持っていない）。手が上がり始めたら見せ、大きさを少しずつ（手の中から出てくるように）
export function updateIce(vrm, w, side = 'right') {
  let g = vrm.scene.getObjectByName('prop-ice');
  if (w <= 0.02) { if (g) g.visible = false; return; }
  if (!g) { g = makeIce(); vrm.scene.add(g); }
  const hd = vrm.humanoid.getNormalizedBoneNode(side + 'Hand');
  if (!hd) return;
  hd.updateWorldMatrix(true, false);
  hd.getWorldPosition(_p); hd.getWorldQuaternion(_q);
  const gp = ICE_PROP.grip;
  _p.add(new THREE.Vector3(side === 'right' ? gp[0] : -gp[0], gp[1], gp[2]).applyQuaternion(_q));
  const k = Math.min(1, w / 0.35);
  _s.setScalar(0.3 + 0.7 * k * k * (3 - 2 * k));
  _m.compose(_p, _q, _s);
  vrm.scene.updateWorldMatrix(true, false);
  _m.premultiply(_inv.copy(vrm.scene.matrixWorld).invert());
  _m.decompose(g.position, g.quaternion, g.scale);
  g.visible = true;
}
