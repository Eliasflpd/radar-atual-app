/* CONTROLE DO AR, SO VISUAL (08/12/2026). Desenha o controle branco e liga cada tecla aos MESMOS
   comandos que o painel ja mandava (data-ar -> arPnlComando no index.html). Nenhuma regra de estado
   ou de comando mora aqui: o estado vem de AR_EST pelo atualizar(), chamado do arPnlRender. */
(function(){
  'use strict';

  var MODOS = ['auto', 'frio', 'seco', 'ventilar', 'quente'];
  var VENTOS = ['auto', 'baixo', 'medio', 'alto'];

  // estado lido do ar (copia de AR_EST) e o que o controle sabe que foi ligado/desligado (o ar nao devolve isso)
  var est = { pow: null, modo: '', vento: '', turbo: null, luz: null };
  var vis = { swing: false, dormir: false, secar: false };
  var painel = null;


  function prox(lista, atual) {
    var i = lista.indexOf(atual);
    return lista[(i + 1) % lista.length];
  }

  // o comando que a tecla manda AGORA, com o estado atual
  function cmdDe(k) {
    switch (k) {
      case 'power': return est.pow === true ? 'desligar' : 'ligar';
      case 'mode': return 'modo ' + prox(MODOS, est.modo);
      case 'fan': return 'vento ' + prox(VENTOS, est.vento);
      case 'temp+': return 'temp +1';
      case 'temp-': return 'temp -1';
      case 'swing': return 'swing vertical ' + (vis.swing ? 'off' : 'on');
      case 'turbo': return est.turbo === true ? 'turbo off' : 'turbo on';
      case 'sleep': return 'dormir ' + (vis.dormir ? 'off' : 'on');
      case 'light': return est.luz === true ? 'luz off' : 'luz on';
      case 'xfan': return 'secar ' + (vis.secar ? 'off' : 'on');
    }
    return '';
  }

  function ajustarComandos() {
    if (!painel) return;
    var bs = painel.querySelectorAll('[data-key]');
    for (var i = 0; i < bs.length; i++) {
      if (!bs[i].disabled) bs[i].dataset.ar = cmdDe(bs[i].dataset.key);
    }
  }

  function apertar(b) {
    b.classList.remove('apertada');
    void b.offsetWidth; // reinicia a animacao
    b.classList.add('apertada');
    setTimeout(function () { b.classList.remove('apertada'); }, 360);
  }

  // clique: grava o comando ANTES de o index.html ler o data-ar (a captura roda primeiro)
  function capturar(e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-key]') : null;
    if (!b || b.disabled || !painel || painel.classList.contains('ocupado')) return;
    var k = b.dataset.key;
    b.dataset.ar = cmdDe(k);
    apertar(b);
    if (k === 'swing') vis.swing = !vis.swing;
    else if (k === 'sleep') vis.dormir = !vis.dormir;
    else if (k === 'xfan') vis.secar = !vis.secar;
    setTimeout(ajustarComandos, 0); // depois do clique, o proximo toque ja sai certo
  }

  function montar(d) {
    painel = d;
    var tpl = document.getElementById('arControleTpl');
    d.replaceChildren(tpl.content.cloneNode(true));
    d.addEventListener('click', capturar, true);
    ajustarComandos();
    return d;
  }

  function acende(d, nome, on) {
    var el = d.querySelector('[data-ic="' + nome + '"]');
    if (el) el.classList.toggle('on', !!on);
  }

  // chamado pelo arPnlRender a cada mudanca do ar: desenha o LCD e atualiza os comandos das teclas
  function atualizar(d, e) {
    e = e || {};
    est = { pow: e.pow, modo: e.modo || '', vento: e.vento || '', turbo: e.turbo, luz: e.luz };
    d.classList.toggle('ligado', est.pow === true);
    for (var i = 0; i < MODOS.length; i++) acende(d, MODOS[i], est.modo === MODOS[i]);
    acende(d, 'vento', !!est.vento);
    acende(d, 'turbo', est.turbo === true);
    acende(d, 'luz', est.luz === true);
    acende(d, 'swing', vis.swing);
    acende(d, 'dormir', vis.dormir);
    acende(d, 'secar', vis.secar);
    var lcd = d.querySelector('#arLcd');
    if (lcd) {
      lcd.classList.remove('troca');
      void lcd.offsetWidth;
      lcd.classList.add('troca');
      setTimeout(function () { lcd.classList.remove('troca'); }, 430);
    }
    ajustarComandos();
  }

  // quando o ar esta ocupado (comando em andamento), o LCD pisca e o toque e ignorado
  function ocupado(on) {
    if (painel) painel.classList.toggle('ocupado', !!on);
  }

  function chaveDeCmd(c) {
    c = String(c || '').toLowerCase().trim();
    if (c === 'ligar' || c === 'desligar') return 'power';
    if (c.indexOf('modo ') === 0) return 'mode';
    if (c.indexOf('vento ') === 0) return 'fan';
    if (c === 'temp +1') return 'temp+';
    if (c === 'temp -1') return 'temp-';
    if (c.indexOf('swing') === 0) return 'swing';
    if (c.indexOf('turbo') === 0) return 'turbo';
    if (c.indexOf('dormir') === 0) return 'sleep';
    if (c.indexOf('luz') === 0) return 'light';
    if (c.indexOf('secar') === 0) return 'xfan';
    return '';
  }

  // o Jarvis mandou um comando pela voz: a tecla correspondente "aperta" sozinha
  function sinalCmd(cmd) {
    if (!painel) return;
    var c = String(cmd || '').toLowerCase().trim();
    if (c.indexOf('swing') === 0) vis.swing = /on$/.test(c);
    else if (c.indexOf('dormir') === 0) vis.dormir = /on$/.test(c);
    else if (c.indexOf('secar') === 0) vis.secar = /on$/.test(c);
    var k = chaveDeCmd(c);
    if (!k) return;
    var b = painel.querySelector('[data-key="' + k + '"]');
    if (b && !b.disabled) apertar(b);
  }

  window.ArControle = { montar: montar, atualizar: atualizar, ocupado: ocupado, sinalCmd: sinalCmd };
})();
