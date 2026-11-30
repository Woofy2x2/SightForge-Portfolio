// Deterministic inspection target. The holes and background stay below the default threshold.
export function sampleImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 528;
  const ctx = canvas.getContext('2d');
  const field = ctx.createLinearGradient(0, 0, 720, 528);
  field.addColorStop(0, '#39444d');
  field.addColorStop(0.53, '#29333b');
  field.addColorStop(1, '#1d272e');
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, 720, 528);
  let seed = 86;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 24000; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(230,240,245,.065)' : 'rgba(0,0,0,.085)';
    ctx.fillRect(random() * 720, random() * 528, 1 + random() * 3, 1);
  }
  for (const [x,y,r] of [[120,135,66],[354,127,75],[595,145,58],[153,376,77],[382,365,60],[596,375,79]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(random() * Math.PI);
    const ring = new Path2D();
    ring.arc(0,0,r,0,Math.PI*2);
    ring.moveTo(r*.43,0);
    ring.arc(0,0,r*.43,0,Math.PI*2,true);
    const steel = ctx.createLinearGradient(-r,-r,r,r);
    for (const [stop,color] of [[0,'#9aa3a7'],[.22,'#e6e7e2'],[.46,'#a5a8a5'],[.71,'#d6dbd8'],[1,'#8b9290']]) steel.addColorStop(stop,color);
    ctx.fillStyle = steel;
    ctx.shadowColor='rgba(0,0,0,.78)'; ctx.shadowBlur=9; ctx.shadowOffsetY=5;
    ctx.fill(ring,'evenodd');
    ctx.shadowColor='transparent'; ctx.clip(ring,'evenodd');
    for(let i=0;i<1000;i++) {
      ctx.fillStyle=i%2?'rgba(255,255,255,.13)':'rgba(26,30,32,.12)';
      ctx.fillRect(random()*2*r-r,random()*2*r-r,random()*24+.6,.55);
    }
    for(const radius of [r-1,r-3,r*.43+1,r*.43+3]) {
      ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);
      ctx.strokeStyle=radius===r-3?'#878f90':'#dce2df';ctx.lineWidth=1.4;ctx.stroke();
    }
    ctx.restore();
  }
  return canvas;
}

export async function readImage(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose an image smaller than 20 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}
