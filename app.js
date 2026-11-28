// 主程序：表单 <-> 画布 <-> 导入导出。
// 【为什么画布永远按 1890x1190 画】这是 fbl=3.5 的设计分辨率，fx(x)=x、fy(y)=y*340/307，
//   所有坐标都是原版实测值。显示大小只靠 CSS 缩放，绝不改画布尺寸——
//   一旦改尺寸，取整误差就会让票面歪掉。

import { renderTicket, DESIGN_W, DESIGN_H } from './render.js';
import { FIELDS, DEFAULTS, parseDataTxt, buildDataTxt, loadLocal, saveLocal } from './data.js';

const FONT_FILES = {
  simsun: 'fonts/simsun.ttf',
  simhei: 'fonts/simhei.ttf',
  simw: 'fonts/simw.ttf',
  'simhei-rednum': 'fonts/simhei-rednum.ttf',
};

const BASE_FOR_FBL = (fbl) => (fbl === 1 ? 'base' : fbl === 2.4 ? 'basea' : 'baseb');

const GROUPS = [
  { name: '票面', keys: ['red_code', 'enter_gate'] },
  { name: '行程', keys: ['sta_chn', 'sta_eng', 'train', 'end_chn', 'end_eng'] },
  { name: '时间与座位', keys: ['date', 'seat', 'money', 'seatclass', 'midcode'] },
  { name: '提示与乘客', keys: ['tips1', 'tips2', 'idname'] },
  { name: '底部框', keys: ['und1', 'und2', 'undl'] },
];

const state = Object.assign({}, DEFAULTS, loadLocal() || {});

const el = (tag, attrs, kids) => {
  const n = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) n.setAttribute(k, v);
  }
  if (kids) for (const c of [].concat(kids)) if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return n;
};

/* ---------------- 画布 ---------------- */

const canvas = document.getElementById('ticket');
canvas.width = DESIGN_W;
canvas.height = DESIGN_H;
const ctx = canvas.getContext('2d');

const imgCache = new Map();
function loadImg(src) {
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('图片加载失败: ' + src));
    im.src = src;
  });
  imgCache.set(src, p);
  return p;
}

let fontsReady = false;
async function loadFonts() {
  const jobs = Object.entries(FONT_FILES).map(async ([fam, url]) => {
    const ff = new FontFace(fam, 'url(' + url + ')');
    await ff.load();
    document.fonts.add(ff);
  });
  await Promise.all(jobs);
  await document.fonts.ready;
  fontsReady = true;
}

let renderToken = 0;
async function redraw() {
  const my = ++renderToken;
  if (!fontsReady) return;
  const fbl = Number(state.fbl) || 3.5;
  const prefix = BASE_FOR_FBL(fbl);
  const n = Math.min(3, Math.max(1, Number(state.base_pic) || 1));
  let baseImg = null, qrImg = null;
  try {
    baseImg = await loadImg('picts/' + prefix + n + '.png');
    if (Number(state.qrcode)) qrImg = await loadImg('picts/QRcode.png');
  } catch (e) { setMsg(e.message, 'err'); }
  if (my !== renderToken) return;
  renderTicket(ctx, state, baseImg, qrImg);
}

/* ---------------- 表单 ---------------- */

const side = document.getElementById('side');

function buildForm() {
  side.innerHTML = '';
  const byKey = new Map(FIELDS.map((f) => [f.key, f]));

  for (const g of GROUPS) {
    const det = el('details', { class: 'grp', open: '' }, [el('summary', {}, g.name)]);
    for (const k of g.keys) {
      const f = byKey.get(k);
      if (!f) continue;
      const input = el('input', { type: 'text', value: state[k] == null ? '' : String(state[k]) });
      input.addEventListener('input', () => { state[k] = input.value; saveLocal(state); redraw(); });
      det.appendChild(el('div', { class: 'fld' }, [
        el('label', {}, f.label),
        input,
        f.hint ? el('div', { class: 'hint' }, f.hint) : null,
      ]));
    }
    side.appendChild(det);
  }

  // ---- 样式选项 ----
  const opt = el('details', { class: 'grp', open: '' }, [el('summary', {}, '样式')]);

  const selBase = el('select', {}, [
    el('option', { value: '1' }, '1 · 蓝色（CR 涂装）'),
    el('option', { value: '2' }, '2 · 红色（水印纹）'),
    el('option', { value: '3' }, '3 · 橙色（灯笼）'),
  ]);
  selBase.value = String(state.base_pic || 1);
  selBase.addEventListener('change', () => { state.base_pic = Number(selBase.value); saveLocal(state); redraw(); });
  opt.appendChild(el('div', { class: 'fld' }, [el('label', {}, '底图'), selBase]));

  const selFbl = el('select', {}, [
    el('option', { value: '3.5' }, '3.5 · 1890x1190（推荐）'),
    el('option', { value: '2.4' }, '2.4 · 1296x816'),
    el('option', { value: '1' }, '1 · 540x340'),
  ]);
  selFbl.value = String(state.fbl || 3.5);
  selFbl.addEventListener('change', () => { state.fbl = Number(selFbl.value); saveLocal(state); redraw(); });
  opt.appendChild(el('div', { class: 'fld' }, [el('label', {}, '分辨率倍数'), selFbl,
    el('div', { class: 'hint' }, '底图按倍数自动选 base / basea / baseb')]));

  const selSimsun = el('select', {}, [
    el('option', { value: '1' }, '宋体（经典）'),
    el('option', { value: '0' }, '黑体'),
  ]);
  selSimsun.value = String(state.if_simsun || '1');
  selSimsun.addEventListener('change', () => { state.if_simsun = selSimsun.value; saveLocal(state); redraw(); });
  opt.appendChild(el('div', { class: 'fld' }, [el('label', {}, '席别字体'), selSimsun]));

  const qr = el('input', { type: 'checkbox' });
  qr.checked = !!Number(state.qrcode);
  qr.addEventListener('change', () => { state.qrcode = qr.checked ? 1 : 0; saveLocal(state); redraw(); });
  opt.appendChild(el('div', { class: 'fld' }, [el('label', {}, '二维码'), qr]));

  side.appendChild(opt);
}

/* ---------------- 底部消息 ---------------- */

const msgEl = document.getElementById('msg');
let msgTimer = 0;
function setMsg(text, kind) {
  msgEl.textContent = text;
  msgEl.className = 'msg' + (kind ? ' ' + kind : '');
  clearTimeout(msgTimer);
  if (kind) msgTimer = setTimeout(() => { msgEl.textContent = ''; msgEl.className = 'msg'; }, 3500);
}

/* ---------------- 导入导出 ---------------- */

function download(name, blob) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

document.getElementById('btnPng').addEventListener('click', () => {
  canvas.toBlob((b) => {
    if (!b) { setMsg('导出失败', 'err'); return; }
    download('ticket.png', b);
    setMsg('已导出 ticket.png', 'ok');
  }, 'image/png');
});

document.getElementById('btnData').addEventListener('click', () => {
  const txt = buildDataTxt(state);
  download('data.txt', new Blob([txt], { type: 'text/plain;charset=utf-8' }));
  setMsg('已导出 data.txt（68 行，与原版互通）', 'ok');
});

const fileInput = document.getElementById('fileData');
document.getElementById('btnLoad').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const f = fileInput.files && fileInput.files[0];
  if (!f) return;
  try {
    const txt = await f.text();
    const d = parseDataTxt(txt);
    Object.assign(state, d);
    saveLocal(state);
    buildForm();
    await redraw();
    setMsg('已导入 ' + f.name, 'ok');
  } catch (e) { setMsg('导入失败：' + e.message, 'err'); }
  fileInput.value = '';
});

document.getElementById('btnReset').addEventListener('click', () => {
  Object.assign(state, DEFAULTS);
  saveLocal(state);
  buildForm();
  redraw();
  setMsg('已恢复默认', 'ok');
});

/* ---------------- 启动 ---------------- */

(async () => {
  buildForm();
  setMsg('正在加载字体…');
  try {
    await loadFonts();
    await redraw();
    setMsg('就绪', 'ok');
  } catch (e) {
    setMsg('字体加载失败：' + e.message, 'err');
  }
})();
