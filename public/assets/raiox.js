// ══ RAIO-X DA PALAVRA (v2, 12/12/2026) ═══════════════════════════════════════
// Para cada palavra de conteúdo: original (grego/hebraico), transliteração, Strong
// (STEPBible), glosa de apoio em português e o mapa de calor da Bíblia inteira.
// REGRAS DE CONTEÚDO (não mudar sem o Elias):
//  • O TEXTO BÍBLICO sai do próprio app (/biblia.json), pela referência.
//  • A GLOSA é tradução de apoio do RADAR, marcada como tal.
//  • O MAPA mostra contagem REAL por livro (/raiox/contagens.json, STEPBible CC BY 4.0).
//  • Palavra portuguesa só é marcada quando há correspondência clara (alinhamento).
// Dados em /raiox/versiculos.json e /raiox/contagens.json. Carregado sob demanda.
(function(){
  var R = { d:null, c:null, bib:null, i:0, p:0, det:null };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function norm(s){ return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); }

  function estilo(){
    if(document.getElementById('raiox-css')) return;
    var st=document.createElement('style'); st.id='raiox-css';
    st.textContent=[
      '#tela-raiox{--rx-azul:#5b8fc7;--rx-ouro:#e8c26a;--rx-txt:#f3ede0;--rx-sub:#a9b8cd;--rx-linha:rgba(255,255,255,.14);--rx-card:#14233b;background:radial-gradient(120% 60% at 50% 0%,#15294a 0%,#0b1628 70%)}',
      '#rx-corpo{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:10px 14px max(10px,env(safe-area-inset-bottom));box-sizing:border-box;overflow:hidden}',
      '#rx-corpo .rx-card{background:var(--rx-card);border:1px solid var(--rx-linha);border-radius:14px;padding:12px 14px;box-sizing:border-box}',
      '.rx-ref{font-family:"Playfair Display",Georgia,serif;font-size:24px;font-weight:800;color:var(--rx-ouro);line-height:1.2}',
      '.rx-verso{font-size:18px;line-height:1.62;color:var(--rx-txt);margin-top:6px}',
      '.rx-w{background:none;border:0;border-bottom:1px dotted var(--rx-ouro);color:inherit;font:inherit;padding:2px 1px;cursor:pointer;min-height:32px}',
      '.rx-w.on{background:rgba(232,194,106,.22);border-bottom:2px solid var(--rx-ouro);border-radius:4px}',
      '.rx-hint{font-size:13px;color:var(--rx-sub);margin-top:4px}',
      '.rx-linha-nav{display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap}',
      '.rx-btn{min-width:40px;min-height:40px;border-radius:10px;border:1px solid var(--rx-ouro);background:transparent;color:var(--rx-ouro);font-size:20px;cursor:pointer}',
      '.rx-btn:disabled{opacity:.35;cursor:default}',
      '.rx-pag{font-size:15px;color:var(--rx-txt);font-weight:700;min-width:84px;text-align:center}',
      '.rx-busca{display:flex;gap:8px;flex:1;min-width:200px}',
      '.rx-busca input{flex:1;min-height:40px;border-radius:10px;border:1px solid var(--rx-linha);background:#0b1628;color:var(--rx-txt);padding:0 10px;font-size:15px}',
      '.rx-busca button{min-height:40px;padding:0 16px;border-radius:10px;border:1px solid var(--rx-azul);background:transparent;color:var(--rx-txt);font-size:15px;cursor:pointer}',
      '.rx-msg{font-size:13px;color:#f3c3b5;min-height:0;width:100%}',
      '.rx-chips{display:flex;flex-wrap:wrap;gap:6px}',
      '.rx-chip{border:1px solid var(--rx-linha);border-radius:999px;padding:0 12px;min-height:36px;font-size:17px;color:var(--rx-txt);background:transparent;cursor:pointer}',
      '.rx-chip.on{border-color:var(--rx-ouro);color:var(--rx-ouro);background:rgba(232,194,106,.12)}',
      '.rx-pal{display:grid;grid-template-columns:minmax(150px,auto) 1fr;gap:6px 18px;align-items:center}',
      '.rx-orig{font-size:52px;line-height:1.1;color:var(--rx-ouro);font-family:"Gentium Plus","Cardo","Noto Serif",serif;grid-row:span 3;padding-right:16px;border-right:1px solid var(--rx-linha);text-align:center}',
      '.rx-orig.heb{font-family:"Noto Sans Hebrew","Frank Ruhl Libre","David",serif}',
      '.rx-tr{font-family:"Playfair Display",Georgia,serif;font-size:24px;font-style:italic;color:var(--rx-txt)}',
      '.rx-strong{font-size:15px;color:var(--rx-sub);font-weight:700;letter-spacing:.4px}',
      '.rx-gl{font-size:17px;color:var(--rx-txt);line-height:1.4}',
      '.rx-gl small{display:block;font-size:13px;color:var(--rx-sub);margin-top:2px}',
      '.rx-rot{font-size:13px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;color:var(--rx-azul);margin:0 0 8px}',
      '.rx-trad{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.rx-tile{border:1px solid var(--rx-linha);border-radius:10px;padding:8px 12px;box-sizing:border-box;min-height:58px}',
      '.rx-tile b{display:block;font-size:13px;color:var(--rx-sub);font-weight:700}',
      '.rx-tile span{display:block;font-size:18px;color:var(--rx-txt);font-weight:700;margin-top:2px}',
      '.rx-tile.vazio span{font-size:14px;font-weight:400;font-style:italic;color:var(--rx-sub)}',
      '.rx-mapa{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:8px}',
      '.rx-bloco{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.rx-bloco-tit{font-size:13px;font-weight:800;color:var(--rx-sub);letter-spacing:1px;text-transform:uppercase}',
      '.rx-grade{display:grid;gap:5px;grid-auto-rows:34px}',
      '.rx-duas{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start}',
      '.rx-grade.at{grid-template-columns:repeat(13,1fr)}',
      '.rx-grade.nt{grid-template-columns:repeat(9,1fr)}',
      '.rx-liv{min-height:34px;border-radius:7px;border:0;font-size:12px;font-weight:700;font-family:inherit;color:#eaf0f8;background:#1d2e4a;cursor:pointer;padding:0 2px}',
      '.rx-liv.n1{background:#2f4f78}.rx-liv.n2{background:#4d7aa8}.rx-liv.n3{background:#8fa86a;color:#0b1628}.rx-liv.n4{background:var(--rx-ouro);color:#0b1628}',
      '.rx-liv.n0{background:#16243a;color:#7f90a8}',
      '.rx-liv:focus-visible{outline:2px solid #fff;outline-offset:2px}',
      '.rx-det{font-size:15px;color:var(--rx-txt);min-height:22px}',
      '.rx-escala{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--rx-sub);flex-wrap:wrap}',
      '.rx-escala i{display:inline-block;width:16px;height:16px;border-radius:4px}',
      '.rx-rod{font-size:13px;color:var(--rx-sub);text-align:center;padding:2px 0 0}',
      '.rx-trb{margin-top:12px}',
      '@media (min-height:960px){.rx-mapa{flex:1 1 auto}.rx-duas{flex:1 1 auto;min-height:0;align-items:stretch}.rx-bloco{min-height:0}.rx-grade{grid-auto-rows:minmax(44px,1fr);flex:1 1 auto;min-height:0}.rx-liv{font-size:15px;min-height:44px}.rx-bloco-tit{font-size:13px}.rx-det{font-size:16px}}',
      '@media (max-height:820px){#rx-corpo{gap:6px;padding:8px 12px}#rx-corpo .rx-card{padding:8px 12px}.rx-ref{font-size:20px}.rx-verso{font-size:16px;line-height:1.5;margin-top:4px}.rx-hint{display:none}.rx-linha-nav{margin-top:6px}.rx-chip{min-height:32px;font-size:16px}.rx-orig{font-size:40px}.rx-tr{font-size:20px}.rx-gl{font-size:15px}.rx-tile{min-height:44px;padding:6px 10px}.rx-tile span{font-size:16px}.rx-trb{margin-top:6px}.rx-rot{margin:0 0 4px}.rx-liv{min-height:32px}.rx-duas{gap:10px}.rx-grade{grid-auto-rows:32px;gap:4px}.rx-mapa{gap:4px}.rx-det{min-height:18px;font-size:14px}.rx-bloco-tit{font-size:12px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function livroBib(nome){
    if(!R.bib) return null;
    for(var i=0;i<R.bib.length;i++) if(norm(R.bib[i].name)===norm(nome)) return R.bib[i];
    return null;
  }
  function textoDoVerso(ref){
    var m=/^(.+?) (\d+):(\d+)$/.exec(ref); if(!m) return '';
    var b=livroBib(m[1]); if(!b) return '';
    var cap=b.chapters[parseInt(m[2],10)-1]; return (cap && cap[parseInt(m[3],10)-1]) || '';
  }

  // Marca no texto as palavras do alinhamento, por ocorrência (sem depender de posição fixa).
  function renderVerso(v, texto){
    var partes=texto.split(/(\s+)/);
    var sub=[];
    partes.forEach(function(p,k){ if(!p.trim()) return; norm(p).split(' ').forEach(function(t){ if(t) sub.push({t:t,k:k}); }); });
    var marca={};
    v.palavras.forEach(function(w,pi){
      if(!w.pt) return;
      var seq=[]; w.pt.forEach(function(x){ norm(x).split(' ').forEach(function(t){ if(t) seq.push(t); }); });
      var achou=0;
      for(var s=0;s+seq.length<=sub.length;s++){
        var ok=true; for(var j=0;j<seq.length;j++){ if(sub[s+j].t!==seq[j]){ ok=false; break; } }
        if(ok){ achou++; if(achou===w.oc){ for(var j2=0;j2<seq.length;j2++) marca[sub[s+j2].k]=pi; break; } }
      }
    });
    return partes.map(function(p,k){
      if(marca.hasOwnProperty(k)){
        var pi=marca[k];
        return '<button class="rx-w'+(pi===R.p?' on':'')+'" data-p="'+pi+'" aria-label="Ver o original de '+esc(p.trim())+'">'+esc(p)+'</button>';
      }
      return esc(p);
    }).join('');
  }

  function renderChips(v){
    return '<div class="rx-chips" role="group" aria-label="Palavras de conteúdo do versículo">'+v.palavras.map(function(w,i){
      return '<button class="rx-chip'+(i===R.p?' on':'')+'" data-p="'+i+'" lang="'+(v.lingua==='hebraico'?'he':'el')+'" aria-pressed="'+(i===R.p)+'">'+esc(w.orig)+'</button>';
    }).join('')+'</div>';
  }

  function renderPalavra(v){
    var w=v.palavras[R.p]; if(!w) return '';
    var heb=v.lingua==='hebraico';
    var trad = w.pt
      ? '<div class="rx-tile"><b>Almeida</b><span>'+esc(w.pt.join(' '))+'</span></div>'
      : '<div class="rx-tile vazio"><b>Almeida</b><span>sem correspondência clara</span></div>';
    return ''
      +'<div class="rx-pal">'
      +  '<div class="rx-orig'+(heb?' heb':'')+'" lang="'+(heb?'he':'el')+'" dir="'+(heb?'rtl':'ltr')+'">'+esc(w.orig)+'</div>'
      +  '<div class="rx-tr">'+esc(w.translit)+'</div>'
      +  '<div class="rx-strong">Strong '+esc(w.strong||'')+'</div>'
      +  '<div class="rx-gl">'+esc(w.glosa_pt||'Sem glosa')+'<small>tradução de apoio do RADAR, a partir da glosa do STEPBible</small></div>'
      +'</div>'
      +'<div class="rx-trb"><div class="rx-rot">Como as Bíblias traduziram</div>'
      +  '<div class="rx-trad">'+trad+'<div class="rx-tile vazio"><b>NVI</b><span>texto em breve</span></div></div></div>';
  }

  function nivel(n, max){
    if(!n) return 0;
    return 1+Math.min(3, Math.floor(Math.sqrt(n/max)*4));
  }

  function renderMapa(w){
    var cod = R.c.codigos[w.base];
    if(!cod) return '<div class="rx-det">Contagem deste Strong ainda não carregada.</div>';
    var max=Math.max.apply(null, cod.por_livro) || 1;
    var at=[], nt=[];
    R.c.livros.forEach(function(l,i){
      var n=cod.por_livro[i]||0, lv=nivel(n,max);
      var b='<button class="rx-liv n'+lv+'" data-i="'+i+'" aria-label="'+esc(l.nome)+': '+n+' ocorrências">'+esc(l.abrev.toUpperCase())+'</button>';
      (l.t==='AT'?at:nt).push(b);
    });
    var det = R.det!=null ? R.det : 'Toque num livro para ver quantas vezes esta palavra aparece nele.';
    return ''
      +'<div class="rx-rot" style="margin-bottom:4px">Onde mais aparece · '+esc(w.strong||w.base)+' · total '+cod.total+'</div>'
      +'<div class="rx-mapa">'
      +  '<div class="rx-duas"><div class="rx-bloco"><div class="rx-bloco-tit">Antigo Testamento · 39 livros</div><div class="rx-grade at">'+at.join('')+'</div></div>'
      +  '<div class="rx-bloco"><div class="rx-bloco-tit">Novo Testamento · 27 livros</div><div class="rx-grade nt">'+nt.join('')+'</div></div></div>'
      +  '<div class="rx-det" id="rx-det" aria-live="polite">'+esc(det)+'</div>'
      +  '<div class="rx-escala"><span>Menos</span><i style="background:#16243a"></i><i style="background:#2f4f78"></i><i style="background:#4d7aa8"></i><i style="background:#8fa86a"></i><i style="background:var(--rx-ouro)"></i><span>Mais</span><span style="margin-left:auto">Contagem real por livro · número Strong base</span></div>'
      +'</div>';
  }

  function render(){
    var corpo=document.getElementById('rx-corpo'); if(!corpo) return;
    var v=R.d.versiculos[R.i], N=R.d.versiculos.length;
    var w=v.palavras[R.p] || v.palavras[0];
    var texto=textoDoVerso(v.ref);
    corpo.innerHTML=''
      +'<div class="rx-card">'
      +  '<div class="rx-ref">'+esc(v.ref)+'</div>'
      +  '<div class="rx-verso">'+(texto?renderVerso(v,texto):'<span>Texto do versículo indisponível agora.</span>')+'</div>'
      +  '<div class="rx-hint">Toque nas palavras destacadas ou escolha uma palavra abaixo.</div>'
      +  '<div class="rx-linha-nav">'
      +    '<button class="rx-btn" id="rx-ant" aria-label="Versículo anterior"'+(R.i===0?' disabled':'')+'>‹</button>'
      +    '<div class="rx-pag" aria-live="polite">'+(R.i+1)+' de '+N+'</div>'
      +    '<button class="rx-btn" id="rx-prox" aria-label="Próximo versículo"'+(R.i>=N-1?' disabled':'')+'>›</button>'
      +    '<div class="rx-busca"><input id="rx-q" list="rx-refs" placeholder="Buscar (ex.: João 3:16)" aria-label="Buscar referência"><button id="rx-ir">Ir</button></div>'
      +    '<datalist id="rx-refs">'+R.d.versiculos.map(function(x){return '<option value="'+esc(x.ref)+'">';}).join('')+'</datalist>'
      +    '<div class="rx-msg" id="rx-msg" role="status"></div>'
      +  '</div>'
      +'</div>'
      +'<div class="rx-card">'+renderChips(v)+'</div>'
      +'<div class="rx-card" style="flex:0 0 auto">'+renderPalavra(v)+'</div>'
      +'<div class="rx-card" style="flex:1 1 auto;min-height:0;display:flex;flex-direction:column">'+renderMapa(w)+'</div>'
      +'<div class="rx-rod">'+esc(R.d.credito)+'</div>';
    R.det=null;
    ligar(v);
  }

  function ligar(v){
    var ant=document.getElementById('rx-ant'), prox=document.getElementById('rx-prox');
    if(ant) ant.onclick=function(){ if(R.i>0){ R.i--; R.p=0; R.det=null; render(); } };
    if(prox) prox.onclick=function(){ if(R.i<R.d.versiculos.length-1){ R.i++; R.p=0; R.det=null; render(); } };
    document.querySelectorAll('#rx-corpo .rx-w, #rx-corpo .rx-chip').forEach(function(b){
      b.onclick=function(){ R.p=parseInt(b.getAttribute('data-p'),10)||0; R.det=null; render(); };
    });
    document.querySelectorAll('#rx-corpo .rx-liv').forEach(function(b){
      b.onclick=function(){
        var i=parseInt(b.getAttribute('data-i'),10);
        var w=v.palavras[R.p]; var cod=R.c.codigos[w.base]; var l=R.c.livros[i];
        R.det = l.nome+': '+(cod.por_livro[i]||0)+' ocorrência(s) de '+(w.strong||w.base)+' (STEPBible)';
        var el=document.getElementById('rx-det'); if(el) el.textContent=R.det;
      };
    });
    var ir=document.getElementById('rx-ir'), q=document.getElementById('rx-q');
    function buscar(){
      var t=norm(q.value); var msg=document.getElementById('rx-msg');
      if(!t){ msg.textContent=''; return; }
      for(var i=0;i<R.d.versiculos.length;i++){
        if(norm(R.d.versiculos[i].ref)===t){ R.i=i; R.p=0; R.det=null; render(); return; }
      }
      msg.textContent='Só estão disponíveis os versículos do conjunto curado. Escolha um deles na lista.';
    }
    if(ir) ir.onclick=buscar;
    if(q) q.onkeydown=function(e){ if(e.key==='Enter') buscar(); };
  }

  function carregar(){
    var pD = fetch('/raiox/versiculos.json').then(function(r){ return r.json(); });
    var pC = fetch('/raiox/contagens.json').then(function(r){ return r.json(); });
    var pB = (typeof bibData!=='undefined' && bibData) ? Promise.resolve(bibData)
      : fetch('/biblia.json').then(function(r){ return r.json(); });
    return Promise.all([pD,pC,pB]).then(function(x){ R.d=x[0]; R.c=x[1]; R.bib=x[2]; });
  }

  window.abrirRaiox=function(){
    estilo();
    var tela=document.getElementById('tela-raiox'); if(!tela) return;
    tela.classList.add('ativa');
    var corpo=document.getElementById('rx-corpo');
    if(R.d && R.c && R.bib){ render(); return; }
    if(corpo) corpo.innerHTML='<div class="rx-verso" style="padding:16px">Carregando o Raio-X…</div>';
    carregar().then(function(){ render(); }).catch(function(){
      if(corpo) corpo.innerHTML='<div class="rx-verso" style="padding:16px">Não consegui abrir agora. Verifique a internet.</div>';
    });
  };
})();
