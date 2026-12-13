// FLIP the real set from its cover position into the room. The page
// underneath is live immediately, even if the user skips the effect.
const tv = document.querySelector('.tv');
const glass = document.querySelector('#screen');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let clear = null;
export function beforeTune(current, number) {
  clear?.();
  if (!current || document.body.dataset.view !== 'home' || ![200,100].includes(number) ||
      reduce.matches || !tv.animate) return null;
  return tv.getBoundingClientRect();
}

// A single noise plate moved in steps, rather than a full-frame render loop.
function staticPlate() {
  const tile = document.createElement('canvas');
  tile.width = 240;
  tile.height = 135;
  const pen = tile.getContext('2d');
  if (!pen) return tile;
  const image = pen.createImageData(tile.width,tile.height);
  let seed = 1993;
  for(let i=0;i<image.data.length;i+=4) {
    seed = (1664525*seed + 1013904223) >>> 0;
    const light = (seed>>>24) * .65;
    image.data.set([light,light+10,light+32,255],i);
  }
  pen.putImageData(image,0,0);
  return tile;
}

export function revealChannel(from, number) {
  if (!from || document.body.dataset.view !== 'tv') return;
  const to = tv.getBoundingClientRect();
  if (!to.width || !from.width) return;
  const layer = document.createElement('div');
  layer.className='tuning';
  layer.setAttribute('aria-hidden','true');
  layer.innerHTML = `<div><b>TUNING TO PAGE ${number}...</b><span></span></div>`;
  layer.prepend(staticPlate());
  glass.append(layer);
  // When entering from the carousel the old set may already be off-screen.
  const visible = from.bottom > 20 && from.top < innerHeight-30;
  const dx = visible ? from.left + from.width/2 - to.left - to.width/2 : 0;
  const dy = visible ? from.top + from.height/2 - to.top - to.height/2 : 0;
  const scale = visible ? Math.min(1,from.width/to.width) : .92;
  const animations = [
    tv.animate([
      {transform:`translate(${dx}px,${dy}px) scale(${scale},${visible ? from.height/to.height : .92})`},
      {transform:'none'}
    ],{duration:600,easing:'cubic-bezier(.18,.75,.24,1)'}),
    layer.animate([{opacity:1},{opacity:1,offset:.72},{opacity:0}],{duration:920,fill:'both'})
  ];
  if (innerWidth >= 761) {
    document.querySelectorAll('.plan').forEach((card,i)=>{
      animations.push(card.animate([
        {opacity:0,transform:`translateX(${i?32:-32}px) rotate(${i?2:-2}deg)`},
        {opacity:1,transform:'none'}
      ],{delay:360+90*i,duration:410,easing:'cubic-bezier(.17,.84,.36,1.1)',fill:'backwards'}));
    });
  }
  const finish = () => {
    if (clear !== finish) return;
    clear=null;
    layer.remove();
    for (const a of animations) a.cancel();
    for (const type of events) window.removeEventListener(type,finish,true);
    clearTimeout(timer);
  };
  const events = ['pointerdown','keydown','resize','orientationchange'];
  const timer = setTimeout(finish,940);
  clear=finish;
  for (const type of events) window.addEventListener(type,finish,true);
}
