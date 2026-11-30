export const tools = {
  start: { name: 'Start', category: 'Flow', color: '#38bdf8', description: 'Use a sample or open your own image.' },
  gray: { name: 'Grayscale', category: 'Preprocess', color: '#5aa2ff', description: 'Convert an image to 8-bit intensity.' },
  blur: { name: 'Gaussian blur', category: 'Preprocess', color: '#5aa2ff', description: 'Smooth sensor noise before segmentation.', param: 'Kernel radius', value: 2, min: 1, max: 7 },
  threshold: { name: 'Threshold', category: 'Segment', color: '#4ade80', description: 'Separate bright parts from the background.', param: 'Gray threshold', value: 105, min: 0, max: 255 },
  morph: {
    name: 'Morphology', category: 'Segment', color: '#4ade80',
    description: 'Clean binary masks via opening, closing, erode, or dilate.',
    param: 'Kernel radius', value: 2, min: 1, max: 9,
    modeParam: 'Operation', mode: 'open',
    modes: [
      { id: 'open', label: 'Opening' },
      { id: 'close', label: 'Closing' },
      { id: 'erode', label: 'Erode' },
      { id: 'dilate', label: 'Dilate' }
    ]
  },
  canny: { name: 'Canny edges', category: 'Features', color: '#2dd4bf', description: 'Detect crisp edges using dual thresholds.', param: 'Low threshold', value: 60, min: 1, max: 255 },
  contours: { name: 'Find contours', category: 'Features', color: '#2dd4bf', description: 'Measure and outline external objects.', param: 'Min. area (px²)', value: 400, min: 1, max: 50000 },
  verdict: {
    name: 'Pass / Fail', category: 'Decision', color: '#fbbf24',
    description: 'Evaluate measured object count against acceptance limits.',
    param: 'Min count', value: 6, min: 0, max: 50,
    maxParam: 'Max count', maxValue: 6
  }
};

function inspect(cv, mask, source, out, minimum, color = [106, 241, 177, 255]) {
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
        if (area >= minimum) objects.push({ area, box: cv.boundingRect(contour), index: i });
      } finally { contour.delete(); }
    }
    objects.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    const shown = objects.slice(0, 100);
    shown.forEach(({ index }, i) => {
      cv.drawContours(out, contours, index, color, 2);
      const box = shown[i].box;
      cv.putText(out, String(i + 1).padStart(2, '0'), new cv.Point(box.x, Math.max(16, box.y - 5)), cv.FONT_HERSHEY_SIMPLEX, 0.55, color, 2);
    });
    return { objects: shown, count: objects.length, text: objects.length + (objects.length === 1 ? ' object' : ' objects') };
  } finally { hierarchy.delete(); contours.delete(); }
}

function applyMorphology(cv, gray, out, radius, mode) {
  const ksize = radius * 2 + 1;
  const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(ksize, ksize));
  try {
    const opMap = {
      open: cv.MORPH_OPEN,
      close: cv.MORPH_CLOSE,
      erode: cv.MORPH_ERODE,
      dilate: cv.MORPH_DILATE
    };
    const op = opMap[mode] ?? cv.MORPH_OPEN;
    cv.morphologyEx(gray, out, op, kernel);
    return { text: `${mode} ${ksize}×${ksize} · ${cv.countNonZero(out).toLocaleString('en-US')} px` };
  } finally {
    kernel.delete();
  }
}

function evaluateVerdict(cv, node, input, parentResult, source, out) {
  const minCount = node.value ?? 1;
  const maxCount = node.maxValue ?? Math.max(minCount, 10);
  const lo = Math.min(minCount, maxCount);
  const hi = Math.max(minCount, maxCount);

  let objects = parentResult?.objects;
  let count = parentResult?.count;

  if (typeof count !== 'number') {
    const gray = new cv.Mat();
    try {
      if (input.channels() === 1) input.copyTo(gray);
      else cv.cvtColor(input, gray, cv.COLOR_RGBA2GRAY);
      cv.threshold(gray, gray, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
      const measured = inspect(cv, gray, source, out, 400);
      objects = measured.objects;
      count = measured.count;
    } finally { gray.delete(); }
  } else {
    input.copyTo(out);
  }

  const passed = count >= lo && count <= hi;
  const badgeBg = passed ? [22, 101, 52, 235] : [153, 27, 27, 235];
  const badgeFg = [255, 255, 255, 255];
  const label = `${passed ? 'PASS' : 'FAIL'}  ${count} (${lo}-${hi})`;
  cv.rectangle(out, new cv.Point(14, 14), new cv.Point(250, 52), badgeBg, -1);
  cv.rectangle(out, new cv.Point(14, 14), new cv.Point(250, 52), passed ? [106, 241, 177, 255] : [248, 113, 113, 255], 2);
  cv.putText(out, label, new cv.Point(26, 40), cv.FONT_HERSHEY_SIMPLEX, 0.7, badgeFg, 2);

  return {
    objects,
    count,
    verdict: passed ? 'pass' : 'fail',
    text: `${passed ? 'PASS' : 'FAIL'} · ${count} ${count === 1 ? 'obj' : 'objs'} (${lo}–${hi})`
  };
}

function processNode(cv, node, input, parentResult, source, out) {
  if (node.type === 'start') {
    source.copyTo(out);
    return { text: source.cols + ' × ' + source.rows + ' px' };
  }
  if (node.type === 'verdict') {
    return evaluateVerdict(cv, node, input, parentResult, source, out);
  }
  if (node.type === 'blur') {
    const kernel = node.value * 2 + 1;
    cv.GaussianBlur(input, out, new cv.Size(kernel, kernel), 0);
    return { text: kernel + ' × ' + kernel + ' kernel' };
  }
  const gray = new cv.Mat();
  try {
    if (input.channels() === 1) input.copyTo(gray);
    else cv.cvtColor(input, gray, cv.COLOR_RGBA2GRAY);
    switch (node.type) {
      case 'gray':
        gray.copyTo(out);
        return { text: '8-bit grayscale' };
      case 'threshold':
        cv.threshold(gray, out, node.value, 255, cv.THRESH_BINARY);
        return { text: cv.countNonZero(out).toLocaleString('en-US') + ' foreground px' };
      case 'morph':
        return applyMorphology(cv, gray, out, node.value, node.mode || 'open');
      case 'canny':
        cv.Canny(gray, out, node.value, Math.min(255, node.value * 2));
        return { text: cv.countNonZero(out).toLocaleString('en-US') + ' edge px' };
      case 'contours':
        cv.threshold(gray, gray, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
        return inspect(cv, gray, source, out, node.value);
      default:
        throw new Error('Unknown node type.');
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
      results.set(node.id, { text: 'Connect an image input' });
      return;
    }
    const out = new cv.Mat();
    mats.set(node.id, out);
    const start = performance.now();
    const result = processNode(cv, node, mats.get(node.input), results.get(node.input), source, out);
    result.ms = performance.now() - start;
    result.image = document.createElement('canvas');
    cv.imshow(result.image, out);
    results.set(node.id, result);
  }
  try {
    graph.forEach(visit);
    return results;
  } finally {
    for (const mat of mats.values()) mat.delete();
    source.delete();
  }
}
