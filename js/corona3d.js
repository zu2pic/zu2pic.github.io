// Easy Corona · la portada en 3D (WebGL con Three.js, guardado en la propia web: js/three/, licencia MIT).
//
// Cuenta la app con las imágenes reales de un eclipse (el de 2026, foto de zu2pic): el resultado → las 11 exposiciones RAW
// (cada una en su plano, sumadas como luz) → un HDR → el realce → las capas del PSD que hace la app → el resultado.
// Avanza con el desplazamiento de la página dentro de #historia (6 fases: 0 = portada … 5 = vuelta al resultado).
//
// La página solo carga esto si hay WebGL 2 y no se ha pedido menos movimiento (clase «con-3d» en <html>, puesta en <head>);
// si no, se queda con la imagen y las fases una debajo de otra. La imagen de la portada (#portada-img) es también la
// referencia de tamaño: en la fase 0 la placa cae exactamente encima de ella, con la misma viñeta, y el lienzo la sustituye
// sin que se note. Sin conversiones de color: los valores de las imágenes llegan tal cual a la pantalla, como en un <img>.
import * as THREE from "./three/three.module.min.js";

THREE.ColorManagement.enabled = false;

const raiz = document.documentElement;
const historia = document.getElementById("historia");
const escenario = document.getElementById("escenario");
const portadaImg = document.getElementById("portada-img");
const lienzo = document.getElementById("lienzo");
const IMG = escenario.dataset.img;                       // «img/3d/» o «../img/3d/» (la portada en inglés)
const fases = [...historia.querySelectorAll("[data-fase]")];
const etqExp = [...escenario.querySelectorAll(".etq-exp")];
const etqCapa = [...escenario.querySelectorAll(".etq-capa")];
const seguir = escenario.querySelector(".seguir");
const credito = escenario.querySelector(".credito");
const N_FASES = 5;

// ---------------------------------------------------------------------------------------------------------------- utilidades
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const rad = (g) => g * Math.PI / 180;
const css = (name) => getComputedStyle(raiz).getPropertyValue(name).trim();
const rgb = (hex) => { const n = parseInt(hex.replace("#", ""), 16); return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

// --------------------------------------------------------------------------------------------------------------- renderizador
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: false, powerPreference: "high-performance" });
} catch (e) {
  raiz.classList.remove("con-3d");
  throw e;
}
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const FONDO = rgb(css("--noche") || "#0f141e");
renderer.setClearColor(new THREE.Color(FONDO.x, FONDO.y, FONDO.z), 1);
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 100);
const TAN = Math.tan(rad(camera.fov / 2));

// ---------------------------------------------------------------------------------------------------------------- placas
// Una placa = un cuadrado de lado 2 (la imagen entera: ±3 radios de la Luna, Luna de radio 1/3). Modos:
// 0 opaca (con barrido hacia uMap2 fuera del radio uBarr), 1 luz (se suma: exposiciones sin cielo),
// 2 capa de «Luz lineal» (solo transparencia, en gris: el color lo pone uTinta), 3 capa con color y transparencia.
const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
precision highp float;
uniform sampler2D uMap;
uniform sampler2D uMap2;
uniform int uModo;
uniform float uOp, uVig, uMarco, uPanel, uBarr, uLuz;
uniform vec3 uFondo, uTinta;
varying vec2 vUv;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float r = length(q);
  vec4 c;
  if (uModo == 0) {
    vec3 a = texture2D(uMap, vUv).rgb;
    if (uBarr < 3.0) {
      vec3 b = texture2D(uMap2, vUv).rgb;
      a = mix(a, b, smoothstep(uBarr - 0.10, uBarr + 0.02, r));
    }
    c = vec4(a, 1.0);
  } else if (uModo == 1) {
    c = vec4(texture2D(uMap, vUv).rgb * uLuz, 0.0);
  } else if (uModo == 2) {
    float al = texture2D(uMap, vUv).r;
    c = vec4(uTinta * al, al);
  } else {
    vec4 t = texture2D(uMap, vUv);
    c = vec4(t.rgb * t.a, t.a);
  }
  c += vec4(uFondo * uPanel, uPanel) * (1.0 - c.a);                 // el cristal oscuro de cada capa
  float v = clamp((0.98 - r) / 0.36, 0.0, 1.0);                       // = la máscara radial del <img> (62 % → 98 %)
  c *= mix(1.0, v, uVig) * uOp;
  float e = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
  float ln = (1.0 - smoothstep(0.0, 1.6 * fwidth(e), e)) * uMarco * uOp * 0.45;
  gl_FragColor = vec4(uTinta * ln, ln) + c * (1.0 - ln);
}`;
const GEO = new THREE.PlaneGeometry(2, 2);
const VACIA = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
VACIA.needsUpdate = true;

function placa(modo) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uMap: { value: VACIA }, uMap2: { value: VACIA }, uModo: { value: modo }, uOp: { value: 0 }, uVig: { value: 0 },
      uMarco: { value: 0 }, uPanel: { value: 0 }, uBarr: { value: 9 }, uLuz: { value: 1 },
      uFondo: { value: FONDO }, uTinta: { value: rgb("#efe9e2") },
    },
  });
  const m = new THREE.Mesh(GEO, mat);
  m.userData.lista = false;
  scene.add(m);
  return m;
}
const u = (m) => m.material.uniforms;

const loader = new THREE.TextureLoader();
function cargar(nombre, mesh, cual = "uMap") {
  return new Promise((ok) => {
    loader.load(nombre.includes("/") ? nombre : IMG + nombre, (tex) => {
      tex.anisotropy = ANISO;
      tex.colorSpace = THREE.NoColorSpace;
      u(mesh)[cual].value = tex;
      if (cual === "uMap") mesh.userData.lista = true;
      pedir();
      ok(tex);
    }, undefined, () => ok(null));
  });
}

const resultado = placa(0);
const exps = Array.from({ length: 11 }, () => placa(1));
const CAPAS = [  // de abajo arriba, como en el PSD
  ["hdr_1024.jpg", 0], ["capa_detalle.jpg", 2], ["capa_pase1.jpg", 2], ["capa_pase2.jpg", 2], ["capa_pase3.jpg", 2],
  ["capa_interior.jpg", 2], ["capa_cielo.webp", 3], ["capa_cromo.webp", 3], ["capa_ceniza.webp", 3],
];
const capas = CAPAS.map(([, modo]) => placa(modo));

// ---------------------------------------------------------------------------------------------------------------- medidas
// En la fase 0 la placa cubre exactamente #portada-img: de su caja salen la distancia de la cámara y el desplazamiento del
// centro de la proyección (la placa queda donde la pone el CSS: a la derecha en el ordenador, arriba en el móvil).
let W = 1, H = 1, D0 = 4, OFF = [0, 0];
function medir() {
  const e = escenario.getBoundingClientRect();
  const i = portadaImg.getBoundingClientRect();
  W = Math.max(1, e.width);
  H = Math.max(1, e.height);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  const lado = Math.max(1, i.height);
  D0 = H / (lado * TAN);
  OFF = [((i.left - e.left + i.width / 2) / W) * 2 - 1, 1 - ((i.top - e.top + i.height / 2) / H) * 2];
  sitios = rejilla();
  pedir();
}

// ------------------------------------------------------------------------------------------------------- estado según t
// t va de 0 a N_FASES. Cada fase se queda quieta un rato (la meseta de `meseta`) para leer su texto.
const meseta = (x) => { const k = Math.floor(x); return k + smooth(0.18, 0.82, x - k); };

// Cámara en cada fase: [giro (yaw), inclinación (pitch), distancia relativa]; entre dos fases, una curva suave
const CAM = [[0, 0, 1], [-12, 7, 1.2], [6, -3, 1.02], [-4, 2, 0.98], [-24, 10, 2.6], [0, 0, 1]];
const CAM_ESTRECHA = [[0, 0, 1], [-6, 4, 1.2], [4, -2, 1.02], [-3, 1, 0.98], [-8, 8, 2.45], [0, 0, 1]];
function camara(t, tabla) {
  const k = Math.min(N_FASES - 1, Math.floor(t)), s = smooth(0, 1, t - k);
  return tabla[k].map((v, n) => mix(v, tabla[k + 1][n], s));
}

// Las 11 exposiciones, en la fase 1, en una rejilla (filas de 4, o de 3 en el móvil): sitio y tamaño de cada una.
// Si así no cabe en el hueco que deja el texto (móvil bajo, apaisado, tableta), se encoge, se mueve o usa más columnas.
let sitios = [];
function rejilla() {
  const estrecha = W / H < 0.9;
  const d = 0.5, paso = d * 1.1, alto = d * 1.3, dx = estrecha ? 0 : 0.15, base = estrecha ? 3 : 4;
  const ppu = H / (2 * D0 * (estrecha ? CAM_ESTRECHA : CAM)[1][2] * TAN);     // píxeles por unidad en la fase 1
  const cx = ((OFF[0] + 1) / 2) * W, cy = ((1 - OFF[1]) / 2) * H;
  // el hueco: debajo de la barra y encima del texto (texto abajo) o a su derecha
  const texto = fases[1], barra = document.querySelector(".barra").offsetHeight, abajo = texto.offsetWidth > W * 0.6;
  const L = abajo ? 8 : texto.offsetLeft + texto.offsetWidth, R = W - 8;
  const T = barra + 6, B = abajo ? texto.offsetTop - 10 : H - 8;
  const PIE = 18;                                                              // la velocidad, debajo de cada una
  const probar = (cols) => {
    const filas = Math.ceil(11 / cols), medio = ((cols - 1) / 2) * paso, mf = ((filas - 1) / 2) * alto;
    // caja de lo que se ve (la corona de cada placa ocupa ±0,36 d) respecto al centro, en píxeles
    const x0 = (dx - medio - 0.36 * d) * ppu, x1 = (dx + medio + 0.36 * d) * ppu;
    const y0 = -(mf + 0.46 * d) * ppu, y1 = (mf + 0.46 * d) * ppu;          // hacia abajo, positivo
    const cabe = cx + x0 >= L && cx + x1 <= R && cy + y0 >= T && cy + y1 + PIE <= B;
    const k = cabe ? 1 : clamp(Math.min((R - L) / (x1 - x0), (B - T - PIE) / (y1 - y0)), 0.2, 1);
    const tx = cabe ? 0 : clamp(0, L - (cx + x0 * k), R - (cx + x1 * k));
    const ty = cabe ? 0 : clamp(0, T - (cy + y0 * k), B - PIE - (cy + y1 * k));
    return { cols, filas, k, tx, ty };
  };
  let m = probar(base);
  for (let c = base + 1; m.k < 1 && c <= base + 2; c++) { const n = probar(c); if (n.k > m.k + 0.02) m = n; }
  return Array.from({ length: 11 }, (_, i) => {
    const r = Math.floor(i / m.cols), c = i % m.cols, enFila = Math.min(m.cols, 11 - r * m.cols);
    const x = dx + (c - (enFila - 1) / 2) * paso, y = ((m.filas - 1) / 2 - r) * alto + d * 0.1;
    return { x: x * m.k + m.tx / ppu, y: y * m.k - m.ty / ppu, s: (d / 2) * m.k };
  });
}

function colocar(t, mx, my) {
  const f = (k) => clamp(t - k);                         // avance dentro de la fase k → k+1
  const a1 = f(0), a2 = f(1), a3 = f(2), a4 = f(3), a5 = f(4);
  const ancho = W / H < 0.9;                             // móvil en vertical: menos giro, todo cabe a lo ancho

  // cámara: giro (yaw), inclinación (pitch) y distancia, de fase en fase
  const [yaw, pitch, lejos] = camara(t, ancho ? CAM_ESTRECHA : CAM);
  const yawT = rad(yaw + mx * 5), pitchT = rad(pitch - my * 4);
  const d = D0 * lejos;
  camera.position.set(d * Math.sin(yawT) * Math.cos(pitchT), d * Math.sin(pitchT), d * Math.cos(yawT) * Math.cos(pitchT));
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[8] = -OFF[0];
  camera.projectionMatrix.elements[9] = -OFF[1];
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

  // resultado: portada → se va al abrirse en exposiciones → vuelve como HDR (barrido) → realce → se va en capas → vuelve
  const opRes = (1 - smooth(0.0, 0.3, a1)) + smooth(0.45, 0.95, a2) * (1 - smooth(0.1, 0.45, a4)) + smooth(0.55, 1, a5);
  u(resultado).uOp.value = resultado.userData.lista ? clamp(opRes) : 0;
  u(resultado).uVig.value = 1;
  // el HDR (uMap2) fuera del radio uBarr: en la fase 2 todo HDR; en la 3 el realce sale de la Luna hacia fuera
  u(resultado).uBarr.value = t < 1.5 || t >= 4 ? 9 : mix(0.28, 1.1, smooth(0.1, 0.9, a3));

  // exposiciones: salen del centro a su sitio de la rejilla en la fase 1 y vuelven a juntarse (= el HDR) en la 2.
  // Se suman como luz: juntas, cada una pesa 1/11 (su media, que es casi el HDR); separadas, cada una entera.
  const abre = smooth(0.05, 0.85, a1) * (1 - smooth(0.05, 0.85, a2));
  const opE = smooth(0.0, 0.25, a1) * (1 - smooth(0.5, 0.9, a2));
  exps.forEach((m, i) => {
    const p = sitios[i];
    m.position.set(p.x * abre, p.y * abre, -0.25 * p.x * p.x * abre);
    m.scale.setScalar(mix(1, p.s, abre));
    u(m).uOp.value = m.userData.lista ? opE : 0;
    u(m).uVig.value = 1;
    u(m).uLuz.value = 1 / (1 + 10 * (1 - abre) * (1 - abre));   // cuanto más encima unas de otras, menos cada una
  });

  // capas del PSD: en la fase 4 se tumban y se separan hacia arriba, como en el panel de capas (la de abajo, abajo)
  const abreC = smooth(0.0, 0.85, a4) * (1 - smooth(0.0, 0.7, a5));
  const opC = smooth(0.1, 0.45, a4) * (1 - smooth(0.5, 0.9, a5));
  const sep = ancho ? 0.34 : 0.28, dxC = ancho ? -0.62 : 0, dyC = ancho ? 0.12 : 0.14;
  capas.forEach((m, j) => {
    m.position.set(dxC * abreC, ((j - 4) * sep + dyC) * abreC, 0);
    m.rotation.set(rad(-58) * abreC, 0, 0);
    m.renderOrder = 10 + j;                               // de abajo arriba: la de encima tapa a la de debajo
    u(m).uOp.value = m.userData.lista ? opC : 0;
    u(m).uMarco.value = 0.8 * abreC;
    u(m).uPanel.value = j === 0 ? 0 : 0.3 * abreC;
    u(m).uVig.value = 1 - abreC;
  });

  // etiquetas: velocidad de cada exposición (debajo) y nombre de cada capa (en su esquina de la derecha)
  const v = new THREE.Vector3();
  const poner = (el, mesh, op, lx, ly) => {
    if (op < 0.02) { el.style.opacity = 0; return; }
    mesh.updateMatrixWorld();
    v.set(lx, ly, 0).applyMatrix4(mesh.matrixWorld).project(camera);
    el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px)`;
    el.style.opacity = op.toFixed(3);
  };
  etqExp.forEach((el, i) => poner(el, exps[i], smooth(0.55, 0.9, a1) * (1 - smooth(0.0, 0.25, a2)), 0, -1.12));
  etqCapa.forEach((el, j) => poner(el, capas[j], smooth(0.55, 0.95, a4) * (1 - smooth(0.0, 0.3, a5)), 1.0, -1.0));
  seguir.style.opacity = (1 - smooth(0.05, 0.25, t)).toFixed(3);
  // con poca altura, el crédito de la foto pisaría el nombre de la capa de abajo
  credito.style.opacity = H > 500 ? "" : (1 - smooth(0.4, 0.7, a4) * (1 - smooth(0.3, 0.6, a5))).toFixed(3);

  // textos de cada fase
  fases.forEach((el) => {
    const k = Number(el.dataset.fase);
    const op = 1 - smooth(0.1, 0.32, Math.abs(t - k));
    el.style.opacity = op.toFixed(3);
    el.style.visibility = op < 0.01 ? "hidden" : "visible";
    el.style.translate = `0 ${((t - k) * -26).toFixed(1)}px`;     // «translate» y no «transform»: el CSS ya usa transform
  });
}

// ---------------------------------------------------------------------------------------------------------------- bucle
let tObj = 0, tAct = 0, mxO = 0, myO = 0, mx = 0, my = 0, ultimo = 0, pendiente = false, visible = true;
function objetivo() {
  const r = historia.getBoundingClientRect();
  const recorrido = Math.max(1, r.height - H);
  return meseta(clamp(-r.top / recorrido) * N_FASES);
}
function pedir() {
  if (!pendiente && visible) { pendiente = true; requestAnimationFrame(cuadro); }
}
function cuadro(ahora) {
  pendiente = false;
  const dt = Math.min(0.1, (ahora - (ultimo || ahora)) / 1000);
  ultimo = ahora;
  tObj = objetivo();
  const k = 1 - Math.exp(-dt * 9);
  tAct += (tObj - tAct) * k;
  mx += (mxO - mx) * (1 - Math.exp(-dt * 4));
  my += (myO - my) * (1 - Math.exp(-dt * 4));
  if (Math.abs(tObj - tAct) < 0.0005) tAct = tObj;
  colocar(tAct, mx, my);
  renderer.render(scene, camera);
  if (Math.abs(tObj - tAct) > 0.0005 || Math.abs(mxO - mx) > 0.001 || Math.abs(myO - my) > 0.001) pedir();
  else ultimo = 0;
}

addEventListener("scroll", pedir, { passive: true });
addEventListener("resize", medir);
if (matchMedia("(pointer: fine)").matches) {
  addEventListener("pointermove", (ev) => {
    mxO = (ev.clientX / innerWidth) * 2 - 1;
    myO = (ev.clientY / innerHeight) * 2 - 1;
    pedir();
  }, { passive: true });
}
const vigia = new IntersectionObserver((es) => {
  visible = es[0].isIntersecting;
  if (visible) { ultimo = 0; pedir(); }
});
vigia.observe(historia);
lienzo.addEventListener("webglcontextrestored", pedir);      // el móvil puede soltar la tarjeta gráfica en segundo plano

// Sin la imagen principal no hay escena: se vuelve a la página sin 3D
function rendirse() {
  visible = false;
  vigia.disconnect();
  raiz.classList.remove("con-3d");
  [...fases, seguir, credito].forEach((el) => el.removeAttribute("style"));
}

// --------------------------------------------------------------------------------------------------------------- arranque
medir();
document.fonts.ready.then(medir);                              // con las letras puestas, el texto ocupa otra cosa
// la misma que ya ha elegido el <img>: se descarga una sola vez y se ve igual de nítida
const primera = cargar(portadaImg.currentSrc || "resultado_1024.jpg", resultado);
const hdr = cargar("hdr_1024.jpg", resultado, "uMap2");
const todas = primera.then((tex) => {
  if (!tex) return rendirse();
  // la placa ya está donde el <img>: se cambia uno por otro
  renderer.render(scene, camera);
  escenario.classList.add("lienzo-listo");
  return Promise.all([hdr, ...exps.map((m, i) => cargar(`exp_${String(i).padStart(2, "0")}.jpg`, m)),
                      ...CAPAS.map(([nombre], j) => cargar(nombre, capas[j]))]);
});

// Solo al probar en local: dibujar una fase concreta sin esperar a la animación (corona3d.ver(t), o «?fase=t» al abrir)
if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
  const ver = (t) => {
    const rec = historia.offsetHeight - innerHeight;
    scrollTo({ top: historia.offsetTop + (t / N_FASES) * rec, behavior: "instant" });
    tAct = tObj = t; colocar(t, 0, 0); renderer.render(scene, camera);
    return t;
  };
  window.corona3d = { ver };
  const fase = new URLSearchParams(location.search).get("fase");
  if (fase !== null) todas.then(() => { ver(Number(fase)); raiz.dataset.fase3d = "lista"; });
}
