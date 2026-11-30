/**
 * Pure Auto-Layout Engine for SightForge Node Graphs (no DOM dependencies).
 */
const GROUP_PAD_L = 24, GROUP_PAD_R = 24, GROUP_PAD_T = 50, GROUP_PAD_B = 24, GROUP_MIN_W = 160, GROUP_MIN_H = 90;
const DEFAULT_NODE_W = 256, DEFAULT_NODE_H = 120, COLLAPSED_NODE_W = 220, COLLAPSED_NODE_H = 68;
const cleanZero = v => (Object.is(v, -0) ? 0 : v);
const snapNearest = (v, g) => cleanZero(g > 0 ? Math.round(v / g) * g : Math.round(v));
const snapUp = (v, g) => cleanZero(g > 0 ? Math.ceil((v - 1e-9) / g) * g : Math.round(v));
const snapDown = (v, g) => cleanZero(g > 0 ? Math.floor((v + 1e-9) / g) * g : Math.round(v));

export function compareId(a, b) {
  const sa = String(a ?? ''), sb = String(b ?? ''), na = Number(sa), nb = Number(sb);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && sa.trim() !== '' && sb.trim() !== '' && na !== nb) return na - nb;
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}
function comparePosThenId(a, b, isTB) {
  const va = isTB ? a.x : a.y, vb = isTB ? b.x : b.y;
  if (Math.abs(va - vb) > 1e-4) return va - vb;
  const ua = isTB ? a.y : a.x, ub = isTB ? b.y : b.x;
  return Math.abs(ua - ub) > 1e-4 ? ua - ub : compareId(a.id, b.id);
}
function readSize(sizes, key, fallbackW, fallbackH) {
  if (!sizes) return { w: fallbackW, h: fallbackH };
  const raw = typeof sizes.get === 'function' ? (sizes.get(key) ?? sizes.get(String(key)) ?? sizes.get(Number(key))) : (sizes[key] ?? sizes[String(key)]);
  if (!raw) return { w: fallbackW, h: fallbackH };
  const w = Number(raw.w ?? raw.width), h = Number(raw.h ?? raw.height);
  return { w: Number.isFinite(w) && w > 0 ? w : fallbackW, h: Number.isFinite(h) && h > 0 ? h : fallbackH };
}
const toIdSet = val => (val instanceof Set || Array.isArray(val)) ? new Set([...val].map(String)) : new Set();

function solve1DPlacement(desired, weights, seps) {
  const k = desired.length;
  if (k <= 1) return k === 1 ? [desired[0]] : [];
  const prefix = new Float64Array(k), blocks = [];
  for (let i = 1; i < k; i++) prefix[i] = prefix[i - 1] + seps[i - 1];
  for (let i = 0; i < k; i++) {
    const w = weights[i] > 0 ? weights[i] : 1, zHat = desired[i] - prefix[i];
    let blk = { sumWZ: w * zHat, sumW: w, mean: zHat, start: i, end: i };
    while (blocks.length > 0 && blocks[blocks.length - 1].mean > blk.mean) {
      const prev = blocks.pop(), sumWZ = prev.sumWZ + blk.sumWZ, sumW = prev.sumW + blk.sumW;
      blk = { sumWZ, sumW, mean: sumWZ / sumW, start: prev.start, end: blk.end };
    }
    blocks.push(blk);
  }
  const out = new Array(k);
  for (const blk of blocks) for (let i = blk.start; i <= blk.end; i++) out[i] = blk.mean + prefix[i];
  return out;
}

function countCrossings(orders, layerOf, outEdges) {
  const rankInLayer = new Map();
  for (let l = 0; l < orders.length; l++) orders[l].forEach((it, i) => rankInLayer.set(it.id, i));
  let total = 0;
  for (let l = 0; l < orders.length - 1; l++) {
    const pairs = [];
    for (const u of orders[l]) {
      const ru = rankInLayer.get(u.id);
      for (const e of outEdges.get(u.id) || []) if (layerOf.get(e.to) > l) pairs.push({ ru, rv: rankInLayer.get(e.to), w: e.weight });
    }
    if (pairs.length < 2) continue;
    pairs.sort((a, b) => (a.ru - b.ru) || (a.rv - b.rv));
    let maxRv = 0;
    for (const p of pairs) if (p.rv > maxRv) maxRv = p.rv;
    const tree = new Int32Array(maxRv + 2);
    for (let i = pairs.length - 1; i >= 0; i--) {
      const rv = pairs[i].rv + 1;
      let sum = 0;
      for (let idx = rv - 1; idx > 0; idx -= idx & -idx) sum += tree[idx];
      total += sum * pairs[i].w;
      for (let idx = rv; idx < tree.length; idx += idx & -idx) tree[idx] += pairs[i].w;
    }
  }
  return total;
}

function assignLayersAndBreakCycles(items, rawEdges) {
  const itemMap = new Map(items.map(it => [it.id, it])), inAdj = new Map(items.map(it => [it.id, new Map()])), outAdj = new Map(items.map(it => [it.id, new Map()]));
  for (const e of rawEdges) {
    if (e.from === e.to || !itemMap.has(e.from) || !itemMap.has(e.to)) continue;
    const outMap = outAdj.get(e.from), prev = outMap.get(e.to);
    if (prev) { prev.weight += 1; prev.portBias += e.portBias || 0; }
    else { const edgeObj = { from: e.from, to: e.to, weight: 1, portBias: e.portBias || 0 }; outMap.set(e.to, edgeObj); inAdj.get(e.to).set(e.from, edgeObj); }
  }
  const remaining = new Set(items.map(it => it.id)), inDeg = new Map(), outDeg = new Map();
  for (const it of items) {
    let wIn = 0, wOut = 0;
    for (const e of inAdj.get(it.id).values()) wIn += e.weight;
    for (const e of outAdj.get(it.id).values()) wOut += e.weight;
    inDeg.set(it.id, wIn); outDeg.set(it.id, wOut);
  }
  const left = [], right = [];
  const removeVertex = id => {
    remaining.delete(id);
    for (const e of outAdj.get(id).values()) if (remaining.has(e.to)) inDeg.set(e.to, inDeg.get(e.to) - e.weight);
    for (const e of inAdj.get(id).values()) if (remaining.has(e.from)) outDeg.set(e.from, outDeg.get(e.from) - e.weight);
  };
  while (remaining.size > 0) {
    let changed = true;
    while (changed && remaining.size > 0) {
      changed = false;
      const sinks = [...remaining].filter(id => outDeg.get(id) === 0 && !itemMap.get(id).isStart).sort(compareId);
      if (sinks.length) { sinks.forEach(id => { right.push(id); removeVertex(id); }); changed = true; }
      const sources = [...remaining].filter(id => inDeg.get(id) === 0).sort((a, b) => ((itemMap.get(a).isStart ? 0 : 1) - (itemMap.get(b).isStart ? 0 : 1)) || compareId(a, b));
      if (sources.length) { sources.forEach(id => { left.push(id); removeVertex(id); }); changed = true; }
    }
    if (remaining.size > 0) {
      let bestId = null, bestScore = -Infinity;
      for (const id of remaining) {
        const score = (itemMap.get(id).isStart ? 10000 : 0) + outDeg.get(id) - inDeg.get(id);
        if (bestId === null || score > bestScore || (score === bestScore && compareId(id, bestId) < 0)) { bestScore = score; bestId = id; }
      }
      left.push(bestId); removeVertex(bestId);
    }
  }
  const orderRank = new Map([...left, ...right.reverse()].map((id, i) => [id, i]));
  const dagOut = new Map(items.map(it => [it.id, []])), dagIn = new Map(items.map(it => [it.id, []])), inDegreeCount = new Map(items.map(it => [it.id, 0]));
  for (const it of items) for (const e of outAdj.get(it.id).values()) {
    const fwd = orderRank.get(e.from) < orderRank.get(e.to), edge = fwd ? e : { from: e.to, to: e.from, weight: e.weight, portBias: -(e.portBias || 0), reversed: true };
    dagOut.get(edge.from).push(edge); dagIn.get(edge.to).push(edge); inDegreeCount.set(edge.to, inDegreeCount.get(edge.to) + 1);
  }
  const topo = [], queue = items.filter(it => inDegreeCount.get(it.id) === 0).map(it => it.id).sort(compareId);
  while (queue.length > 0) {
    const u = queue.shift(); topo.push(u);
    let pushed = false;
    for (const e of dagOut.get(u)) { const deg = inDegreeCount.get(e.to) - 1; inDegreeCount.set(e.to, deg); if (deg === 0) { queue.push(e.to); pushed = true; } }
    if (pushed) queue.sort(compareId);
  }
  const layerOf = new Map(items.map(it => [it.id, 0])), fromStart = new Set(items.filter(it => it.isStart).map(it => it.id));
  for (const u of topo) { const lu = layerOf.get(u), hasStartAnc = fromStart.has(u); for (const e of dagOut.get(u)) { if (hasStartAnc) fromStart.add(e.to); if (lu + 1 > layerOf.get(e.to)) layerOf.set(e.to, lu + 1); } }
  if (fromStart.size > 0) for (let i = topo.length - 1; i >= 0; i--) {
    const u = topo[i];
    if (fromStart.has(u) || itemMap.get(u).isStart) continue;
    const outs = dagOut.get(u);
    if (outs.length > 0 && dagIn.get(u).length === 0) { const minTarget = Math.min(...outs.map(e => layerOf.get(e.to))); if (Number.isFinite(minTarget) && minTarget > 1) layerOf.set(u, minTarget - 1); }
  }
  const distinct = [...new Set(layerOf.values())].sort((a, b) => a - b), compact = new Map(distinct.map((l, idx) => [l, idx]));
  for (const [id, l] of layerOf.entries()) layerOf.set(id, compact.get(l));
  return { layerOf, dagOut, dagIn };
}

function orderLayersBarycenter(items, layerOf, dagOut, dagIn, isTB) {
  const maxLayer = Math.max(0, ...layerOf.values());
  const orders = Array.from({ length: maxLayer + 1 }, () => []);
  for (const it of items) orders[layerOf.get(it.id)].push(it);
  for (let l = 0; l <= maxLayer; l++) orders[l].sort((a, b) => comparePosThenId(a, b, isTB));
  if (maxLayer === 0) return orders;
  const sortLayerWithGroups = (row, baryMap, rankMap) => {
    const groupBuckets = new Map(), groupBary = new Map(), groupRank = new Map();
    for (const it of row) if (it.groupId) { let b = groupBuckets.get(it.groupId); if (!b) { b = []; groupBuckets.set(it.groupId, b); } b.push(it); }
    for (const [gid, members] of groupBuckets.entries()) {
      let sum = 0, rSum = 0;
      for (const m of members) { sum += baryMap.get(m.id); rSum += rankMap.get(m.id); }
      groupBary.set(gid, sum / members.length); groupRank.set(gid, rSum / members.length);
    }
    const effBary = it => it.groupId ? groupBary.get(it.groupId) : baryMap.get(it.id), effRank = it => it.groupId ? groupRank.get(it.groupId) : rankMap.get(it.id);
    return row.slice().sort((a, b) => {
      if (a.groupId && b.groupId && a.groupId === b.groupId) { const d = baryMap.get(a.id) - baryMap.get(b.id); return Math.abs(d) > 1e-6 ? d : rankMap.get(a.id) - rankMap.get(b.id); }
      const db = effBary(a) - effBary(b); if (Math.abs(db) > 1e-6) return db;
      const dr = effRank(a) - effRank(b); return Math.abs(dr) > 1e-6 ? dr : compareId(a.groupId || a.id, b.groupId || b.id);
    });
  };
  const runHalfSweep = (curOrders, forward) => {
    const nextOrders = curOrders.map(r => r.slice()), rankMap = new Map();
    for (const r of nextOrders) r.forEach((it, idx) => rankMap.set(it.id, idx));
    const startL = forward ? 1 : maxLayer - 1, endL = forward ? maxLayer + 1 : -1, step = forward ? 1 : -1;
    for (let l = startL; l !== endL; l += step) {
      const row = nextOrders[l];
      if (row.length <= 1) continue;
      const baryMap = new Map();
      for (const it of row) {
        const pri = forward ? dagIn.get(it.id) : dagOut.get(it.id), sec = forward ? dagOut.get(it.id) : dagIn.get(it.id);
        const active = pri.length ? pri : sec, useFrom = pri.length ? forward : !forward;
        let sum = 0, wSum = 0;
        for (const e of active) { sum += (rankMap.get(useFrom ? e.from : e.to) + (e.portBias || 0)) * e.weight; wSum += e.weight; }
        baryMap.set(it.id, wSum > 0 ? sum / wSum : rankMap.get(it.id));
      }
      const sorted = sortLayerWithGroups(row, baryMap, rankMap);
      nextOrders[l] = sorted; sorted.forEach((it, idx) => rankMap.set(it.id, idx));
    }
    return nextOrders;
  };
  const sigOf = ords => ords.map(r => r.map(it => it.id).join(',')).join('|');
  let current = orders;
  const seen = new Map(), historyList = [];
  for (let iter = 0; iter < 10; iter++) {
    const sig = sigOf(current);
    if (seen.has(sig)) {
      const cycleStates = historyList.slice(seen.get(sig));
      cycleStates.sort((a, b) => (a.crossings - b.crossings) || (a.sig < b.sig ? -1 : a.sig > b.sig ? 1 : 0));
      return cycleStates[0].orders;
    }
    seen.set(sig, historyList.length);
    historyList.push({ sig, crossings: countCrossings(current, layerOf, dagOut), orders: current });
    const afterBwd = runHalfSweep(runHalfSweep(current, true), false);
    if (sigOf(afterBwd) === sig) return afterBwd;
    current = afterBwd;
  }
  return current;
}

function layoutConnectedLane(items, rawEdges, expandedGroups, opts) {
  const { gapU, gapV, isTB, gridSize } = opts;
  const { layerOf, dagOut, dagIn } = assignLayersAndBreakCycles(items, rawEdges);
  const orders = orderLayersBarycenter(items, layerOf, dagOut, dagIn, isTB), maxLayer = orders.length - 1;
  const padU1 = isTB ? GROUP_PAD_T : GROUP_PAD_L, padU2 = isTB ? GROUP_PAD_B : GROUP_PAD_R;
  const padV1 = isTB ? GROUP_PAD_L : GROUP_PAD_T, padV2 = isTB ? GROUP_PAD_R : GROUP_PAD_B;
  const laneGroupSpans = new Map();
  for (const it of items) if (it.groupId) {
    const l = layerOf.get(it.id), sp = laneGroupSpans.get(it.groupId) || { minL: l, maxL: l };
    sp.minL = Math.min(sp.minL, l); sp.maxL = Math.max(sp.maxL, l); laneGroupSpans.set(it.groupId, sp);
  }
  const layerW = orders.map(row => row.reduce((m, it) => Math.max(m, it.du), 0)), layerU = new Float64Array(orders.length);
  for (let l = 0, curU = 0; l <= maxLayer; l++) {
    layerU[l] = snapUp(curU, gridSize);
    if (l < maxLayer) {
      let extraGap = 0;
      for (const sp of laneGroupSpans.values()) { if (sp.maxL === l) extraGap += padU2; if (sp.minL === l + 1) extraGap += padU1; }
      curU = layerU[l] + layerW[l] + gapU + extraGap;
    }
    for (const it of orders[l]) it.u = layerU[l];
  }
  const minStepBetween = (a, b) => {
    let extra = 0;
    if (a.groupId !== b.groupId) { if (a.groupId) extra += padV2; if (b.groupId) extra += padV1; }
    return a.dv + gapV + extra;
  };
  for (let l = 0; l <= maxLayer; l++) {
    const row = orders[l];
    for (let i = 0, pos = 0; i < row.length; i++) { row[i].v = pos; if (i < row.length - 1) pos += minStepBetween(row[i], row[i + 1]); }
    const shift = row.length ? -(row[row.length - 1].v + row[row.length - 1].dv) / 2 : 0;
    for (const it of row) it.v += shift;
  }
  const itemById = new Map(items.map(it => [it.id, it]));
  for (let pass = 0; pass < 6; pass++) {
    const forward = pass % 2 === 0, startL = forward ? 1 : maxLayer - 1, endL = forward ? maxLayer + 1 : -1, step = forward ? 1 : -1;
    for (let l = startL; l !== endL; l += step) {
      const row = orders[l];
      if (!row.length) continue;
      const desired = new Float64Array(row.length), weights = new Float64Array(row.length), seps = new Float64Array(Math.max(0, row.length - 1));
      for (let i = 0; i < row.length; i++) {
        const it = row[i];
        if (i < row.length - 1) seps[i] = minStepBetween(it, row[i + 1]);
        const pri = forward ? dagIn.get(it.id) : dagOut.get(it.id), sec = forward ? dagOut.get(it.id) : dagIn.get(it.id);
        let cSum = 0, wSum = 0;
        for (const e of pri) { const nb = itemById.get(forward ? e.from : e.to); cSum += (nb.v + nb.dv / 2) * e.weight * 2; wSum += e.weight * 2; }
        for (const e of sec) { const nb = itemById.get(forward ? e.to : e.from); cSum += (nb.v + nb.dv / 2) * e.weight; wSum += e.weight; }
        desired[i] = wSum > 0 ? (cSum / wSum) - it.dv / 2 : it.v; weights[i] = wSum > 0 ? wSum : 0.5;
      }
      const solved = solve1DPlacement(desired, weights, seps);
      for (let i = 0; i < row.length; i++) row[i].v = solved[i];
    }
  }
  if (laneGroupSpans.size > 0) {
    const groupIds = [...laneGroupSpans.keys()].sort((a, b) => ((expandedGroups.get(a)?.depth || 0) - (expandedGroups.get(b)?.depth || 0)) || compareId(a, b));
    for (const gid of groupIds) {
      const memberSet = expandedGroups.get(gid)?.allMemberNodeIds, members = memberSet ? items.filter(it => it.nodeId && memberSet.has(it.nodeId)) : [];
      if (!members.length) continue;
      const sp = laneGroupSpans.get(gid), minV = Math.min(...members.map(m => m.v)), maxV = Math.max(...members.map(m => m.v + m.dv));
      const boxV1 = minV - padV1, boxV2 = maxV + padV2;
      for (let l = sp.minL; l <= sp.maxL; l++) {
        const row = orders[l], firstIdx = row.findIndex(it => it.nodeId && memberSet.has(it.nodeId));
        for (let i = 0; i < row.length; i++) {
          const it = row[i];
          if (it.nodeId && memberSet.has(it.nodeId)) continue;
          const goAbove = firstIdx !== -1 ? i < firstIdx : (it.v + it.dv / 2 < (minV + maxV) / 2);
          if (goAbove) { const lim = boxV1 - gapV - (it.groupId ? padV2 : 0); if (it.v + it.dv > lim) { const d = (it.v + it.dv) - lim; for (let j = i; j >= 0 && !(row[j].nodeId && memberSet.has(row[j].nodeId)); j--) row[j].v -= d; } }
          else { const lim = boxV2 + gapV + (it.groupId ? padV1 : 0); if (it.v < lim) { const d = lim - it.v; for (let j = i; j < row.length && !(row[j].nodeId && memberSet.has(row[j].nodeId)); j++) row[j].v += d; } }
        }
      }
    }
  }
  const minLaneV = Number.isFinite(Math.min(...items.map(it => it.v))) ? Math.min(...items.map(it => it.v)) : 0;
  for (let l = 0; l <= maxLayer; l++) {
    const row = orders[l];
    for (let i = 0; i < row.length; i++) {
      const targetV = snapNearest(row[i].v - minLaneV, gridSize);
      row[i].v = i > 0 ? Math.max(targetV, snapUp(row[i - 1].v + minStepBetween(row[i - 1], row[i]), gridSize)) : targetV;
    }
  }
}

function layoutIsolatedGrid(isolatedItems, { gapU, gapV, isTB, gridSize }) {
  const sorted = isolatedItems.slice().sort((a, b) => comparePosThenId(a, b, isTB));
  const n = sorted.length, cols = Math.max(1, Math.min(6, Math.ceil(Math.sqrt(n)))), rows = Math.ceil(n / cols);
  const colW = new Float64Array(cols), rowH = new Float64Array(rows), colX = new Float64Array(cols), rowY = new Float64Array(rows);
  for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), c = i % cols, it = sorted[i]; colW[c] = Math.max(colW[c], isTB ? it.dv : it.du); rowH[r] = Math.max(rowH[r], isTB ? it.du : it.dv); }
  for (let c = 0, cx = 0; c < cols; c++) { colX[c] = snapUp(cx, gridSize); cx = colX[c] + colW[c] + (isTB ? gapV : gapU); }
  for (let r = 0, cy = 0; r < rows; r++) { rowY[r] = snapUp(cy, gridSize); cy = rowY[r] + rowH[r] + (isTB ? gapU : gapV); }
  for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), c = i % cols, it = sorted[i]; it.u = isTB ? rowY[r] : colX[c]; it.v = isTB ? colX[c] : rowY[r]; }
}

function runSingleLayoutPass({ nodes = [], links = [], groups = [], sizes = {}, options = {} }) {
  const isTB = String(options.direction || 'LR').toUpperCase() === 'TB';
  const gapX = Math.max(12, Number(options.gapX ?? 72)), gapY = Math.max(12, Number(options.gapY ?? 36));
  const gapU = isTB ? gapY : gapX, gapV = isTB ? gapX : gapY, laneGap = Math.max(24, Number(options.laneGap ?? Math.max(72, gapV * 2)));
  const gridSize = options.snap === true ? Math.max(1, Number(options.grid) || 24) : (typeof options.snap === 'number' && options.snap > 0 ? options.snap : 0);
  const scope = options.scope === 'selection' ? 'selection' : 'all';

  const canonicalNodes = (nodes || []).map(n => ({ ...n, id: String(n.id), x: Number(n.x) || 0, y: Number(n.y) || 0 })).sort((a, b) => compareId(a.id, b.id));
  const canonicalGroups = (groups || []).map(g => ({ ...g, id: String(g.id), x: Number(g.x) || 0, y: Number(g.y) || 0, w: Math.max(GROUP_MIN_W, Number(g.w) || 320), h: Math.max(GROUP_MIN_H, Number(g.h) || 200) })).sort((a, b) => compareId(a.id, b.id));

  const nodeSizes = new Map();
  for (const n of canonicalNodes) nodeSizes.set(n.id, readSize(sizes, n.id, n.collapsed ? COLLAPSED_NODE_W : (Number(n.w) || DEFAULT_NODE_W), n.collapsed ? COLLAPSED_NODE_H : (Number(n.h) || DEFAULT_NODE_H)));

  const collapsedOwnerOfNode = new Map(), collapsedSubgroups = new Set();
  const collapsedGroups = canonicalGroups.filter(g => g.collapsed && Array.isArray(g.members) && g.members.length > 0).sort((a, b) => (a.w * a.h - b.w * b.h) || compareId(a.id, b.id));
  for (const g of collapsedGroups) for (const sg of g.subgroups || []) collapsedSubgroups.add(String(sg));
  for (const g of collapsedGroups) if (!collapsedSubgroups.has(g.id)) for (const mid of g.members) collapsedOwnerOfNode.set(String(mid), g.id);

  const expandedGroupList = canonicalGroups.filter(g => !g.collapsed && !collapsedSubgroups.has(g.id)).sort((a, b) => (a.w * a.h - b.w * b.h) || compareId(a.id, b.id));
  const expandedGroups = new Map(), primaryGroupOfNode = new Map();
  for (const g of expandedGroupList) {
    const directNodes = new Set(), explicit = Array.isArray(g._resolvedMembers) ? g._resolvedMembers : (Array.isArray(g.members) && g.members.length > 0 ? g.members : null);
    if (explicit) { for (const mid of explicit) if (!collapsedOwnerOfNode.has(String(mid))) directNodes.add(String(mid)); }
    else { for (const n of canonicalNodes) if (!collapsedOwnerOfNode.has(n.id)) { const sz = nodeSizes.get(n.id), cx = n.x + sz.w / 2, cy = n.y + sz.h / 2; if (cx >= g.x && cx <= g.x + g.w && cy >= g.y && cy <= g.y + g.h) directNodes.add(n.id); } }
    for (const nid of directNodes) if (!primaryGroupOfNode.has(nid)) primaryGroupOfNode.set(nid, g.id);
    expandedGroups.set(g.id, { group: g, allMemberNodeIds: directNodes, childGroupIds: [], parentGroupId: null, depth: 0 });
  }
  for (let i = 0; i < expandedGroupList.length; i++) {
    const small = expandedGroupList[i], cx = small.x + small.w / 2, cy = small.y + small.h / 2;
    for (let j = i + 1; j < expandedGroupList.length; j++) {
      const large = expandedGroupList[j];
      if (cx >= large.x && cx <= large.x + large.w && cy >= large.y && cy <= large.y + large.h) {
        const sInfo = expandedGroups.get(small.id), lInfo = expandedGroups.get(large.id);
        sInfo.parentGroupId = large.id; lInfo.childGroupIds.push(small.id);
        for (const nid of sInfo.allMemberNodeIds) lInfo.allMemberNodeIds.add(nid);
        break;
      }
    }
  }
  for (const info of expandedGroups.values()) for (let cur = info.parentGroupId; cur && info.depth < 20; cur = expandedGroups.get(cur)?.parentGroupId) info.depth++;
  const rootGroupOfNode = new Map();
  for (const [nid, gid] of primaryGroupOfNode.entries()) { let root = gid; while (expandedGroups.get(root)?.parentGroupId) root = expandedGroups.get(root).parentGroupId; rootGroupOfNode.set(nid, root); }

  const selNodes = toIdSet(options.selectedNodeIds ?? options.selectedNodes ?? options.selection), selGroups = toIdSet(options.selectedGroupIds ?? options.selectedGroups);
  for (const n of canonicalNodes) if (n.selected) selNodes.add(n.id);
  for (const g of canonicalGroups) if (g.selected) selGroups.add(g.id);
  if (scope === 'selection') for (const gid of selGroups) {
    const cg = canonicalGroups.find(g => g.id === gid);
    if (cg?.collapsed && Array.isArray(cg.members)) cg.members.forEach(m => selNodes.add(String(m)));
    expandedGroups.get(gid)?.allMemberNodeIds.forEach(m => selNodes.add(m));
  }
  const isNodeActive = nid => scope === 'all' || selNodes.has(nid);
  const isCollapsedGroupActive = gid => scope === 'all' || selGroups.has(gid) || (canonicalGroups.find(g => g.id === gid)?.members?.some(m => selNodes.has(String(m))) || false);

  const items = [], itemByNodeId = new Map();
  for (const n of canonicalNodes) {
    if (collapsedOwnerOfNode.has(n.id) || !isNodeActive(n.id)) continue;
    const sz = nodeSizes.get(n.id);
    items.push({ id: 'n:' + n.id, nodeId: n.id, groupId: primaryGroupOfNode.get(n.id) || null, rootGroupId: rootGroupOfNode.get(n.id) || null, isStart: n.type === 'start', x: n.x, y: n.y, w: sz.w, h: sz.h, du: isTB ? sz.h : sz.w, dv: isTB ? sz.w : sz.h, u: isTB ? n.y : n.x, v: isTB ? n.x : n.y });
    itemByNodeId.set(n.id, 'n:' + n.id);
  }
  for (const g of collapsedGroups) {
    if (collapsedSubgroups.has(g.id) || !isCollapsedGroupActive(g.id)) continue;
    const fb = readSize(sizes, g.id, 220, 96), sz = readSize(sizes, 'group:' + g.id, fb.w, fb.h), hasStart = (g.members || []).some(mid => canonicalNodes.find(n => n.id === String(mid))?.type === 'start');
    items.push({ id: 'g:' + g.id, collapsedGroupId: g.id, groupId: null, rootGroupId: null, isStart: hasStart, x: g.x, y: g.y, w: sz.w, h: sz.h, du: isTB ? sz.h : sz.w, dv: isTB ? sz.w : sz.h, u: isTB ? g.y : g.x, v: isTB ? g.x : g.y });
    for (const mid of g.members || []) itemByNodeId.set(String(mid), 'g:' + g.id);
  }

  const outNodes = {}, outGroups = {};
  for (const n of canonicalNodes) outNodes[n.id] = { x: cleanZero(n.x), y: cleanZero(n.y) };
  for (const g of canonicalGroups) outGroups[g.id] = { x: cleanZero(g.x), y: cleanZero(g.y), w: g.w, h: g.h };
  if (!items.length) return { nodes: outNodes, groups: outGroups };

  const minX = Math.min(...items.map(it => it.x)), minY = Math.min(...items.map(it => it.y));
  const anchorX = snapNearest(Number.isFinite(options.anchor?.x) ? options.anchor.x : (Number.isFinite(minX) ? minX : 40), gridSize);
  const anchorY = snapNearest(Number.isFinite(options.anchor?.y) ? options.anchor.y : (Number.isFinite(minY) ? minY : 40), gridSize);

  const rawEdges = [], sortedLinks = (links || []).slice().sort((a, b) => compareId(a.from?.[0], b.from?.[0]) || compareId(a.to?.[0], b.to?.[0]) || compareId(a.from?.[1], b.from?.[1]) || compareId(a.to?.[1], b.to?.[1]));
  for (const l of sortedLinks) {
    if (!Array.isArray(l.from) || !Array.isArray(l.to)) continue;
    const uItem = itemByNodeId.get(String(l.from[0])), vItem = itemByNodeId.get(String(l.to[0]));
    if (!uItem || !vItem || uItem === vItem) continue;
    const toPort = String(l.to[1] || '');
    rawEdges.push({ from: uItem, to: vItem, portBias: toPort === 'gate' ? 0.02 : (toPort.startsWith('p:') ? 0.01 : 0) });
  }

  const degree = new Map(items.map(it => [it.id, 0])), adjUndirected = new Map(items.map(it => [it.id, new Set()])), byRootGroup = new Map();
  for (const e of rawEdges) { degree.set(e.from, degree.get(e.from) + 1); degree.set(e.to, degree.get(e.to) + 1); adjUndirected.get(e.from).add(e.to); adjUndirected.get(e.to).add(e.from); }
  for (const it of items) if (it.rootGroupId) { let list = byRootGroup.get(it.rootGroupId); if (!list) { list = []; byRootGroup.set(it.rootGroupId, list); } list.push(it); }
  for (const list of byRootGroup.values()) for (let i = 1; i < list.length; i++) { adjUndirected.get(list[0].id).add(list[i].id); adjUndirected.get(list[i].id).add(list[0].id); }

  const isolatedItems = [], connectedPool = [];
  for (const it of items) (degree.get(it.id) === 0 && !it.rootGroupId ? isolatedItems : connectedPool).push(it);

  const visited = new Set(), lanes = [], itemMap = new Map(items.map(it => [it.id, it]));
  for (const it of connectedPool) if (!visited.has(it.id)) {
    const comp = [], q = [it.id]; visited.add(it.id);
    while (q.length) { const cur = q.shift(); comp.push(itemMap.get(cur)); for (const nb of adjUndirected.get(cur) || []) if (!visited.has(nb)) { visited.add(nb); q.push(nb); } }
    lanes.push(comp);
  }
  const laneKey = comp => {
    const starts = comp.filter(it => it.isStart).sort((a, b) => comparePosThenId(a, b, isTB)), ref = (starts.length ? starts : comp.slice().sort((a, b) => comparePosThenId(a, b, isTB)))[0];
    return { hasStart: starts.length ? 0 : 1, v: isTB ? ref.x : ref.y, u: isTB ? ref.y : ref.x, id: ref.id };
  };
  lanes.sort((a, b) => { const ka = laneKey(a), kb = laneKey(b); return (ka.hasStart - kb.hasStart) || (Math.abs(ka.v - kb.v) > 1e-4 ? ka.v - kb.v : 0) || (Math.abs(ka.u - kb.u) > 1e-4 ? ka.u - kb.u : 0) || compareId(ka.id, kb.id); });

  const anchorU = isTB ? anchorY : anchorX, anchorV = isTB ? anchorX : anchorY, padV1 = isTB ? GROUP_PAD_L : GROUP_PAD_T, padV2 = isTB ? GROUP_PAD_R : GROUP_PAD_B;
  let currentLaneV = anchorV;
  for (const comp of lanes) {
    const compSet = new Set(comp.map(it => it.id));
    layoutConnectedLane(comp, rawEdges.filter(e => compSet.has(e.from) && compSet.has(e.to)), expandedGroups, { gapU, gapV, isTB, gridSize });
    const minV = Math.min(...comp.map(it => it.v - (it.groupId ? padV1 : 0))), maxV = Math.max(...comp.map(it => it.v + it.dv + (it.groupId ? padV2 : 0))), shiftV = snapUp(currentLaneV - minV, gridSize);
    for (const it of comp) { it.u = cleanZero(anchorU + it.u); it.v = cleanZero(it.v + shiftV); }
    currentLaneV = snapUp(maxV + shiftV + laneGap, gridSize);
  }
  if (isolatedItems.length > 0) {
    layoutIsolatedGrid(isolatedItems, { gapU, gapV, isTB, gridSize });
    const startV = lanes.length > 0 ? currentLaneV : anchorV;
    for (const it of isolatedItems) { it.u = cleanZero(anchorU + it.u); it.v = cleanZero(startV + it.v); }
  }
  for (const it of items) { it.x = cleanZero(snapNearest(isTB ? it.v : it.u, gridSize)); it.y = cleanZero(snapNearest(isTB ? it.u : it.v, gridSize)); }

  if (scope === 'selection') {
    const fixedRects = [];
    for (const n of canonicalNodes) if (!collapsedOwnerOfNode.has(n.id) && !selNodes.has(n.id)) { const sz = nodeSizes.get(n.id); fixedRects.push({ x: n.x, y: n.y, w: sz.w, h: sz.h }); }
    for (const g of collapsedGroups) if (!collapsedSubgroups.has(g.id) && !isCollapsedGroupActive(g.id)) { const sz = readSize(sizes, 'group:' + g.id, 220, 96); fixedRects.push({ x: g.x, y: g.y, w: sz.w, h: sz.h }); }
    if (fixedRects.length > 0) {
      const overlapsFixed = (x, y, w, h) => fixedRects.find(f => x < f.x + f.w + 16 && x + w + 16 > f.x && y < f.y + f.h + 16 && y + h + 16 > f.y), byCol = new Map();
      for (const it of items) { const key = isTB ? it.y : it.x; if (!byCol.has(key)) byCol.set(key, []); byCol.get(key).push(it); }
      for (const col of byCol.values()) {
        col.sort((a, b) => (a.y - b.y) || (a.x - b.x) || compareId(a.id, b.id));
        for (let i = 0; i < col.length; i++) {
          const it = col[i];
          if (i > 0) it.y = Math.max(it.y, snapUp(col[i - 1].y + col[i - 1].h + gapY, gridSize));
          for (let guard = 0, hit = overlapsFixed(it.x, it.y, it.w, it.h); hit && guard < 50; guard++) { it.y = snapUp(hit.y + hit.h + gapY, gridSize); hit = overlapsFixed(it.x, it.y, it.w, it.h); }
        }
      }
    }
  }

  for (const it of items) {
    if (it.nodeId) outNodes[it.nodeId] = { x: cleanZero(it.x), y: cleanZero(it.y) };
    else if (it.collapsedGroupId) {
      const g = canonicalGroups.find(x => x.id === it.collapsedGroupId), dx = it.x - g.x, dy = it.y - g.y;
      outGroups[g.id] = { x: cleanZero(it.x), y: cleanZero(it.y), w: g.w, h: g.h };
      for (const mid of g.members || []) { const mn = canonicalNodes.find(x => x.id === String(mid)); if (mn) outNodes[mn.id] = { x: cleanZero(snapNearest(mn.x + dx, gridSize)), y: cleanZero(snapNearest(mn.y + dy, gridSize)) }; }
      for (const sgId of g.subgroups || []) { const sg = canonicalGroups.find(x => x.id === String(sgId)); if (sg) outGroups[sg.id] = { x: cleanZero(snapNearest(sg.x + dx, gridSize)), y: cleanZero(snapNearest(sg.y + dy, gridSize)), w: sg.w, h: sg.h }; }
    }
  }

  const expSorted = [...expandedGroups.values()].sort((a, b) => (b.depth - a.depth) || compareId(a.group.id, b.group.id)), activeExpandedGroupIds = [];
  for (const info of expSorted) {
    const g = info.group, memberIds = [...info.allMemberNodeIds];
    if (scope === 'selection' && !selGroups.has(g.id) && !memberIds.some(id => selNodes.has(id))) continue;
    if (!memberIds.length && !info.childGroupIds.length) {
      if (gridSize > 0) outGroups[g.id] = { x: snapNearest(g.x, gridSize), y: snapNearest(g.y, gridSize), w: Math.max(snapUp(GROUP_MIN_W, gridSize), snapUp(g.w, gridSize)), h: Math.max(snapUp(GROUP_MIN_H, gridSize), snapUp(g.h, gridSize)) };
      continue;
    }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const nid of memberIds) { const pos = outNodes[nid], sz = nodeSizes.get(nid); if (pos && sz) { x1 = Math.min(x1, pos.x); y1 = Math.min(y1, pos.y); x2 = Math.max(x2, pos.x + sz.w); y2 = Math.max(y2, pos.y + sz.h); } }
    for (const cid of info.childGroupIds) { const cg = outGroups[cid]; if (cg) { x1 = Math.min(x1, cg.x); y1 = Math.min(y1, cg.y); x2 = Math.max(x2, cg.x + cg.w); y2 = Math.max(y2, cg.y + cg.h); } }
    if (Number.isFinite(x1)) {
      const gx1 = snapDown(x1 - GROUP_PAD_L, gridSize), gy1 = snapDown(y1 - GROUP_PAD_T, gridSize), gx2 = snapUp(x2 + GROUP_PAD_R, gridSize), gy2 = snapUp(y2 + GROUP_PAD_B, gridSize);
      outGroups[g.id] = { x: cleanZero(gx1), y: cleanZero(gy1), w: Math.max(gridSize > 0 ? snapUp(GROUP_MIN_W, gridSize) : GROUP_MIN_W, gx2 - gx1), h: Math.max(gridSize > 0 ? snapUp(GROUP_MIN_H, gridSize) : GROUP_MIN_H, gy2 - gy1) };
      activeExpandedGroupIds.push(g.id);
    }
  }

  for (const gid of activeExpandedGroupIds) {
    const gb = outGroups[gid], info = expandedGroups.get(gid);
    for (const it of items) {
      if (it.nodeId && info.allMemberNodeIds.has(it.nodeId)) continue;
      const pos = it.nodeId ? outNodes[it.nodeId] : outGroups[it.collapsedGroupId];
      if (pos && pos.x < gb.x + gb.w + 8 && pos.x + it.w + 8 > gb.x && pos.y < gb.y + gb.h + 8 && pos.y + it.h + 8 > gb.y) pos.y = cleanZero(snapUp(gb.y + gb.h + gapY, gridSize));
    }
  }

  const topExpanded = activeExpandedGroupIds.filter(gid => !expandedGroups.get(gid)?.parentGroupId).sort((a, b) => (outGroups[a].y - outGroups[b].y) || (outGroups[a].x - outGroups[b].x) || compareId(a, b));
  for (let i = 0; i < topExpanded.length; i++) for (let j = i + 1; j < topExpanded.length; j++) {
    const ga = outGroups[topExpanded[i]], gb = outGroups[topExpanded[j]];
    if (ga.x < gb.x + gb.w + gapX / 2 && ga.x + ga.w + gapX / 2 > gb.x && ga.y < gb.y + gb.h + gapY / 2 && ga.y + ga.h + gapY / 2 > gb.y) {
      const deltaY = snapUp((ga.y + ga.h + gapY) - gb.y, gridSize);
      if (deltaY > 0) {
        const infoB = expandedGroups.get(topExpanded[j]); gb.y = cleanZero(gb.y + deltaY);
        for (const nid of infoB.allMemberNodeIds) if (outNodes[nid]) outNodes[nid].y = cleanZero(outNodes[nid].y + deltaY);
        for (const cid of infoB.childGroupIds) if (outGroups[cid]) outGroups[cid].y = cleanZero(outGroups[cid].y + deltaY);
      }
    }
  }

  const resolvedGroupMembers = new Map();
  for (const [gid, info] of expandedGroups.entries()) resolvedGroupMembers.set(gid, [...info.allMemberNodeIds]);
  return { nodes: outNodes, groups: outGroups, _resolvedGroupMembers: resolvedGroupMembers };
}

export function computeLayout({ nodes = [], links = [], groups = [], sizes = {}, options = {} } = {}) {
  const pass1 = runSingleLayoutPass({ nodes, links, groups, sizes, options });
  if (!nodes || nodes.length <= 1) return { nodes: pass1.nodes, groups: pass1.groups };
  const stabilizedNodes = nodes.map(n => { const p = pass1.nodes[String(n.id)]; return p ? { ...n, x: p.x, y: p.y } : n; });
  const stabilizedGroups = (groups || []).map(g => {
    const gid = String(g.id), p = pass1.groups[gid], resolved = pass1._resolvedGroupMembers?.get(gid);
    return p ? { ...g, x: p.x, y: p.y, w: p.w, h: p.h, ...(resolved ? { _resolvedMembers: resolved } : {}) } : g;
  });
  const pass2 = runSingleLayoutPass({ nodes: stabilizedNodes, links, groups: stabilizedGroups, sizes, options });
  return { nodes: pass2.nodes, groups: pass2.groups };
}
