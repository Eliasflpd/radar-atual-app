/* APRESENTAÇÃO DO PR. ADENILSON LIRA, antes do plano.
   Quem ainda não tem conta: toda vez que entra, até tocar em "Entrar". Quem já lê: uma vez por dia, e passa sozinha em 7 s.
   Só informação pública do ministério, dos perfis oficiais dele (Instagram e Facebook, lidos em 01/01/2027).
   Telefone, e-mail e família ficam de fora de propósito. */
(function(){
  var g={},hoje=new Date().toDateString(),visto='';
  try{ g=JSON.parse(localStorage.getItem('reavivados_v1'))||{}; visto=localStorage.getItem('reavivados_apres')||''; }catch(e){}
  var p=g.atual&&g.gente&&g.gente[g.atual];
  if(p&&(visto===hoje||p.provisoria)) return;
  function ic(d){ return '<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>'; }
  var d=document.createElement('section'); d.id='apres'; d.tabIndex=-1; d.setAttribute('role','dialog'); d.setAttribute('aria-modal','true'); d.setAttribute('aria-labelledby','ap-nome');
  d.innerHTML='<div class="ap-foto"><div class="ap-po"></div><div class="ap-f a"><img src="pr-adenilson-v1.webp" width="652" height="505" alt="Pr. Adenilson Lira com o microfone"></div>'+
    '<div class="ap-f b"><img src="pr-adenilson-braco-v1.webp" width="994" height="400" alt=""></div></div>'+
    '<div class="ap-txt"><h2 id="ap-nome">Pr. Adenilson Lira</h2><p class="ap-lema">Na Força do Chamado</p><ul>'+
    '<li>'+ic('<path d="M4 21V10l8-6 8 6v11M9 21v-6h6v6"/>')+'Pastor na Assembleia de Deus em Vargem Grande, Maranhão</li>'+
    '<li>'+ic('<path d="M3 5c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zM12 7v14"/>')+'12 anos de ministério pastoral, pregando a Palavra</li>'+
    '<li>'+ic('<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z"/>')+'Missão: alcançar vidas para Deus</li></ul>'+
    '<blockquote>“Fé em movimento gera milagre.”</blockquote>'+
    '<div class="ap-redes"><a href="https://www.instagram.com/pr.adenilson.lira/" target="_blank" rel="noopener">Instagram</a><a href="https://www.facebook.com/PastorAdenilsonLira/" target="_blank" rel="noopener">Facebook</a></div>'+
    '<button type="button" class="btn ouro ap-entrar'+(p?' conta':'')+'"><span>Entrar no plano de leitura</span></button></div>';
  document.body.appendChild(d);
  var resto=[].filter.call(document.body.children,function(e){ return e!==d&&/^(HEADER|MAIN|NAV)$/.test(e.tagName); });
  resto.forEach(function(e){ e.inert=true; });
  var b=d.querySelector('.ap-entrar'), t, foi=false;
  function entrar(){
    if(foi) return; foi=true; clearTimeout(t); try{ localStorage.setItem('reavivados_apres',hoje); }catch(e){}
    resto.forEach(function(e){ e.inert=false; }); d.classList.add('sai');
    setTimeout(function(){ d.remove(); dispatchEvent(new Event('apres-fim')); },560);
  }
  b.onclick=entrar;
  d.addEventListener('keydown',function(e){ if(e.key==='Escape') entrar(); });
  if(p){ var barra=b; barra.addEventListener('animationend',entrar);   // a barra do botão encheu: entra sozinho
    if(matchMedia('(prefers-reduced-motion:reduce)').matches) t=setTimeout(entrar,7000); }
  setTimeout(function(){ if(!foi) d.focus({preventScroll:true}); },700);
})();
