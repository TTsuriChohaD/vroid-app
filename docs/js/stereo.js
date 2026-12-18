// 立体視（左右 2 画面。2026-12-18 先生）：スマホを入れる安い VR ゴーグル用。将来は映像を映すタイプの AR/XR メガネにも使う。
// 共通の仕組み：左右の目の絵を並べる・全画面・横向き・画面が消えない（Wake Lock）・ボタンや文字を隠す・設定（プロファイル）を切り替える。
// プロファイル：goggle（ゴーグル用：レンズのゆがみの逆補正あり）／glasses（メガネ用：補正なし・背景は黒。今回は試し）。
// 1 回目（今回）：左右分割・ゆがみ補正・目の間隔・キャラクターまでの距離・目の高さ・視野・背景の色・画面の効果と細かさ・調整パネル・stereo.json。
// このあと：頭の動き（向きのセンサー）と正面の合わせ直し → 背景（床・背面カメラ）→ 見つめて反応・キー・重さ（CLAUDE.md「5.」の計画）。
// 設定ファイル stereo.json は VroidApp/ の一番上（キャラクター共通。ゴーグルとスマホの組み合わせで決まる値）。前回の値はブラウザに覚える
import * as THREE from 'three';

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
    // このあとで使う（今は画面に出さない）
    headTracking: true, background: 'color', gaze: { on: true, dwell: 1.5 },
  },
  glasses: {
    name: 'メガネ用（試し）',
    eyeSep: 0.064, distance: 1.4, height: 1.35, fov: 40, converge: 1.4,
    lens: { on: false, k1: 0, k2: 0, scale: 1, cx: 0, cy: 0 },
    bg: '#000000',      // メガネでは黒が透けて、現実の景色に浮かんで見える
    post: 'lite', resolution: 1, fps: false,
    headTracking: false, background: 'color', sbs: 'half', gaze: { on: false, dwell: 1.5 },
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
  if (!out.profiles[out.profile]) out.profile = 'goggle';
  return out;
}

export function createStereo({ renderer, camera, controls, look, fpsEl, flash = () => {}, onModeChange = () => {} }) {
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
  const fpsProxy = { set textContent(v) { fpsL.textContent = v; fpsR.textContent = v; if (fpsEl) fpsEl.textContent = v; } };

  function setMode(m) {
    if (m === mode) return;
    const was = mode;
    if (!was && m) saved = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov, focus: camera.focus, target: controls.target.clone() };
    mode = m;
    controls.enabled = !mode;
    document.documentElement.classList.toggle('stereo-preview', mode === 'preview');
    document.documentElement.classList.toggle('stereo', mode === 'view');
    const showFps = !!mode && P().fps;
    fpsL.hidden = fpsR.hidden = !(mode === 'view' && showFps);
    look.setFpsElement(mode ? fpsProxy : fpsEl);
    if (!mode && saved) {
      camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat); camera.fov = saved.fov; camera.focus = saved.focus;
      controls.target.copy(saved.target); camera.updateProjectionMatrix(); controls.update();
      saved = null;
    }
    onModeChange(mode, was);
  }

  // 見る人の位置：キャラクターの正面、決めた距離・目の高さから、まっすぐ前を見る（頭の動きはこのあと）
  function placeCamera() {
    const p = P(), size = renderer.getSize(new THREE.Vector2());
    camera.fov = p.fov; camera.aspect = size.x / Math.max(1, size.y);
    camera.focus = p.converge > 0 ? p.converge : 1e4;   // 1e4＝ほぼ無限遠（左右の目はまっすぐ前）
    camera.position.set(0, p.height, p.distance);
    camera.quaternion.identity();   // +Z 側から −Z（キャラクターの方）を見る＝回転なし
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  }

  function render() {
    const p = P();
    placeCamera();
    sc.eyeSep = p.eyeSep;
    sc.update(camera);
    look.renderStereo({ camL: sc.cameraL, camR: sc.cameraR, lens: p.lens, bg: p.bg,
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
  let lastTap = 0;
  renderer.domElement.addEventListener('pointerdown', () => {
    if (mode !== 'view') return;
    const now = performance.now();
    if (now - lastTap < 350) exitView(panelOpen()); else lastTap = now;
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
      section('レンズのゆがみ補正',
        toggle('ゆがみ補正をかける', () => p.lens.on, (v) => { p.lens.on = v; }),
        slider('補正の強さ', () => p.lens.k1, (v) => { p.lens.k1 = v; }, 0, 0.8, 0.01),
        slider('外側の補正の強さ', () => p.lens.k2, (v) => { p.lens.k2 = v; }, 0, 0.8, 0.01),
        slider('絵の大きさ', () => p.lens.scale, (v) => { p.lens.scale = v; }, 0.5, 1.6, 0.01),
        slider('レンズの中心・横（＋で画面の真ん中へ）', () => p.lens.cx, (v) => { p.lens.cx = v; }, -0.2, 0.2, 0.005),
        slider('レンズの中心・縦（＋で上へ）', () => p.lens.cy, (v) => { p.lens.cy = v; }, -0.2, 0.2, 0.005),
      ),
      section('背景',
        colorRow('背景の色', () => p.bg, (v) => { p.bg = v; }),
      ),
      section('重さ',
        choice('画面の効果', [['on', '入（見た目の調整のまま）'], ['lite', '軽く（ブルームを切る）'], ['off', '切']], () => p.post, (v) => { p.post = v; }),
        choice('片目の絵の細かさ', [[1, 'ふつう'], [0.75, '少し粗く（軽い）'], [0.5, '粗く（もっと軽い）']], () => p.resolution, (v) => { p.resolution = Number(v); }),
        toggle('FPS を表示（ゴーグルの中、左右の目に）', () => p.fps, (v) => { p.fps = v; }),
      ),
    );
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
    render, setMode, enterView, exitView, build,
    attachPanel(bodyEl, isOpen) { body = bodyEl; panelOpen = isOpen; build(); },
    // フォルダの stereo.json（ブラウザに前回の値があるときは、そちらを使う。look.json と同じ決まり）
    useFile(conf) { if (!conf || fromBrowser) return; S = mergeStereo(conf); build(); },
    get active() { return !!mode; }, get mode() { return mode; },
    get settings() { return S; },
  };
}
