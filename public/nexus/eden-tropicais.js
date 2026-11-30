// PLANTAS DE FOLHA GRANDE DA MATA AMAZÔNICA (Éden 3D): bananeira-brava, costela-de-adão, helicônia (com a flor bico-de-papagaio)
// e taioba. Cada planta é um tufo de folhas fotorrealistas recortadas (texturas geradas para o NEXUS), dobradas em arco,
// com tom de verde próprio e vento suave; tudo em InstancedMesh, uma malha por tipo de folha.
export async function criarTropicais(THREE, cena, { carregar, altura, rnd, toque, lixo, unif, SOL }, listas) {
  const nomes = { bananeira: 'real/folha-bananeira.webp', costela: 'real/folha-costela.webp', heliconia: 'real/folha-heliconia.webp', flor: 'real/flor-heliconia.webp', taioba: 'real/folha-taioba.webp' };
  const tex = {}; await Promise.all(Object.entries(nomes).map(async ([k, n]) => { tex[k] = await carregar(n).catch(() => null); if (tex[k]) { tex[k].colorSpace = THREE.SRGBColorSpace; tex[k].anisotropy = 4; lixo.push(tex[k]); } }));
  const sol = SOL || new THREE.Vector3(-0.55, 0.42, -0.72).normalize();
  const material = (t, forca, translucida = true) => { const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6, metalness: 0 });
    m.onBeforeCompile = (sh) => { sh.uniforms.t = unif.t; sh.uniforms.uSol = { value: sol };
      sh.vertexShader = 'uniform float t; varying vec3 vIpT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3]); vIpT = ip; float k = uv.y * uv.y * ${forca.toFixed(3)}, ph = ip.x * .21 + ip.z * .17;
        transformed.x += sin(t * 1.4 + ph) * k; transformed.z += cos(t * 1.1 + ph) * k * .5; transformed.y += sin(t * 1.9 + ph) * k * .25;`);
      sh.fragmentShader = 'uniform vec3 uSol; varying vec3 vIpT;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float h = fract(sin(dot(floor(vIpT.xz * 2.), vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= mix(vec3(.78, .88, .72), vec3(1.12, 1.08, .82), h); }`)
        .replace('#include <opaque_fragment>', `${translucida ? `{ vec3 sV = normalize((viewMatrix * vec4(uSol, 0.)).xyz); float tr = pow(max(dot(-normalize(vViewPosition), sV), 0.), 3.) * .9 + .1; outgoingLight += diffuseColor.rgb * vec3(.95, 1.2, .45) * tr * .55; }` : ''}
          #include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'tropical' + forca + translucida; lixo.push(m); return m; };
  // folha: uma tira com a base no pecíolo (y=0) que sobe e arqueia para fora (z), largura L
  const folha = (curva, seg = 10) => { const g = new THREE.PlaneGeometry(1, 1, 2, seg); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + 0.5; p.setXYZ(i, x * (1 - 0.25 * y * y), Math.sin(y * (1.57 - curva)) / (1.57 - curva) * 0.98, y * y * curva * 0.7 + Math.abs(x) * 0.08); }
    g.computeVertexNormals(); lixo.push(g); return g; };
  const dummy = new THREE.Object3D(), out = [];
  const montar = (lista, t, { g, n, alt, larg, comp, abre, ergue, base = 0, forca = 0.12, translucida = true, desv = 0.35 }) => {
    if (!t || !lista || !lista.length) return; const im = new THREE.InstancedMesh(g, material(t, forca, translucida), lista.length * n);
    let k = 0; for (const o of lista) { const s = (o.s || 1) * (0.75 + rnd() * 0.5), y0 = altura(o.x, o.z) + base * s, giro0 = rnd() * 6.283;
      for (let f = 0; f < n; f++) { const a = giro0 + f * 2.39996 + (rnd() - 0.5) * desv, inc = abre + (rnd() - 0.5) * 0.35 - (f / n) * ergue;
        dummy.position.set(o.x, y0 + (alt * s) * (f / n) * 0.35, o.z); dummy.rotation.set(inc, a, (rnd() - 0.5) * 0.3, 'YXZ'); dummy.scale.set(larg * s, comp * s, comp * s); dummy.updateMatrix(); im.setMatrixAt(k++, dummy.matrix); } }
    im.frustumCulled = false; im.castShadow = !toque; im.receiveShadow = true; cena.add(im); out.push(im); lixo.push(im); };
  // bananeira-brava: folhas compridas que saem do alto de um pseudo-caule e se abrem em arco
  if (listas.bananeira && listas.bananeira.length) {
    const gC = new THREE.CylinderGeometry(0.12, 0.2, 1, 6); gC.translate(0, 0.5, 0); lixo.push(gC); const mC = new THREE.MeshStandardMaterial({ color: 0x5f7040, roughness: 0.8 }); lixo.push(mC);
    const caules = new THREE.InstancedMesh(gC, mC, listas.bananeira.length); listas.bananeira.forEach((o, i) => { const h = (2.4 + rnd() * 1.8) * (o.s || 1); o.h = h; dummy.position.set(o.x, altura(o.x, o.z) - 0.1, o.z); dummy.rotation.set((rnd() - 0.5) * 0.12, 0, (rnd() - 0.5) * 0.12); dummy.scale.set(1, h, 1); dummy.updateMatrix(); caules.setMatrixAt(i, dummy.matrix); });
    caules.frustumCulled = false; caules.castShadow = !toque; cena.add(caules); out.push(caules); lixo.push(caules);
    montar(listas.bananeira.map((o) => ({ ...o, s: 1 })), tex.bananeira, { g: folha(0.7), n: 9, alt: 0, larg: 0.95, comp: 3.2, abre: 0.25, ergue: 0.4, base: 2.6, forca: 0.22 });
  }
  montar(listas.costela, tex.costela, { g: folha(0.5, 6), n: 7, alt: 1.2, larg: 1.2, comp: 1.25, abre: 0.55, ergue: 0.5, forca: 0.06 });
  montar(listas.heliconia, tex.heliconia, { g: folha(0.55), n: 7, alt: 1.6, larg: 0.6, comp: 2.0, abre: 0.25, ergue: 0.35, forca: 0.14 });
  montar(listas.heliconia, tex.flor, { g: folha(0.15, 4), n: 2, alt: 0, larg: 0.32, comp: 0.75, abre: 2.6, ergue: 0, base: 1.25, forca: 0.04, translucida: false, desv: 2 });
  montar(listas.taioba, tex.taioba, { g: folha(0.6, 6), n: 6, alt: 0.6, larg: 0.95, comp: 1.1, abre: 0.6, ergue: 0.45, forca: 0.05 });
  return out;
}
