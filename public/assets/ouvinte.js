// ══ O OUVINTE ORIGINAL (v2, 12/12/2026) ══════════════════════════════════════
// Ficha de campo: como os primeiros ouvintes entendiam a passagem.
// REGRAS DE CONTEÚDO (não mudar sem o Elias):
//  • Cada cartão tem FONTE e GRAU DE CERTEZA: fato | consenso | hipótese | a conferir.
//  • Inferência nunca aparece como fato.
//  • Medida convertida é aproximada e diz isso.
//  • A frase em destaque é trecho do próprio texto bíblico.
// Conteúdo em /ouvinte/passagens.json. Carregado sob demanda.
(function(){
  var O = { dados:null, atual:null };
  var CERT = {
    'fato':      {txt:'fato',       cor:'#3f8f55'},
    'consenso':  {txt:'consenso',   cor:'#4b7fb8'},
    'hipótese':  {txt:'hipótese',   cor:'#b8843a'},
    'hipotese':  {txt:'hipótese',   cor:'#b8843a'},
    'a conferir':{txt:'a conferir', cor:'#6f7a8c'}
  };
  // Ícones de linha fina (sem cruz). Um por tipo de cartão.
  var ICONE = {
    moeda:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><path d="M9.5 12h5"/>',
    distancia:'<path d="M12 21s-6-5.6-6-10.2A6 6 0 0 1 18 10.8C18 15.4 12 21 12 21z"/><circle cx="12" cy="10.8" r="2.2"/>',
    epoca:'<circle cx="9" cy="9" r="3.2"/><path d="M9 2.8v1.4M2.8 9h1.4M4.6 4.6l1 1M13.4 4.6l-1 1M7 19h10a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 7 19z"/>',
    costume:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6M9 11h4"/>',
    texto:'<path d="M4 5a2 2 0 0 1 2-2h5v17H6a2 2 0 0 1-2-2z"/><path d="M20 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 0 2-2z"/>',
    hipotese:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 1-1 1.7"/><path d="M12 17h.01"/>'
  };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }

  function estilo(){
    if(document.getElementById('ouvinte-css')) return;
    var st=document.createElement('style'); st.id='ouvinte-css';
    st.textContent=[
      '#tela-ouvinte{--ov-ouro:#e8c26a;--ov-txt:#f3ede0;--ov-sub:#b4bfd0;--ov-linha:rgba(232,194,106,.22);--ov-card:#1b1d24;background:radial-gradient(120% 55% at 50% 0%,#2a2014 0%,#120f0a 70%)}',
      '#ov-corpo{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:10px 14px max(10px,env(safe-area-inset-bottom));box-sizing:border-box;overflow:hidden}',
      '.ov-cab{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;border-bottom:1px solid var(--ov-linha);padding-bottom:8px}',
      '.ov-cab-rot{font-size:13px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:var(--ov-ouro)}',
      '.ov-cab-tit{font-family:"Playfair Display",Georgia,serif;font-size:28px;font-weight:800;color:var(--ov-txt);line-height:1.15;margin-top:2px}',
      '.ov-cab-ref{font-size:15px;color:var(--ov-sub);margin-top:2px;text-align:right}',
      '.ov-escolha{flex:1;min-height:0;display:grid;grid-template-rows:repeat(3,minmax(0,1fr));gap:10px}',
      '.ov-item{display:flex;flex-direction:column;justify-content:center;text-align:left;background:var(--ov-card);border:1px solid var(--ov-linha);border-radius:14px;padding:16px 18px;min-height:72px;box-sizing:border-box;color:inherit;font:inherit;cursor:pointer}',
      '.ov-item:focus-visible,.ov-fonte:focus-visible,.ov-voltar:focus-visible{outline:2px solid #fff;outline-offset:2px}',
      '.ov-item b{font-family:"Playfair Display",Georgia,serif;font-size:24px;color:var(--ov-txt)}',
      '.ov-item span{font-size:15px;color:var(--ov-sub);margin-top:4px}',
      '#ov-corpo .ov-cards{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:minmax(0,1fr) minmax(0,1fr);gap:10px}',
      '.ov-card{background:var(--ov-card);border:1px solid var(--ov-linha);border-radius:14px;padding:14px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;min-height:0;overflow:hidden}',
      '.ov-card-top{display:flex;align-items:center;gap:10px}',
      '.ov-card-ico{width:40px;height:40px;flex:0 0 40px;border-radius:10px;border:1px solid var(--ov-linha);display:grid;place-items:center}',
      '.ov-card-ico svg{width:24px;height:24px;fill:none;stroke:var(--ov-ouro);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}',
      '.ov-card-rot{font-size:13px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:var(--ov-ouro)}',
      '.ov-frase{font-family:"Playfair Display",Georgia,serif;font-size:21px;font-style:italic;color:var(--ov-txt);line-height:1.25;border-left:3px solid var(--ov-ouro);padding-left:10px}',
      '.ov-card-tex{font-size:16px;line-height:1.5;color:var(--ov-txt)}',
      '.ov-card-nota{font-size:13px;line-height:1.4;color:var(--ov-sub);margin-top:auto}',
      '.ov-rod{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
      '.ov-cert{font-size:13px;font-weight:800;border-radius:999px;padding:3px 10px;color:#fff;min-height:26px;display:inline-flex;align-items:center}',
      '.ov-fonte{font-size:13px;color:var(--ov-ouro);text-decoration:none;border:1px solid var(--ov-ouro);border-radius:999px;padding:3px 10px;min-height:32px;display:inline-flex;align-items:center}',
      '.ov-voltar{min-height:40px;padding:0 16px;border-radius:10px;border:1px solid var(--ov-ouro);background:transparent;color:var(--ov-ouro);font-size:15px;cursor:pointer;}',
      '.ov-cab-dir{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:flex-end}',
      '.ov-vazio{font-size:15px;color:var(--ov-sub);line-height:1.5}',
      '.ov-corpo-c{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:8px}',
      '@media (min-height:1100px){.ov-card{padding:18px 20px;gap:12px}.ov-card-ico{width:52px;height:52px;flex-basis:52px}.ov-card-ico svg{width:32px;height:32px}.ov-card-rot{font-size:15px}.ov-frase{font-size:28px}.ov-card-tex{font-size:19px;line-height:1.55}.ov-card-nota{font-size:14px}.ov-fonte,.ov-cert{font-size:14px}}',
      '@media (max-height:820px){#ov-corpo{gap:6px;padding:8px 12px}.ov-cab{padding-bottom:6px}.ov-cab-tit{font-size:24px}.ov-cards{gap:8px}.ov-card{padding:8px 12px;gap:5px}.ov-card-ico{width:34px;height:34px;flex-basis:34px}.ov-card-ico svg{width:20px;height:20px}.ov-frase{font-size:18px}.ov-card-tex{font-size:15px;line-height:1.4}.ov-card-nota{font-size:13px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function certeza(c){
    var k=CERT[(c||'').toLowerCase()] || CERT['a conferir'];
    return '<span class="ov-cert" style="background:'+k.cor+'">'+esc(k.txt)+'</span>';
  }
  function icone(tipo){
    var p=ICONE[tipo] || ICONE.texto;
    return '<span class="ov-card-ico"><svg viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg></span>';
  }

  function telaEscolha(){
    var corpo=document.getElementById('ov-corpo');
    var lista=O.dados.passagens.map(function(p,i){
      return '<button class="ov-item" data-i="'+i+'"><b>'+esc(p.titulo)+'</b><span>'+esc(p.referencia)+' · '+p.cartoes.length+' cartões de contexto</span></button>';
    }).join('');
    corpo.innerHTML=''
      +'<div class="ov-cab"><div><div class="ov-cab-rot">Ficha de campo</div><div class="ov-cab-tit">O Ouvinte Original</div></div>'
      +'<div class="ov-cab-ref">Escolha uma passagem</div></div>'
      +'<div class="ov-escolha">'+lista+'</div>';
    corpo.querySelectorAll('.ov-item').forEach(function(b){
      b.onclick=function(){ O.atual=O.dados.passagens[parseInt(b.getAttribute('data-i'),10)]; telaFicha(); };
    });
  }

  function telaFicha(){
    var corpo=document.getElementById('ov-corpo'), p=O.atual;
    var cards=p.cartoes.map(function(c){
      var fontes=(c.fontes||[]).map(function(f){
        return '<a class="ov-fonte" href="'+esc(f.url)+'" target="_blank" rel="noopener">'+esc(f.nome)+'</a>';
      }).join('');
      return '<article class="ov-card">'
        +'<div class="ov-card-top">'+icone(c.tipo)+'<div class="ov-card-rot">'+esc(c.titulo||'')+'</div></div>'
        +'<div class="ov-corpo-c">'+(c.frase?'<div class="ov-frase">'+esc(c.frase)+'</div>':'')+'<div class="ov-card-tex">'+esc(c.texto)+'</div></div>'
        +'<div class="ov-rod">'+certeza(c.certeza)+fontes+'</div>'
        +(c.nota?'<div class="ov-card-nota">'+esc(c.nota)+'</div>':'')
        +'</article>';
    }).join('');
    corpo.innerHTML=''
      +'<div class="ov-cab"><div><div class="ov-cab-rot">Ficha de campo</div><div class="ov-cab-tit">'+esc(p.titulo)+'</div></div>'
      +'<div class="ov-cab-dir"><div class="ov-cab-ref">'+esc(p.referencia)+'</div><button class="ov-voltar" id="ov-escolher">‹ Outras passagens</button></div></div>'
      +'<div class="ov-cards">'+cards+'</div>';
    document.getElementById('ov-escolher').onclick=telaEscolha;
  }

  function carregar(){
    return fetch('/ouvinte/passagens.json').then(function(r){ return r.json(); }).then(function(d){ O.dados=d; });
  }

  window.abrirOuvinte=function(){
    estilo();
    var tela=document.getElementById('tela-ouvinte'); if(!tela) return;
    tela.classList.add('ativa');
    var corpo=document.getElementById('ov-corpo');
    if(O.dados){ O.atual ? telaFicha() : telaEscolha(); return; }
    corpo.innerHTML='<div class="ov-vazio" style="padding:16px">Carregando…</div>';
    carregar().then(function(){ telaEscolha(); }).catch(function(){
      corpo.innerHTML='<div class="ov-vazio" style="padding:16px">Não consegui abrir agora. Verifique a internet.</div>';
    });
  };
})();
