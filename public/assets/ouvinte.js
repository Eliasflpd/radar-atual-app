// ══ O OUVINTE ORIGINAL (12/12/2026) ══════════════════════════════════════════
// Ficha de campo: como os primeiros ouvintes entendiam a passagem.
// REGRAS DE CONTEÚDO (não mudar sem o Elias):
//  • Cada cartão tem FONTE e GRAU DE CERTEZA: fato | consenso | hipótese | a conferir.
//  • Inferência nunca aparece como fato.
//  • Medida convertida é estimativa e diz isso.
//  • Texto bíblico citado vem da referência; nada é digitado à mão.
// Conteúdo em /ouvinte/passagens.json. Carregado só quando a pessoa abre o módulo.
(function(){
  var O = { dados:null, atual:null };
  var CERTEZA = {
    fato:      {txt:'fato',       cor:'#3f8f55'},
    consenso:  {txt:'consenso',   cor:'#4b7fb8'},
    hipotese:  {txt:'hipótese',   cor:'#b8843a'},
    hipótese:  {txt:'hipótese',   cor:'#b8843a'},
    'a conferir': {txt:'a conferir', cor:'#7d8594'}
  };
  var ICONE = { moeda:'Moeda', distancia:'Distância e rota', epoca:'Época do ano e clima', costume:'Costume' };

  function esc(s){ return (s==null?'':String(s)).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }

  function estilo(){
    if(document.getElementById('ouvinte-css')) return;
    var st=document.createElement('style'); st.id='ouvinte-css';
    st.textContent=[
      '#tela-ouvinte{--ov-ouro:#e8c26a;--ov-txt:#f3ede0;--ov-sub:#9fb0c8;--ov-linha:rgba(255,255,255,.12);--ov-card:#1a1f2e;background:#120f0a}',
      '#ov-corpo{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:10px 14px max(12px,env(safe-area-inset-bottom));box-sizing:border-box;overflow:hidden}',
      '.ov-cab{border-bottom:1px solid var(--ov-linha);padding-bottom:8px}',
      '.ov-cab-rot{font-size:12px;font-weight:800;letter-spacing:2px;text-transform:uppercase;color:var(--ov-ouro)}',
      '.ov-cab-tit{font-family:"Playfair Display",Georgia,serif;font-size:26px;font-weight:800;color:var(--ov-txt);line-height:1.15;margin-top:2px}',
      '.ov-cab-ref{font-size:14px;color:var(--ov-sub);margin-top:2px}',
      '.ov-escolha{display:flex;flex-direction:column;gap:10px}',
      '.ov-item{display:block;width:100%;text-align:left;background:var(--ov-card);border:1px solid var(--ov-linha);border-radius:12px;padding:14px;min-height:64px;box-sizing:border-box;color:inherit;font:inherit;cursor:pointer}',
      '.ov-item b{display:block;font-family:"Playfair Display",Georgia,serif;font-size:20px;color:var(--ov-txt)}',
      '.ov-item span{font-size:14px;color:var(--ov-sub)}',
      '.ov-cards{flex:1;min-height:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:10px}',
      '.ov-card{background:var(--ov-card);border:1px solid var(--ov-linha);border-radius:12px;padding:12px;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;min-height:0;overflow:hidden}',
      '.ov-card-rot{font-size:12px;font-weight:800;letter-spacing:1.5px;text-transform:uppercase;color:var(--ov-ouro)}',
      '.ov-card-tex{font-size:15px;line-height:1.5;color:var(--ov-txt);flex:1;min-height:0;overflow:hidden}',
      '.ov-card-nota{font-size:12px;line-height:1.4;color:var(--ov-sub)}',
      '.ov-rod{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
      '.ov-cert{font-size:12px;font-weight:800;border-radius:999px;padding:3px 10px;color:#fff;letter-spacing:.3px}',
      '.ov-fonte{font-size:12px;color:var(--ov-ouro);text-decoration:none;border:1px solid var(--ov-ouro);border-radius:999px;padding:3px 10px;min-height:28px;display:inline-flex;align-items:center}',
      '.ov-voltar{min-height:40px;padding:0 14px;border-radius:10px;border:1px solid var(--ov-ouro);background:transparent;color:var(--ov-ouro);font-size:14px;cursor:pointer;align-self:flex-start}',
      '.ov-vazio{font-size:14px;color:var(--ov-sub);line-height:1.5}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function certeza(c){
    var k=CERTEZA[(c||'').toLowerCase()] || CERTEZA['a conferir'];
    return '<span class="ov-cert" style="background:'+k.cor+'">'+esc(k.txt)+'</span>';
  }

  function telaEscolha(){
    var corpo=document.getElementById('ov-corpo');
    var lista=O.dados.passagens.map(function(p,i){
      return '<button class="ov-item" data-i="'+i+'"><b>'+esc(p.titulo)+'</b><span>'+esc(p.referencia)+' · '+p.cartoes.length+' cartão(ões) de contexto</span></button>';
    }).join('');
    corpo.innerHTML=''
      +'<div class="ov-cab"><div class="ov-cab-rot">Ficha de campo</div><div class="ov-cab-tit">O Ouvinte Original</div>'
      +'<div class="ov-cab-ref">Escolha uma passagem e veja o mundo de quem a ouviu primeiro.</div></div>'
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
      return '<div class="ov-card">'
        +'<div class="ov-card-rot">'+esc(c.titulo || ICONE[c.tipo] || '')+'</div>'
        +'<div class="ov-card-tex">'+esc(c.texto)+'</div>'
        +(c.nota?'<div class="ov-card-nota">'+esc(c.nota)+'</div>':'')
        +'<div class="ov-rod">'+certeza(c.certeza)+fontes+'</div>'
        +'</div>';
    }).join('');
    corpo.innerHTML=''
      +'<div class="ov-cab"><div class="ov-cab-rot">Ficha de campo</div><div class="ov-cab-tit">'+esc(p.titulo)+'</div>'
      +'<div class="ov-cab-ref">'+esc(p.referencia)+'</div></div>'
      +'<div class="ov-cards">'+cards+'</div>'
      +'<button class="ov-voltar" id="ov-escolher">‹ Outras passagens</button>';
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
