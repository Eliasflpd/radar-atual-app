// A CACHOEIRA DO ÉDEN e a CAVERNA atrás da queda: um paredão de pedra com musgo, a água despencando num poço,
// névoa subindo e uma gruta para entrar e explorar (salão no fundo com abertura no teto e um lago interno).
// A queda fica NO RIO principal: ele desce do planalto ao norte, despenca no poço e segue para o jardim.
// Coordenadas locais: P = centro do poço; 'u' entra no paredão (rio acima, direção P.dx/P.dz), 'v' é o lado.
// Texturas de rocha: Poly Haven (CC0) — mossy_rock (paredão) e rock_face_03 (gruta).

const ss = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const RP = 23, RL = 27, ALT = 38, ARCO = 1.3;   // raio do poço, raio do paredão, altura do paredão, meia-abertura do arco (rad)
const CAMINHO = [[RL - 1, 0], [35, 2], [42, 10], [48, 24], [52, 40], [55, 54]];   // a galeria, da boca até o salão (desvia de lado, para não passar debaixo do leito do rio)
const SALAO = [58, 68], RSAL = 15, HSAL = 11;
const loc = (P, x, z) => { const dx = x - P.x, dz = z - P.z; return [dx * P.dx + dz * P.dz, dx * P.dz - dz * P.dx]; };
const mundo = (P, u, v) => [P.x + P.dx * u + P.dz * v, P.z + P.dz * u - P.dx * v];
const larg = (s) => 4.6 + 2.2 * ss(s, 0.15, 0.9);   // a galeria se alarga para dentro

// o poço não é um círculo: a borda tem reentrâncias (e chega mais perto do paredão onde a água cai)
export const rPoco = (a) => RP * (1 + 0.05 * Math.sin(3 * a + 1) + 0.035 * Math.sin(5 * a - 2));
const HW = 13;   // meia-largura da queda (m): o rio inteiro passa pela fenda do paredão
let H0 = null;   // o relevo SEM a escavação da galeria (é nele que fica o planalto, a borda e o rio lá em cima)
const ru = (x, z) => Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027 - 0.4) * 0.6 + Math.sin(x * 0.071 - z * 0.053) * 0.3 + Math.sin(x * 0.19 + z * 0.15) * 0.1;
// a beira do planalto: no meio é o próprio arco do paredão (o anfiteatro da queda); para os lados a escarpa continua,
// recuando aos poucos, com reentrâncias e esporões — não é uma parede reta
const SV = RL * Math.sin(ARCO);
const beira = (v) => { const av = Math.abs(v); if (av < SV) return [Math.sqrt(RL * RL - v * v) + 1.5, 6];
  const k = av - SV; return [RL * Math.cos(ARCO) + 1.5 + 50 * (1 - Math.exp(-k / 160)) + k * k / 900 + (16 * Math.sin(v * 0.031 + 0.6) + 7 * Math.sin(v * 0.083 + 2)) * ss(k, 0, 40), 6 + 26 * ss(k, 0, 90) * (0.7 + 0.3 * Math.sin(v * 0.029))]; };
export function naCova(P, x, z) { const [u, v] = loc(P, x, z); if (u < RL - 2 || Math.hypot(u, v) > RL + 18) return false; const [d, s0] = distCaminho(u, v); return d < larg(s0) + 8; }

export function relevoCachoeira(hNat, P) {
  const hP = hNat(P.x, P.z);
  const sem = (x, z) => { const [u, v] = loc(P, x, z), r = Math.hypot(u, v), a = Math.atan2(v, u); let y = hNat(x, z);
    // o planalto acima do paredão: rio acima, todo o terreno fica no alto (o rio corre lá em cima e despenca aqui)
    const [uE, lE] = beira(v), w = ss(u, uE, uE + lE) * ss(760 - Math.abs(v), 0, 320);
    if (w > 0) { const topo = hP + ALT + 2 * Math.sin(x * 0.05) * Math.cos(z * 0.04) + 6 * ru(x * 0.4, z * 0.4) * ss(u, uE + lE + 30, uE + lE + 120);
      y = y + (Math.max(y, topo) - y) * w;
      if (Math.abs(v) > SV) y += 6 * Math.sin(Math.PI * w) * ru(x * 1.9, z * 1.9) * ss(Math.abs(v), SV, SV + 20); }   // a encosta não é uma rampa lisa: ressaltos e saliências de rocha
    // a laje de pedra em volta do poço e o poço fundo
    const rp = rPoco(a); if (r < RL + 1.5) { const k = ss(RL + 1.5, RL - 2, r); y = y + (hP - y) * Math.max(k, r < rp + 1 ? 1 : 0); }
    if (r < rp) y = hP - 5.5 * (1 - (r / rp) ** 2);
    return y; };
  // a terra não entra na galeria: logo atrás do paredão ela desce abaixo do chão da gruta (por cima, uma tampa de rocha cobre a cova)
  const h = (x, z) => { const y = sem(x, z); return naCova(P, x, z) ? Math.min(y, hP - 1.5) : y; };
  H0 = sem;
  // pontos na escarpa e na beira do planalto, para plantar árvores e mato (a encosta fica coberta de mata, não careca)
  const encosta = (rnd, n) => { const out = []; for (let t = 0; out.length < n && t < n * 30; t++) { const v = (rnd() * 2 - 1) * 700; if (Math.abs(v) < SV + 4) continue; const [uE, lE] = beira(v), u = uE + rnd() * (lE + 10);
      const [x, z] = mundo(P, u, v); if (naCova(P, x, z)) continue; out.push({ x, z, s: 0.75 + rnd() * 0.5 }); } return out; };
  const bordaQueda = (rnd, n) => { const out = []; for (let t = 0; out.length < n && t < n * 30; t++) { const a = (rnd() * 2 - 1) * (ARCO + 0.1), s = Math.abs(a * RL); if (s < HW + 2) continue; const rr = RL + 2.5 + rnd() * 9;
      const [x, z] = mundo(P, rr * Math.cos(a), rr * Math.sin(a)); if (naCova(P, x, z)) continue; out.push({ x, z, s: 0.8 + rnd() * 0.5 }); } return out; };
  return { h, hP, sem, encosta, bordaQueda };
}

// a água dos rios perto da queda: lá em cima ela corre no nível do planalto até a beira; no poço e atrás da cortina quem desenha é a cachoeira
export function aguaRio(P, x, z) { const [u, v] = loc(P, x, z), r = Math.hypot(u, v), a = Math.atan2(v, u);
  if (u >= RL + 4.5 && u < RL + 24 && Math.abs(v) < 45) return { cima: true, y: H0(x, z) - 1.0, prof: Math.min(2.4, 0.45 + (u - RL - 4.5) * 0.12) };
  if (r < rPoco(a) - 0.8 || (u > 0 && u < RL + 4.5 && Math.abs(v) < RL + 6)) return { pula: true };
  return null; }
// o rio não escava o leito na laje, no poço (o poço tem o fundo próprio) nem na borda lá em cima
export function foraMargem(P, x, z) { const [u, v] = loc(P, x, z), r = Math.hypot(u, v), a = Math.atan2(v, u); return r < rPoco(a) + 1.5 || (u > -4 && u < RL + 26 && Math.abs(v) < RL + 8); }
export function semLeito(P, x, z) { const [u, v] = loc(P, x, z), r = Math.hypot(u, v), a = Math.atan2(v, u); return u > 0 && u < RL + 24 && Math.abs(v) < 40 ? 1 : 1 - ss(r, rPoco(a) - 3, rPoco(a) - 0.5); }
// onde o chão é rocha (laje molhada em volta do poço e o pé do paredão)
export function chaoRocha(P, x, z) { const [u, v] = loc(P, x, z), r = Math.hypot(u, v), a = Math.atan2(v, u); return r < rPoco(a) + 3.5 + 1.5 * Math.sin(a * 7) || (u > 0 && r < RL + 2.5); }

// onde não pode nascer árvore nem planta: o poço, a laje e o caminho da caverna (por dentro do paredão)
export function fora(P, x, z) { const [u, v] = loc(P, x, z); if (Math.hypot(u, v) < 44) return false; if (u > RL - 4) { const [d, s0] = distCaminho(u, v); if (d < larg(s0) + 9 || Math.hypot(u - SALAO[0], v - SALAO[1]) < RSAL + 10) return false; } return true; }
const lin = (A, B, t) => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
function distCaminho(u, v) { let best = 1e9, sAcc = 0, sBest = 0, tot = 0; const L = []; for (let i = 0; i < CAMINHO.length - 1; i++) { const l = Math.hypot(CAMINHO[i + 1][0] - CAMINHO[i][0], CAMINHO[i + 1][1] - CAMINHO[i][1]); L.push(l); tot += l; }
  for (let i = 0; i < CAMINHO.length - 1; i++) { const [ax, ay] = CAMINHO[i], [bx, by] = CAMINHO[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy; let t = ((u - ax) * dx + (v - ay) * dy) / L2; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(u - ax - dx * t, v - ay - dy * t); if (d < best) { best = d; sBest = (sAcc + L[i] * t) / tot; } sAcc += L[i]; }
  return [best, sBest]; }

export async function criarCachoeira(THREE, cena, { P, hP, carregar, lixo, unif, SOL, toque, refl, texMat, base, altura, ER }) {
  const W = (u, v) => mundo(P, u, v);   // local -> mundo
  const tex = async (n, rep) => { const t = await carregar(n); if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (rep) t.repeat.set(rep, rep); lixo.push(t); } return t; };
  const pbr = async (nome) => { const [m, n, r] = await Promise.all([tex(nome + '-Diffuse.jpg'), tex(nome + '-nor_gl.jpg'), tex(nome + '-Rough.jpg')]); if (n) n.colorSpace = THREE.NoColorSpace; if (r) r.colorSpace = THREE.NoColorSpace; return { m, n, r }; };
  const [RM, RC] = await Promise.all([pbr('rocha-musgo'), pbr('rocha-caverna')]);
  const fbm = (x, y) => Math.sin(x * 1.7 + Math.sin(y * 0.9)) * 0.5 + Math.sin(x * 3.1 - y * 1.3) * 0.3 + Math.sin(x * 6.7 + y * 2.9) * 0.2;

  // 1. O PAREDÃO: arco de rocha do fundo do poço até o planalto. No meio, a FENDA que o rio gastou (o paredão baixa até o
  // nível da água e recua, para a cortina cair na frente com espaço atrás); nas pontas ele desce até a encosta, sem quina solta.
  // Por cima, a borda dobra para trás e assenta no chão do planalto (cobre também a cova da galeria). Quase todo coberto de mata.
  const yLip = H0(...W(RL + 6, 0)) - 1.0;   // o nível do rio lá em cima, chegando na beira
  const fenda = (a) => 1 - ss(Math.abs(a * RL), HW - 1, HW + 5);
  const atrasDe = (a) => H0(...W((RL + 9) * Math.cos(a), (RL + 9) * Math.sin(a)));
  const topoCol = (a) => { const yT = Math.min(hP + ALT + 2.5, atrasDe(a) + 1.2); return yT + (yLip - 0.45 - yT) * fenda(a); };
  const raioP = (a, y) => { const n = fenda(a), yT = topoCol(a); return RL + 0.6 + (1.4 * (0.5 + 0.5 * fbm(a * 9, y * 0.25)) + 0.8 * fbm(a * 23, y * 0.7) + 0.9 * fbm(a * 4.1, y * 0.09)) * (1 - 0.6 * n) + 1.8 * n - 1.2 * Math.exp(-((y - (yT - 4)) ** 2) / 8) * (1 - n); };
  // onde a mata cobre a pedra (manchas de rocha nua aparecem entre ela; em volta da queda a pedra fica molhada e limpa)
  const cobre = (a, y) => { const n = 0.5 + 0.5 * (0.6 * Math.sin(a * 11 + Math.sin(y * 0.21) * 2) + 0.4 * Math.sin(a * 27 - y * 0.37 + 1.3)); return ss(n, 0.22, 0.42) * (1 - ss(fenda(a), 0.05, 0.4)) * ss(y, hP - 0.5, hP + 1.5); };
  const NA = 150, NY = 64, NC = 12, y0 = hP - 7;
  { const P3 = [], UV = [], C = [], I = [], NYT = NY + NC;
    for (let j = 0; j <= NYT; j++) for (let i = 0; i <= NA; i++) { const a = -ARCO + (2 * ARCO) * i / NA, yT = topoCol(a), n = fenda(a); let y, rr, cor;
      if (j <= NY) { y = y0 + (yT - y0) * j / NY; rr = raioP(a, y); const k = cobre(a, y); cor = [1 - 0.25 * k, 1 - 0.1 * k, 1 - 0.3 * k]; if (n > 0.3 && y > hP - 1) { const mo = 0.72; cor = [cor[0] * mo, cor[1] * mo, cor[2] * mo]; } }   // verde onde há mata; escuro e molhado na fenda
      else { const f = (j - NY) / NC, rT = raioP(a, yT); rr = rT + 0.4 + f * 19; const [x0, z0] = W(rr * Math.cos(a), rr * Math.sin(a)), alvo = Math.min(H0(x0, z0) + 0.45, yT + 0.8) * (1 - n) + (yLip - 0.75) * n;   /* onde o chão de trás é mais alto, a borda entra nele (não sobe a encosta esticada) */ y = yT + (alvo - yT) * ss(f, 0, 0.45); cor = n > 0.3 ? [0.62, 0.66, 0.6] : [0.62, 0.8, 0.52]; }
      const [x, z] = W(rr * Math.cos(a), rr * Math.sin(a)); P3.push(x, y, z); UV.push(a * RL / 7, j <= NY ? y / 7 : (yT + rr - RL) / 7); C.push(...cor); }
    for (let j = 0; j < NYT; j++) for (let i = 0; i < NA; i++) { const a = -ARCO + (2 * ARCO) * (i + 0.5) / NA, y = j < NY ? y0 + (topoCol(a) - y0) * (j + 0.5) / NY : 1e9;
      if (Math.abs(a * RL) < 4.4 && y < hP + 7.6 && y > hP - 1) continue;   // a boca da caverna
      const k = j * (NA + 1) + i; I.push(k, k + 1, k + NA + 1, k + 1, k + NA + 2, k + NA + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: RM.m, normalMap: RM.n, roughnessMap: RM.r, vertexColors: true, color: 0xd8dccb, side: THREE.DoubleSide, roughness: 0.95 })); m.receiveShadow = true; cena.add(m); lixo.push(g, m.material); }
  // A MATA NO PAREDÃO: samambaias, folhagens e arbustos agarrados na pedra (cada um inclinado para fora, como cresce de verdade),
  // ramos pendurados da borda e árvores pequenas nos ressaltos. Fica pronta por trás (os modelos chegam depois).
  const mataParede = { folhas: [], arbustos: [], samambaias: [], arvores: [], topo: [] };
  { const rr = (() => { let s = 91; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const pega = (a, y, recuo = 0.25) => { const r0 = raioP(a, y) - recuo, [x, z] = W(r0 * Math.cos(a), r0 * Math.sin(a)); const [xo, zo] = [-(P.dx * Math.cos(a) + P.dz * Math.sin(a)), -(P.dz * Math.cos(a) - P.dx * Math.sin(a))];   // para fora da pedra (rumo ao centro do poço)
      const dy = raioP(a, y + 0.8) - raioP(a, y - 0.8); return { x, y, z, out: [xo, zo], incl: Math.atan(dy / 1.6) }; };
    const N = toque ? 1000 : 2200;
    for (let t = 0; t < N * 3 && mataParede.folhas.length + mataParede.arbustos.length + mataParede.samambaias.length < N; t++) { const a = (rr() * 2 - 1) * ARCO * 0.99, yT = topoCol(a), y = hP + 0.3 + rr() * (yT - hP - 0.3); if (yT - hP < 2.5) continue; const k = cobre(a, y); if (rr() > k) continue;
      const p = pega(a, y), sai = 0.55 + rr() * 0.35, up = [p.out[0] * sai, 1 - sai * 0.55, p.out[1] * sai], o = { x: p.x, y: p.y, z: p.z, up, s: 0.7 + rr() * 0.8, enterra: 0.2 }, q = rr();
      (q < 0.58 ? mataParede.samambaias : q < 0.95 ? mataParede.folhas : mataParede.arbustos).push(o); }
    // ramos e folhagem pendendo da borda de cima (de cabeça para baixo, a ponta para fora)
    for (let i = 0; i < (toque ? 120 : 240); i++) { const a = (rr() * 2 - 1) * ARCO * 0.97; if (fenda(a) > 0.15) continue; const yT = topoCol(a); if (yT - hP < 4) continue; const y = yT - 0.6 - rr() * 3, p = pega(a, y, -0.2);
      mataParede.samambaias.push({ x: p.x, y: p.y, z: p.z, up: [p.out[0] * 0.9, -0.35, p.out[1] * 0.9], s: 0.8 + rr() * 0.5, enterra: 0.1 }); }
    // árvores pequenas nos ressaltos e a mata fechada na borda de cima (de longe é ela que se vê)
    for (let i = 0; i < 40; i++) { const a = (rr() * 2 - 1) * ARCO * 0.95; if (fenda(a) > 0.1) continue; const yT = topoCol(a); if (yT - hP < 8) continue; const y = hP + 4 + rr() * (yT - hP - 8); if (cobre(a, y) < 0.6) continue; const p = pega(a, y, 0.6); mataParede.arvores.push({ x: p.x, y: p.y, z: p.z, up: [p.out[0] * 0.45, 1, p.out[1] * 0.45], s: 0.6 + rr() * 0.5, enterra: 0.15 }); }
    for (let i = 0; i < (toque ? 260 : 520); i++) { const a = (rr() * 2 - 1) * (ARCO + 0.05); if (fenda(a) > 0.2) continue; const yT = topoCol(a), rT = raioP(a, yT) + 0.6 + rr() * 9, [x, z] = W(rT * Math.cos(a), rT * Math.sin(a)); const y = H0(x, z) + 0.4; if (Math.abs(y - yT) > 6 && rT < raioP(a, yT) + 3) continue; mataParede.topo.push({ x, y, z, up: [0, 1, 0], s: 0.8 + rr() * 0.7, enterra: 0.1 }); }
  }

  // 2. A CAVERNA: galeria que entra no paredão e um salão alto no fundo, por dentro (rocha molhada; escurece para dentro)
  const chao = hP + 0.25;
  { const P3 = [], UV = [], C = [], I = []; const NR = 26; const pts = []; for (let s = 0; s <= 1.0001; s += 1 / 70) { const tot = CAMINHO.length - 1, f = s * tot, i = Math.min(tot - 1, Math.floor(f)); pts.push([...lin(CAMINHO[i], CAMINHO[i + 1], f - i), s]); }
    pts.forEach(([u, v, s], k) => { const nx = k < pts.length - 1 ? pts[k + 1][0] - u : u - pts[k - 1][0], ny = k < pts.length - 1 ? pts[k + 1][1] - v : v - pts[k - 1][1], ln = Math.hypot(nx, ny), lx = -ny / ln, ly = nx / ln; const wv = larg(s), hv = 4.3 + 3 * ss(s, 0.1, 0.9), escuro = 1 - 0.72 * ss(s, 0.05, 0.75);
      for (let j = 0; j <= NR; j++) { const th = (j / NR) * Math.PI * 2, ru = 1 + 0.18 * fbm(s * 40 + j, j * 0.7); let lat = Math.cos(th) * wv * ru, up = Math.sin(th) * hv * ru + hv * 0.55; if (up < 0) up = 0.0 + 0.15 * fbm(j, s * 30);
        const [x, z] = W(u + lx * lat, v + ly * lat); P3.push(x, chao + up - 0.2, z); UV.push(j / NR * 4, s * 20); C.push(escuro, escuro * 0.98, escuro * 0.95); } });
    for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < NR; j++) { const a = k * (NR + 1) + j, b = a + NR + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
    // o salão: um domo achatado, com a abertura no teto
    const base = P3.length / 3, NS = 34, NT = 16; for (let i = 0; i <= NT; i++) for (let j = 0; j <= NS; j++) { const ph = (i / NT) * Math.PI * 0.5 + Math.PI * 0.5 * 0, th = (j / NS) * Math.PI * 2, ru = 1 + 0.14 * fbm(j * 0.9, i * 1.3);
      const rh = Math.cos(ph) * RSAL * ru, up = Math.sin(ph) * HSAL * ru; const [x, z] = W(SALAO[0] + Math.cos(th) * rh, SALAO[1] + Math.sin(th) * rh); const luz = 0.35 + 0.5 * ss(up, HSAL * 0.4, HSAL); P3.push(x, chao + up - 0.2, z); UV.push(j / NS * 8, i / NT * 3); C.push(luz, luz, luz * 0.97); }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NS; j++) { if (i >= NT - 3) continue; const a = base + i * (NS + 1) + j, b = a + NS + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }   // as 3 últimas fileiras ficam abertas: é a abertura no teto
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: RC.m, normalMap: RC.n, roughnessMap: RC.r, vertexColors: true, color: 0xb9b4aa, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.05 })); cena.add(m); lixo.push(g, m.material);
    // chão de pedra molhada da galeria
    const gc = new THREE.BufferGeometry(), F = [], FU = [], FI = []; pts.forEach(([u, v, s], k) => { const nx = k < pts.length - 1 ? pts[k + 1][0] - u : u - pts[k - 1][0], ny = k < pts.length - 1 ? pts[k + 1][1] - v : v - pts[k - 1][1], ln = Math.hypot(nx, ny), lx = -ny / ln, ly = nx / ln, wv = larg(s);
      for (const sd of [-1, 1]) { const [x, z] = W(u + lx * wv * sd, v + ly * wv * sd); F.push(x, chao - 0.05, z); FU.push(sd * 2, s * 25); } if (k) { const a = (k - 1) * 2; FI.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
    gc.setAttribute('position', new THREE.Float32BufferAttribute(F, 3)); gc.setAttribute('uv', new THREE.Float32BufferAttribute(FU, 2)); gc.setIndex(FI); gc.computeVertexNormals();
    const mc = new THREE.Mesh(gc, new THREE.MeshStandardMaterial({ map: RC.m, normalMap: RC.n, color: 0x6e6a62, roughness: 0.25, metalness: 0.1, side: THREE.DoubleSide })); cena.add(mc); lixo.push(gc, mc.material);
    // o chão do salão e o lago interno
    { const [x, z] = W(SALAO[0], SALAO[1]); const gf = new THREE.CircleGeometry(RSAL * 1.05, 40); gf.rotateX(-Math.PI / 2); const mf = new THREE.Mesh(gf, mc.material); mf.position.set(x, chao - 0.06, z); cena.add(mf); lixo.push(gf);
      const gl = new THREE.CircleGeometry(5.5, 32); gl.rotateX(-Math.PI / 2); const ml = new THREE.Mesh(gl, new THREE.MeshStandardMaterial({ color: 0x0d3a3c, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.92 })); ml.position.set(x + 3, chao + 0.02, z); cena.add(ml); lixo.push(gl, ml.material);
      // a luz do céu entrando pela abertura: facho e um ponto de luz
      const fg = new THREE.CylinderGeometry(3.2, 5.5, HSAL + 2, 24, 1, true); const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: unif,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'uniform float t; varying vec2 vUv; void main(){ float a = (.08 + .05 * sin(vUv.x * 40. + t * .7)) * smoothstep(0., .5, vUv.y); gl_FragColor = vec4(vec3(1., .95, .8) * a, a); }' });
      const facho = new THREE.Mesh(fg, fm); facho.position.set(x + 3, chao + (HSAL + 2) / 2, z); cena.add(facho); lixo.push(fg, fm);
      const lp = new THREE.PointLight(0xfff1d6, 60, 40, 1.6); lp.position.set(x + 3, chao + HSAL - 1, z); cena.add(lp);
      const lb = new THREE.PointLight(0x9fd7c8, 18, 30, 1.8); const [bx, bz] = W(RL + 3, 0); lb.position.set(bx, chao + 3, bz); cena.add(lb);   // a luz esverdeada que atravessa a cortina de água
    }
    // estalactites
    { const ge = new THREE.ConeGeometry(0.25, 1, 6); ge.rotateX(Math.PI); ge.translate(0, -0.5, 0); const me = new THREE.MeshStandardMaterial({ color: 0x8c857a, roughness: 0.4 }); lixo.push(ge, me); const n = toque ? 60 : 120, im = new THREE.InstancedMesh(ge, me, n), M = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { const s = Math.random(); let u, v, y; if (i < n * 0.6) { const tot = CAMINHO.length - 1, f = (0.25 + s * 0.75) * tot, k = Math.min(tot - 1, Math.floor(f)); [u, v] = lin(CAMINHO[k], CAMINHO[k + 1], f - k); v += (Math.random() - 0.5) * 4; y = chao + 4 + 3 * ss(s, 0.1, 0.9); } else { const a = Math.random() * 6.28, r = Math.random() * RSAL * 0.75; u = SALAO[0] + Math.cos(a) * r; v = SALAO[1] + Math.sin(a) * r; y = chao + HSAL * (0.95 - 0.5 * (r / RSAL) ** 2); }
        if (Math.hypot(u - SALAO[0] - 3, v - SALAO[1]) < 6) continue; const [x, z] = W(u, v), L = 0.6 + Math.random() * 2.2; M.makeScale(1 + Math.random(), L, 1 + Math.random()); M.setPosition(x, y, z); im.setMatrixAt(i, M); }
      im.frustumCulled = false; cena.add(im); lixo.push(im); }
  }

  // 3. A ÁGUA QUE CAI: o rio chega lá em cima, escorre liso sobre a borda da fenda (verde e transparente), dobra e despenca
  // em cortina — fios brancos que se abrem enquanto aceleram, com vãos por onde se vê a pedra escura atrás — até o poço.
  const RI = RL - 4.6, baseQ = hP - 0.95, HQ = yLip - 0.27 - baseQ;   // RI: onde a água bate no poço (lançada uns 4 m para fora do paredão)
  const NOISE = `float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.07 + 7.3; a *= .5; } return s; }`;
  const beiraQ = (sx) => 0.9 * Math.sin(sx * 0.63 + 1.1) + 0.55 * Math.sin(sx * 1.7 + 0.3) + 0.3 * Math.sin(sx * 3.3);   // dentes da beira (m)
  // PEDRAS NA BEIRA: a água bate nelas e se abre (espuma em volta, um vão logo abaixo que se fecha enquanto cai)
  const PQ = [[-7.5, 2.2], [2.5, 1.6], [8.8, 2.6]];
  const cortina = (afasta, veu) => { const NS = 80, NV = 96, P3 = [], UV = [], CA = [], I = [];
    for (let k = 0; k <= NV; k++) { const f = k / NV; let rr, y, cai;
      if (f < 0.12) { const g = f / 0.12; rr = RL + 6.5 - g * 7.3 - afasta * g; y = yLip + 0.03 + afasta * 0.1 - 0.3 * g * g; cai = 0; }
      else { const g = (f - 0.12) / 0.88; y = yLip - 0.27 - HQ * g; cai = HQ * g + 0.01; rr = RL - 0.8 - (RL - 0.8 - RI) * Math.sqrt(g) - afasta; }
      for (let i = 0; i <= NS; i++) { const sx = (i / NS * 2 - 1) * (HW - afasta * 0.6) * (1 + 0.1 * Math.max(0, f - 0.12)), dente = beiraQ(sx), k2 = f < 0.12 ? ss(f, 0.06, 0.12) : 1, rq = rr + dente * k2 * (1 - 0.4 * Math.min(1, cai / 20)), a = sx / rq; const [x, z] = W(rq * Math.cos(a), rq * Math.sin(a)); P3.push(x, y - (f < 0.12 ? 0 : 0.25 * Math.max(0, dente)), z); UV.push(i / NS, f); CA.push(cai); } }
    for (let k = 0; k < NV; k++) for (let i = 0; i < NS; i++) { const q = k * (NS + 1) + i; I.push(q, q + 1, q + NS + 1, q + 1, q + NS + 2, q + NS + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('cai', new THREE.Float32BufferAttribute(CA, 1)); g.setIndex(I); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...unif, sol: { value: SOL }, HQ: { value: HQ }, HWm: { value: HW }, veu: { value: veu }, PQ: { value: PQ.map(([s, w]) => new THREE.Vector2(s, w)) } },
      vertexShader: 'attribute float cai; varying vec2 vUv; varying float vCai; varying vec3 vW, vN; void main(){ vUv = uv; vCai = cai; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float t, dens, HQ, HWm, veu; uniform vec3 nevoa, sol; uniform vec2 PQ[3]; varying vec2 vUv; varying float vCai; varying vec3 vW, vN;
        ${NOISE}
        void main(){ float x = (vUv.x - .5) * 2. * HWm, cai = vCai, cair = smoothstep(0., 2.5, cai);
          // "tempo de queda" desde a borda: a textura desce na velocidade da água (acelera: os fios se esticam e se abrem)
          float tf = (sqrt(19.6 * cai + 4.) - 2.) / 9.8;
          float n1 = fbm(vec2(x * .9, tf * 2.4 - t * 2.2)), n2 = fbm(vec2(x * 2.6 + 3.1, tf * 6.5 - t * 5.9) * vec2(1., .5)), n3 = n(vec2(x * 7., tf * 15. - t * 13.5) * vec2(1., .3));
          float fios = n1 * .45 + n2 * .4 + n3 * .15; float quebra = smoothstep(0., 22., cai) + veu * .25;
          float corpo = smoothstep(.22 + .2 * quebra, .55 + .12 * quebra, fios);
          float lisas = smoothstep(.55, .8, fbm(vec2(x * .7, vUv.y * 46. - t * 3.2)));   // as linhas de corrente na água lisa da borda
          float bx = min(vUv.x, 1. - vUv.x), borda = smoothstep(0., .04 + .07 * fbm(vec2(vUv.y * 9. - t * 1.5, x * .3)), bx);
          float rasgo = 1., espP = 0.; for (int i = 0; i < 3; i++) { float dx = abs(x - PQ[i].x), w = PQ[i].y * (1. - .55 * smoothstep(0., 14., cai)); rasgo *= mix(1., smoothstep(w * .55, w * 1.05, dx + .5 * (fbm(vec2(x * 2., cai * .4 - t * 3.)) - .5)), 1. - smoothstep(4., 16., cai)); espP += (1. - smoothstep(w * .9, w * 1.6, dx)) * (1. - smoothstep(0., 5., cai)) * smoothstep(.3, .6, fbm(vec2(x * 3., vUv.y * 30. - t * 4.))); }
          vec3 branco = vec3(.93, .96, .97), verde = vec3(.23, .40, .36);
          vec3 c = mix(verde + lisas * .18, branco, clamp(cair * .8 + corpo * .35 * cair, 0., 1.));
          c *= .74 + .34 * max(dot(normalize(vN), sol), 0.); c *= .8 + .2 * corpo;
          float fundo = smoothstep(HQ - 7., HQ, cai); c = mix(c, branco * 1.04, fundo * .8);
          float a = mix(.74 + .18 * lisas, corpo * .8 + .2, cair); a = mix(a, max(a, .9 * corpo + .25), fundo * .6);
          c = mix(c, branco, clamp(espP, 0., 1.)); a = max(a * rasgo, espP * .9 * rasgo + espP * .3);
          a *= borda * (1. - veu * .45) * smoothstep(0., .015, vUv.y);
          float f = 1. - exp(-dens * dens * dot(vW - cameraPosition, vW - cameraPosition)); gl_FragColor = vec4(mix(c, nevoa, f), a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
        }` }));
    m.renderOrder = 3 + veu; cena.add(m); lixo.push(g, m.material); return m; };
  const aguasQ = [cortina(0, 0), cortina(0.75, 1)];   // a cortina e um véu mais solto na frente (dá profundidade)

  // o POÇO: forma irregular, fundo de pedra que some na profundidade, transparente e raso na beira, reflexo de verdade do céu e da mata,
  // ondas que saem de onde a água bate, espuma em anéis que se espalham e escorrem para a saída do rio
  { const g = new THREE.CircleGeometry(RP * 1.12, 160); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...unif, sol: { value: SOL }, P0: { value: new THREE.Vector2(P.x, P.z) }, D: { value: new THREE.Vector2(P.dx, P.dz) }, RI: { value: RI }, HWm: { value: HW }, RPu: { value: RP }, refl: { value: refl || null }, texMat: { value: texMat || new THREE.Matrix4() }, temRefl: { value: refl ? 1 : 0 } },
      vertexShader: 'uniform mat4 texMat; varying vec3 vW; varying vec4 vRef; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vRef = texMat * w; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float t, dens, RI, HWm, RPu, temRefl; uniform vec3 nevoa, sol; uniform vec2 P0, D; uniform sampler2D refl; varying vec3 vW; varying vec4 vRef;
        ${NOISE}
        float ondas(vec2 p, vec2 dirW, float ag){ return fbm(p * .45 - dirW * t * 1.7 * ag - D * t * .22) * .6 + fbm(p * 1.7 + vec2(t * .35, -t * .28)) * .4; }
        void main(){ vec2 d = vW.xz - P0; float u = dot(d, D), v = d.x * D.y - d.y * D.x, r = length(d), a = atan(v, u);
          float rp = RPu * (1. + .05 * sin(3. * a + 1.) + .035 * sin(5. * a - 2.)), b = r / rp; if (b > 1.03) discard;
          vec2 rel = vec2(u, v) - vec2(RI, clamp(v, -HWm, HWm)); float dI = length(rel * vec2(1.25, 1.)); vec2 dl = rel / max(length(rel), .001), dirW = D * dl.x + vec2(D.y, -D.x) * dl.y;
          float ag = exp(-dI * .11); vec2 p = vW.xz; float e = .3, h0 = ondas(p, dirW, ag), hx = ondas(p + vec2(e, 0.), dirW, ag), hz = ondas(p + vec2(0., e), dirW, ag);
          float forca = .5 + 2.6 * ag; vec3 nn = normalize(vec3(-(hx - h0) / e * forca, 1., -(hz - h0) / e * forca));
          vec3 olho = normalize(cameraPosition - vW); float cosv = max(dot(olho, nn), 0.), F = .02 + .98 * pow(1. - cosv, 5.);
          float prof = 5.5 * (1. - b * b) + .06; vec2 fp = p * .5 + nn.xz * (.5 + prof * .3);
          vec3 fundoP = mix(vec3(.36, .33, .26), vec3(.17, .2, .15), smoothstep(.35, .7, fbm(fp * .9))) * (.75 + .5 * n(fp * 3.));
          float cau = pow(1. - abs(sin(fbm(fp * 1.6 + vec2(t * .3, -t * .4)) * 11.)), 7.); fundoP += vec3(1., .95, .75) * cau * .6 * exp(-prof * .8) * max(dot(nn, sol), 0.);
          vec3 absorve = exp(-prof / max(cosv, .3) * vec3(.55, .2, .28)); vec3 c = fundoP * absorve + vec3(.008, .055, .045) * (1. - absorve);
          vec3 ref = vec3(.5, .62, .6) * (.6 + .4 * nn.y); if (temRefl > .5) { vec4 rr = vRef; rr.xy += nn.xz * rr.w * .07; ref = texture2DProj(refl, rr).rgb * vec3(.42, .52, .47); }
          c = mix(c, ref, clamp(F * .9 + .05, 0., .8)); c += vec3(1., .9, .7) * pow(max(dot(reflect(-sol, nn), olho), 0.), 160.) * 4.;
          float esp = (1. - smoothstep(0., 8., dI)) * (.75 + .5 * fbm(p * 2.1 - t * vec2(.9, 1.2))) + (1. - smoothstep(0., 2.5, dI)) * .6;
          esp += smoothstep(.56, .82, fbm(vec2(dI * 1.15 - t * 2.1, a * 7.))) * smoothstep(17., 2., dI) * .75;
          esp += smoothstep(.62, .8, fbm(p * .33 + D * t * .28)) * smoothstep(28., 8., dI) * .32;
          float lap = smoothstep(.95, 1., b) * smoothstep(.45, .75, fbm(vec2(a * 30., t * .7)));
          c = mix(c, vec3(.94, .97, .97) * (.8 + .25 * max(dot(nn, sol), 0.)), clamp(esp + lap * .6, 0., 1.) * .9);
          float al = mix(.95, .42, smoothstep(.8, 1., b)); al = max(al, clamp(esp, 0., 1.) * .9) * smoothstep(1.03, .99, b);
          float f = 1. - exp(-dens * dens * dot(vW - cameraPosition, vW - cameraPosition)); gl_FragColor = vec4(mix(c, nevoa, f), al);
#include <tonemapping_fragment>
#include <colorspace_fragment>
        }` }));
    m.position.set(P.x, baseQ, P.z); m.renderOrder = 2; cena.add(m); lixo.push(g, m.material); aguasQ.push(m); }

  // NÉVOA, NUVEM DE GOTAS E RESPINGOS onde a água bate: a névoa sobe e o vento a leva; os respingos saltam e caem
  const nuvem = (N, { tam, sobe, vida, alfa, larg, salto = 0 }) => { const pos = new Float32Array(N * 3), sem = new Float32Array(N);
    for (let i = 0; i < N; i++) { const sx = (Math.random() * 2 - 1) * (HW + larg), uu = RI - 1 + (Math.random() * 2 - 1) * (larg * 0.6 + 1.5), a = sx / uu; const [x, z] = W(uu * Math.cos(a), uu * Math.sin(a)); pos.set([x, baseQ + 0.2, z], i * 3); sem[i] = Math.random() * 100; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('sem', new THREE.BufferAttribute(sem, 1));
    const fora = new THREE.Vector2(-P.dx, -P.dz);   // para longe do paredão
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...unif, px: { value: (toque ? 1.5 : 2) * tam }, fora: { value: fora }, sol: { value: SOL } },
      vertexShader: `uniform float t, px; uniform vec2 fora; attribute float sem; varying float vA;
        void main(){ float c = fract(t / ${vida.toFixed(2)} + sem * .0137); vec3 p = position;
          ${salto ? `float vx = 2. + 5. * fract(sem * 3.7), vy = 3. + 6. * fract(sem * 7.1), tt = c * 1.4; vec2 lado = vec2(fora.y, -fora.x) * (fract(sem * 5.3) - .5) * 2.; p.xz += (fora * vx + lado * 2.) * tt; p.y += vy * tt - 4.9 * tt * tt; if (p.y < position.y - .2) p.y = -1e4;`
            : `p += vec3(fora.x * c * ${(sobe * 0.45).toFixed(2)} + sin(sem + t * .3) * 2. * c, c * ${sobe.toFixed(2)}, fora.y * c * ${(sobe * 0.45).toFixed(2)} + cos(sem * 1.7 + t * .25) * 2. * c);`}
          vA = (1. - c) * smoothstep(0., .08, c); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = px * (1. + c * ${salto ? '0.' : '2.5'}) / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5); float a = smoothstep(.5, .0, d) * vA * ${alfa.toFixed(3)}; gl_FragColor = vec4(vec3(.93, .96, .97), a); }` });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; cena.add(pts); lixo.push(g, m); return pts; };
  nuvem(toque ? 320 : 700, { tam: 150, sobe: 24, vida: 14, alfa: 0.12, larg: 3 });     // a névoa que sobe pela frente da queda
  nuvem(toque ? 40 : 90, { tam: 900, sobe: 9, vida: 22, alfa: 0.05, larg: 8 });      // a nuvem grande e mansa em volta do poço
  nuvem(toque ? 260 : 600, { tam: 9, sobe: 0, vida: 1.6, alfa: 0.7, larg: 1, salto: 1 });   // os respingos que saltam e caem

  // PEDRAS DE VERDADE (fotogrametria Poly Haven, CC0): na beira do poço, meio afundadas onde a água bate, no pé do paredão,
  // emoldurando a fenda lá em cima e ao longo da saída do rio. As que ficam na água ou junto dela são molhadas (escuras e brilhantes).
  (async () => { try { const { GLTFLoader } = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/loaders/GLTFLoader.js'); const L = new GLTFLoader();
    const carregaV = (n) => L.loadAsync(base + n).then((gl) => { const vs = []; gl.scene.updateMatrixWorld(true); for (const ch of gl.scene.children) { const b = new THREE.Box3().setFromObject(ch); if (b.isEmpty()) continue; vs.push({ obj: ch, c: b.getCenter(new THREE.Vector3()), s: b.getSize(new THREE.Vector3()), minY: b.min.y }); } return vs; }).catch(() => []);
    const todas = (await Promise.all(['ph-boulder_01.glb', 'ph-rock_moss_set_01.glb', 'ph-rock_moss_set_02.glb'].map(carregaV))).flat(); if (!todas.length) return;
    const molhados = new Map(), molhado = (m) => { if (!molhados.has(m)) { const w = m.clone(); w.roughness = Math.min(1, (m.roughness ?? 1) * 0.42); w.color = m.color.clone().multiplyScalar(0.68); molhados.set(m, w); lixo.push(w); } return molhados.get(m); };
    let s = 17; const rr = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pedra = (u, v, tam, y, { enterra = 0.3, agua = false } = {}) => { const k = todas[Math.floor(rr() * todas.length)], [x, z] = W(u, v), esc = tam / Math.max(k.s.x, k.s.z, k.s.y * 1.3, 0.05);
      const dentro = k.obj.clone(true); dentro.position.x -= k.c.x; dentro.position.y -= k.minY; dentro.position.z -= k.c.z; const g = new THREE.Group(); g.add(dentro);
      g.scale.setScalar(esc); g.rotation.y = rr() * 6.283; g.position.set(x, (y ?? altura(x, z)) - enterra * k.s.y * esc, z);
      g.traverse((o) => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; if (agua) o.material = Array.isArray(o.material) ? o.material.map(molhado) : molhado(o.material); }); cena.add(g); };
    for (let i = 0; i < 70; i++) { const a = (rr() * 2 - 1) * 2.75, rp = rPoco(a), r0 = rp - 0.6 + rr() * 2.2; if (Math.abs(a) < 0.62 && rr() < 0.6) continue; pedra(r0 * Math.cos(a), r0 * Math.sin(a), 0.6 + rr() ** 2 * 2.2, hP, { agua: r0 < rp + 0.9, enterra: 0.35 }); }   // a beira do poço
    for (const [sx, w] of PQ) { const r0 = RL - 0.6 + beiraQ(sx) * 0.5, a = sx / r0; pedra(r0 * Math.cos(a), r0 * Math.sin(a), w * 1.5, yLip - 0.2, { agua: true, enterra: 0.45 }); }   // as pedras da beira, onde a água se abre
    for (let i = 0; i < 7; i++) pedra(RI - 2.5 - rr() * 6, (rr() * 2 - 1) * (HW - 1), 2 + rr() * 2, baseQ - 0.4, { agua: true, enterra: 0.45 });   // onde a água bate
    for (let i = 0; i < 26; i++) { const sx = (HW + 1.5 + rr() * 14) * (rr() < 0.5 ? -1 : 1), r0 = RL - 1.2 + rr() * 1.2, a = sx / r0; pedra(r0 * Math.cos(a), r0 * Math.sin(a), 1.4 + rr() ** 1.5 * 3.2, hP, { agua: Math.abs(sx) < HW + 5, enterra: 0.25 }); }   // o pé do paredão
    for (let i = 0; i < 16; i++) { const sx = (HW + 0.3 + rr() * 8) * (rr() < 0.5 ? -1 : 1), r0 = RL + 2.5 + rr() * 6, a = sx / r0, [x, z] = W(r0 * Math.cos(a), r0 * Math.sin(a)); pedra(r0 * Math.cos(a), r0 * Math.sin(a), 2 + rr() * 3, Math.max(H0(x, z), topoCol(a)) + 0.3, { agua: Math.abs(sx) < HW + 2, enterra: 0.35 }); }   // a moldura da fenda lá em cima
    for (let i = 0; i < 30; i++) { const u = -RP - 1 - rr() * 70, sd = rr() < 0.5 ? -1 : 1, v = sd * (14 + rr() * 8); pedra(u, v, 0.7 + rr() ** 2 * 2.2, undefined, { agua: Math.abs(v) < 17.5, enterra: 0.3 }); }   // a saída do rio
  } catch (e) { console.warn('pedras da cachoeira', e); } })();

  // a mata no paredão entra quando os modelos chegam (sem segurar a abertura do jardim)
  if (ER) (async () => { try { await Promise.all([
      ER.fixas('samambaia.glb', mataParede.samambaias, 1.2, { vento: 0.05 }), ER.fixas('folhagem2.glb', mataParede.folhas, 1.4, { vento: 0.05 }),
      ER.fixas('arbusto1.glb', mataParede.arbustos, 2.3, { vento: 0.03 }), ER.fixas('folhagem2.glb', mataParede.topo.filter((_, i) => i % 2 === 0), 1.6, { vento: 0.04 }),
      ER.fixas('samambaia.glb', mataParede.topo.filter((_, i) => i % 2 === 1), 1.5, { vento: 0.05 }), ER.fixas('arbusto1.glb', mataParede.arvores, 3.2, { vento: 0.02 }),
    ]); } catch (e) { console.warn('mata do paredão', e); } })();

  // ANDAR NA CAVERNA: dentro dela o chão é o da gruta (e não o planalto lá em cima); entra-se pela boca, atrás da queda
  const local = (x, z) => loc(P, x, z);
  const naGaleria = (x, z, folga = 0) => { const [u, v] = local(x, z); if (Math.hypot(u - SALAO[0], v - SALAO[1]) < RSAL - 1.2 + folga) return true; const [d, s] = distCaminho(u, v); return u > RL - 1.5 && d < larg(s) - 0.9 + folga; };
  let dentro = false;
  return {
    P, hP, chao, aguas: aguasQ, centro: W(RI - 9, 0), boca: W(RL + 2, 0), salao: W(SALAO[0], SALAO[1]), frente: W(-46, 20),
    get dentro() { return dentro; },
    entrar() { dentro = true; },
    // corrige a posição de quem anda: entra/sai pela boca, não atravessa a rocha
    andar(eu, antes) { const [u1, v1] = local(eu.x, eu.z), r1 = Math.hypot(u1, v1), a1 = Math.atan2(v1, u1);
      if (!dentro) { if (r1 > RL - 1.3 && Math.abs(a1) < ARCO + 0.06 && r1 < RL + 8) { if (Math.abs(v1) < 3.6 && u1 > 0) dentro = true; else { eu.x = antes.x; eu.z = antes.z; return; } } else return; }
      if (u1 < RL - 1.6) { dentro = false; return; }   // saiu pela boca
      if (!naGaleria(eu.x, eu.z)) { eu.x = antes.x; eu.z = antes.z; } },
    altura: (h) => (dentro ? chao : h),
    distQueda: (x, z) => Math.hypot(x - W(RI, 0)[0], z - W(RI, 0)[1]),
  };
}
