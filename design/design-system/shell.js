/* Shell de los artboards — comportamiento compartido del marco de página:
   toggle del nav en tablet/móvil, Escape (con devolución de foco al botón de
   menú) y cierre por scrim. Script clásico a propósito: los boards se abren
   por file://, donde los módulos ES quedan bloqueados por CORS; no hay build
   step ni imports. Requisito del board que lo carga: `#menu-btn` y `.scrim` deben
   existir —el script hace document.querySelector('.scrim') (el primer .scrim del
   documento) y llama addEventListener sin comprobar nulos, así que un board sin uno de
   los dos lanza Cannot read properties of null. Los overlays (p. ej. el modal de baja
   de T5) no reutilizan la clase .scrim: robarían o perderían el cierre del shell según
   orden del documento; píntalos con el token --scrim y otra clase. Los boards cargan
   este archivo con <script src="shell.js"> y nunca inlinean esta lógica. */
(function(){
  'use strict';
  var mb=document.getElementById('menu-btn');
  var scrim=document.querySelector('.scrim');
  function closeNav(){
    document.body.classList.remove('nav-open');
    mb.setAttribute('aria-expanded','false');
  }
  mb.addEventListener('click',function(){
    var open=document.body.classList.toggle('nav-open');
    mb.setAttribute('aria-expanded', open?'true':'false');
  });
  scrim.addEventListener('click',closeNav);
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape' && document.body.classList.contains('nav-open')){ closeNav(); mb.focus(); }
  });
})();
