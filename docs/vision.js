export const tools = {
  start: {name:'Start', category:'Flow', color:'#38bdf8', description:'Use the sample or open an image.'},
  gray: {name:'Grayscale', category:'Preprocess', color:'#5aa2ff', description:'Convert an image to intensity.'},
  blur: {name:'Gaussian blur', category:'Preprocess', color:'#5aa2ff', description:'Smooth the image before segmentation.', param:'Kernel radius', value:2, min:1, max:7},
  threshold: {name:'Threshold', category:'Segment', color:'#4ade80', description:'Separate bright parts from the background.', param:'Gray threshold', value:105, min:0, max:255},
  canny: {name:'Canny edges', category:'Features', color:'#2dd4bf', description:'Detect edges using two thresholds.', param:'Low threshold', value:60, min:1, max:255},
  contours: {name:'Find contours', category:'Features', color:'#2dd4bf', description:'Measure and outline external objects.', param:'Min. area (px²)', value:400, min:1, max:900000}
};

function inspect(cv, mask, source, out, minimum) {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  try {
    cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    source.copyTo(out);
    const objects = [];
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      try {
        const area = cv.contourArea(contour);
        if (area >= minimum) objects.push({area, box: cv.boundingRect(contour), index:i});
      } finally { contour.delete(); }
    }
    objects.sort((a,b) => a.box.y-b.box.y || a.box.x-b.box.x);
    const shown = objects.slice(0,100);
    shown.forEach(({index}, i) => {
      cv.drawContours(out, contours, index, [106,241,177,255], 2);
      const box = shown[i].box;
      cv.putText(out, String(i+1).padStart(2,'0'), new cv.Point(box.x, Math.max(16,box.y-5)), cv.FONT_HERSHEY_SIMPLEX, .55, [126,255,189,255], 2);
    });
    return {objects:shown, count:objects.length, text:objects.length+(objects.length===1?' object':' objects')};
  } finally { hierarchy.delete(); contours.delete(); }
}

function processNode(cv, node, input, source, out) {
  if (node.type === 'start') {
    source.copyTo(out);
    return {text:source.cols+' × '+source.rows+' px'};
  }
  if (node.type === 'blur') {
    const kernel = node.value * 2 + 1;
    cv.GaussianBlur(input, out, new cv.Size(kernel,kernel), 0);
    return {text:kernel+' × '+kernel+' kernel'};
  }
  const gray = new cv.Mat();
  try {
    if (input.channels() === 1) input.copyTo(gray);
    else cv.cvtColor(input, gray, cv.COLOR_RGBA2GRAY);
    switch (node.type) {
      case 'gray': gray.copyTo(out); return {text:'8-bit grayscale'};
      case 'threshold':
        cv.threshold(gray, out, node.value, 255, cv.THRESH_BINARY);
        return {text:cv.countNonZero(out).toLocaleString('en-US')+' foreground pixels'};
      case 'canny':
        cv.Canny(gray, out, node.value, node.value*2);
        return {text:cv.countNonZero(out).toLocaleString('en-US')+' edge pixels'};
      case 'contours':
        cv.threshold(gray,gray,0,255,cv.THRESH_BINARY | cv.THRESH_OTSU);
        return inspect(cv, gray, source, out, node.value);
      default: throw new Error('Unknown node type.');
    }
  } finally { gray.delete(); }
}

// Inputs form an acyclic graph with at most one upstream image per node.
// A run owns all native Mats. Only browser canvases survive for the viewer.
export function execute(cv, graph, image) {
  const source = cv.imread(image);
  const mats = new Map();
  const results = new Map();
  function visit(node) {
    if (results.has(node.id)) return;
    const parent = graph.find(n => n.id === node.input);
    if (parent) visit(parent);
    if (node.type !== 'start' && !mats.has(node.input)) {
      results.set(node.id, {text:'Connect an image input'});
      return;
    }
    const out = new cv.Mat();
    mats.set(node.id,out);
    const start = performance.now();
    const result = processNode(cv,node,mats.get(node.input),source,out);
    result.ms = performance.now() - start;
    result.image = document.createElement('canvas');
    cv.imshow(result.image,out);
    results.set(node.id,result);
  }
  try {
    graph.forEach(visit);
    return results;
  } finally {
    for (const mat of mats.values()) mat.delete();
    source.delete();
  }
}
