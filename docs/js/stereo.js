// 立体視（左右 2 画面。2026-12-18 先生）：スマホを入れる安い VR ゴーグル用。将来は映像を映すタイプの AR/XR メガネにも使う。
// 共通の仕組み：左右の目の絵を並べる・全画面・横向き・画面が消えない（Wake Lock）・ボタンや文字を隠す・設定（プロファイル）を切り替える。
// プロファイル：goggle（ゴーグル用：レンズのゆがみの逆補正あり）／glasses（メガネ用：補正なし・背景は黒。今回は試し）。
// 1 回目：左右分割・ゆがみ補正・目の間隔・キャラクターまでの距離・目の高さ・視野・背景の色・画面の効果と細かさ・調整パネル・stereo.json。
// 2 回目（2026-12-22）：頭の動き（端末の向き＝deviceorientation。Generic Sensor の RelativeOrientationSensor は仕様が「今ある利用のため」とし、
//   新しく作るなら Device Orientation を勧めているので使わない）と正面の合わせ直し（始めてから決めた秒数の間は向いている方を正面にし続ける・
//   キー・足もとの印を見つめる・パネルのボタン）。センサーがないとき（PC・調整中の画面）は、指やマウスで見回す。
// 3 回目（2026-12-22）：背景に 360 度の画像（VroidApp/backgrounds/ の横：縦 ＝ 2：1 の画像。背面カメラはゴーグルで隠れるのでやめた）。
//   画像は仕上げ（look.js の FINISH）で、片目のカメラの向きから読んで、キャラクターの後ろに敷く（ずっと遠くの景色。色の調整はかからない）。
// 4 回目（2026-12-22）：見つめて反応（視界の真ん中の目印をキャラクターに当てて gaze.dwell 秒。部位は肌の骨で見分け、タッチの対応表をそのまま使う）と
//   リモコンのボタン（キャラクターを見て押す → すぐ反応、何もない所を見て押す → その向きを正面に。キーごとの役目は keys で変えられる）。
// 設定ファイル stereo.json は VroidApp/ の一番上（キャラクター共通。ゴーグルとスマホの組み合わせで決まる値）。前回の値はブラウザに覚える
import * as THREE from 'three';
import { regionFromSkin, regionAt } from './touch.js';
import { createGazePick } from './gazepick.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

// 標準の値（キャラクターまでの距離・目の高さは m、視野は度、ゆがみの数値は片目の画面の高さを 1 とした長さで）
export const STEREO_PROFILES = {
  goggle: {
    name: 'ゴーグル用',
    eyeSep: 0.064,      // 目の間隔（m）
    distance: 1.4,      // キャラクターまでの距離（m）
    height: 1.35,       // 目の高さ（m。床から）
    fov: 80,            // 片目の縦の視野（度）。ゆがみ補正で外が縮むので、広めに描く
    converge: 0,        // 0＝左右の目はまっすぐ前（ゴーグル）。m を入れると、その距離で左右の絵が重なる（メガネ向け）
    lens: { on: true, k1: 0.22, k2: 0.24, scale: 1.0, cx: 0, cy: 0 },   // ゆがみの逆補正（強さ・外側の強さ・大きさ・レンズの中心）
    bg: '#1c2230',      // 背景の色
    post: 'lite',       // 画面の効果：on（見た目の調整のまま）／lite（ブルームを切る）／off（全部切る）
    resolution: 1,      // 片目の絵の細かさ（1・0.75・0.5）
    fps: false,
    headTracking: true, // 頭の動きで見回す（端末の向きのセンサー）
    autoRecenter: 3,    // 始めてからこの秒数の間は、向いている方を正面にし続ける（ゴーグルに入れる間。−1＝しない、0＝始めた瞬間だけ）
    floorMark: true,    // 下を向くと足もとに印が出て、見つめると、そのとき向いている方が正面になる
    markDwell: 1.5,     // 印を見つめる時間（秒）
    background: 'color', // 背景：color（単色）／pano（360 度の画像）
    pano: { name: '', yaw: 0, bright: 1 },   // 360 度の画像：名前（backgrounds/ のファイル名、拡張子なし）・向き（度、＋で景色が右から回ってくる）・明るさ
    gaze: { on: true, dwell: 1.5, offWithRemote: true },   // 見つめて反応（見つめる時間 秒）。offWithRemote：リモコン（カーソル）があるときは見つめて反応せず、目印も出さない
    // リモコン・キーボードのキー → 役目。button：キャラクターを見ていればすぐ反応、何もない所なら正面合わせ／react：反応だけ／recenter：正面合わせだけ／
    // item：調整する項目を切り替える（動き → 視点の高さ → 距離 → 向き → なし）／next：今の項目を次へ／none：何もしない
    // 2026-12-23 先生：ELECOM JC-XR05BK の A＝MediaTrackPrevious → item、X＝MediaTrackNext → next（B・Y はスマホの音量だけでページに届かない。クリックは反応／正面合わせ）
    keys: { MediaTrackPrevious: 'item', MediaTrackNext: 'next', MediaPlayPause: 'button', MediaPlay: 'button', MediaPause: 'button',
      Enter: 'button', ' ': 'button', r: 'recenter', R: 'recenter' },
    keysVer: 2,         // keys の決め方の版（古い保存の A・X を新しい役目に直すため）
    steps: { height: [0.5, 1.1, 1.5], distance: [0.5, 0.8, 1.3] },   // X で順に回る段階（m）。視点の高さ：低い・ふつう・高い、距離：近い・ふつう・遠い（2026-12-23 先生）
    stepsVer: 3,        // steps の版（前の版で保存した段階を新しい標準に直すため）
  },
  glasses: {
    name: 'メガネ用（試し）',
    eyeSep: 0.064, distance: 1.4, height: 1.35, fov: 40, converge: 1.4,
    lens: { on: false, k1: 0, k2: 0, scale: 1, cx: 0, cy: 0 },
    bg: '#000000',      // メガネでは黒が透けて、現実の景色に浮かんで見える
    post: 'lite', resolution: 1, fps: false,
    headTracking: false, autoRecenter: 0, floorMark: false, markDwell: 1.5, background: 'color', pano: { name: '', yaw: 0, bright: 1 }, sbs: 'half', gaze: { on: false, dwell: 1.5 },
  },
};
export const STEREO_BASE = { profile: 'goggle', profiles: clone(STEREO_PROFILES) };
const KEY = 'vroid-app-stereo';

// 足りない項目を標準で埋める（古い設定ファイルでも読めるように）
export function mergeStereo(v) {
  const out = clone(STEREO_BASE);
  const deep = (dst, src) => {
    for (const [k, val] of Object.entries(src || {})) {
      if (val && typeof val === 'object' && !Array.isArray(val) && dst[k] && typeof dst[k] === 'object') deep(dst[k], val);
      else dst[k] = val;
    }
  };
  deep(out, v || {});
  // 前の版で保存した A・X（button）は、新しい役目に直す
  for (const [name, sv] of Object.entries((v && v.profiles) || {})) {
    const o = out.profiles[name], d = STEREO_PROFILES[name];
    if (o && d && d.keysVer && sv && sv.keys && !(sv.keysVer >= d.keysVer)) {
      for (const k of ['MediaTrackPrevious', 'MediaTrackNext']) if (o.keys[k] === 'button') o.keys[k] = d.keys[k];
      o.keysVer = d.keysVer;
    }
    if (o && d && d.stepsVer && sv && sv.steps && !(sv.stepsVer >= d.stepsVer)) { o.steps = clone(d.steps); o.stepsVer = d.stepsVer; }
  }
  if (!out.profiles[out.profile]) out.profile = 'goggle';
  return out;
}

export function createStereo({ renderer, scene, camera, controls, look, fpsEl, flash = () => {}, onModeChange = () => {},
  getVrm = () => null, onGaze = () => {}, isBusy = () => false, onNextMotion = () => null }) {
  let S = (() => { try { const t = localStorage.getItem(KEY); return t ? mergeStereo(JSON.parse(t)) : null; } catch (_) { return null; } })();
  const fromBrowser = !!S;
  if (!S) S = mergeStereo(null);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) {} };
  const P = () => S.profiles[S.profile];

  let mode = null;           // null／'preview'（調整パネルを開いている間、ページの中で左右分割を見せる）／'view'（全画面でゴーグルに入れて見る）
  let saved = null;          // 入る前のカメラ
  let wakeLock = null;
  const sc = new THREE.StereoCamera(); sc.aspect = 0.5;

  // 左右の FPS（ゴーグルの中でも見えるように、左右の目の同じ位置に出す）
  const fpsL = document.createElement('div'), fpsR = document.createElement('div');
  for (const [d, x] of [[fpsL, '25%'], [fpsR, '75%']]) {
    d.className = 'stereo-fps'; d.style.left = x; d.hidden = true; document.body.append(d);
  }
  // ゴーグルの中の短い知らせ（正面を合わせた・押したキーの名前など）
  const msgL = document.createElement('div'), msgR = document.createElement('div');
  for (const [d, x] of [[msgL, '25%'], [msgR, '75%']]) { d.className = 'stereo-msg'; d.style.left = x; d.hidden = true; document.body.append(d); }
  let msgTimer = 0;
  function say(t, sec = 1.6) {
    if (mode !== 'view') { flash(t); return; }
    // 文字は右目の絵にだけ出す（2026-12-23 先生）。左は使わない
    msgR.textContent = t; msgR.hidden = false; msgL.hidden = true;
    clearTimeout(msgTimer); msgTimer = setTimeout(() => { msgL.hidden = msgR.hidden = true; }, sec * 1000);
  }
  const fpsProxy = { set textContent(v) { fpsL.textContent = v; fpsR.textContent = v; if (fpsEl) fpsEl.textContent = v; } };

  function setMode(m) {
    if (m === mode) return;
    const was = mode;
    if (!was && m) saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, focus: camera.focus, target: controls.target.clone() };
    mode = m;
    controls.enabled = !mode;
    if (!was && m) { dragYaw = 0; dragPitch = 0; }
    if (m === 'view') { viewStart = performance.now(); recentered = false; mouseSeen = false; startSensor(); }
    else stopSensor();
    if (m !== 'view') { msgL.hidden = msgR.hidden = true; }
    mark.visible = false; markT = 0; reticle.visible = false; gazeT = 0; gaze = null;
    document.documentElement.classList.toggle('stereo-preview', mode === 'preview');
    document.documentElement.classList.toggle('stereo', mode === 'view');
    const showFps = !!mode && P().fps;
    fpsL.hidden = fpsR.hidden = !(mode === 'view' && showFps);
    look.setFpsElement(mode ? fpsProxy : fpsEl);
    if (!mode) applyFacing(true);   // 立体視を終えたら、キャラクターを正面に戻す
    if (!mode && saved) {
      camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat); camera.fov = saved.fov; camera.focus = saved.focus;
      controls.target.copy(saved.target); camera.updateProjectionMatrix(); controls.update();
      saved = null;
    }
    onModeChange(mode, was);
  }

  // ---------- 背景の 360 度の画像 ----------
  // backgrounds：[{ name, blob }]（フォルダの backgrounds/ と、パネルで試しに選んだ画像）。使う 1 枚だけ画面の絵（テクスチャ）にする
  let backgrounds = [], panoTex = null, panoFor = null, panoLoading = null;
  const PANO_MAX = 4096;   // 横の画素の上限（スマホの重さ・メモリのため。大きい画像は縮める）
  function panoEntry() {
    const p = P();
    if (p.background !== 'pano' || !backgrounds.length) return null;
    return backgrounds.find((b) => b.name === p.pano.name) || backgrounds[0];
  }
  async function makeTex(entry) {
    const bmp = await createImageBitmap(entry.blob);
    const k = Math.min(1, PANO_MAX / bmp.width, (PANO_MAX / 2) / bmp.height);
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;   // 仕上げは画面の色（sRGB）のまま重ねるので、色を直さずに読む
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;   // 左右のつなぎ目に線が出ないよう、縮小版は作らない
    t.wrapS = THREE.RepeatWrapping;
    return { t, w: c.width, h: c.height, ratio: bmp.width / bmp.height };
  }
  function currentPano() {
    const e = panoEntry();
    if (!e) return null;
    if (panoFor === e && panoTex) return panoTex.t;
    if (!panoLoading || panoLoading.e !== e) {
      const job = { e };
      job.p = makeTex(e).then((r) => {
        if (panoLoading !== job) { r.t.dispose(); return; }
        if (panoTex) panoTex.t.dispose();
        panoTex = r; panoFor = e; panoLoading = null;
        if (Math.abs(r.ratio - 2) > 0.1) say('この画像は横：縦が 2：1 ではないので、ゆがんで見えます（' + e.name + '）', 3);
      }).catch((err) => { console.warn(err); if (panoLoading === job) panoLoading = null; say('画像を読めませんでした：' + e.name, 3); backgrounds = backgrounds.filter((b) => b !== e); build(); });
      panoLoading = job;
    }
    return panoFor === e && panoTex ? panoTex.t : null;   // 読み終わるまでは単色
  }

  // ---------- 頭の動き ----------
  // 端末の向き（deviceorientation の alpha・beta・gamma）→ 頭の向き。three の旧 DeviceOrientationControls と同じ計算：
  // Euler(beta, alpha, −gamma, 'YXZ') に「X まわり −90 度」（地面に平らに置いた端末の上がカメラの前）と「画面の回転の打ち消し」を掛ける
  const D2R = Math.PI / 180;
  const qX = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Z = new THREE.Vector3(0, 0, 1);
  const qSensor = new THREE.Quaternion(), qTmp = new THREE.Quaternion(), qYaw = new THREE.Quaternion(), qHead = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  let sensorLive = false, sensorOn = false, lastOri = 0;
  let yawOffset = 0;                 // 正面の合わせ直し（Y まわりに足す角度）
  let viewStart = 0, recentered = false;
  // リモコン（Bluetooth のマウスとして届く。カーソルが出る）があるか（2026-12-23 先生：リモコンがあるときは目線で反応しない・目印を出さない）
  // スマホ（指が主）にマウスがつながっている、または視界のモードでマウスの動き・クリックが来た
  let mouseSeen = false;
  const mq = (q) => typeof matchMedia === 'function' && matchMedia(q).matches;
  const remoteOn = () => mode === 'view' && (mouseSeen || (mq('(pointer: coarse)') && mq('(any-pointer: fine)')));
  for (const t of ['pointermove', 'pointerdown']) window.addEventListener(t, (e) => { if (mode === 'view' && e.pointerType === 'mouse') mouseSeen = true; }, true);
  let dragYaw = 0, dragPitch = 0;    // センサーがないときの見回し（指・マウス）
  function onOrientation(e) {
    if (e.beta == null || e.gamma == null) return;   // PC の Chrome は値のない知らせを 1 回だけ送ることがある
    const ang = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * D2R;
    eTmp.set((e.beta || 0) * D2R, (e.alpha || 0) * D2R, -(e.gamma || 0) * D2R, 'YXZ');
    qSensor.setFromEuler(eTmp).multiply(qX).multiply(qTmp.setFromAxisAngle(Z, -ang));
    sensorLive = true; lastOri = performance.now();
  }
  async function startSensor() {
    if (sensorOn || !P().headTracking) return;
    // 先に待ち受けを始める。許可を求める仕組み（iPhone、新しい Chrome にもある）は、ボタンを押した操作の中で呼ぶ。
    // 「拒否」が返っても待ち受けはそのまま（値が来なければ、指やマウスで見回す）
    window.addEventListener('deviceorientation', onOrientation); sensorOn = true;
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') setTimeout(() => { if (mode === 'view' && !sensorLive) say('向きのセンサーが使えません（指で見回せます）', 3); }, 1500);
      }
    } catch (e) { console.warn(e); }
  }
  function stopSensor() {
    if (sensorOn) window.removeEventListener('deviceorientation', onOrientation);
    sensorOn = false; sensorLive = false;
  }
  const yawOf = (q) => eTmp.setFromQuaternion(q, 'YXZ').y;
  // 今向いている方を正面（キャラクターの方）にする。上下の傾きはそのまま（床はいつも床）
  function recenter(msg) {
    if (useSensor()) yawOffset = -yawOf(qSensor); else { dragYaw = 0; dragPitch = 0; }
    recentered = true;
    if (msg) say(msg);
  }
  const useSensor = () => mode === 'view' && P().headTracking && sensorLive && performance.now() - lastOri < 1000;
  function headQuat() {
    if (useSensor()) {
      const a = P().autoRecenter, t = (performance.now() - viewStart) / 1000;
      if (a >= 0 && (t < a || !recentered)) { yawOffset = -yawOf(qSensor); recentered = true; }
      return qHead.copy(qYaw.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yawOffset)).multiply(qSensor);
    }
    return qHead.setFromEuler(eTmp.set(dragPitch, dragYaw, 0, 'YXZ'));
  }

  // 首を支点に回す（目は首の付け根より 0.1 m 上・0.08 m 前）。回しても目の高さ・距離は、正面を向いたときに決めた値
  const NECK = new THREE.Vector3(0, -0.1, 0.08), EYE = new THREE.Vector3(0, 0.1, -0.08), vTmp = new THREE.Vector3();
  // 見る人の位置：キャラクターの正面、決めた距離・目の高さから、頭の向きに合わせて見る
  function placeCamera() {
    const p = P(), size = renderer.getSize(new THREE.Vector2());
    camera.fov = p.fov; camera.aspect = size.x / Math.max(1, size.y);
    camera.focus = p.converge > 0 ? p.converge : 1e4;   // 1e4＝ほぼ無限遠（左右の目はまっすぐ前）
    const q = headQuat();
    camera.quaternion.copy(q);   // 回転なし＝+Z 側から −Z（キャラクターの方）を見る
    camera.position.set(0, p.height, p.distance).add(NECK).add(vTmp.copy(EYE).applyQuaternion(q));
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    updateMark(p);
    updateGaze(p);
  }

  // ---------- 見つめて反応 ----------
  // 視界の真ん中（両目のあいだ）から前へ線を出し、キャラクターに当たった所の部位（肌の骨で見分ける）を gaze.dwell 秒見つめ続けたら、タッチと同じ反応。
  // 線を当てるのは 1 秒に 10 回だけ。体の骨の近くを通らないときは当てない。
  // 当てる計算は gazepick.js（three の Raycaster は体が動く模型では重く、スマホでカクカクした。2026-12-22 先生）
  const GAZE_HZ = 10, NEAR = 0.3;   // 骨から NEAR m より遠くを通る線は当てない
  const GAZE_SEGS = [['hips', 'head'], ['head', '@top'], ['leftUpperArm', 'leftHand'], ['rightUpperArm', 'rightHand'], ['hips', 'leftFoot'], ['hips', 'rightFoot']];
  let picker = null;
  const gOrigin = new THREE.Vector3(), gDir = new THREE.Vector3();
  let gaze = null, gazeT = 0, gazeAt = 0, gazeKey = '', firedAt = -1e9, gazeLock = '';
  const reticle = new THREE.Group(); reticle.visible = false; reticle.renderOrder = 20;
  const retMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
  const retFillMat = new THREE.MeshBasicMaterial({ color: 0x5ab0ff, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false });
  const retRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 32), retMat);
  const retDot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), retMat);
  const retFill = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.45, 32, 1, Math.PI / 2, -0.001), retFillMat);
  // 白い肌の上でも見えるよう、黒いふちを下に敷く
  const retEdge = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.15, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false }));
  retEdge.renderOrder = 19; retEdge.frustumCulled = false; reticle.add(retEdge);
  for (const m of [retRing, retDot, retFill]) { m.renderOrder = 20; m.frustumCulled = false; reticle.add(m); }
  if (scene) scene.add(reticle);
  function nearBody(vrm, o, d) {
    const wp = (n) => { const b = vrm.humanoid.getNormalizedBoneNode(n); return b ? b.getWorldPosition(new THREE.Vector3()) : null; };
    for (const [a, b] of GAZE_SEGS) {
      const A = wp(a); let B = b === '@top' ? null : wp(b);
      if (b === '@top') { const nk = wp('neck'); if (A && nk) B = A.clone().add(A.clone().sub(nk).setLength(0.2)); }
      if (!A || !B) continue;
      // 線と線分のいちばん近い所の距離（ざっと）
      const u = B.clone().sub(A), w = o.clone().sub(A);
      const bb = d.dot(u), cc = u.dot(u), dd = d.dot(w), ee = u.dot(w), den = cc - bb * bb;
      let tc = den > 1e-9 ? (ee - bb * dd) / den : 0; tc = Math.min(1, Math.max(0, tc));
      const Q = A.clone().addScaledVector(u, tc), sc = Math.max(0, Q.clone().sub(o).dot(d));
      if (o.clone().addScaledVector(d, sc).distanceTo(Q) < NEAR) return true;
    }
    return false;
  }
  // 今見つめている所（キャラクターに当たらなければ null）
  function gazeNow() {
    const vrm = getVrm(); if (!vrm || !mode) return null;
    camera.getWorldPosition(gOrigin); gDir.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    if (!nearBody(vrm, gOrigin, gDir)) return null;
    return hitGaze(vrm, gOrigin, gDir);
  }
  // 線（o から d）がキャラクターに当たった所を、部位・左右・点つきで返す
  function hitGaze(vrm, o, d) {
    if (!picker || picker.vrm !== vrm) picker = { vrm, gp: createGazePick(vrm) };   // モデルごとに一度だけ下ごしらえ
    const h = picker.gp.pick(o, d);
    if (!h) return null;
    const hips = vrm.humanoid.getNormalizedBoneNode('hips');
    const local = hips ? hips.worldToLocal(h.point.clone()) : h.point;
    const region = regionFromSkin(vrm, h) || regionAt(vrm, h.point);
    return region ? { region, side: local.x > 0 ? 'left' : 'right', point: h.point.clone(), distance: h.distance } : null;
  }
  // マウス（Bluetooth のリモコンのクリックもこれ）：画面のカーソルの所から線を出す。カーソルが左右どちらの目の絵の上かで、その目の位置から
  // （レンズのゆがみは補正の中だけなので、端では少しずれる）
  const _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _o = new THREE.Vector3();
  function cursorGaze(x, y) {
    const vrm = getVrm(); if (!vrm || !mode) return null;
    const r = renderer.domElement.getBoundingClientRect(), half = r.width / 2;
    const lx = x - r.left, left = lx < half;
    const cam = left ? sc.cameraL : sc.cameraR;
    const nx = ((left ? lx : lx - half) / half) * 2 - 1, ny = -((y - r.top) / r.height) * 2 + 1;
    _inv.copy(cam.projectionMatrix).invert();
    _v.set(nx, ny, 0.5).applyMatrix4(_inv).applyMatrix4(cam.matrixWorld);   // 目の前の点（世界の座標）
    _o.setFromMatrixPosition(cam.matrixWorld);   // getWorldPosition は位置を作り直すので、ここでは使わない
    const d = _v.sub(_o).normalize();
    return hitGaze(vrm, _o.clone(), d);
  }
  function fireGaze(g) {
    firedAt = performance.now(); gazeT = 0; gazeLock = g.region;
    onGaze(g.region, g.side, g.point);   // 見ていた所（揺れものを軽くつつくのに使う）
  }
  function updateGaze(p) {
    const on = !!mode && p.gaze && p.gaze.on && getVrm() && !(p.gaze.offWithRemote !== false && remoteOn());
    if (!on) { reticle.visible = false; gaze = null; gazeT = 0; return; }
    const now = performance.now();
    if (now - gazeAt > 1000 / GAZE_HZ) {
      const dt = Math.min(0.3, (now - gazeAt) / 1000); gazeAt = now;
      gaze = mark.visible ? null : gazeNow();   // 足もとの印を見ている間は数えない
      const key = gaze ? gaze.region : '';
      if (key !== gazeKey) { gazeKey = key; gazeT = 0; }
      if (key !== gazeLock) gazeLock = '';     // 一度よそを見たら、同じ部位でもすぐ数える
      // 反応したあと：その動きが終わるまで（長くても 6 秒）は数えない。同じ所を見続けると、また数えてくり返しの反応になる
      const waiting = now - firedAt < 1000 || (isBusy() && now - firedAt < 6000);
      if (gaze && !waiting) gazeT += dt; else if (!gaze) gazeT = 0;
      if (gaze && gazeT >= Math.max(0.3, p.gaze.dwell)) fireGaze(gaze);
    }
    // 目印：見ている所の距離に置く（左右の目で 1 つに見えるように）。キャラクターに当たらないときは、キャラクターまでの距離
    const D = gaze ? Math.max(0.3, gaze.distance - 0.02) : Math.max(0.5, p.distance);
    camera.getWorldPosition(gOrigin);
    reticle.position.copy(gOrigin).addScaledVector(gDir.set(0, 0, -1).applyQuaternion(camera.quaternion), D);
    reticle.quaternion.copy(camera.quaternion);
    reticle.scale.setScalar(D * 0.016);   // いつも同じ見かけの大きさ（輪の外側で約 1.8 度）
    retMat.color.set(gaze ? 0xffffff : 0x9aa4b4); retMat.opacity = gaze ? 0.95 : 0.6;
    const k = gaze ? Math.min(1, gazeT / Math.max(0.3, p.gaze.dwell)) : 0;
    retFill.visible = k > 0.02;
    if (retFill.visible) { retFill.geometry.dispose(); retFill.geometry = new THREE.RingGeometry(1.15, 1.45, 32, 1, Math.PI / 2, -Math.PI * 2 * k); }
    reticle.visible = true;
  }

  // ---------- 足もとの印（見つめると正面を合わせ直す） ----------
  // 頭の向き（左右）について来て、見る人の足もとの少し前の床に出る。下を向いて視界の真ん中に入れたまま markDwell 秒で、向いている方が正面になる
  const MARK_PITCH = -58 * D2R;      // 印を置く見下ろす角度（目の高さ 1.35 m で約 0.84 m 先）
  const mark = new THREE.Group(); mark.visible = false; mark.renderOrder = 10;
  const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x5ab0ff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  mark.add(new THREE.Mesh(new THREE.RingGeometry(0.1, 0.115, 48), markMat));
  const fill = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.095, 48, 1, 0, Math.PI * 2), fillMat);
  mark.add(fill);
  const arrow = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(0, 0.045), new THREE.Vector2(-0.03, 0), new THREE.Vector2(0.03, 0)])), markMat);
  arrow.position.set(0, 0.14, 0); mark.add(arrow);   // 正面になる向き（前）を指す
  for (const c of mark.children) { c.rotation.x = -Math.PI / 2; c.frustumCulled = false; }
  arrow.rotation.set(-Math.PI / 2, 0, 0); arrow.position.set(0, 0, -0.14);
  if (scene) scene.add(mark);
  let markT = 0, markLock = false, lastMarkTick = 0;
  function updateMark(p) {
    const now = performance.now(), dt = Math.min(0.1, (now - lastMarkTick) / 1000); lastMarkTick = now;
    const on = !!mode && p.floorMark && (useSensor() || mode === 'preview' || !sensorOn);
    if (!on) { mark.visible = false; markT = 0; return; }
    eTmp.setFromQuaternion(camera.quaternion, 'YXZ');
    const pitch = eTmp.x, yaw = eTmp.y;
    const d = Math.max(0.3, (p.height - 0.004) / Math.tan(-MARK_PITCH));
    mark.position.set(-Math.sin(yaw) * d, 0.004, p.distance - Math.cos(yaw) * d);
    mark.rotation.set(0, yaw, 0);
    mark.visible = pitch < -35 * D2R;
    const near = Math.abs(pitch - MARK_PITCH) < 9 * D2R;
    if (pitch > -25 * D2R) markLock = false;   // 一度顔を上げたら、また合わせ直せる
    markT = mark.visible && near && !markLock ? markT + dt : 0;
    const k = Math.min(1, markT / Math.max(0.2, p.markDwell));
    fill.geometry.dispose(); fill.geometry = new THREE.RingGeometry(0.06, 0.095, 48, 1, Math.PI / 2, -Math.PI * 2 * Math.max(0.001, k));
    if (k >= 1) { markLock = true; markT = 0; recenter('正面を合わせました'); }
  }

  function render() {
    const p = P();
    applyFacing(false);
    placeCamera();
    sc.eyeSep = p.eyeSep;
    sc.update(camera);
    const tex = currentPano();
    look.renderStereo({ camL: sc.cameraL, camR: sc.cameraR, lens: p.lens, bg: p.bg,
      pano: tex ? { tex, yaw: p.pano.yaw, bright: p.pano.bright } : null,
      lite: p.post !== 'on', noPost: p.post === 'off', resolution: p.resolution });
  }

  // 全画面・横向き・画面が消えない
  async function enterView() {
    setMode('view');
    try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { console.warn(e); }
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) { console.warn(e); }
    await keepAwake();
    flash('戻る操作（全画面を終える）か、画面を 2 回タップで終わります');
  }
  async function keepAwake() {
    try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { console.warn(e); }
  }
  async function exitView(toPreview) {
    if (mode !== 'view') return;
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
    try { if (wakeLock) await wakeLock.release(); } catch (_) {}
    wakeLock = null;
    if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch (_) {} }
    setMode(toPreview ? 'preview' : null);
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && mode === 'view') exitView(panelOpen()); });
  document.addEventListener('visibilitychange', () => { if (mode === 'view' && document.visibilityState === 'visible') keepAwake(); });
  document.addEventListener('keydown', (e) => { if (mode === 'view' && e.key === 'Escape') exitView(panelOpen()); });
  // ゴーグルから出したあと、画面を 2 回タップしても終わる（全画面にできなかった PC など）
  // （リモコンのクリックはマウスの扱いなので数えない。2 回続けて押すと終わってしまうため）
  let lastTap = 0;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (mode !== 'view' || e.pointerType !== 'touch') return;
    const now = performance.now();
    if (now - lastTap < 350) exitView(panelOpen()); else lastTap = now;
  });
  // 視界のモードでマウス（リモコンのクリック）：カーソルの所がキャラクターなら、見つめて反応と同じ反応（揺れものも揺れる）。何もない所なら正面を合わせる
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (mode !== 'view' || e.pointerType === 'touch' || e.button !== 0) return;
    const g = cursorGaze(e.clientX, e.clientY);
    if (g) { fireGaze(g); return; }
    recenter('正面を合わせました（クリック）');
  });

  // センサーがないとき（PC・調整中の画面）は、指やマウスで見回す（ドラッグ）
  let drag = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { if (mode && !useSensor()) drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
  window.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || !mode) return;
    const h = Math.max(1, renderer.domElement.clientHeight), f = P().fov * D2R / h;
    dragYaw += (e.clientX - drag.x) * f; dragPitch += (e.clientY - drag.y) * f;
    dragPitch = Math.max(-1.45, Math.min(1.45, dragPitch));
    drag.x = e.clientX; drag.y = e.clientY;
  });
  window.addEventListener('pointerup', () => { drag = null; });
  window.addEventListener('pointercancel', () => { drag = null; });
  // キー（Bluetooth のリモコン・PC のキーボード）。役目は keys（stereo.json で変えられる）。決まっていないキーは名前を見せる（届くかを確かめるため）
  let lastKey = '', showKeys = false;
  // ---------- キャラクターの向き（2026-12-23 先生：VR ではいろいろな角度から見られないので、キャラクターの方を回す） ----------
  // X（項目「キャラクターの向き」）・パネルのボタンで 45 度ずつ、FACE_SEC 秒かけてなめらかに回す。8 回で正面に戻る。
  // 回すのはキャラクター（vrm.scene）だけ。光・背景・見る人の位置は動かさない（どの向きでも見る人の側から照らされる）。
  // ゴーグルで見るのも調整パネルも終えたら正面に戻す。＋の向き（上から見て左回り）＝顔が見る人の右へ回り、キャラクターの右側がこちらに見える
  const FACE_STEP = Math.PI / 4, FACE_SEC = 0.6;
  const FACE_NAMES = ['正面', '右ななめ', '右横', '右ななめ後ろ', '後ろ', '左ななめ後ろ', '左横', '左ななめ'];
  let faceIdx = 0, faceFrom = 0, faceTo = 0, faceT0 = 0, faceVrm = null, faceBase = 0;
  function faceNow() {
    const k = Math.min(1, (performance.now() - faceT0) / (FACE_SEC * 1000)), e = k * k * (3 - 2 * k);
    return faceFrom + (faceTo - faceFrom) * e;
  }
  function turnBy(n) {
    const cur = faceNow();
    faceIdx = ((faceIdx + n) % 8 + 8) % 8;
    faceFrom = cur; faceTo += n * FACE_STEP; faceT0 = performance.now();
    say('向き：' + FACE_NAMES[faceIdx] + (faceIdx ? '（' + (faceIdx <= 4 ? faceIdx * 45 + '°' : (8 - faceIdx) * 45 + '°') + '）' : ''), 2);
  }
  function applyFacing(reset) {
    const vrm = getVrm();
    if (faceVrm && faceVrm !== vrm) { faceVrm = null; }                 // キャラクター・衣装が替わった：新しい方は正面から
    if (reset) {
      if (faceVrm) faceVrm.scene.rotation.y = faceBase;
      faceVrm = null; faceIdx = 0; faceFrom = faceTo = 0; return;
    }
    if (!vrm) return;
    const a = faceNow();
    if (!faceVrm) { if (!a && faceTo === 0) return; faceVrm = vrm; faceBase = vrm.scene.rotation.y; }
    vrm.scene.rotation.y = faceBase + a;
    if (Math.abs(faceTo) > 64 * Math.PI && faceNow() === faceTo) { const r = faceTo % (2 * Math.PI); faceFrom = faceTo = r; }   // 数が大きくなりすぎないように
  }

  // A：調整する項目を切り替える、X：その項目を次へ（2026-12-23 先生）
  const ADJUST = [['motion', '動き'], ['height', '視点の高さ'], ['distance', 'キャラクターとの距離'], ['facing', 'キャラクターの向き']];
  const STEP_NAMES = { height: ['低い', 'ふつう', '高い'], distance: ['近い', 'ふつう', '遠い'] };
  let adjust = -1;   // −1＝切り替えなし
  function adjustItem() {
    adjust = adjust + 1 >= ADJUST.length ? -1 : adjust + 1;
    say(adjust < 0 ? '調整：なし' : '調整：' + ADJUST[adjust][1] + '（X で次へ）', 2);
  }
  function adjustNext() {
    if (adjust < 0) { say('A で調整する項目を選んでください', 2); return; }
    const [id, label] = ADJUST[adjust];
    if (id === 'motion') { const t = onNextMotion(); say('動き：' + (t || 'ありません'), 2); return; }
    if (id === 'facing') { turnBy(1); return; }
    const p = P(), list = (p.steps && p.steps[id]) || STEREO_PROFILES.goggle.steps[id];
    // 今の値にいちばん近い段階の、次へ
    let i = 0; list.forEach((v, k) => { if (Math.abs(v - p[id]) < Math.abs(list[i] - p[id])) i = k; });
    i = (i + 1) % list.length; p[id] = list[i];
    save();
    const names = list.length === 3 ? STEP_NAMES[id] : null;
    const m = Number.isInteger(list[i]) ? list[i].toFixed(1) : String(list[i]);   // 1 → 1.0
    say(label + '：' + (names ? names[i] + '（' + m + ' m）' : m + ' m'), 2);
  }   // showKeys：押したボタンの名前をいつも出す（確かめ用、保存しない）
  document.addEventListener('keydown', (e) => {
    if (!mode || e.key === 'Escape' || e.repeat) return;
    if (mode === 'preview' && e.target && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target.tagName)) return;   // パネルの操作は邪魔しない
    lastKey = e.key; const name = e.key === ' ' ? 'スペース' : e.key;
    if (mode === 'view' && showKeys) say('キー：' + e.key + '（' + e.code + '）', 2.5);   // 確かめ用：役目のあるキーも名前を出す
    const act = (P().keys || {})[e.key];
    if (!act || act === 'none') { if (mode === 'view') say('キー：' + e.key + '（' + e.code + '）'); return; }
    e.preventDefault();
    if (act === 'recenter') { recenter('正面を合わせました（' + name + '）'); return; }
    if (act === 'item') { adjustItem(); return; }
    if (act === 'next') { adjustNext(); return; }
    const g = gazeNow();
    if (g) { fireGaze(g); return; }
    if (act === 'button') recenter('正面を合わせました（' + name + '）');
  });

  // ---------- 調整パネル ----------
  let body = null, panelOpen = () => false;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };
  const fmt = (v, step) => (step >= 1 ? String(Math.round(v)) : Number(v).toFixed(Math.min(4, Math.max(0, -Math.floor(Math.log10(step))))));
  const changed = () => { save(); fpsL.hidden = fpsR.hidden = !(mode === 'view' && P().fps); };
  function slider(label, get, set, min, max, step) {
    const out = el('span', { class: 'val' }, fmt(get(), step));
    const input = el('input', { type: 'range', min, max, step, value: get() });
    input.addEventListener('input', () => { set(Number(input.value)); out.textContent = fmt(Number(input.value), step); changed(); });
    return el('label', { class: 'row' }, el('span', { class: 'lab' }, label), out, input);
  }
  function toggle(label, get, set) {
    const input = el('input', { type: 'checkbox' }); input.checked = !!get();
    input.addEventListener('change', () => { set(input.checked); changed(); });
    return el('label', { class: 'toggle' }, input, ' ', label);
  }
  function choice(label, options, get, set) {
    const s = el('select', { 'aria-label': label });
    for (const [v, name] of options) s.append(el('option', { value: String(v) }, name));
    s.value = String(get());
    s.addEventListener('change', () => { set(s.value); changed(); build(); });
    return el('label', { class: 'row' }, el('span', { class: 'lab' }, label), s);
  }
  function colorRow(label, get, set) {
    const input = el('input', { type: 'color', value: get() });
    input.addEventListener('input', () => { set(input.value); changed(); });
    return el('label', { class: 'row color' }, el('span', { class: 'lab' }, label), input);
  }
  const open = {};
  function section(title, ...kids) {
    const d = el('details', { class: 'sec' }, el('summary', {}, title), ...kids);
    if (open[title]) d.open = true;
    d.addEventListener('toggle', () => { open[title] = d.open; });
    return d;
  }

  function build() {
    if (!body) return;
    const p = P();
    body.innerHTML = '';
    body.append(
      el('p', { class: 'note' }, '調整すると、上の画面で左右分割の見え方がすぐ変わります。決まったら「ゴーグルで見る」で全画面・横向きにします（戻る操作か、画面を 2 回タップで終わります）。'),
      el('div', { class: 'btns' },
        el('button', { class: 'btn primary small', type: 'button', onclick: () => enterView() }, 'ゴーグルで見る（全画面）'),
        el('button', { class: 'btn small', type: 'button', onclick: exportJson }, '書き出す（stereo.json）'),
        el('label', { class: 'btn small' }, '読み込む', el('input', { type: 'file', class: 'hidden-file', onchange: importJson })),
        el('button', { class: 'btn small', type: 'button', onclick: () => { S.profiles[S.profile] = clone(STEREO_PROFILES[S.profile]); save(); build(); flash('このプロファイルを標準の値に戻しました'); } }, '標準に戻す'),
      ),
      choice('使う道具（プロファイル）', Object.entries(S.profiles).map(([id, x]) => [id, x.name || id]), () => S.profile, (v) => { S.profile = v; }),
      section('見え方',
        slider('目の間隔（m）', () => p.eyeSep, (v) => { p.eyeSep = v; }, 0.04, 0.08, 0.001),
        slider('キャラクターまでの距離（m）', () => p.distance, (v) => { p.distance = v; }, 0.5, 3, 0.01),
        slider('目の高さ（m、床から）', () => p.height, (v) => { p.height = v; }, 0.5, 1.8, 0.01),
        slider('視野（度、片目の縦）', () => p.fov, (v) => { p.fov = v; }, 30, 110, 1),
        slider('左右の絵が重なる距離（m、0＝まっすぐ前）', () => p.converge, (v) => { p.converge = v; }, 0, 3, 0.05),
      ),
      section('頭の動き・正面の合わせ直し',
        el('p', { class: 'note' }, 'ゴーグルで見ている間、頭を動かすと見回せます（端末の向きのセンサー）。正面は、始めてから決めた秒数の間に向いていた方になります。ずれたら、下を向いて足もとの印を見つめるか、Enter・スペース・R・再生のキーで合わせ直せます。調整中の上の画面と PC では、指やマウスで見回せます。'),
        toggle('頭の動きで見回す', () => p.headTracking, (v) => { p.headTracking = v; }),
        choice('始めたときの正面合わせ', [[-1, 'しない'], [0, '始めた瞬間'], [3, '始めてから 3 秒の間'], [5, '始めてから 5 秒の間'], [8, '始めてから 8 秒の間']], () => p.autoRecenter, (v) => { p.autoRecenter = Number(v); }),
        toggle('足もとの印を見つめて正面を合わせる', () => p.floorMark, (v) => { p.floorMark = v; }),
        slider('印を見つめる時間（秒）', () => p.markDwell, (v) => { p.markDwell = v; }, 0.5, 4, 0.1),
        el('div', { class: 'btns' }, el('button', { class: 'btn small', type: 'button', onclick: () => recenter('正面を合わせました') }, '今の向きを正面にする')),
      ),
      section('キャラクターの向き',
        el('p', { class: 'note' }, 'キャラクターをその場で 45 度ずつ回して（▶ で顔が右へ）、いろいろな角度から見られます（光と背景は動きません）。ゴーグルの中では、リモコンの A で「キャラクターの向き」を選び、X で回します。立体視を終えると正面に戻ります。'),
        el('div', { class: 'btns' },
          el('button', { class: 'btn small', type: 'button', onclick: () => turnBy(-1) }, '◀ 回す'),
          el('button', { class: 'btn small', type: 'button', onclick: () => { if (faceIdx) turnBy(faceIdx <= 4 ? -faceIdx : 8 - faceIdx); } }, '正面'),
          el('button', { class: 'btn small', type: 'button', onclick: () => turnBy(1) }, '回す ▶')),
      ),
      section('見つめて反応・リモコン',
        el('p', { class: 'note' }, '視界の真ん中の丸い目印をキャラクターに当てたまま見つめると、青い輪がたまり、触ったときと同じ反応をします（頭・ほお・手・肩・胸・スカート・体のすべて）。同じ所を見続けると、くり返しの反応（照れて離れる）にもなります。リモコンのボタン：キャラクターを見て押すとすぐ反応、何もない所を見て押すと、その向きが正面になります。'),
        toggle('見つめて反応する', () => p.gaze.on, (v) => { p.gaze.on = v; }),
        toggle('リモコン（カーソル）があるときは、見つめて反応せず目印も出さない', () => p.gaze.offWithRemote !== false, (v) => { p.gaze.offWithRemote = v; }),
        slider('見つめる時間（秒）', () => p.gaze.dwell, (v) => { p.gaze.dwell = v; }, 0.5, 4, 0.1),
        toggle('押したボタンの名前をゴーグルの中に出す（確かめ用・保存しない）', () => showKeys, (v) => { showKeys = v; }),
        el('p', { class: 'note' }, 'ボタンとして使うキー：' + Object.entries(p.keys || {}).filter(([, a]) => a !== 'none').map(([k, a]) => (k === ' ' ? 'スペース' : k) + '＝' + ({ button: '反応／正面', react: '反応', recenter: '正面', item: '項目の切り替え', next: '次へ' }[a] || a)).join('・') + '。ほかのキーは、ゴーグルの中に名前が出ます（stereo.json の keys で足せます）。'),
      ),
      section('レンズのゆがみ補正',
        toggle('ゆがみ補正をかける', () => p.lens.on, (v) => { p.lens.on = v; }),
        slider('補正の強さ', () => p.lens.k1, (v) => { p.lens.k1 = v; }, 0, 0.8, 0.01),
        slider('外側の補正の強さ', () => p.lens.k2, (v) => { p.lens.k2 = v; }, 0, 0.8, 0.01),
        slider('絵の大きさ', () => p.lens.scale, (v) => { p.lens.scale = v; }, 0.5, 1.6, 0.01),
        slider('レンズの中心・横（＋で画面の真ん中へ）', () => p.lens.cx, (v) => { p.lens.cx = v; }, -0.2, 0.2, 0.005),
        slider('レンズの中心・縦（＋で上へ）', () => p.lens.cy, (v) => { p.lens.cy = v; }, -0.2, 0.2, 0.005),
      ),
      section('背景',
        choice('背景の種類', [['color', '単色'], ['pano', '360 度の画像']], () => p.background, (v) => { p.background = v; }),
        ...(p.background === 'pano' ? [
          backgrounds.length
            ? choice('画像', backgrounds.map((b) => [b.name, b.name + (b.temp ? '（試し）' : '')]), () => (panoEntry() || {}).name || '', (v) => { p.pano.name = v; })
            : el('p', { class: 'note' }, '画像がありません。VroidApp/backgrounds/ に 360 度の画像（横：縦 ＝ 2：1 の JPG・PNG・WebP）を置いてフォルダを選び直すか、下の「画像を試す」で選んでください。'),
          slider('向き（度）', () => p.pano.yaw, (v) => { p.pano.yaw = v; }, -180, 180, 1),
          slider('明るさ', () => p.pano.bright, (v) => { p.pano.bright = v; }, 0.2, 1.5, 0.01),
          el('div', { class: 'btns' }, el('label', { class: 'btn small' }, '画像を試す（保存しない）', el('input', { type: 'file', accept: 'image/*', class: 'hidden-file', onchange: tryImage }))),
          el('p', { class: 'note' }, '360 度の画像は、ずっと遠くの景色として後ろに敷きます（立体に見えるのはキャラクターだけ）。読み込むまでの間と、画像がないときは下の色になります。'),
        ] : []),
        colorRow(p.background === 'pano' ? '画像がないときの色' : '背景の色', () => p.bg, (v) => { p.bg = v; }),
      ),
      section('重さ',
        choice('画面の効果', [['on', '入（見た目の調整のまま）'], ['lite', '軽く（ブルームを切る）'], ['off', '切']], () => p.post, (v) => { p.post = v; }),
        choice('片目の絵の細かさ', [[1, 'ふつう'], [0.75, '少し粗く（軽い）'], [0.5, '粗く（もっと軽い）']], () => p.resolution, (v) => { p.resolution = Number(v); }),
        toggle('FPS を表示（ゴーグルの中、左右の目に）', () => p.fps, (v) => { p.fps = v; }),
      ),
    );
  }

  // パネルで画像を 1 枚選んで試す（ブラウザには保存しない。続けて使うなら VroidApp/backgrounds/ に置く）
  function tryImage(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const name = f.name.replace(/\.[^.]+$/, '');
    backgrounds = backgrounds.filter((b) => !(b.temp && b.name === name)).concat([{ name, blob: f, temp: true }]);
    P().pano.name = name; save(); build();
  }

  function exportJson() {
    const data = { version: 1, note: 'VRM ビューアの立体視の設定。VroidApp/stereo.json に置く（キャラクター共通）', ...S };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'stereo.json';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    flash('stereo.json を書き出しました。VroidApp/ に置いてフォルダを選び直すと読み込みます');
  }
  async function importJson(e) {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { S = mergeStereo(JSON.parse(await f.text())); save(); build(); flash('stereo.json を読み込みました'); }
    catch (err) { flash('読み込めませんでした：' + err.message, true); }
  }

  return {
    render, setMode, enterView, exitView, build, recenter,
    attachPanel(bodyEl, isOpen) { body = bodyEl; panelOpen = isOpen; build(); },
    // フォルダの stereo.json（ブラウザに前回の値があるときは、そちらを使う。look.json と同じ決まり）
    // フォルダの backgrounds/ の画像（試しに選んだ画像は残す）
    setBackgrounds(list) {
      backgrounds = (list || []).filter((b) => b.blob).concat(backgrounds.filter((b) => b.temp));
      panoFor = null; if (panoTex) { panoTex.t.dispose(); panoTex = null; } panoLoading = null;
      build();
    },
    get backgrounds() { return backgrounds.map((b) => b.name); },
    get panoReady() { return !!(panoTex && panoFor === panoEntry()); },
    useFile(conf) { if (!conf || fromBrowser) return; S = mergeStereo(conf); build(); },
    get active() { return !!mode; }, get mode() { return mode; },
    get settings() { return S; },
    get gaze() { return { on: reticle.visible, region: gaze && gaze.region, t: gazeT, lastKey }; },
    get facing() { return { idx: faceIdx, name: FACE_NAMES[faceIdx], angle: faceNow() }; },
    get head() { return { sensor: useSensor(), sensorOn, sensorLive, yawOffset, dragYaw, dragPitch, markT, markVisible: mark.visible }; },
  };
}
