/* AVISOS POR DATAS na home (05/12/2026, pedido do Elias).
   Lê /avisos/avisos.json e mostra uma faixa por aviso (azul-marinho e dourado, como o cartaz do CEEDC).
   O aviso some sozinho depois do dia "fim". Tocar abre /avisos/#<id> com a programação completa. */
(function(){
  var MES=['JAN','FEV','MAR','ABR','MAI','JUN','JUL','AGO','SET','OUT','NOV','DEZ'];
  function dia(s){var p=s.split('-');return new Date(+p[0],+p[1]-1,+p[2]);}
  function esc(t){return String(t||'').replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function proximo(a){
    if(!a.eventos) return null; var h=new Date();h.setHours(0,0,0,0);
    for(var k=0;k<a.eventos.length;k++){ if(dia(a.eventos[k].data)>=h) return a.eventos[k]; } return null;
  }
  function falta(a){
    var px=proximo(a); if(px){ var dd=dia(px.data); var hj=new Date();hj.setHours(0,0,0,0); return dd.getTime()===hj.getTime()?'HOJE':('PRÓXIMO '+dd.getDate()+'/'+MES[dd.getMonth()]); }
    var h=new Date();h.setHours(0,0,0,0);
    var i=dia(a.inicio),f=dia(a.fim||a.inicio);
    if(h>=i&&h<=f) return 'ACONTECENDO';
    var n=Math.round((i-h)/864e5);
    if(n===1) return 'AMANHÃ';
    return 'EM '+n+' DIAS';
  }
  function data(a){
    var i=dia(a.inicio),f=dia(a.fim||a.inicio);
    var d=(i.getTime()===f.getTime())?String(i.getDate()):(i.getDate()+'–'+f.getDate());
    var m=(i.getMonth()===f.getMonth())?MES[i.getMonth()]:(MES[i.getMonth()]+'/'+MES[f.getMonth()]);
    return '<span class="av-d">'+d+'</span><span class="av-m">'+m+' '+i.getFullYear()+'</span>';
  }
  function montar(lista){
    var box=document.getElementById('nh-avisos'); if(!box) return;
    var h=new Date();h.setHours(0,0,0,0);
    lista=(lista||[]).filter(function(a){return !a.destaque&&dia(a.fim||a.inicio)>=h;}   /* destaque = já tem faixa própria na home */)
      .sort(function(x,y){return dia(x.inicio)-dia(y.inicio);});
    if(!lista.length){box.hidden=true;return;}
    box.innerHTML='<div class="av-rot"><i></i>AVISOS<i></i></div>'+lista.map(function(a){
      return '<a class="av-faixa" href="'+(a.link?esc(a.link):'/avisos/#'+esc(a.id))+'">'+
        '<div class="av-data">'+data(a)+'</div>'+
        '<div class="av-txt"><b>'+esc(a.selo)+'</b><span>'+(proximo(a)?esc(proximo(a).titulo)+' · '+esc(a.curto):esc(a.curto||a.titulo)+' · '+esc(a.cidade||a.local))+'</span></div>'+
        '<div class="av-falta">'+falta(a)+'</div>'+
        '<svg class="av-seta" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></a>';
    }).join('');
    box.hidden=false;
  }
  function ir(){
    fetch('/avisos/avisos.json',{cache:'no-cache'}).then(function(r){return r.json();})
      .then(function(j){montar(j.avisos);}).catch(function(){});
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',ir); else ir();
})();
