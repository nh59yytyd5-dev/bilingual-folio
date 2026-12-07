(function(){
  var C=window.FOLIO_CFG||{};
  var mk=C.modeKey||'folio-mode', bk=C.bgKey||'folio-bg';
  var b=document.body, segs=document.querySelectorAll('.seg button'), t=document.getElementById('bgToggle');
  function setMode(m){
    b.classList.remove('mode-bi','mode-zh','mode-en');
    b.classList.add('mode-'+m);
    segs.forEach(function(x){x.classList.toggle('on',x.getAttribute('data-mode')===m);});
    try{localStorage.setItem(mk,m);}catch(e){}
  }
  segs.forEach(function(x){x.addEventListener('click',function(){setMode(x.getAttribute('data-mode'));});});
  if(t){
    t.addEventListener('change',function(){b.classList.toggle('no-bg',!t.checked);try{localStorage.setItem(bk,t.checked?'1':'0');}catch(e){}});
  }
  try{
    var m=localStorage.getItem(mk);
    if(m==='zh'||m==='en'||m==='bi')setMode(m);
    if(t&&localStorage.getItem(bk)==='0'){t.checked=false;b.classList.add('no-bg');}
  }catch(e){}
  var tocSel=document.getElementById('toc');
  if(tocSel){
    tocSel.addEventListener('change',function(e){if(e.target.value){location.hash=e.target.value;e.target.selectedIndex=0;}});
  }
  var pgForm=document.getElementById('pgForm');
  if(pgForm){
    pgForm.addEventListener('submit',function(e){
      e.preventDefault();
      var raw=(document.getElementById('pgInput').value||'').trim().toLowerCase().replace(/^p\.?\s*/,'');
      if(!raw)return;
      var els=document.querySelectorAll('[data-page="'+raw.replace(/"/g,'')+'"]'),el=null;
      for(var i=0;i<els.length;i++){if(els[i].offsetParent!==null){el=els[i];break;}}
      if(!el){alert(C.pageErr||'请输入本页收录范围内的有效原书页码');return;}
      el.scrollIntoView({block:'start'});
      el.classList.add('flash');
      setTimeout(function(){el.classList.remove('flash');},1700);
    });
  }
  var bar=document.querySelector('.bar');
  function pad(){if(bar)document.documentElement.style.scrollPaddingTop=(bar.offsetHeight+8)+'px';}
  pad();window.addEventListener('resize',pad);
  if(location.hash){var h=document.getElementById(location.hash.slice(1));if(h)setTimeout(function(){h.scrollIntoView({block:'start'});},0);}
})();
