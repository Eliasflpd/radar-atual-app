// ══ JORNAL DE JERUSALÉM (30/11/2026) ═════════════════════════════════════════
// Os acontecimentos da Bíblia contados como notícia de jornal da época.
// REGRAS DE CONTEÚDO (não mudar sem o Elias):
//  • O TEXTO BÍBLICO sai sempre da Almeida do próprio app (/biblia.json), pela
//    referência — nunca digitado à mão. Fica numa caixa separada.
//  • A REPORTAGEM só reconta o que o texto diz; não inventa falas.
//  • "O que diziam nas ruas" = falas que ESTÃO na Bíblia, com a referência.
//  • A AMBIENTAÇÃO HISTÓRICA traz fonte e grau de certeza em cada item
//    (bem estabelecido / aceito pela maioria / interpretação / hipótese).
// Conteúdo em /jornal/edicoes.json. Carregado só quando a pessoa abre o módulo.
(function(){
  var J = { dados:null, atual:null };
  var GRAU_COR = { fato:'#2f6b3a', consenso:'#2c5a85', interpretacao:'#8a5a12', hipotese:'#8b2e3c' };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function livro(ab){ if(typeof bibData==='undefined' || !bibData) return null; for(var i=0;i<bibData.length;i++) if(bibData[i].abbrev.toLowerCase()===ab) return {li:i,b:bibData[i]}; return null; }
  function verso(ab,c,v){ var L=livro(ab); if(!L) return ''; var cap=L.b.chapters[c-1]; return (cap && cap[v-1]) || ''; }
  function nomeRef(ab,c,de,ate){ var L=livro(ab); var n=L?L.b.name:ab; return n+' '+c+':'+de+(ate&&ate!==de?'-'+ate:''); }

  function estilo(){
    if(document.getElementById('jornal-css')) return;
    var st=document.createElement('style'); st.id='jornal-css';
    st.textContent=[
      '#tela-jornal{--jn-papel:#fbf8f1;--jn-tinta:#1d2533;--jn-sub:#5d6573;--jn-linha:#d9cfbb;--jn-ouro:#a8842f;--jn-azul:#16294a;background:var(--jn-papel)!important;color:var(--jn-tinta)}',
      '#tela-jornal .std-header{background:var(--jn-azul)}',
      '#tela-jornal .std-titulo{color:#fff!important}#tela-jornal .std-sub{color:#d9c79a!important}#tela-jornal .std-back{color:#fff}',
      '#jn-corpo{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:18px 16px 96px}',
      '.jn-folha{max-width:760px;margin:0 auto}',
      '.jn-cab{text-align:center;border-bottom:3px double var(--jn-tinta);padding-bottom:10px;margin-bottom:6px}',
      '.jn-cab-nome{font-family:"Playfair Display",Georgia,serif;font-weight:900;font-size:30px;letter-spacing:.5px;line-height:1.1;color:var(--jn-azul)}',
      '.jn-cab-lema{font-size:12px;color:var(--jn-sub);font-style:italic;margin-top:4px}',
      '.jn-faixa{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;font-weight:700;color:var(--jn-sub);text-transform:uppercase;letter-spacing:1px;border-bottom:1px solid var(--jn-tinta);padding:6px 0;margin-bottom:16px}',
      '.jn-aviso{font-size:13px;line-height:1.55;color:var(--jn-sub);background:#f3eddf;border-left:3px solid var(--jn-ouro);padding:10px 12px;border-radius:4px;margin-bottom:16px}',
      '.jn-lista{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}',
      '.jn-card{display:block;width:100%;text-align:left;background:#fff;border:1px solid var(--jn-linha);border-radius:6px;padding:16px;cursor:pointer;font-family:inherit;color:inherit;min-height:44px}',
      '.jn-card:active{background:#f6f1e6}',
      '.jn-card-ed{font-size:11.5px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--jn-ouro)}',
      '.jn-card-man{font-family:"Playfair Display",Georgia,serif;font-size:21px;font-weight:800;line-height:1.2;margin:6px 0 8px;color:var(--jn-tinta)}',
      '.jn-card-fina{font-size:14px;line-height:1.5;color:var(--jn-sub)}',
      '.jn-secao{font-size:12px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:var(--jn-ouro)}',
      '.jn-man{font-family:"Playfair Display",Georgia,serif;font-size:32px;font-weight:900;line-height:1.12;margin:6px 0 10px;color:var(--jn-tinta)}',
      '.jn-fina{font-size:17px;line-height:1.5;color:#3a4250;font-style:italic;border-bottom:1px solid var(--jn-linha);padding-bottom:14px}',
      '.jn-onde{font-size:13px;color:var(--jn-sub);margin:10px 0 16px}',
      '.jn-rot{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--jn-azul);margin:22px 0 10px}',
      '.jn-rot:after{content:"";flex:1;height:1px;background:var(--jn-linha)}',
      '.jn-rep p{font-size:17px;line-height:1.7;margin:0 0 12px;text-align:justify;hyphens:auto}',
      '.jn-rep p:first-child:first-letter{font-family:"Playfair Display",Georgia,serif;float:left;font-size:52px;line-height:.9;padding:4px 8px 0 0;color:var(--jn-azul);font-weight:900}',
      '.jn-nota{font-size:12.5px;color:var(--jn-sub);font-style:italic}',
      '.jn-bib{background:#fff;border:1px solid var(--jn-linha);border-left:4px solid var(--jn-ouro);border-radius:6px;padding:14px 16px;margin-bottom:10px}',
      '.jn-bib-ref{font-size:13px;font-weight:800;color:var(--jn-ouro);margin-bottom:6px}',
      '.jn-bib p{font-family:Georgia,serif;font-size:17px;line-height:1.65;margin:0 0 6px}',
      '.jn-bib sup{font-size:11px;color:var(--jn-ouro);font-weight:700;margin-right:3px}',
      '.jn-bib-ler{margin-top:6px;background:none;border:1px solid var(--jn-linha);border-radius:999px;padding:8px 14px;font-weight:700;font-size:13.5px;font-family:inherit;color:var(--jn-azul);cursor:pointer;min-height:38px}',
      '.jn-rua{border-top:1px dashed var(--jn-linha);padding:12px 0}',
      '.jn-rua:first-child{border-top:none}',
      '.jn-rua q{display:block;font-family:Georgia,serif;font-size:18px;line-height:1.55;quotes:"\\201C" "\\201D"}',
      '.jn-rua-quem{font-size:13px;color:var(--jn-sub);margin-top:5px}',
      '.jn-hist{background:#fff;border:1px solid var(--jn-linha);border-radius:6px;padding:13px 15px;margin-bottom:10px}',
      '.jn-grau{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#fff;border-radius:4px;padding:3px 7px;margin-bottom:7px}',
      '.jn-hist p{font-size:15.5px;line-height:1.6;margin:0}',
      '.jn-fonte{font-size:13px;color:var(--jn-sub);margin-top:7px}',
      '.jn-perg{margin:0;padding-left:22px}',
      '.jn-perg li{font-size:16px;line-height:1.55;margin-bottom:8px}',
      '.jn-acoes{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}',
      '.jn-btn{flex:1 1 200px;min-height:46px;border-radius:8px;border:1px solid var(--jn-azul);background:var(--jn-azul);color:#fff;font-weight:800;font-size:15px;font-family:inherit;cursor:pointer}',
      '.jn-btn.sec{background:#fff;color:var(--jn-azul)}',
      '@media (max-width:600px){.jn-rep p{text-align:left}}',
      '@media (min-width:700px){.jn-man{font-size:40px}.jn-cab-nome{font-size:38px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function carregar(cb){
    var falta=2, pronto=function(){ if(--falta===0) cb(); };
    if(J.dados) pronto(); else fetch('/jornal/edicoes.json').then(function(r){return r.json();}).then(function(d){J.dados=d;pronto();}).catch(function(){pronto();});
    if(bibData) pronto(); else fetch('/biblia.json').then(function(r){return r.json();}).then(function(d){bibData=d;pronto();}).catch(function(){pronto();});
  }

  function cabecalho(){
    return '<div class="jn-cab"><div class="jn-cab-nome">Jornal de Jerusalém</div>'
      +'<div class="jn-cab-lema">Os acontecimentos da Bíblia, contados como notícia</div></div>';
  }

  function lista(){
    var corpo=document.getElementById('jn-corpo');
    if(!J.dados || !bibData){ corpo.innerHTML='<div class="jn-folha"><p>Não consegui abrir o jornal agora. Verifique a internet e tente de novo.</p></div>'; return; }
    J.atual=null;
    document.getElementById('jn-sub').textContent='Escolha uma edição';
    var h='<div class="jn-folha">'+cabecalho()
      +'<div class="jn-faixa"><span>'+J.dados.edicoes.length+' edições</span><span>Texto bíblico: Almeida</span></div>'
      +'<div class="jn-aviso">'+esc(J.dados.aviso)+'</div><div class="jn-lista">';
    J.dados.edicoes.forEach(function(e){
      h+='<button class="jn-card" onclick="jornalAbrir(\''+esc(e.id)+'\')">'
        +'<div class="jn-card-ed">Edição '+e.numero+' · '+esc(e.secao)+'</div>'
        +'<div class="jn-card-man">'+esc(e.manchete)+'</div>'
        +'<div class="jn-card-fina">'+esc(e.epoca)+' · '+esc(e.local)+'</div></button>';
    });
    corpo.innerHTML=h+'</div></div>';
    corpo.scrollTop=0;
  }

  function edicao(id){
    var e=null; (J.dados.edicoes||[]).forEach(function(x){ if(x.id===id) e=x; });
    if(!e){ lista(); return; }
    J.atual=e;
    document.getElementById('jn-sub').textContent='Edição '+e.numero;
    var G=J.dados.graus||{};
    var h='<div class="jn-folha">'+cabecalho()
      +'<div class="jn-faixa"><span>Edição '+e.numero+'</span><span>'+esc(e.epoca)+'</span></div>'
      +'<div class="jn-secao">'+esc(e.secao)+'</div>'
      +'<h1 class="jn-man">'+esc(e.manchete)+'</h1>'
      +'<div class="jn-fina">'+esc(e.linhaFina)+'</div>'
      +'<div class="jn-onde">📍 '+esc(e.local)+' · '+esc(e.epoca)+'</div>';

    h+='<div class="jn-rot">📰 Reportagem</div><div class="jn-rep">'
      +e.reportagem.map(function(p){return '<p>'+esc(p)+'</p>';}).join('')
      +'</div><div class="jn-nota">A reportagem reconta o texto bíblico abaixo, sem acrescentar falas.</div>';

    h+='<div class="jn-rot">📜 O texto bíblico (Almeida)</div>';
    e.biblico.forEach(function(r){
      var ps=''; for(var v=r.de; v<=r.ate; v++){ var t=verso(r.lv,r.c,v); if(t) ps+='<p><sup>'+v+'</sup>'+esc(t)+'</p>'; }
      h+='<div class="jn-bib"><div class="jn-bib-ref">'+esc(nomeRef(r.lv,r.c,r.de,r.ate))+'</div>'+ps
        +'<button class="jn-bib-ler" onclick="jornalLer(\''+esc(r.lv)+'\','+r.c+','+r.de+')">Ler o capítulo inteiro ›</button></div>';
    });

    if(e.ruas && e.ruas.length){
      h+='<div class="jn-rot">🗣️ O que diziam nas ruas</div><div>';
      e.ruas.forEach(function(r){
        h+='<div class="jn-rua"><q>'+esc(verso(r.lv,r.c,r.v))+'</q><div class="jn-rua-quem">'+esc(r.quem)+' · '+esc(nomeRef(r.lv,r.c,r.v))+'</div></div>';
      });
      h+='</div><div class="jn-nota">Todas as falas acima estão na Bíblia, na referência indicada.</div>';
    }

    h+='<div class="jn-rot">🏛️ Ambientação histórica</div>';
    e.historia.forEach(function(x){
      h+='<div class="jn-hist"><span class="jn-grau" style="background:'+(GRAU_COR[x.grau]||'#555')+'">'+esc(G[x.grau]||x.grau)+'</span>'
        +'<p>'+esc(x.texto)+'</p><div class="jn-fonte">Fonte: '+esc(x.fonte)+'</div></div>';
    });

    if(e.perguntas && e.perguntas.length){
      h+='<div class="jn-rot">✍️ Para a classe</div><ol class="jn-perg">'+e.perguntas.map(function(p){return '<li>'+esc(p)+'</li>';}).join('')+'</ol>';
    }

    var idx=J.dados.edicoes.indexOf(e), prox=J.dados.edicoes[idx+1];
    h+='<div class="jn-acoes"><button class="jn-btn" onclick="jornalCompartilhar()">📤 Compartilhar edição</button>'
      +(prox?'<button class="jn-btn sec" onclick="jornalAbrir(\''+esc(prox.id)+'\')">Próxima edição ›</button>':'')
      +'<button class="jn-btn sec" onclick="jornalLista()">Todas as edições</button></div></div>';
    var corpo=document.getElementById('jn-corpo');
    corpo.innerHTML=h; corpo.scrollTop=0;
  }

  window.abrirJornal=function(){
    estilo();
    mostrarTela('tela-jornal');
    document.getElementById('jn-corpo').innerHTML='<div class="jn-folha"><p style="text-align:center;color:#5d6573">Abrindo o jornal…</p></div>';
    carregar(lista);
  };
  window.jornalAbrir=function(id){ edicao(id); };
  window.jornalLista=function(){ lista(); };
  window.jornalVoltar=function(){ if(J.atual) lista(); else voltarHome(); };
  window.jornalLer=function(ab,c,v){
    var L=livro(ab); if(!L) return;
    abrirBiblia();
    setTimeout(function(){
      bibMostrarVers(L.li,c-1);
      setTimeout(function(){ var el=document.getElementById('bv_'+L.li+'_'+(c-1)+'_'+(v-1)); if(el){ el.scrollIntoView({block:'center'}); el.classList.add('lig-flash'); setTimeout(function(){el.classList.remove('lig-flash');},1600); } },120);
    },60);
  };
  window.jornalCompartilhar=function(){
    var e=J.atual; if(!e) return;
    var refs=e.biblico.map(function(r){return nomeRef(r.lv,r.c,r.de,r.ate);}).join('; ');
    var txt='📰 JORNAL DE JERUSALÉM — Edição '+e.numero+'\n\n*'+e.manchete+'*\n'+e.linhaFina+'\n\n📍 '+e.local+' · '+e.epoca+'\n📜 Leia: '+refs+'\n\nNo app RADAR: https://radar-atual.vercel.app';
    if(navigator.share){ navigator.share({title:'Jornal de Jerusalém',text:txt}).catch(function(){}); }
    else { window.open('https://wa.me/?text='+encodeURIComponent(txt),'_blank'); }
  };
})();
