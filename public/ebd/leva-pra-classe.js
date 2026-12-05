/* LEVA PRA CLASSE (05/12/2026, pedido do Elias) — em cada lição da EBD, logo depois da Verdade Prática,
 * um botão dourado leva ao bloco no fim da lição: uma descoberta que a classe nunca ouviu, uma pergunta para
 * abrir a aula, uma cena para contar e uma frase para fechar. Dados em /ebd/leva-pra-classe.json (conteúdo nosso).
 * Carregado pelo pergunte-licao.js (que já está em todas as lições). */
(function () {
  var m = /\/ebd\/([a-z]+\d)\/html\/licao-(\d+)\.html/.exec(location.pathname);
  if (!m || document.getElementById('lpc')) return;
  var chave = m[1] + '-' + ('0' + parseInt(m[2], 10)).slice(-2);
  var css = '#lpc{margin:26px 0 18px;border:2px solid #c9962e;border-radius:12px;overflow:hidden;background:#fffaf0;font-family:Georgia,serif}' +
    '#lpc .lpc-cab{background:linear-gradient(180deg,#0b1d5c,#06103a);color:#ffe39a;text-align:center;padding:10px 10px 9px;font:900 15px/1.2 system-ui,sans-serif;letter-spacing:2.5px}' +
    '#lpc .lpc-cab small{display:block;color:#c9d3f0;font-weight:600;letter-spacing:.3px;font-size:12.5px;margin-top:3px}' +
    '#lpc .lpc-it{padding:12px 15px;border-bottom:1px solid #eadfc4;text-align:left;font-size:19px;line-height:1.6;color:#1a1a1a}' +
    '#lpc .lpc-it:last-child{border-bottom:0}' +
    '#lpc .lpc-rot{display:block;font:900 12.5px/1 system-ui,sans-serif;letter-spacing:1.8px;color:#8a5a00;margin-bottom:6px;text-transform:uppercase}' +
    '#lpc .lpc-frase{font-style:italic;color:#0c2055}' +
    '#lpc .lpc-conf{font-size:14.5px;color:#666;background:#f6f1e3}' +
    '.lpc-chip{display:block;width:100%;margin:12px 0 4px;padding:11px 12px;border:1.5px solid #c9962e;border-radius:10px;cursor:pointer;' +
    'background:linear-gradient(180deg,#fff0b8,#f3c969 45%,#d39a32);color:#06103a;font:800 16px/1.2 system-ui,sans-serif;letter-spacing:.5px}';
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  fetch('/ebd/leva-pra-classe.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
    var d = j[chave]; if (!d) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var box = el('div'); box.id = 'lpc';
    box.appendChild(el('div', 'lpc-cab', '🎒 LEVA PRA CLASSE<small>Para o professor e para quem quer chegar no domingo com algo novo</small>'));
    [['💡 Descoberta', d.descoberta, ''], ['❓ Pergunta para abrir a aula', d.pergunta, ''], ['🎬 Cena para contar', d.cena, ''],
     ['🔥 Frase para fechar', d.frase, ' lpc-frase'], ['📚 Para conferir', d.conferir, ' lpc-conf']].forEach(function (x) {
      if (!x[1]) return;
      box.appendChild(el('div', 'lpc-it' + x[2], '<span class="lpc-rot">' + x[0] + '</span>' + x[1]));
    });
    // o bloco fica no fim da lição (antes da caixa "Pergunte à lição", se houver)
    var perg = document.getElementById('pl-box');
    if (perg && perg.parentNode === document.body) document.body.insertBefore(box, perg); else document.body.appendChild(box);
    // botão dourado no topo (depois da Verdade Prática ou do Texto Áureo)
    var topo = document.querySelector('.box-pratica') || document.querySelector('.box-aureo');
    if (topo) {
      var chip = el('button', 'lpc-chip', '🎒 Leva pra classe: uma descoberta para domingo ↓');
      chip.onclick = function () { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      topo.parentNode.insertBefore(chip, topo.nextSibling);
    }
  }).catch(function () {});
})();
