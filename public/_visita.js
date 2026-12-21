/* ============================================================================
   RADAR — CONTADOR DE VISITAS POR DIA  (public/_visita.js)
   ----------------------------------------------------------------------------
   Anônimo: conta APARELHOS, não pessoas. Não lê nem escreve 'radar_user'.
   1) na primeira vez gera um id aleatório e guarda em localStorage 'radar_aparelho'
   2) a cada página aberta manda POST /api/visita?a=<id>&p=<caminho> (sendBeacon)
   3) falha SEMPRE em silêncio: offline ou sem localStorage não quebra a página.
   ============================================================================ */
(function () {
  'use strict';
  if (window.RadarVisita) return;              // já carregado, não duplica

  var CHAVE = 'radar_aparelho';
  var ENDPOINT = '/api/visita';

  function seguro(fn) { try { return fn(); } catch (e) { return undefined; } }

  function gerarId() {
    var id = seguro(function () { return crypto.randomUUID(); });
    if (!id) {
      id = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12)
         + Math.random().toString(36).slice(2, 12);
    }
    return String(id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  }

  function aparelho() {
    var id = seguro(function () { return localStorage.getItem(CHAVE); });
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = gerarId();
      seguro(function () { localStorage.setItem(CHAVE, id); });
    }
    return id;
  }

  function registrar() {
    seguro(function () {
      var a = aparelho();
      var p = String(location.pathname || '/').slice(0, 120);
      var url = ENDPOINT + '?a=' + encodeURIComponent(a) + '&p=' + encodeURIComponent(p);
      if (navigator.sendBeacon && navigator.sendBeacon(url)) return;
      if (window.fetch) {
        fetch(url, { method: 'POST', keepalive: true, cache: 'no-store' }).catch(function () {});
      }
    });
  }

  window.RadarVisita = { aparelho: aparelho, registrar: registrar };
  seguro(registrar);
})();
