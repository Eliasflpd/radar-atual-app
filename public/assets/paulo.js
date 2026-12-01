// ══ SEGUINDO PAULO EM TEMPO REAL (01/12/2026) ════════════════════════════════
// A segunda viagem missionária (At 15:36–18:22) acompanhada um dia por vez, num
// mapa 2D simples. "Tempo real": a pessoa começa num dia e a viagem avança com o
// calendário (dá para adiantar ou voltar). O dia fica salvo neste aparelho.
// REGRAS: texto bíblico só da Almeida do app (/biblia.json) pela referência;
// notas históricas com fonte e grau de certeza; posições de cidades aproximadas.
// No tablet a TELA NÃO ROLA: mapa em cima, leitura embaixo (só a caixa de leitura
// rola por dentro quando o trecho é longo).
// Dados: /paulo/viagem2.json (dias) e /paulo/mapa.json (contorno de terra,
// Natural Earth 1:50m, domínio público, já projetado).
(function(){
  var P = { v:null, mapa:null, dia:0 };
  var CHAVE='radar_paulo_v2';
  var PRINCIPAIS = {antioquia:1,tarso:1,antpisidia:1,troade:1,filipos:1,tessalonica:1,bereia:1,atenas:1,corinto:1,efeso:1,cesareia:1,jerusalem:1};
  var GRAU_COR = { fato:'#2f6b3a', consenso:'#2c5a85', interpretacao:'#8a5a12', hipotese:'#8b2e3c' };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function livro(ab){ if(typeof bibData==='undefined' || !bibData) return null; for(var i=0;i<bibData.length;i++) if(bibData[i].abbrev.toLowerCase()===ab) return {li:i,b:bibData[i]}; return null; }
  function verso(ab,c,v){ var L=livro(ab); if(!L) return ''; var cap=L.b.chapters[c-1]; return (cap && cap[v-1]) || ''; }
  function nomeRef(ab,c,de,ate){ var L=livro(ab); return (L?L.b.name:ab)+' '+c+':'+de+(ate&&ate!==de?'-'+ate:''); }
  function hoje(){ var d=new Date(); d.setHours(0,0,0,0); return d; }
  function lerEstado(){ try{ return JSON.parse(localStorage.getItem(CHAVE)||'null'); }catch(e){ return null; } }
  function salvarEstado(o){ try{ localStorage.setItem(CHAVE, JSON.stringify(o)); }catch(e){} }
  // dia de hoje pelo calendário (começou em `inicio`); `ajuste` = quanto a pessoa adiantou/voltou
  function diaDoCalendario(){
    var st=lerEstado(); if(!st || !st.inicio) return null;
    var n=Math.round((hoje()-new Date(st.inicio))/86400000) + (st.ajuste||0);
    return Math.max(0, Math.min(P.v.dias.length-1, n));
  }
  function xy(id){ var c=P.v.cidades[id], m=P.mapa.proj; return [ (c.lon-m.w)*m.cosm*m.k, (m.n-c.lat)*m.k ]; }

  function estilo(){
    if(document.getElementById('paulo-css')) return;
    var st=document.createElement('style'); st.id='paulo-css';
    st.textContent=[
      '#tela-paulo{--pa-papel:#fbf8f1;--pa-tinta:#1d2533;--pa-sub:#5d6573;--pa-linha:#d9cfbb;--pa-ouro:#a8842f;--pa-azul:#16294a;background:var(--pa-papel)!important;color:var(--pa-tinta)}',
      '#tela-paulo .std-header{background:var(--pa-azul)}',
      '#tela-paulo .std-titulo{color:#fff!important}#tela-paulo .std-sub{color:#d9c79a!important}#tela-paulo .std-back{color:#fff}',
      '#pa-corpo{flex:1;min-height:0;display:flex;flex-direction:column;padding:10px 14px calc(12px + env(safe-area-inset-bottom));gap:10px}',
      '.pa-mapa{flex:0 0 auto;height:42%;min-height:200px;background:#dfe9f1;border:1px solid var(--pa-linha);border-radius:10px;overflow:hidden;position:relative}',
      '.pa-mapa svg{width:100%;height:100%;display:block}',
      '.pa-terra{fill:#efe7d6;stroke:#c9bb9c;stroke-width:1}',
      '.pa-rota-feita{fill:none;stroke:#a8842f;stroke-width:4;stroke-linecap:round;stroke-linejoin:round}',
      '.pa-rota-falta{fill:none;stroke:#7d8796;stroke-width:2.5;stroke-dasharray:6 7;opacity:.55}',
      '.pa-cid{fill:#fff;stroke:#16294a;stroke-width:2}',
      '.pa-cid.feita{fill:#a8842f;stroke:#a8842f}',
      '.pa-cid.agora{fill:#c0392b;stroke:#fff;stroke-width:3}',
      '.pa-pulso{fill:none;stroke:#c0392b;stroke-width:3;opacity:.7}',
      '.pa-rot{font:700 17px system-ui,sans-serif;fill:#1d2533;paint-order:stroke;stroke:#fbf8f1;stroke-width:5px}',
      '.pa-rot.agora{font-size:22px;fill:#8b1e12}',
      '.pa-fonte{position:absolute;right:8px;bottom:5px;font-size:10px;color:#6b7280;background:rgba(255,255,255,.7);padding:1px 5px;border-radius:4px}',
      '.pa-barra{display:flex;align-items:center;gap:8px}',
      '.pa-nav{min-width:46px;min-height:46px;border-radius:10px;border:1px solid var(--pa-azul);background:#fff;color:var(--pa-azul);font-size:20px;font-weight:800;cursor:pointer}',
      '.pa-nav:disabled{opacity:.3;cursor:default}',
      '.pa-dia{flex:1;min-width:0;text-align:center}',
      '.pa-dia small{display:block;font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--pa-ouro)}',
      '.pa-dia b{display:block;font-family:"Playfair Display",Georgia,serif;font-size:21px;line-height:1.2;color:var(--pa-azul);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.pa-dia span{font-size:13px;color:var(--pa-sub)}',
      '.pa-trilha{height:6px;border-radius:4px;background:#e7dfcd;overflow:hidden}',
      '.pa-trilha i{display:block;height:100%;background:linear-gradient(90deg,#a8842f,#d9b25a)}',
      '.pa-leitura{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;background:#fff;border:1px solid var(--pa-linha);border-radius:10px;padding:12px 16px}',
      '.pa-ref{font-size:13px;font-weight:800;color:var(--pa-ouro);margin-bottom:6px}',
      '.pa-leitura p{font-family:Georgia,serif;font-size:17px;line-height:1.6;margin:0 0 6px}',
      '.pa-leitura sup{font-size:11px;color:var(--pa-ouro);font-weight:700;margin-right:3px}',
      '.pa-nota{margin-top:10px;border-top:1px dashed var(--pa-linha);padding-top:10px}',
      '.pa-grau{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#fff;border-radius:4px;padding:3px 7px;margin-bottom:6px}',
      '.pa-nota p{font-family:inherit;font-size:15px;line-height:1.55}',
      '.pa-fnt{font-size:12.5px;color:var(--pa-sub)}',
      '.pa-carta{margin-top:10px;background:#f6f1e6;border-radius:8px;padding:10px 12px}',
      '.pa-carta b{font-size:13px;color:var(--pa-azul)}',
      '.pa-carta p{font-size:15.5px}',
      '.pa-inicio{flex:1;display:flex;flex-direction:column;justify-content:center;gap:12px;text-align:center;max-width:560px;margin:0 auto}',
      '.pa-inicio h2{font-family:"Playfair Display",Georgia,serif;font-size:28px;color:var(--pa-azul);margin:0}',
      '.pa-inicio p{font-size:16px;line-height:1.55;color:#3a4250;margin:0}',
      '.pa-btn{min-height:50px;border-radius:10px;border:1px solid var(--pa-azul);background:var(--pa-azul);color:#fff;font-weight:800;font-size:16px;font-family:inherit;cursor:pointer;padding:0 18px}',
      '.pa-btn.sec{background:#fff;color:var(--pa-azul)}',
      '@media (min-width:900px) and (orientation:landscape){#pa-corpo{display:grid;grid-template-columns:1.25fr 1fr;grid-template-rows:auto auto 1fr}.pa-mapa{grid-row:1/4;height:auto}.pa-barra{grid-column:2}.pa-trilha{grid-column:2}.pa-leitura{grid-column:2}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function carregar(cb){
    var falta=3, pronto=function(){ if(--falta===0) cb(); };
    if(P.v) pronto(); else fetch('/paulo/viagem2.json').then(function(r){return r.json();}).then(function(d){P.v=d;pronto();}).catch(function(){pronto();});
    if(P.mapa) pronto(); else fetch('/paulo/mapa.json').then(function(r){return r.json();}).then(function(d){P.mapa=d;pronto();}).catch(function(){pronto();});
    if(bibData) pronto(); else fetch('/biblia.json').then(function(r){return r.json();}).then(function(d){bibData=d;pronto();}).catch(function(){pronto();});
  }

  function svgMapa(){
    var m=P.mapa, dias=P.v.dias, feito=[], falta=[], vistos={}, ordem=[];
    dias.forEach(function(d,i){ d.rota.forEach(function(c){ ordem.push({c:c,i:i}); }); });
    var atual=dias[P.dia].rota[dias[P.dia].rota.length-1];
    ordem.forEach(function(o){ (o.i<=P.dia?feito:falta).push(o.c); });
    if(feito.length) falta.unshift(feito[feito.length-1]);
    var linha=function(lista){ return lista.map(function(c,j){ var p=xy(c); return (j?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1); }).join(''); };
    // enquadra as cidades da viagem (com folga) em vez do mapa inteiro
    var xs=[], ys=[]; Object.keys(P.v.cidades).forEach(function(c){ var p=xy(c); xs.push(p[0]); ys.push(p[1]); });
    var x0=Math.min.apply(0,xs)-60, x1=Math.max.apply(0,xs)+150, y0=Math.min.apply(0,ys)-50, y1=Math.max.apply(0,ys)+50;
    // não passa da borda do contorno (senão aparece a linha reta do recorte)
    x0=Math.max(2,x0); x1=Math.min(m.largura-2,x1); y0=Math.max(2,y0); y1=Math.min(m.altura-2,y1);
    var h='<svg viewBox="'+x0.toFixed(0)+' '+y0.toFixed(0)+' '+(x1-x0).toFixed(0)+' '+(y1-y0).toFixed(0)+'" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Mapa da viagem">'
      +'<path class="pa-terra" d="'+m.terra+'"/>'
      +(falta.length>1?'<path class="pa-rota-falta" d="'+linha(falta)+'"/>':'')
      +(feito.length>1?'<path class="pa-rota-feita" d="'+linha(feito)+'"/>':'');
    var feitas={}; feito.forEach(function(c){ feitas[c]=1; });
    Object.keys(P.v.cidades).forEach(function(c){
      if(c===atual) return; var p=xy(c);
      h+='<circle class="pa-cid'+(feitas[c]?' feita':'')+'" cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="6"/>';
      // rótulo só nas cidades principais (as pequenas ficam coladas e se sobrepõem) ou nas de hoje
      if(feitas[c] && PRINCIPAIS[c]) h+='<text class="pa-rot" x="'+(p[0]+9).toFixed(1)+'" y="'+(p[1]-8).toFixed(1)+'">'+esc(P.v.cidades[c].nome)+'</text>';
    });
    var pa=xy(atual);
    h+='<circle class="pa-pulso" cx="'+pa[0].toFixed(1)+'" cy="'+pa[1].toFixed(1)+'" r="12"><animate attributeName="r" values="10;24;10" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".8;0;.8" dur="2s" repeatCount="indefinite"/></circle>'
      +'<circle class="pa-cid agora" cx="'+pa[0].toFixed(1)+'" cy="'+pa[1].toFixed(1)+'" r="9"/>'
      +'<text class="pa-rot agora" x="'+(pa[0]+13).toFixed(1)+'" y="'+(pa[1]-12).toFixed(1)+'">'+esc(P.v.cidades[atual].nome)+'</text></svg>'
      +'<div class="pa-fonte">Mapa: Natural Earth · posições aproximadas</div>';
    return h;
  }

  function inicio(){
    document.getElementById('pa-sub').textContent=P.v.sub;
    document.getElementById('pa-corpo').innerHTML='<div class="pa-inicio"><h2>'+esc(P.v.titulo)+'</h2>'
      +'<p>'+esc(P.v.aviso)+'</p><p>São '+P.v.dias.length+' dias. A cada dia você lê o trecho de Atos, vê no mapa onde Paulo está e, quando houver, a carta ligada àquele lugar.</p>'
      +'<button class="pa-btn" onclick="pauloComecar()">Começar hoje</button></div>';
  }

  function render(){
    var d=P.v.dias[P.dia], G=P.v.graus||{}, total=P.v.dias.length;
    document.getElementById('pa-sub').textContent=P.v.titulo;
    var cid=d.rota.map(function(c){ return P.v.cidades[c].nome; }).join(' → ');
    var ps=''; for(var v=d.de; v<=d.ate; v++){ var t=verso(d.lv,d.c,v); if(t) ps+='<p><sup>'+v+'</sup>'+esc(t)+'</p>'; }
    var h='<div class="pa-mapa">'+svgMapa()+'</div>'
      +'<div class="pa-barra"><button class="pa-nav" onclick="pauloIr(-1)"'+(P.dia===0?' disabled':'')+' aria-label="Dia anterior">‹</button>'
      +'<div class="pa-dia"><small>Dia '+(P.dia+1)+' de '+total+'</small><b>'+esc(d.titulo)+'</b><span>'+esc(cid)+'</span></div>'
      +'<button class="pa-nav" onclick="pauloIr(1)"'+(P.dia===total-1?' disabled':'')+' aria-label="Próximo dia">›</button></div>'
      +'<div class="pa-trilha"><i style="width:'+Math.round((P.dia+1)/total*100)+'%"></i></div>'
      +'<div class="pa-leitura"><div class="pa-ref">📜 '+esc(nomeRef(d.lv,d.c,d.de,d.ate))+' (Almeida)</div>'+ps;
    if(d.nota) h+='<div class="pa-nota"><span class="pa-grau" style="background:'+(GRAU_COR[d.nota.grau]||'#555')+'">'+esc(G[d.nota.grau]||d.nota.grau)+'</span><p>'+esc(d.nota.texto)+'</p><div class="pa-fnt">Fonte: '+esc(d.nota.fonte)+'</div></div>';
    if(d.carta){
      var cp=''; for(var w=d.carta.de; w<=d.carta.ate; w++){ var t2=verso(d.carta.lv,d.carta.c,w); if(t2) cp+='<sup>'+w+'</sup>'+esc(t2)+' '; }
      h+='<div class="pa-carta"><b>✉️ A carta ligada a este lugar · '+esc(nomeRef(d.carta.lv,d.carta.c,d.carta.de,d.carta.ate))+'</b><p class="pa-fnt" style="margin:4px 0">'+esc(d.carta.txt)+'</p><p>'+cp+'</p></div>';
    }
    if(P.dia===total-1) h+='<div class="pa-carta"><b>🏁 Fim da segunda viagem.</b><p>Paulo volta a Antioquia. A terceira viagem começa em At 18:23.</p><button class="pa-btn sec" onclick="pauloRecomecar()">Recomeçar a viagem</button></div>';
    h+='</div>';
    document.getElementById('pa-corpo').innerHTML=h;
  }

  window.abrirPaulo=function(){
    estilo(); mostrarTela('tela-paulo');
    document.getElementById('pa-corpo').innerHTML='<p style="text-align:center;color:#5d6573;margin:auto">Abrindo o mapa…</p>';
    carregar(function(){
      if(!P.v || !P.mapa || !bibData){ document.getElementById('pa-corpo').innerHTML='<p style="margin:auto">Não consegui abrir agora. Verifique a internet e tente de novo.</p>'; return; }
      var n=diaDoCalendario(); if(n===null){ inicio(); return; }
      P.dia=n; render();
    });
  };
  window.pauloComecar=function(){ salvarEstado({inicio:hoje().toISOString(), ajuste:0}); P.dia=0; render(); };
  window.pauloIr=function(passo){
    var total=P.v.dias.length, novo=Math.max(0, Math.min(total-1, P.dia+passo)); if(novo===P.dia) return;
    var st=lerEstado()||{inicio:hoje().toISOString(),ajuste:0}; st.ajuste=(st.ajuste||0)+(novo-P.dia); salvarEstado(st);
    P.dia=novo; render();
  };
  window.pauloRecomecar=function(){ salvarEstado({inicio:hoje().toISOString(), ajuste:0}); P.dia=0; render(); };
})();
