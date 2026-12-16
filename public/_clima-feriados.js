/* CLIMA e FERIADOS (16/12/2026, pedido do Elias).
   - Clima: Open-Meteo (grátis para uso não comercial, CC BY 4.0). Local: Tuntum-MA.
     Mostra um selo compacto no topo da home (sem aumentar a altura) e a previsão do dia
     nas agendas, para datas nos próximos 14 dias. Atribuição: "Clima: Open-Meteo".
   - Feriados: BrasilAPI (nacionais) + fixos do Maranhão (28/07) e de Tuntum (27/12, Lei 148/2024).
   Cache em localStorage (clima 30 min; feriados por ano). Falha de rede = nada aparece, nada quebra. */
(function () {
  'use strict';

  var LAT = -5.25, LON = -44.65;
  var CHAVE_CLIMA = 'radar-clima-v1', TTL = 30 * 60 * 1000;
  var WMO = {
    0: ['☀️', 'Céu limpo'], 1: ['🌤️', 'Quase limpo'], 2: ['⛅', 'Parcialmente nublado'], 3: ['☁️', 'Nublado'],
    45: ['🌫️', 'Neblina'], 48: ['🌫️', 'Neblina'],
    51: ['🌦️', 'Garoa fraca'], 53: ['🌦️', 'Garoa'], 55: ['🌧️', 'Garoa forte'],
    56: ['🌧️', 'Garoa congelante'], 57: ['🌧️', 'Garoa congelante'],
    61: ['🌦️', 'Chuva fraca'], 63: ['🌧️', 'Chuva'], 65: ['🌧️', 'Chuva forte'],
    66: ['🌧️', 'Chuva congelante'], 67: ['🌧️', 'Chuva congelante'],
    71: ['🌨️', 'Neve fraca'], 73: ['🌨️', 'Neve'], 75: ['🌨️', 'Neve forte'], 77: ['🌨️', 'Neve'],
    80: ['🌦️', 'Pancadas fracas'], 81: ['🌧️', 'Pancadas de chuva'], 82: ['⛈️', 'Pancadas fortes'],
    85: ['🌨️', 'Neve'], 86: ['🌨️', 'Neve'],
    95: ['⛈️', 'Trovoada'], 96: ['⛈️', 'Trovoada com granizo'], 99: ['⛈️', 'Trovoada com granizo']
  };
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  // Feriados fixos que a BrasilAPI não traz (conferidos: Lei 148/2024 de Tuntum, Lei estadual do MA).
  var FIXOS = [
    { mmdd: '07-28', nome: 'Adesão do Maranhão à Independência', tipo: 'estadual' },
    { mmdd: '12-27', nome: 'Instalação de Tuntum', tipo: 'municipal' }
  ];

  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function ymd(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function hoje() { var h = new Date(); h.setHours(0, 0, 0, 0); return h; }
  function addDias(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function wmo(c) { return WMO[c] || ['🌡️', 'Tempo variável']; }
  function lerCache(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  /* ---------- CLIMA ---------- */
  function buscarClima() {
    var c = lerCache(CHAVE_CLIMA);
    if (c && Date.now() - c.t < TTL) return Promise.resolve(c.j);
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON +
      '&current=temperature_2m,weather_code' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=America%2FFortaleza&forecast_days=14';
    return fetch(url)
      .then(function (r) { if (!r.ok) throw new Error('clima'); return r.json(); })
      .then(function (j) { gravar(CHAVE_CLIMA, { t: Date.now(), j: j }); return j; })
      .catch(function () { return null; });
  }

  /* ---------- FERIADOS ---------- */
  function buscarFeriados(ano) {
    var k = 'radar-feriados-' + ano;
    var c = lerCache(k);
    var base = c ? Promise.resolve(c) :
      fetch('https://brasilapi.com.br/api/feriados/v1/' + ano)
        .then(function (r) { if (!r.ok) throw new Error('feriados'); return r.json(); })
        .then(function (j) {
          var l = j.map(function (f) { return { data: f.date, nome: f.name, tipo: 'nacional' }; });
          gravar(k, l);
          return l;
        })
        .catch(function () { return []; });
    return base.then(function (l) {
      var out = l.slice();
      FIXOS.forEach(function (f) { out.push({ data: ano + '-' + f.mmdd, nome: f.nome, tipo: f.tipo }); });
      return out;
    });
  }
  // mapa { 'AAAA-MM-DD': {nome, tipo} } para os anos informados
  function mapaFeriados(anos) {
    return Promise.all(anos.map(buscarFeriados)).then(function (arr) {
      var mapa = {};
      [].concat.apply([], arr).forEach(function (f) { mapa[f.data] = { nome: f.nome, tipo: f.tipo }; });
      return mapa;
    });
  }

  /* ---------- HOME ---------- */
  function estiloCSS() {
    var css = '' +
      '.nh-wrap{position:relative}' +
      '.rc-wrap{position:absolute;right:0;z-index:60}' +
      '.rc-pill{display:flex;align-items:center;height:28px;padding:0 12px;border-radius:999px;' +
      'border:1px solid var(--nh-borda,#2c4a6e);background:rgba(17,35,59,.92);' +
      'color:var(--nh-txt,#f4f1ea);font-family:inherit;font-size:14px;font-weight:700;white-space:nowrap;' +
      'cursor:pointer;-webkit-tap-highlight-color:transparent}' +
      '.rc-pill[hidden]{display:none}' +
      '.rc-painel{position:absolute;right:0;top:calc(100% + 8px);z-index:60;width:min(300px,88vw);' +
      'background:#11233b;color:#f4f1ea;border:1px solid var(--nh-borda,#2c4a6e);border-radius:14px;' +
      'padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:16px}' +
      '.rc-painel[hidden]{display:none}' +
      '.rc-pt{font-weight:700;margin-bottom:4px}' +
      '.rc-dia{display:grid;grid-template-columns:52px 30px 1fr auto;gap:8px;align-items:center;padding:7px 0;' +
      'border-top:1px solid rgba(255,255,255,.12)}' +
      '.rc-dia b{font-weight:700}' +
      '.rc-cred{font-size:12px;opacity:.85;margin-top:8px;text-align:right}' +
      '.rc-cred a{color:inherit}' +
      '.rc-feriado{margin:0 0 12px;padding:9px 12px;border-radius:10px;border-left:4px solid #c9a227;' +
      'background:rgba(201,162,39,.16);color:var(--nh-txt,#f4f1ea);font-size:16px;font-weight:600}' +
      '.rc-fer{font-weight:800;color:#7a4a1e}' +
      '.rc-tempo{font-size:12px;font-weight:700;color:#2a4d6e;text-transform:none;letter-spacing:0}';
    var s = el('style', null, css);
    document.head.appendChild(s);
  }

  function montarPainel(painel, j) {
    painel.innerHTML = '';
    painel.appendChild(el('div', 'rc-pt', 'Tuntum · próximos 7 dias'));
    var d = j.daily;
    for (var i = 0; i < 7 && i < d.time.length; i++) {
      var dt = new Date(d.time[i] + 'T12:00:00');
      var w = wmo(d.weather_code[i]);
      var linha = el('div', 'rc-dia');
      linha.appendChild(el('b', null, i === 0 ? 'Hoje' : DIAS[dt.getDay()] + ' ' + p2(dt.getDate()) + '/' + p2(dt.getMonth() + 1)));
      linha.appendChild(el('span', null, w[0]));
      linha.appendChild(el('span', null, w[1]));
      linha.appendChild(el('span', null, Math.round(d.temperature_2m_max[i]) + '° / ' + Math.round(d.temperature_2m_min[i]) + '° · chuva ' + d.precipitation_probability_max[i] + '%'));
      painel.appendChild(linha);
    }
    var cred = el('div', 'rc-cred');
    var a = el('a', null, 'Clima: Open-Meteo');
    a.href = 'https://open-meteo.com/';
    a.target = '_blank';
    a.rel = 'noopener';
    cred.appendChild(a);
    painel.appendChild(cred);
  }

  function home() {
    var lema = document.querySelector('#home .nh-lema');
    if (!lema || !lema.parentNode) return;
    var wrap = el('div', 'rc-wrap');
    var pill = el('button', 'rc-pill');
    pill.type = 'button';
    pill.hidden = true;
    pill.setAttribute('aria-expanded', 'false');
    var painel = el('div', 'rc-painel');
    painel.hidden = true;
    wrap.appendChild(pill);
    wrap.appendChild(painel);
    // fica à direita da última linha do lema (espaço livre que já existe): não aumenta a altura da home
    lema.parentNode.insertBefore(wrap, lema.nextSibling);
    function posicionar() {
      wrap.style.top = (lema.offsetTop + lema.offsetHeight - 28 - 1) + 'px';
    }
    window.addEventListener('resize', posicionar);

    pill.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var abrir = painel.hidden;
      painel.hidden = !abrir;
      pill.setAttribute('aria-expanded', String(abrir));
    });
    document.addEventListener('click', function (ev) {
      if (!wrap.contains(ev.target)) { painel.hidden = true; pill.setAttribute('aria-expanded', 'false'); }
    });

    buscarClima().then(function (j) {
      if (!j || !j.current || !j.daily) return;
      var w = wmo(j.current.weather_code);
      pill.innerHTML = '';
      pill.appendChild(el('span', null, w[0] + ' ' + Math.round(j.current.temperature_2m) + '° · chuva ' + j.daily.precipitation_probability_max[0] + '%'));
      pill.setAttribute('aria-label', 'Tuntum, ' + w[1] + ', ' + Math.round(j.current.temperature_2m) + ' graus, chance de chuva ' + j.daily.precipitation_probability_max[0] + ' por cento. Tocar para ver os próximos 7 dias');
      pill.title = 'Tuntum · próximos 7 dias';
      pill.hidden = false;
      posicionar();
      montarPainel(painel, j);
    });

    // feriado nos próximos 7 dias: uma linha discreta acima da "Sua próxima leitura" (só aparece se houver)
    var h = hoje();
    var anos = [h.getFullYear()];
    if (addDias(h, 7).getFullYear() !== h.getFullYear()) anos.push(h.getFullYear() + 1);
    mapaFeriados(anos).then(function (mapa) {
      for (var k = 0; k <= 7; k++) {
        var d = addDias(h, k);
        var f = mapa[ymd(d)];
        if (f) {
          var linha = el('div', 'rc-feriado', 'Feriado: ' + f.nome + ' · ' +
            (k === 0 ? 'hoje' : DIAS[d.getDay()] + ' ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1)));
          var alvo = document.querySelector('.nh-prox');
          if (alvo && alvo.parentNode) alvo.parentNode.insertBefore(linha, alvo);
          break;
        }
      }
    });
  }

  /* ---------- AGENDAS (linhas com data "dd/mes" ou "dd/mm") ---------- */
  function agenda() {
    var els = document.querySelectorAll('.ev .d, .linha .d');
    if (!els.length) return;
    var m0 = document.title.match(/20\d\d/);
    var ano = m0 ? +m0[0] : new Date().getFullYear();
    Promise.all([mapaFeriados([ano]), buscarClima()]).then(function (r) {
      var mapa = r[0], j = r[1], idx = {}, h = hoje();
      if (j && j.daily) j.daily.time.forEach(function (t, i) { idx[t] = i; });
      // A agenda tem altura fixa (sem rolagem): as marcas entram EM LINHA, sem criar linhas novas.
      Array.prototype.forEach.call(els, function (cel) {
        var m = cel.textContent.match(/(\d{1,2})(?:\s*[–-]\s*\d{1,2})?\s*\/\s*([a-zç]{3}|\d{2})/i);
        if (!m) return;
        var mes = /\d/.test(m[2]) ? parseInt(m[2], 10) - 1 : MESES.indexOf(m[2].toLowerCase());
        if (mes < 0 || mes > 11) return;
        var d = new Date(ano, mes, +m[1]);
        var key = ymd(d);
        var f = mapa[key];
        var linha = cel.parentNode;
        var txt = linha ? linha.querySelector('.t') : null;
        if (f && txt) {
          txt.insertBefore(el('span', 'rc-fer', (f.tipo === 'nacional' ? '🇧🇷 ' : '📍 ') + f.nome + ' · '), txt.firstChild);
        }
        var n = Math.round((d - h) / 864e5);
        if (j && idx[key] !== undefined && n >= 0 && n <= 13) {
          var i = idx[key];
          var w = wmo(j.daily.weather_code[i]);
          var rotulo = cel.querySelector('small, .sem') || cel;
          rotulo.appendChild(el('span', 'rc-tempo', ' ' + w[0] + ' ' + Math.round(j.daily.temperature_2m_max[i]) + '° · ' + j.daily.precipitation_probability_max[i] + '%'));
        }
      });
      if (j && j.daily) {
        var rodape = document.querySelector('.rodape, .obs');
        if (rodape) rodape.appendChild(el('span', 'rc-tempo', ' · Clima: Open-Meteo'));
      }
    });
  }

  function iniciar() {
    try { estiloCSS(); } catch (e) {}
    try { home(); } catch (e) {}
    if (/agenda/.test(location.pathname)) { try { agenda(); } catch (e) {} }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
