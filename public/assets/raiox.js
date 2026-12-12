// ══ RAIO-X DA PALAVRA (12/12/2026) ═══════════════════════════════════════════
// Para cada palavra do versículo: original (grego/hebraico), transliteração,
// Strong, significado curto, "Como as Bíblias traduziram" e "Onde mais aparece".
// REGRAS DE CONTEÚDO (não mudar sem o Elias):
//  • O TEXTO BÍBLICO sai do próprio app (/biblia.json), pela referência.
//  • O SIGNIFICADO curto é tradução do RADAR a partir da glosa: marcado como tal.
//  • O MAPA DE CALOR só mostra contagem REAL (vinda do JSON). Sem dado, não há número.
//  • Dados do original: STEPBible.org (CC BY 4.0). Dado não conferido = PROVISÓRIO.
// Conteúdo em /raiox/versiculos.json. Carregado só quando a pessoa abre o módulo.
(function(){
  var R = { dados:null, bib:null, i:0, p:0 };
  var LIVROS_AT = ['Gênesis','Êxodo','Levítico','Números','Deuteronômio','Josué','Juízes','Rute','1 Samuel','2 Samuel','1 Reis','2 Reis','1 Crônicas','2 Crônicas','Esdras','Neemias','Ester','Jó','Salmos','Provérbios','Eclesiastes','Cantares','Isaías','Jeremias','Lamentações','Ezequiel','Daniel','Oséias','Joel','Amós','Obadias','Jonas','Miqueias','Naum','Habacuque','Sofonias','Ageu','Zacarias','Malaquias'];

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function norm(s){ return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9 ]/g,'').trim(); }

  function estilo(){
    if(document.getElementById('raiox-css')) return;
    var st=document.createElement('style'); st.id='raiox-css';
    st.textContent=[
      '#tela-raiox{--rx-azul:#5b8fc7;--rx-ouro:#e8c26a;--rx-txt:#f3ede0;--rx-sub:#9fb0c8;--rx-linha:rgba(255,255,255,.12);--rx-card:#14233b;background:#0b1628}',
      '#rx-corpo{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:10px 14px max(12px,env(safe-area-inset-bottom));box-sizing:border-box;overflow:hidden}',
      '.rx-card{background:var(--rx-card);border:1px solid var(--rx-linha);border-radius:12px;padding:12px 14px;box-sizing:border-box}',
      '.rx-ref{font-family:"Playfair Display",Georgia,serif;font-size:22px;font-weight:800;color:var(--rx-ouro);line-height:1.2}',
      '.rx-verso{font-size:17px;line-height:1.6;color:var(--rx-txt);margin-top:6px}',
      '.rx-w{background:none;border:0;border-bottom:1px dotted var(--rx-ouro);color:inherit;font:inherit;padding:0 1px;cursor:pointer;min-height:32px}',
      '.rx-w.on{background:rgba(232,194,106,.22);border-bottom-style:solid;border-radius:4px}',
      '.rx-hint{font-size:12px;color:var(--rx-sub);text-align:center;margin-top:4px}',
      '.rx-nav{display:flex;align-items:center;justify-content:center;gap:12px}',
      '.rx-btn{min-width:40px;min-height:40px;border-radius:10px;border:1px solid var(--rx-ouro);background:transparent;color:var(--rx-ouro);font-size:20px;cursor:pointer}',
      '.rx-btn:disabled{opacity:.35}',
      '.rx-pag{font-size:14px;color:var(--rx-txt);min-width:86px;text-align:center;font-weight:700}',
      '.rx-busca{display:flex;gap:8px}',
      '.rx-busca input{flex:1;min-height:36px;border-radius:10px;border:1px solid var(--rx-linha);background:#0b1628;color:var(--rx-txt);padding:0 10px;font-size:14px}',
      '.rx-busca button{min-height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--rx-azul);background:transparent;color:var(--rx-txt);font-size:14px;cursor:pointer}',
      '.rx-msg{font-size:13px;color:#f0b8a8;min-height:0}',
      '.rx-pal{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;align-items:center}',
      '.rx-orig{grid-row:span 3;font-size:44px;line-height:1.1;color:var(--rx-ouro);font-family:"Gentium Plus","Noto Serif","Cardo",serif;padding-right:14px;border-right:1px solid var(--rx-linha)}',
      '.rx-orig.heb{font-family:"Noto Sans Hebrew","Frank Ruhl Libre","David",serif}',
      '.rx-tr{font-family:"Playfair Display",Georgia,serif;font-size:20px;font-style:italic;color:var(--rx-txt)}',
      '.rx-strong{font-size:13px;color:var(--rx-sub);font-weight:700;letter-spacing:.5px}',
      '.rx-gl{font-size:16px;color:var(--rx-txt)}',
      '.rx-rot{font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--rx-azul);margin:0 0 6px}',
      '.rx-trad{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}',
      '.rx-tile{border:1px solid var(--rx-linha);border-radius:10px;padding:8px 10px;min-height:52px;box-sizing:border-box}',
      '.rx-tile b{display:block;font-size:12px;color:var(--rx-sub);font-weight:600;line-height:1.3}',
      '.rx-tile span{display:block;font-size:17px;color:var(--rx-txt);font-weight:700;margin-top:2px}',
      '.rx-tile.vazio{display:grid;place-items:center;color:var(--rx-sub);font-size:14px;font-style:italic}',
      '.rx-mapa{display:grid;grid-template-columns:repeat(13,1fr);grid-auto-rows:44px;gap:6px}',
      '.rx-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}',
      '.rx-chip{border:1px solid var(--rx-linha);border-radius:999px;padding:0 12px;min-height:36px;font-size:14px;color:var(--rx-txt);background:transparent;cursor:pointer}',
      '.rx-chip.on{border-color:var(--rx-ouro);color:var(--rx-ouro)}',
      '.rx-liv{font-size:12px;font-weight:700;text-align:center;border-radius:6px;min-height:0;display:grid;place-items:center;background:rgba(255,255,255,.06);color:var(--rx-sub);border:0}',
      '.rx-liv.nt{background:rgba(232,194,106,.08)}',
      '.rx-liv.tem{background:rgba(232,194,106,.55);color:#0b1628}',
      '.rx-rod{font-size:12px;color:var(--rx-sub);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center}',
      '.rx-prov{font-size:12px;font-weight:800;color:#0b1628;background:var(--rx-ouro);border-radius:6px;padding:2px 8px}',
      '.rx-vazio{font-size:14px;color:var(--rx-sub);line-height:1.5}'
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

  function versoAtual(){ return R.dados.versiculos[R.i]; }

  function traducaoDe(p){
    var t=p.traducoes||{}; return t.almeida || '';
  }

  function renderVerso(v){
    var texto=textoDoVerso(v.ref);
    if(!texto) return '<div class="rx-vazio">Texto do versículo indisponível agora. Abra de novo com a internet ligada.</div>';
    var alvos={};
    (v.palavras||[]).forEach(function(p,idx){ var k=norm(traducaoDe(p)); if(k && !(k in alvos)) alvos[k]=idx; });
    var partes=texto.split(/(\s+)/).map(function(tok){
      var k=norm(tok);
      if(k && (k in alvos)) return '<button class="rx-w'+(alvos[k]===R.p?' on':'')+'" data-p="'+alvos[k]+'">'+esc(tok)+'</button>';
      return esc(tok);
    });
    return partes.join('');
  }

  function renderChips(v){
    if(!v.palavras || !v.palavras.length) return '';
    return '<div class="rx-chips">'+v.palavras.map(function(p,i){
      return '<button class="rx-w rx-chip'+(i===R.p?' on':'')+'" data-p="'+i+'" lang="'+(v.lingua==='hebraico'?'he':'el')+'">'+esc(p.translit)+'</button>';
    }).join('')+'</div>';
  }

  function renderPalavra(v){
    if(!v.palavras || !v.palavras.length) return '<div class="rx-vazio">Palavras deste versículo ainda não carregadas. Aguardam os dados do STEPBible.</div>';
    var p=v.palavras[R.p] || v.palavras[0];
    var heb=v.lingua==='hebraico';
    var t=p.traducoes||{};
    var tiles=[
      ['Almeida', t.almeida],
      ['NVI', t.nvi]
    ].map(function(x){ return x[1]
      ? '<div class="rx-tile"><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span></div>'
      : '<div class="rx-tile vazio">em breve</div>'; }).join('')
      + '<div class="rx-tile vazio">em breve</div>';
    return ''
      +'<div class="rx-pal">'
      +  '<div class="rx-orig'+(heb?' heb':'')+'" lang="'+(heb?'he':'el')+'" dir="'+(heb?'rtl':'ltr')+'">'+esc(p.original)+'</div>'
      +  '<div class="rx-tr">'+esc(p.translit)+'</div>'
      +  '<div class="rx-strong">'+esc(p.strong)+'</div>'
      +  '<div class="rx-gl">'+esc(p.glosa)+' <span style="color:var(--rx-sub);font-size:12px">(tradução de apoio do RADAR)</span></div>'
      +'</div>'
      +'<div style="margin-top:10px"><div class="rx-rot">Como as Bíblias traduziram</div><div class="rx-trad">'+tiles+'</div></div>';
  }

  // Mapa de calor: SÓ contagem real. Enquanto não houver dado, nada é pintado nem numerado.
  function renderMapa(v){
    var p=(v.palavras||[])[R.p];
    var cont = p && p.contagemPorLivro ? p.contagemPorLivro : null;
    var livros=[];
    var abrev=R.bib ? R.bib.map(function(b){ return {nome:b.name, ab:b.abbrev}; }) : [];
    abrev.forEach(function(b){ livros.push(b); });
    var cells=livros.map(function(b,i){
      var n = cont && cont[b.nome] != null ? cont[b.nome] : null;
      var cls='rx-liv'+(i>=39?' nt':'')+(n>0?' tem':'');
      var tit = n==null ? 'aguardando dados' : (n+' ocorrência(s)');
      return '<div class="'+cls+'" title="'+esc(b.nome+': '+tit)+'">'+esc(b.ab.toUpperCase())+'</div>';
    }).join('');
    var legenda = cont
      ? 'Contagem real por livro (AT: cinza, NT: dourado). Destacados = com ocorrência.'
      : 'Contagem por livro aguardando os dados do STEPBible. Nada é mostrado como número antes disso.';
    return '<div class="rx-rot">Onde mais aparece</div><div class="rx-mapa">'+cells+'</div><div class="rx-hint" style="margin-top:6px">'+esc(legenda)+'</div>';
  }

  function render(){
    var corpo=document.getElementById('rx-corpo'); if(!corpo) return;
    var v=versoAtual(), N=R.dados.versiculos.length;
    var prov = (v.status && v.status!=='OK') || (v.palavras||[]).some(function(p){ return p.status==='PROVISÓRIO'; });
    corpo.innerHTML=''
      +'<div class="rx-card" style="flex:0 0 auto">'
      +  '<div class="rx-ref">'+esc(v.ref)+'</div>'
      +  '<div class="rx-verso">'+renderVerso(v)+'</div>'
      +  '<div class="rx-hint">Toque numa palavra destacada para ver o original.</div>'
      +  '<div class="rx-nav" style="margin-top:8px">'
      +    '<button class="rx-btn" id="rx-ant" aria-label="Versículo anterior"'+(R.i===0?' disabled':'')+'>‹</button>'
      +    '<div class="rx-pag">'+(R.i+1)+' de '+N+'</div>'
      +    '<button class="rx-btn" id="rx-prox" aria-label="Próximo versículo"'+(R.i>=N-1?' disabled':'')+'>›</button>'
      +  '</div>'
      +  '<div class="rx-busca" style="margin-top:8px"><input id="rx-q" list="rx-refs" placeholder="Buscar referência (ex.: João 3:16)" aria-label="Buscar referência"><button id="rx-ir">Ir</button></div>'
      +  '<datalist id="rx-refs">'+R.dados.versiculos.map(function(x){return '<option value="'+esc(x.ref)+'">';}).join('')+'</datalist>'
      +  '<div class="rx-msg" id="rx-msg"></div>'
      +'</div>'
      +'<div class="rx-card" style="flex:0 0 auto">'+renderChips(v)+renderPalavra(v)+'</div>'
      +'<div class="rx-card" style="flex:1 1 auto;min-height:0">'+renderMapa(v)+'</div>'
      +'<div class="rx-rod rx-card" style="flex:0 0 auto;padding:8px 12px">'
      +  '<span>'+esc(R.dados.credito)+'</span>'
      +  (prov?'<span class="rx-prov">PROVISÓRIO: conferir com STEPBible</span>':'')
      +'</div>';
    ligar();
  }

  function ligar(){
    var ant=document.getElementById('rx-ant'), prox=document.getElementById('rx-prox');
    if(ant) ant.onclick=function(){ if(R.i>0){ R.i--; R.p=0; render(); } };
    if(prox) prox.onclick=function(){ if(R.i<R.dados.versiculos.length-1){ R.i++; R.p=0; render(); } };
    document.querySelectorAll('#rx-corpo .rx-w').forEach(function(b){
      b.onclick=function(){ R.p=parseInt(b.getAttribute('data-p'),10)||0; render(); };
    });
    var ir=document.getElementById('rx-ir'), q=document.getElementById('rx-q');
    function buscar(){
      var t=norm(q.value); var msg=document.getElementById('rx-msg');
      if(!t){ msg.textContent=''; return; }
      for(var i=0;i<R.dados.versiculos.length;i++){
        if(norm(R.dados.versiculos[i].ref)===t){ R.i=i; R.p=0; render(); return; }
      }
      msg.textContent='Só estão disponíveis os versículos do conjunto curado. Escolha um deles na lista.';
    }
    if(ir) ir.onclick=buscar;
    if(q) q.onkeydown=function(e){ if(e.key==='Enter') buscar(); };
  }

  function carregar(){
    var pRaiox = fetch('/raiox/versiculos.json').then(function(r){ return r.json(); });
    var pBib = (typeof bibData!=='undefined' && bibData) ? Promise.resolve(bibData)
      : fetch('/biblia.json').then(function(r){ return r.json(); });
    return Promise.all([pRaiox, pBib]).then(function(x){ R.dados=x[0]; R.bib=x[1]; });
  }

  window.abrirRaiox=function(){
    estilo();
    var tela=document.getElementById('tela-raiox'); if(!tela) return;
    tela.classList.add('ativa');
    var corpo=document.getElementById('rx-corpo');
    if(R.dados && R.bib){ render(); return; }
    if(corpo) corpo.innerHTML='<div class="rx-vazio" style="padding:16px">Carregando o Raio-X…</div>';
    carregar().then(function(){ render(); }).catch(function(){
      if(corpo) corpo.innerHTML='<div class="rx-vazio" style="padding:16px">Não consegui abrir agora. Verifique a internet.</div>';
    });
  };
})();
