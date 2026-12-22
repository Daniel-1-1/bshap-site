/* ───────────────────────────── интерфейс: рейка, плавный скролл, появление блоков ───────────────────────────── */
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const SCENE_NAMES = {
  hero: 'начало', approach: 'подход', work: 'что делаю', projects: 'проекты', exp: 'опыт',
  stack: 'инструменты', steps: 'как работаю', contact: 'контакт',
};

const secEls = [...document.querySelectorAll('[data-scene]')];
const secTop = (el) => Math.round(el.getBoundingClientRect().top + (window.scrollY || 0));
const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);

let sceneKey = 'hero';

const rail = document.createElement('nav');
rail.className = 'rail';
rail.setAttribute('aria-label', 'Разделы страницы');
const railDots = new Map();

secEls.forEach((sec) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.label = SCENE_NAMES[sec.dataset.scene] || sec.dataset.scene;
  b.setAttribute('aria-label', b.dataset.label);
  b.addEventListener('click', () => goTo(secTop(sec)));
  rail.appendChild(b);
  railDots.set(sec.dataset.scene, b);
});
document.body.appendChild(rail);

function markActive(key) {
  railDots.forEach((b, k) => b.classList.toggle('on', k === key));
}

/* точки остановки: начало каждой секции, конец длинной секции и самый низ страницы (там подвал) */
let stops = [];
function buildStops() {
  const vh = window.innerHeight;
  const ms = maxScroll();
  const list = [];
  secEls.forEach((el) => {
    const top = secTop(el);
    const h = Math.round(el.getBoundingClientRect().height);
    list.push(Math.max(0, Math.min(top, ms)));
    if (h > vh + 8) list.push(Math.min(top + h - vh, ms));
  });
  list.push(ms);
  stops = [...new Set(list)].sort((a, b) => a - b);
}

let animating = false, targetY = 0;
let scrollRaf = 0, animFrom = 0, animTo = 0, animStart = 0, animDur = 0;

/* Довод считаем сами: родной плавный скролл нельзя прервать, поэтому разворот колеса
   доигрывал старую цель до конца и выглядел как рывок вперед на лишний блок. */
function goTo(to) {
  const from = window.scrollY || 0;
  to = Math.max(0, Math.min(to, maxScroll()));
  if (Math.abs(to - from) < 2) return;
  if (scrollRaf) { cancelAnimationFrame(scrollRaf); scrollRaf = 0; }
  targetY = to;
  animFrom = from;
  animTo = to;
  animStart = performance.now();
  animDur = reduced ? 0 : Math.min(900, Math.max(340, Math.abs(to - from) * 0.5));
  if (animDur === 0) { window.scrollTo(0, to); animating = false; return; }
  animating = true;
  scrollRaf = requestAnimationFrame(stepScroll);
}

function stepScroll(now) {
  const p = Math.min(1, (now - animStart) / animDur);
  const e = 1 - Math.pow(1 - p, 3);
  window.scrollTo(0, Math.round(animFrom + (animTo - animFrom) * e));
  if (p < 1) {
    scrollRaf = requestAnimationFrame(stepScroll);
  } else {
    scrollRaf = 0;
    animating = false;
    window.scrollTo(0, Math.round(animTo));
  }
}

/* перехват колеса и клавиш только на десктопе и не в альбомной ориентации телефона */
const snapOk = () => window.innerWidth >= 821 && window.innerHeight >= 520 &&
  !window.matchMedia('(pointer: coarse)').matches;

function stepBy(dir) {
  buildStops();
  const y = animating ? targetY : (window.scrollY || 0);
  const next = dir > 0
    ? stops.find((s) => s > y + 6)
    : [...stops].reverse().find((s) => s < y - 6);
  if (next === undefined) return;
  goTo(next);
}

/* один жест = один блок. Инерционный хвост тачпада идет частыми мелкими событиями
   (зазор < 45 мс), поэтому второй шаг запускается только на паузу, разворот или резкий скачок. */
let wheelLast = 0, wheelPrevAbs = 0, wheelPrevDir = 0;
function onWheel(e) {
  if (e.ctrlKey) return;
  if (!snapOk()) return;
  if (e.target.closest && e.target.closest('textarea,input,select')) return;
  e.preventDefault();
  const now = performance.now();
  const dir = Math.sign(e.deltaY);
  if (!dir) return;
  const abs = Math.abs(e.deltaY);
  const gap = now - wheelLast;
  const reverse = wheelPrevDir !== 0 && dir !== wheelPrevDir;
  const jump = abs > wheelPrevAbs * 2.5 + 6;
  wheelLast = now;
  wheelPrevAbs = abs;
  wheelPrevDir = dir;
  if (!(gap > 45 || reverse || jump)) return;
  stepBy(dir);
}

function onKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target;
  if (t && t.closest && t.closest('input,textarea,select,[contenteditable]')) return;
  if (e.key === 'Home') { e.preventDefault(); goTo(0); return; }
  if (e.key === 'End') { e.preventDefault(); goTo(maxScroll()); return; }
  if (!snapOk()) return;
  let dir = 0;
  if (e.key === 'ArrowDown' || e.key === 'PageDown') dir = 1;
  else if (e.key === 'ArrowUp' || e.key === 'PageUp') dir = -1;
  else if (e.key === ' ') {
    if (t && t.closest && t.closest('a,button')) return;
    dir = e.shiftKey ? -1 : 1;
  } else return;
  e.preventDefault();
  stepBy(dir);
}

/* активная секция: центр экрана плюс отдельные случаи «самый верх» и «самый низ» */
function updateActive() {
  const y = window.scrollY || 0;
  const vh = window.innerHeight;
  const docH = document.documentElement.scrollHeight;
  let key = secEls.length ? secEls[0].dataset.scene : 'hero';
  if (y > 4 && y + vh >= docH - 24) {
    key = secEls.length ? secEls[secEls.length - 1].dataset.scene : key;
  } else if (y > 4) {
    const line = y + vh * 0.5;
    secEls.forEach((el) => {
      const top = el.getBoundingClientRect().top + y;
      if (top <= line) key = el.dataset.scene;
    });
  }
  if (key !== sceneKey) {
    sceneKey = key;
    markActive(key);
    activateSection(key);
  }
}

window.addEventListener('wheel', onWheel, { passive: false });
window.addEventListener('keydown', onKey);
window.addEventListener('scroll', updateActive, { passive: true });
window.addEventListener('resize', () => { buildStops(); updateActive(); });

buildStops();
updateActive();
markActive(sceneKey);

/* ссылки в меню и кнопках - тоже с плавным доводом */
document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener('click', (e) => {
    if (a.classList.contains('skip')) return;
    const el = document.querySelector(a.getAttribute('href'));
    if (!el) return;
    e.preventDefault();
    goTo(Math.max(0, secTop(el)));
  });
});

/* ───────────────────────────── курсор ───────────────────────────── */
const cur = document.getElementById('cursor');
if (cur && window.matchMedia('(hover:hover)').matches) {
  let cx = 0, cy = 0, mx = 0, my = 0, raf = 0, shown = false;
  const place = () => { cur.style.transform = `translate(${cx}px, ${cy}px) translate(-50%,-50%)`; };
  const loop = () => {
    const dx = mx - cx, dy = my - cy;
    cx += dx * 0.18;
    cy += dy * 0.18;
    place();
    if (Math.abs(dx) > 0.2 || Math.abs(dy) > 0.2) {
      raf = requestAnimationFrame(loop);
    } else {
      cx = mx; cy = my; place(); raf = 0;
    }
  };
  window.addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (!shown) { shown = true; cx = mx; cy = my; place(); cur.classList.add('on'); }
    if (!raf) raf = requestAnimationFrame(loop);
  }, { passive: true });
  document.addEventListener('mouseleave', () => { cur.classList.remove('on'); shown = false; });
  document.querySelectorAll('a, button').forEach((el) => {
    el.addEventListener('pointerenter', () => cur.classList.add('grow'));
    el.addEventListener('pointerleave', () => cur.classList.remove('grow'));
  });
}

/* ────────────────── появление блоков и выезд из-под маски ────────────────── */
// оборачиваем содержимое заголовков в .mv - маску двигаем им, а не самому заголовку
document.querySelectorAll('[data-mask]').forEach((el) => {
  const inner = document.createElement('span');
  inner.className = 'mv';
  while (el.firstChild) inner.appendChild(el.firstChild);
  el.appendChild(inner);
});

// абзацы режем на слова: задержка считается по строкам, поэтому текст «собирается» волной
function splitWords(root) {
  if (root.dataset.split === '1') return;
  root.dataset.split = '1';
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const parts = n.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach((w) => {
          if (!w) return;
          if (!w.trim()) { frag.appendChild(document.createTextNode(w)); return; }
          const sp = document.createElement('span');
          sp.className = 'w';
          sp.textContent = w;
          frag.appendChild(sp);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.classList.contains('w')) {
        walk(n);
      }
    });
  };
  walk(root);

  let line = -1, prevTop = null, inLine = 0;
  root.querySelectorAll('.w').forEach((w) => {
    const top = w.offsetTop;
    if (prevTop === null || Math.abs(top - prevTop) > 4) { line++; inLine = 0; prevTop = top; }
    w.style.transitionDelay = `${line * 80 + inLine * 14}ms`;
    inLine++;
  });
}

function initWords() {
  document.querySelectorAll('[data-words]').forEach(splitWords);
}
// строки считаем после загрузки шрифтов, иначе после свапа метрики текста съезжают
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(initWords);
  setTimeout(initWords, 1200);
} else {
  initWords();
}

const ANIM = '.reveal, [data-mask], [data-words], [data-fade], .kicker';

// задержка зависит от позиции элемента среди соседей: список идет волной сверху вниз
document.querySelectorAll(ANIM).forEach((el) => {
  if (!el.dataset.delay) {
    const sibs = el.parentElement ? [...el.parentElement.children].filter((c) => c.matches(ANIM)) : [];
    const idx = sibs.indexOf(el);
    if (sibs.length > 1 && idx > 0) el.dataset.delay = String(idx * 80);
  }
});

const showEl = (el) => {
  const delay = Number(el.dataset.delay || 0);
  setTimeout(() => {
    el.classList.add('in');
    if (el.hasAttribute('data-words')) setTimeout(() => el.classList.add('done'), 1500);
  }, delay);
};

/* вся секция раскрывается сама при входе в нее: нижние пункты длинных списков
   больше не остаются в opacity:0 из-за порога наблюдателя */
function activateSection(key) {
  const sec = secEls.find((el) => el.dataset.scene === key);
  if (!sec) return;
  sec.querySelectorAll(ANIM).forEach(showEl);
}

const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    if (!en.isIntersecting) return;
    showEl(en.target);
    io.unobserve(en.target);
  });
}, { threshold: 0.01, rootMargin: '0px 0px 120px 0px' });

document.querySelectorAll(ANIM).forEach((el) => io.observe(el));

activateSection(sceneKey);

/* ───────────────────────── магнитные кнопки ───────────────────────── */
document.querySelectorAll('.btn').forEach((btn) => {
  btn.addEventListener('pointermove', (e) => {
    const r = btn.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    btn.style.transform = `translate(${(dx * 7).toFixed(2)}px, ${(dy * 5).toFixed(2)}px)`;
  });
  btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
});

/* ─────────────── пятно света под курсором в списке услуг ─────────────── */
document.querySelectorAll('.work li').forEach((row) => {
  row.addEventListener('pointermove', (e) => {
    const r = row.getBoundingClientRect();
    row.style.setProperty('--mx', `${e.clientX - r.left}px`);
    row.style.setProperty('--my', `${e.clientY - r.top}px`);
  });
});

/* ────────────────── клик по почте копирует адрес ────────────────── */
const toastEl = document.createElement('div');
toastEl.className = 'toast';
toastEl.textContent = 'почта скопирована';
document.body.appendChild(toastEl);
let toastTimer;

const mail = document.querySelector('.contact .mail');
if (mail) {
  mail.addEventListener('click', (e) => {
    const addr = mail.textContent.trim();
    if (!navigator.clipboard) return;
    e.preventDefault();
    navigator.clipboard.writeText(addr).then(() => {
      toastEl.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1800);
    }).catch(() => {});
  });
}

/* ───────────────────────────── фон: живая сфера ───────────────────────────── */
/* Сцена грузится отдельным модулем после интерфейса: если Three.js не доехал,
   текст, скролл и рейка работают как обычно. */
const host = document.getElementById('scene');

let THREE = null;
let renderer, scene, camera, group, sphereMat, wire, ring, points, clock;
let ok = false;

const NOISE = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}

float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2,p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

const VERT = /* glsl */`
uniform float uTime;
uniform float uAmp;
varying vec3 vNormal;
varying vec3 vPos;
varying float vDisp;
${NOISE}
void main(){
  vec3 p = position;
  float n1 = snoise(p * 1.05 + vec3(0.0, uTime * 0.11, uTime * 0.04));
  float n2 = snoise(p * 2.7 - vec3(uTime * 0.17, 0.0, 0.0));
  float d = n1 * 0.10 + n2 * 0.030;
  p += normal * d * uAmp;
  vDisp = d;
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */`
uniform vec3 uAccent;
varying vec3 vNormal;
varying vec3 vPos;
varying float vDisp;
void main(){
  vec3 viewDir = normalize(-vPos);
  float fres = pow(1.0 - clamp(dot(normalize(vNormal), viewDir), 0.0, 1.0), 2.3);
  vec3 base = vec3(0.040, 0.044, 0.052);
  vec3 col = mix(base, uAccent, fres * 0.80);
  col += uAccent * smoothstep(0.055, 0.15, vDisp) * 0.30;
  gl_FragColor = vec4(col, 1.0);
}
`;

function heroState() {
  const w = window.innerWidth;
  const mobile = w < 820;
  const wide = w >= 1500;
  return {
    x: mobile ? 0 : (wide ? 3.15 : 3.55),
    y: mobile ? 1.45 : -0.22,
    s: mobile ? 0.62 : (wide ? 0.95 : 0.86),
    op: 1, amp: 1, acc: '#c9f24d', spin: 1,
  };
}

const SCENES = {
  approach: { x: 2.60, y: 0.55, s: 0.55, op: 0.42, amp: 0.70, acc: '#c9f24d', spin: 1.4 },
  work:     { x: 4.45, y: 0.30, s: 0.72, op: 0.32, amp: 0.55, acc: '#c9f24d', spin: 0.8 },
  projects: { x: 4.40, y: -0.40, s: 0.60, op: 0.30, amp: 0.60, acc: '#c9f24d', spin: 1.0 },
  exp:      { x: 2.45, y: -0.55, s: 0.58, op: 0.32, amp: 0.45, acc: '#8ef0d2', spin: 0.7 },
  stack:    { x: 4.75, y: 0.30, s: 0.46, op: 0.22, amp: 0.35, acc: '#c9f24d', spin: 1.1 },
  steps:    { x: 2.85, y: 0.20, s: 0.60, op: 0.32, amp: 0.40, acc: '#c9f24d', spin: 0.9 },
  contact:  { x: 2.95, y: -0.10, s: 0.78, op: 0.46, amp: 0.85, acc: '#c9f24d', spin: 0.75 },
};

const start = heroState();
const view = { x: start.x, y: start.y, s: start.s, op: 1, amp: 1 };
let lastOp = -1;
let accCur = null; // заполнится после загрузки модуля
let accTarget = null;

function sceneState() {
  if (sceneKey === 'hero') return { ...heroState(), spin: 1 };
  const st = SCENES[sceneKey] || SCENES.approach;
  if (window.innerWidth < 820) return { ...st, x: 1.05, y: -1.5, s: st.s * 0.72, op: 0.22 };
  return st;
}

async function initScene() {
  if (!host || !window.WebGLRenderingContext) return;
  try {
    THREE = await import('./three.module.min.js');
  } catch (e) {
    return;
  }
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) {
    return;
  }

  const ACCENT = new THREE.Color('#c9f24d');
  accTarget = new THREE.Color('#c9f24d');
  accCur = new THREE.Color('#c9f24d');

  const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 820 ? 1.5 : 1.8);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight);
  host.style.height = window.innerHeight + 'px';
  renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 6.2);

  group = new THREE.Group();
  scene.add(group);

  const detail = window.innerWidth < 760 ? 4 : 5;
  const geo = new THREE.IcosahedronGeometry(1.55, detail);

  sphereMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmp: { value: 1.0 },
      uAccent: { value: ACCENT.clone() },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
  });
  group.add(new THREE.Mesh(geo, sphereMat));

  wire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.78, 2),
    new THREE.MeshBasicMaterial({ color: ACCENT, wireframe: true, transparent: true, opacity: 0.09 })
  );
  group.add(wire);

  ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.42, 0.0055, 6, 240),
    new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.20 })
  );
  ring.rotation.set(Math.PI / 2.35, 0, 0.34);
  group.add(ring);

  // круглая мягкая частица вместо квадратных пикселей
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const ctx = cv.getContext('2d');
  const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const sprite = new THREE.CanvasTexture(cv);

  const COUNT = window.innerWidth < 760 ? 700 : 1800;
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const r = 2.4 + Math.random() * 3.6;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th) * 0.7;
    pos[i * 3 + 2] = r * Math.cos(ph);
  }
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  points = new THREE.Points(pgeo, new THREE.PointsMaterial({
    color: ACCENT, size: 0.05, map: sprite, alphaTest: 0.01, transparent: true, opacity: 0.55,
    sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  scene.add(points);

  clock = new THREE.Clock();
  ok = true;

  window.addEventListener('resize', onResize);
  window.addEventListener('pointermove', onPointer, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      renderer.setAnimationLoop(null);
    } else if (!reduced) {
      clock.getDelta();
      renderer.setAnimationLoop(tick);
    }
  });

  renderer.domElement.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    renderer.setAnimationLoop(null);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    if (!reduced) renderer.setAnimationLoop(tick);
  });

  if (reduced) {
    group.position.set(view.x, view.y, 0);
    group.scale.setScalar(view.s);
    group.rotation.set(0.3, 0.6, 0);
    renderer.render(scene, camera);
  } else {
    renderer.setAnimationLoop(tick);
  }
}

const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
let lastScroll = 0, vSmooth = 0;
let lastW = window.innerWidth;

function onPointer(e) {
  ptr.tx = (e.clientX / window.innerWidth) * 2 - 1;
  ptr.ty = (e.clientY / window.innerHeight) * 2 - 1;
}

function onResize() {
  if (!ok) return;
  renderer.setSize(window.innerWidth, window.innerHeight);
  host.style.height = window.innerHeight + 'px';
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  lastW = window.innerWidth;
  if (reduced) renderer.render(scene, camera);
}

/* dt-нормализация: на 120/144 Гц анимация не разгоняется относительно 60 Гц */
function tick() {
  if (!ok) return;
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  const scrollY = window.scrollY || 0;
  const isMobile = window.innerWidth < 820;
  const ease = (rate) => 1 - Math.exp(-rate * dt);

  const frameDelta = (scrollY - lastScroll) * Math.min(dt * 60, 2);
  lastScroll = scrollY;
  vSmooth += (frameDelta - vSmooth) * ease(4.2);
  const kick = isMobile ? Math.min(Math.abs(vSmooth) * 0.0022, 0.25) : Math.min(Math.abs(vSmooth) * 0.0045, 0.5);

  const target = sceneState();
  const kSlow = ease(3.05);
  view.x += (target.x - view.x) * kSlow;
  view.y += (target.y - view.y) * kSlow;
  view.s += (target.s - view.s) * kSlow;
  view.op += (target.op - view.op) * ease(4.35);
  view.amp += (target.amp - view.amp) * kSlow;

  group.position.x = view.x;
  group.position.y = view.y;
  group.scale.setScalar(view.s);

  sphereMat.uniforms.uTime.value = t;
  sphereMat.uniforms.uAmp.value = view.amp * (1 + Math.sin(t * 0.4) * 0.12 + kick);

  const kPtr = ease(2.76);
  ptr.x += (ptr.tx - ptr.x) * kPtr;
  ptr.y += (ptr.ty - ptr.y) * kPtr;

  group.rotation.y += 0.096 * target.spin * dt;
  group.rotation.x = 0.16 + ptr.y * (isMobile ? 0.05 : 0.22);
  group.rotation.z = ptr.x * 0.06;

  accTarget.set(target.acc);
  accCur.lerp(accTarget, ease(2.7));
  sphereMat.uniforms.uAccent.value.copy(accCur);
  wire.material.color.copy(accCur);
  ring.material.color.copy(accCur);
  points.material.color.copy(accCur);

  wire.rotation.y -= 0.054 * dt;
  wire.rotation.x += 0.024 * dt;
  ring.rotation.z += 0.036 * dt;
  ring.rotation.y += 0.018 * dt;

  points.rotation.y = t * 0.012 + ptr.x * 0.25;
  points.rotation.x = ptr.y * 0.15;

  if (Math.abs(view.op - lastOp) > 0.004) {
    lastOp = view.op;
    renderer.domElement.style.opacity = view.op.toFixed(3);
  }

  if (view.op < 0.02) return;
  renderer.render(scene, camera);
}

initScene();
