// PALMEIRAS E BROMÉLIAS DA AMAZÔNIA (Éden 3D): açaí (touceiras de troncos finos com folhas em pena caídas), buriti (tronco grosso e
// copa de folhas em leque) e bromélias no chão e presas nos troncos. Tudo em InstancedMesh (leve), com folhas fotorrealistas recortadas
// (texturas geradas para o NEXUS) e um balanço suave de vento calculado na placa de vídeo.
export async function criarPalmeiras(THREE, cena, { carregar, altura, rnd, toque, lixo, unif }, { acai = [], buriti = [], bromelias = [], troncosBrom = [] }) {
  const [tAcai, tBuriti, tBrom, tTronco] = await Promise.all(['real/folha-acai.webp', 'real/folha-buriti.webp', 'real/bromelia.webp', 'real/tronco-palmeira.jpg'].map((n) => carregar(n).catch(() => null)));
  if (!tAcai || !tTronco) return null;
  [tAcai, tBuriti, tBrom, tTronco].forEach((t) => { if (t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; lixo.push(t); } });
  tTronco.wrapS = tTronco.wrapT = THREE.RepeatWrapping;
  // vento: as folhas balançam mais na ponta (uv.y alto), cada instância com fase própria
  const comVento = (m, forca) => { m.onBeforeCompile = (sh) => { sh.uniforms.t = unif.t; sh.vertexShader = 'uniform float t;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    `#include <begin_vertex>
    { vec4 w = instanceMatrix * vec4(0., 0., 0., 1.); float ph = w.x * .13 + w.z * .17; float k = uv.y * uv.y * ${forca.toFixed(3)};
      transformed.x += sin(t * 1.3 + ph) * k; transformed.z += cos(t * 1.1 + ph * 1.3) * k * .6; transformed.y += sin(t * 1.7 + ph) * k * .3; }`); }; return m; };
  const mFolha = (tex, forca) => comVento(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75, metalness: 0, color: 0xc8d4c0 }), forca);
  const mTronco = new THREE.MeshStandardMaterial({ map: tTronco, roughness: 0.9, color: 0xb0a898 }); lixo.push(mTronco);
  const dummy = new THREE.Object3D(), M = (im, i) => { dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); };
  const out = { grupos: [] };
  const add = (im) => { im.frustumCulled = false; im.castShadow = !toque; im.receiveShadow = true; cena.add(im); out.grupos.push(im); lixo.push(im.geometry, im.material); };
  // FOLHA DE AÇAÍ: uma tira comprida que sai do topo, arqueia e cai (como pena); o folíolo fica na textura
  const gFA = new THREE.PlaneGeometry(1.1, 1, 1, 10); { const p = gFA.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5; p.setY(i, Math.sin(y * 1.9) * 0.55); p.setZ(i, y * 0.95 - y * y * 0.25); } gFA.translate(0, 0, 0); gFA.computeVertexNormals(); }
  // tronco: cilindro fino com textura de anéis (repetida na altura)
  const gT = new THREE.CylinderGeometry(0.6, 1, 1, 7, 1, true); gT.translate(0, 0.5, 0);
  if (acai.length) {
    const troncos = []; acai.forEach((o) => { const n = 1 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) { const a = rnd() * 6.283, r = 0.25 + rnd() * 0.7; troncos.push({ x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r, h: (7 + rnd() * 7) * (o.s || 1), inc: (rnd() - 0.5) * 0.3, giro: a }); } });
    const imT = new THREE.InstancedMesh(gT, mTronco, troncos.length); const NF = toque ? 9 : 12, imF = new THREE.InstancedMesh(gFA, mFolha(tAcai, 0.18), troncos.length * NF);
    troncos.forEach((tr, i) => { const y0 = altura(tr.x, tr.z) - 0.2; dummy.position.set(tr.x, y0, tr.z); dummy.rotation.set(tr.inc, tr.giro, tr.inc * 0.5); dummy.scale.set(0.12, tr.h, 0.12); M(imT, i);
      const topo = new THREE.Vector3(0, tr.h, 0).applyEuler(new THREE.Euler(tr.inc, tr.giro, tr.inc * 0.5)).add(new THREE.Vector3(tr.x, y0, tr.z));
      for (let f = 0; f < NF; f++) { const L = 3.6 + rnd() * 1.8; dummy.position.copy(topo); dummy.rotation.set(-0.15 - rnd() * 0.75, f / NF * 6.283 + rnd() * 0.3, 0, 'YXZ'); dummy.scale.set(L * 0.5, L, L); M(imF, i * NF + f); } });
    tTronco.repeat.set(1, 6); add(imT); add(imF);
  }
  // BURITI: tronco grosso e reto, copa de folhas em leque abertas para cima e para os lados
  if (buriti.length && tBuriti) {
    const gL = new THREE.PlaneGeometry(1, 1, 4, 4); { const p = gL.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -(x * x) * 0.35 - Math.max(0, y) * 0.15); } gL.translate(0, 0.5, 0); gL.computeVertexNormals(); }
    const NL = toque ? 16 : 24, imT = new THREE.InstancedMesh(gT, mTronco, buriti.length), imL = new THREE.InstancedMesh(gL, mFolha(tBuriti, 0.12), buriti.length * NL);
    buriti.forEach((o, i) => { const h = (14 + rnd() * 8) * (o.s || 1), y0 = altura(o.x, o.z) - 0.2; dummy.position.set(o.x, y0, o.z); dummy.rotation.set(0, rnd() * 6.283, 0); dummy.scale.set(0.32, h, 0.32); M(imT, i);
      for (let f = 0; f < NL; f++) { const anel = f / NL, L = 3.6 + rnd() * 2.2, inc = -0.15 - anel * 1.9 - rnd() * 0.35; dummy.position.set(o.x, y0 + h - 0.3 - anel * 1.2, o.z); dummy.rotation.set(inc, f * 2.39996 + rnd() * 0.3, (rnd() - 0.5) * 0.5, 'YXZ'); dummy.scale.set(L, L, L); M(imL, i * NL + f); } });
    add(imT); add(imL);
  }
  // BROMÉLIAS: no chão (rosetas baixas) e presas nos troncos das árvores grandes, como na mata amazônica
  if (tBrom && (bromelias.length || troncosBrom.length)) {
    const gB = new THREE.PlaneGeometry(1, 1, 3, 3); { const p = gB.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, (x * x + y * y) * 0.45); } gB.rotateX(-Math.PI / 2); gB.computeVertexNormals(); }
    const lista = [...bromelias.map((o) => ({ x: o.x, z: o.z, y: altura(o.x, o.z) + 0.05, s: 0.6 + rnd() * 0.6, inc: 0 })),
      ...troncosBrom.flatMap((o) => Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => { const a = rnd() * 6.283, r = 0.55 * (o.s || 1); return { x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r, y: altura(o.x, o.z) + 2 + rnd() * 9, s: 0.45 + rnd() * 0.4, inc: 0.5, a }; }))];
    const imB = new THREE.InstancedMesh(gB, mFolha(tBrom, 0.02), lista.length);
    lista.forEach((b, i) => { dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(b.inc ? Math.cos(b.a || 0) * b.inc : 0, rnd() * 6.283, b.inc ? -Math.sin(b.a || 0) * b.inc : 0); dummy.scale.set(b.s, b.s, b.s); M(imB, i); });
    add(imB);
  }
  return out;
}
