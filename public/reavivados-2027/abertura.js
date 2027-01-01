/* VÍDEO DE ABERTURA do Plano Reavivados 2027 (01/01/2027, pedido do Elias).
   Roda no <head>, antes de a página aparecer, para não piscar.
   • Toca sozinho UMA vez por aparelho, sem som, só para quem ainda não tem cadastro aqui.
   • Não toca sozinho: leitor com cadastro, sem internet, internet lenta, economia de dados, "menos movimento".
   • Se o vídeo demora mais de 5 s ou dá erro, a página abre. Se o navegador não deixa tocar, fica a capa com o botão.
   • Rever: qualquer botão com data-video. Abre com som, porque a pessoa tocou nele. */
(function(){
  'use strict';
  var R=document.documentElement, VISTO='reavivados_video_visto', PASTA='/reavivados-2027/video/', N='-v1';
  function ler(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
  function visto(){ try{ localStorage.setItem(VISTO,'1'); }catch(e){} }
  function temGente(){ try{ return Object.keys((JSON.parse(ler('reavivados_v1'))||{}).gente||{}).length>0; }catch(e){ return false; } }
  function podeSozinho(){
    try{ localStorage.setItem('_t','1'); localStorage.removeItem('_t'); }catch(e){ return false; }   // sem memória no aparelho tocaria sempre
    var c=navigator.connection||{};
    return !ler(VISTO)&&!temGente()&&navigator.onLine!==false&&!c.saveData&&!/2g|3g/.test(c.effectiveType||'')
      &&!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  var IC={som:'<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',mudo:'<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9.5 5 5m0-5-5 5"/></svg>',pular:'<svg viewBox="0 0 24 24"><path d="m6 5 8 7-8 7zM18 5v14"/></svg>',play:'<svg viewBox="0 0 24 24" style="fill:currentColor"><path d="M7 4.5v15l12-7.5z"/></svg>'};
  var cx=null;
  function abrir(pedido){
    if(cx) return;
    var k=innerHeight>innerWidth?'vertical':'horizontal', volta=document.activeElement, prazo, acabou=false, parados=[];
    var d=cx=document.createElement('div'); d.id='abertura'; d.setAttribute('role','dialog'); d.setAttribute('aria-modal','true'); d.setAttribute('aria-label','Vídeo de apresentação do plano de leitura');
    d.innerHTML='<div class="fundo"></div><video playsinline webkit-playsinline disablepictureinpicture preload="auto" poster="'+PASTA+'capa-'+k+N+'.jpg"></video>'
      +'<button type="button" class="comecar" aria-label="Começar agora" hidden></button><button type="button" class="tocar" hidden>'+IC.play+'Ver o vídeo</button>'
      +'<div class="bts"><button type="button" class="som"></button><button type="button" class="pular">'+(pedido?'Fechar':'Pular')+IC.pular+'</button></div>';
    d.querySelector('.fundo').style.backgroundImage='url('+PASTA+'capa-'+k+N+'.jpg)';
    var v=d.querySelector('video'), som=d.querySelector('.som'), tocar=d.querySelector('.tocar'), fim=d.querySelector('.comecar');
    v.muted=!pedido; v.defaultMuted=!pedido; if(!pedido) v.setAttribute('muted','');
    function pintarSom(){ som.innerHTML=v.muted?IC.mudo+'Ativar som':IC.som+'Tirar som'; }
    function sair(){
      if(acabou) return; acabou=true; clearTimeout(prazo); visto(); R.classList.remove('abertura-espera');
      parados.forEach(function(e){ e.inert=false; });
      d.classList.add('sai'); removeEventListener('keydown',tecla,true);
      // embaixo já está pronta a apresentação do pastor: o foco vai para ela
      setTimeout(function(){ try{ v.pause(); v.removeAttribute('src'); v.load(); }catch(e){} d.remove(); cx=null; var ap=document.getElementById('apres'); if(ap) ap.focus({preventScroll:true}); else if(pedido&&volta&&volta.focus) volta.focus(); },600);
    }
    function tecla(e){ if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); sair(); } }
    function esperar(){ clearTimeout(prazo); prazo=setTimeout(function(){ if(v.currentTime<.1) sair(); },pedido?15000:5000); }   // internet ruim não segura ninguém
    function ir(){ tocar.hidden=true; esperar(); var p=v.play(); if(p) p.catch(function(e){
      if(acabou||!e||e.name==='AbortError') return; if(e.name!=='NotAllowedError') return sair();
      if(!v.muted){ v.muted=true; pintarSom(); ir(); return; }
      clearTimeout(prazo); tocar.hidden=false; }); }
    v.addEventListener('playing',function(){ visto(); });
    v.addEventListener('timeupdate',function(){ if(v.currentTime>.1) clearTimeout(prazo); fim.hidden=v.currentTime<17.5; });
    var preso; v.addEventListener('waiting',function(){ clearTimeout(preso); preso=setTimeout(function(){ if(!acabou&&v.readyState<3) sair(); },8000); });   // travou no meio
    v.addEventListener('ended',sair); v.addEventListener('error',sair);
    som.onclick=function(){ v.muted=!v.muted; pintarSom(); if(v.paused) ir(); };
    d.querySelector('.pular').onclick=sair; fim.onclick=sair; tocar.onclick=ir;
    addEventListener('keydown',tecla,true); addEventListener('offline',function(){ if(!acabou&&v.readyState<3) sair(); },{once:true});
    pintarSom(); document.body.appendChild(d);
    [].forEach.call(document.body.children,function(e){ if(e!==d&&!e.inert){ e.inert=true; parados.push(e); } });   // só devolve o foco a quem já tinha
    v.src=PASTA+'abertura-'+k+N+'.mp4'; ir(); d.querySelector('.pular').focus({preventScroll:true});
  }
  if(podeSozinho()){
    R.classList.add('abertura-espera');
    var soltar=setTimeout(function(){ R.classList.remove('abertura-espera'); },4000);   // nunca deixa a página escondida
    document.addEventListener('DOMContentLoaded',function(){ clearTimeout(soltar); if(document.querySelector('dialog[open]')) R.classList.remove('abertura-espera'); else abrir(false); });
  }
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-video]'); if(!b) return;
    var j=document.querySelector('dialog[open]'); if(j) j.close();   // a janela do menu fica por cima de tudo: fecha antes
    abrir(true);
  });
})();
