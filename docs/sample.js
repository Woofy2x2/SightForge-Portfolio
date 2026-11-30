// Deterministic synthetic inspection targets for browser demos.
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
  for (const [x, y, r] of [[120, 135, 66], [354, 127, 75], [595, 145, 58], [153, 376, 77], [382, 365, 60], [596, 375, 79]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(random() * Math.PI);
    const ring = new Path2D();
    ring.arc(0, 0, r, 0, Math.PI * 2);
    ring.moveTo(r * 0.43, 0);
    ring.arc(0, 0, r * 0.43, 0, Math.PI * 2, true);
    const steel = ctx.createLinearGradient(-r, -r, r, r);
    for (const [stop, color] of [[0, '#9aa3a7'], [0.22, '#e6e7e2'], [0.46, '#a5a8a5'], [0.71, '#d6dbd8'], [1, '#8b9290']]) steel.addColorStop(stop, color);
    ctx.fillStyle = steel;
    ctx.shadowColor = 'rgba(0,0,0,.78)';
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 5;
    ctx.fill(ring, 'evenodd');
    ctx.shadowColor = 'transparent';
    ctx.clip(ring, 'evenodd');
    for (let i = 0; i < 1000; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.13)' : 'rgba(26,30,32,.12)';
      ctx.fillRect(random() * 2 * r - r, random() * 2 * r - r, random() * 24 + 0.6, 0.55);
    }
    for (const radius of [r - 1, r - 3, r * 0.43 + 1, r * 0.43 + 3]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = radius === r - 3 ? '#878f90' : '#dce2df';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }
  return canvas;
}

// Deterministic synthetic PCB solder-pad board (8 bright metallic pads on dark solder mask).
export function pcbSampleImage() {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 528;
  const ctx = canvas.getContext('2d');

  // Dark green PCB substrate gradient
  const bg = ctx.createLinearGradient(0, 0, 720, 528);
  bg.addColorStop(0, '#10291f');
  bg.addColorStop(0.5, '#0d2219');
  bg.addColorStop(1, '#091811');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 528);

  let seed = 421;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  // Subtle fiberglass weave & copper traces underneath solder mask
  ctx.strokeStyle = 'rgba(38, 92, 68, 0.45)';
  ctx.lineWidth = 4;
  for (const y of [136, 392]) {
    ctx.beginPath();
    ctx.moveTo(40, y);
    ctx.lineTo(680, y);
    ctx.stroke();
  }
  for (const x of [130, 285, 440, 595]) {
    ctx.beginPath();
    ctx.moveTo(x, 70);
    ctx.lineTo(x, 460);
    ctx.stroke();
  }

  // IC package silhouette in center
  ctx.fillStyle = '#191e23';
  ctx.strokeStyle = '#2d3740';
  ctx.lineWidth = 2;
  ctx.fillRect(215, 200, 290, 128);
  ctx.strokeRect(215, 200, 290, 128);
  ctx.fillStyle = '#2a333c';
  ctx.beginPath();
  ctx.arc(240, 224, 8, 0, Math.PI * 2);
  ctx.fill();

  // Sensor grain
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(200,240,220,.035)' : 'rgba(0,0,0,.06)';
    ctx.fillRect(random() * 720, random() * 528, 2, 1);
  }

  // 8 bright gold/tin solder pads (2 rows x 4 cols)
  const pads = [
    [130, 136], [285, 136], [440, 136], [595, 136],
    [130, 392], [285, 392], [440, 392], [595, 392]
  ];
  for (const [cx, cy] of pads) {
    ctx.save();
    ctx.translate(cx, cy);
    const padGrad = ctx.createLinearGradient(-34, -22, 34, 22);
    padGrad.addColorStop(0, '#c7b883');
    padGrad.addColorStop(0.35, '#f2e6b6');
    padGrad.addColorStop(0.7, '#d4c388');
    padGrad.addColorStop(1, '#a99762');
    ctx.fillStyle = padGrad;
    ctx.shadowColor = 'rgba(0,0,0,.65)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.roundRect(-34, -22, 68, 44, 10);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Dark via drill hole in center of each pad
    ctx.fillStyle = '#121816';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#efe3b3';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // Subtle fiducial noise specks (removed cleanly by Morphology Opening)
  ctx.fillStyle = '#d6d9d2';
  for (const [nx, ny] of [[72, 260], [648, 264], [358, 74]]) {
    ctx.fillRect(nx, ny, 3, 3);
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
