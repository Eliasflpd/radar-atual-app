// ══ DETETIVE DAS ESCRITURAS (01/12/2026) ═════════════════════════════════════
// Um mistério bíblico: as pistas vão abrindo uma a uma até a pessoa (ou a classe,
// pelo telão) descobrir quem é. Quanto menos pistas, mais pontos.
// REGRAS: cada pista resume um versículo e mostra a referência; o texto da
// Almeida sai do /biblia.json do app (nunca digitado à mão).
// Conteúdo em /detetive/casos.json. Carrega só quando a pessoa abre.
(function(){
  var D = { dados:null, caso:null, abertas:1, fim:false, escolha:null, telao:false };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function livro(ab){ if(typeof bibData==='undefined' || !bibData) return null; for(var i=0;i<bibData.length;i++) if(bibData[i].abbrev.toLowerCase()===ab) return {li:i,b:bibData[i]}; return null; }
  function verso(ab,c,v){ var L=livro(ab); if(!L) return ''; var cap=L.b.chapters[c-1]; return (cap && cap[v-1]) || ''; }
  function nomeRef(ab,c,de,ate){ var L=livro(ab); return (L?L.b.name:ab)+' '+c+':'+de+(ate&&ate!==de?'-'+ate:''); }
  function feitos(){ try{ return JSON.parse(localStorage.getItem('radar_detetive')||'{}'); }catch(e){ return {}; } }
  function marcarFeito(id,pts){ try{ var f=feitos(); if(!(id in f) || pts>f[id]) f[id]=pts; localStorage.setItem('radar_detetive',JSON.stringify(f)); }catch(e){} }

  function estilo(){
    if(document.getElementById('detetive-css')) return;
    var st=document.createElement('style'); st.id='detetive-css';
    st.textContent=[
      '#tela-detetive{--dt-papel:#fbf8f1;--dt-tinta:#1d2533;--dt-sub:#5d6573;--dt-linha:#d9cfbb;--dt-ouro:#a8842f;--dt-azul:#16294a;background:var(--dt-papel)!important;color:var(--dt-tinta)}',
      '#tela-detetive .std-header{background:var(--dt-azul)}',
      '#tela-detetive .std-titulo{color:#fff!important}#tela-detetive .std-sub{color:#d9c79a!important}#tela-detetive .std-back{color:#fff}',
      '#dt-corpo{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:18px 16px 96px}',
      '.dt-folha{max-width:820px;margin:0 auto}',
      '.dt-intro{font-size:15px;line-height:1.55;color:var(--dt-sub);margin-bottom:16px}',
      '.dt-lista{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}',
      '.dt-card{text-align:left;background:#fff;border:1px solid var(--dt-linha);border-radius:8px;padding:16px;font-family:inherit;color:inherit;cursor:pointer;min-height:96px}',
      '.dt-card b{display:block;font-family:"Playfair Display",Georgia,serif;font-size:20px;margin:4px 0 6px}',
      '.dt-card small{font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--dt-ouro)}',
      '.dt-card span{font-size:13.5px;color:var(--dt-sub)}',
      '.dt-tit{font-family:"Playfair Display",Georgia,serif;font-size:28px;font-weight:900;margin:2px 0 4px;color:var(--dt-azul)}',
      '.dt-placar{font-size:14px;color:var(--dt-sub);margin-bottom:14px}',
      '.dt-pista{background:#fff;border:1px solid var(--dt-linha);border-left:4px solid var(--dt-ouro);border-radius:8px;padding:14px 16px;margin-bottom:10px}',
      '.dt-pista-n{font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--dt-ouro)}',
      '.dt-pista p{font-size:19px;line-height:1.5;margin:6px 0 4px}',
      '.dt-ver{background:none;border:none;color:var(--dt-azul);font-weight:700;font-size:14px;font-family:inherit;padding:6px 0;cursor:pointer;text-decoration:underline;min-height:36px}',
      '.dt-verso{font-family:Georgia,serif;font-size:16px;line-height:1.6;color:#3a4250;background:#f6f1e6;border-radius:6px;padding:10px 12px;margin-top:6px}',
      '.dt-verso b{display:block;font-family:inherit;font-size:13px;color:var(--dt-ouro);margin-bottom:4px}',
      '.dt-mais{width:100%;min-height:50px;border:2px dashed var(--dt-ouro);background:none;color:var(--dt-azul);border-radius:8px;font-weight:800;font-size:16px;font-family:inherit;cursor:pointer;margin:4px 0 16px}',
      '.dt-perg{font-size:17px;font-weight:800;margin:6px 0 10px}',
      '.dt-ops{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '.dt-op{min-height:56px;border:1px solid var(--dt-azul);background:#fff;color:var(--dt-azul);border-radius:8px;font-weight:800;font-size:17px;font-family:inherit;cursor:pointer}',
      '.dt-op.certo{background:#2f6b3a;border-color:#2f6b3a;color:#fff}',
      '.dt-op.errado{background:#8b2e3c;border-color:#8b2e3c;color:#fff}',
      '.dt-op:disabled{cursor:default}',
      '.dt-res{margin-top:18px;background:#fff;border:2px solid var(--dt-ouro);border-radius:10px;padding:16px}',
      '.dt-res h3{font-family:"Playfair Display",Georgia,serif;font-size:24px;margin:0 0 6px;color:var(--dt-azul)}',
      '.dt-res p{font-size:16px;line-height:1.55;margin:0 0 10px}',
      '.dt-acoes{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}',
      '.dt-btn{flex:1 1 180px;min-height:48px;border-radius:8px;border:1px solid var(--dt-azul);background:var(--dt-azul);color:#fff;font-weight:800;font-size:15px;font-family:inherit;cursor:pointer}',
      '.dt-btn.sec{background:#fff;color:var(--dt-azul)}',
      '.dt-telao-btn{float:right;min-height:40px;border:1px solid var(--dt-linha);background:#fff;border-radius:999px;padding:8px 14px;font-weight:700;font-size:14px;font-family:inherit;color:var(--dt-azul);cursor:pointer}',
      /* modo telão: tudo maior, para a classe ler de longe */
      '#tela-detetive.telao .dt-folha{max-width:1200px}',
      '#tela-detetive.telao .dt-tit{font-size:44px}',
      '#tela-detetive.telao .dt-pista p{font-size:32px}',
      '#tela-detetive.telao .dt-op{font-size:28px;min-height:84px}',
      '#tela-detetive.telao .dt-perg{font-size:28px}',
      '#tela-detetive.telao .dt-verso{font-size:24px}',
      '#tela-detetive.telao .dt-mais{font-size:24px;min-height:70px}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function carregar(cb){
    var falta=2, pronto=function(){ if(--falta===0) cb(); };
    if(D.dados) pronto(); else fetch('/detetive/casos.json').then(function(r){return r.json();}).then(function(d){D.dados=d;pronto();}).catch(function(){pronto();});
    if(bibData) pronto(); else fetch('/biblia.json').then(function(r){return r.json();}).then(function(d){bibData=d;pronto();}).catch(function(){pronto();});
  }

  function lista(){
    var corpo=document.getElementById('dt-corpo');
    if(!D.dados || !bibData){ corpo.innerHTML='<div class="dt-folha"><p>Não consegui abrir agora. Verifique a internet e tente de novo.</p></div>'; return; }
    D.caso=null;
    document.getElementById('dt-sub').textContent='Escolha um mistério';
    var f=feitos();
    var h='<div class="dt-folha"><div class="dt-intro">As pistas abrem uma de cada vez. Descubra quem é com o menor número de pistas: quanto menos pistas, mais pontos. Dá para jogar com a classe no telão.</div><div class="dt-lista">';
    D.dados.casos.forEach(function(c,i){
      var ok=(c.id in f);
      h+='<button class="dt-card" onclick="detetiveAbrir(\''+esc(c.id)+'\')"><small>Mistério '+(i+1)+(ok?' · resolvido ('+f[c.id]+' pts)':'')+'</small><b>'+esc(c.titulo)+'</b><span>'+c.pistas.length+' pistas · quem é?</span></button>';
    });
    corpo.innerHTML=h+'</div></div>'; corpo.scrollTop=0;
  }

  function pontos(){ return Math.max(1, D.caso.pistas.length - D.abertas + 1); }

  function render(){
    var c=D.caso, corpo=document.getElementById('dt-corpo');
    document.getElementById('dt-sub').textContent=c.titulo;
    var h='<div class="dt-folha"><button class="dt-telao-btn" onclick="detetiveTelao()">'+(D.telao?'Tamanho normal':'📺 Modo telão')+'</button>'
      +'<div class="dt-tit">Quem sou eu?</div>'
      +'<div class="dt-placar">'+(D.fim?'Mistério encerrado':'Pista '+D.abertas+' de '+c.pistas.length+' · vale <b>'+pontos()+'</b> ponto'+(pontos()>1?'s':'')+' se acertar agora')+'</div>';
    c.pistas.slice(0, D.fim?c.pistas.length:D.abertas).forEach(function(p,i){
      h+='<div class="dt-pista"><div class="dt-pista-n">Pista '+(i+1)+'</div><p>'+esc(p.txt)+'</p>'
        +(D.fim?'<button class="dt-ver" onclick="detetiveVerso(this,\''+esc(p.lv)+'\','+p.c+','+p.v+')">ver o versículo ('+esc(nomeRef(p.lv,p.c,p.v))+')</button>':'')+'</div>';
    });
    if(!D.fim && D.abertas<c.pistas.length) h+='<button class="dt-mais" onclick="detetiveMais()">🔎 Abrir mais uma pista</button>';
    h+='<div class="dt-perg">Quem é?</div><div class="dt-ops">'+c.opcoes.map(function(o){
      var cls=''; if(D.fim){ if(o===c.resposta) cls=' certo'; else if(o===D.escolha) cls=' errado'; }
      return '<button class="dt-op'+cls+'"'+(D.fim?' disabled':'')+' onclick="detetiveEscolher(\''+esc(o).replace(/'/g,"\\'")+'\')">'+esc(o)+'</button>';
    }).join('')+'</div>';
    if(D.fim){
      var acertou=(D.escolha===c.resposta);
      var f=c.fecho, ps=''; for(var v=f.de; v<=f.ate; v++){ var t=verso(f.lv,f.c,v); if(t) ps+='<sup>'+v+'</sup> '+esc(t)+' '; }
      h+='<div class="dt-res"><h3>'+(acertou?'🎉 Acertou! Era '+esc(c.resposta):(D.escolha?'Era '+esc(c.resposta):'A resposta: '+esc(c.resposta)))+'</h3>'
        +(acertou?'<p>Você descobriu com '+D.abertas+' pista'+(D.abertas>1?'s':'')+' e ganhou <b>'+D.ganhos+' ponto'+(D.ganhos>1?'s':'')+'</b>.</p>':'')
        +'<div class="dt-verso"><b>Para ler: '+esc(nomeRef(f.lv,f.c,f.de,f.ate))+'</b>'+ps+'</div></div>';
      var idx=D.dados.casos.indexOf(c), prox=D.dados.casos[idx+1];
      h+='<div class="dt-acoes">'+(prox?'<button class="dt-btn" onclick="detetiveAbrir(\''+esc(prox.id)+'\')">Próximo mistério ›</button>':'')
        +'<button class="dt-btn sec" onclick="detetiveAbrir(\''+esc(c.id)+'\')">Jogar de novo</button>'
        +'<button class="dt-btn sec" onclick="detetiveLista()">Todos os mistérios</button></div>';
    }
    corpo.innerHTML=h+'</div>';
  }

  window.abrirDetetive=function(){
    estilo(); mostrarTela('tela-detetive');
    document.getElementById('dt-corpo').innerHTML='<div class="dt-folha"><p style="text-align:center;color:#5d6573">Abrindo…</p></div>';
    carregar(lista);
  };
  window.detetiveAbrir=function(id){
    D.dados.casos.forEach(function(c){ if(c.id===id) D.caso=c; });
    D.abertas=1; D.fim=false; D.escolha=null; D.ganhos=0;
    render(); document.getElementById('dt-corpo').scrollTop=0;
  };
  window.detetiveMais=function(){ if(D.abertas<D.caso.pistas.length){ D.abertas++; render(); } };
  window.detetiveEscolher=function(o){
    if(D.fim) return;
    D.escolha=o; D.fim=true;
    if(o===D.caso.resposta){ D.ganhos=pontos(); marcarFeito(D.caso.id,D.ganhos); }
    render();
    setTimeout(function(){ var r=document.querySelector('.dt-res'); if(r) r.scrollIntoView({block:'center',behavior:'smooth'}); },50);
  };
  window.detetiveVerso=function(btn,ab,c,v){
    var box=btn.nextElementSibling;
    if(box && box.classList.contains('dt-verso')){ box.remove(); return; }
    var d=document.createElement('div'); d.className='dt-verso';
    // o versículo só aparece no fim: durante o jogo ele entregaria a resposta
    d.innerHTML='<b>'+esc(nomeRef(ab,c,v))+'</b>'+esc(verso(ab,c,v));
    btn.parentNode.insertBefore(d, btn.nextSibling);
  };
  window.detetiveTelao=function(){ D.telao=!D.telao; document.getElementById('tela-detetive').classList.toggle('telao',D.telao); render(); };
  window.detetiveLista=function(){ lista(); };
  window.detetiveVoltar=function(){ if(D.caso) lista(); else voltarHome(); };
})();
