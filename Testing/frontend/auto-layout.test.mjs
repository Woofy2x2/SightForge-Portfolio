import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { computeLayout } from '../../wwwroot/auto-layout.js';

function boxesOverlap(a, b, pad = 0) {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y
  );
}

function assertNoNodeOverlaps(nodes, layoutNodes, sizes) {
  const rects = nodes.map(n => {
    const pos = layoutNodes[n.id];
    const sz = sizes?.[n.id] || { w: n.w || 256, h: n.h || 120 };
    return { id: String(n.id), x: pos.x, y: pos.y, w: sz.w, h: sz.h };
  });
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.equal(
        boxesOverlap(rects[i], rects[j]),
        false,
        `Nodes ${rects[i].id} and ${rects[j].id} overlap: ${JSON.stringify(rects[i])} vs ${JSON.stringify(rects[j])}`
      );
    }
  }
}

test('1) chuỗi tuyến tính A→B→C xếp thành hàng tăng dần theo x (và hỗ trợ dây p:... / gate / hướng TB)', () => {
  const nodes = [
    { id: '1', type: 'start', x: 500, y: 300 },
    { id: '2', type: 'load_image', x: 100, y: 500 },
    { id: '3', type: 'threshold', x: 50, y: 100 }
  ];
  const links = [
    { id: 'l1', from: ['1', 'flow'], to: ['2', 'gate'] },
    { id: 'l2', from: ['2', 'image'], to: ['3', 'p:min_gray'] }
  ];
  const sizes = {
    1: { w: 220, h: 68 },
    2: { w: 256, h: 140 },
    3: { w: 256, h: 220 }
  };

  const res = computeLayout({ nodes, links, sizes, options: { direction: 'LR', gapX: 72, gapY: 36 } });
  assert.ok(res.nodes['1'].x < res.nodes['2'].x, 'A.x < B.x');
  assert.ok(res.nodes['2'].x < res.nodes['3'].x, 'B.x < C.x');
  assert.ok(res.nodes['1'].x + sizes[1].w + 72 <= res.nodes['2'].x, 'respects real width + gapX between A and B');
  assert.ok(res.nodes['2'].x + sizes[2].w + 72 <= res.nodes['3'].x, 'respects real width + gapX between B and C');
  assertNoNodeOverlaps(nodes, res.nodes, sizes);

  const resTB = computeLayout({ nodes, links, sizes, options: { direction: 'TB', gapX: 72, gapY: 36 } });
  assert.ok(resTB.nodes['1'].y < resTB.nodes['2'].y, 'TB: A.y < B.y');
  assert.ok(resTB.nodes['2'].y < resTB.nodes['3'].y, 'TB: B.y < C.y');
  assertNoNodeOverlaps(nodes, resTB.nodes, sizes);
});

test('2) rẽ nhánh/hợp nhất (diamond) không chồng node, không cắt dây không cần thiết, căn giữa theo trung bình y', () => {
  // Scrambled initial positions where B and C would cross if not reordered
  const nodes = [
    { id: 'A', type: 'start', x: 400, y: 400 },
    { id: 'B1', type: 'blur', x: 100, y: 500 },
    { id: 'C1', type: 'blur', x: 100, y: 100 },
    { id: 'B2', type: 'threshold', x: 200, y: 100 },
    { id: 'C2', type: 'threshold', x: 200, y: 500 },
    { id: 'D', type: 'merge', x: 50, y: 50 }
  ];
  const links = [
    { id: 'l1', from: ['A', 'out'], to: ['B1', 'in'] },
    { id: 'l2', from: ['A', 'out'], to: ['C1', 'in'] },
    { id: 'l3', from: ['B1', 'out'], to: ['B2', 'in'] },
    { id: 'l4', from: ['C1', 'out'], to: ['C2', 'in'] },
    { id: 'l5', from: ['B2', 'out'], to: ['D', 'in1'] },
    { id: 'l6', from: ['C2', 'out'], to: ['D', 'in2'] }
  ];
  const sizes = {
    A: { w: 240, h: 100 },
    B1: { w: 240, h: 160 },
    C1: { w: 240, h: 80 },
    B2: { w: 240, h: 120 },
    C2: { w: 240, h: 200 },
    D: { w: 240, h: 100 }
  };

  const res = computeLayout({ nodes, links, sizes, options: { gapX: 80, gapY: 40, snap: 0 } });
  assertNoNodeOverlaps(nodes, res.nodes, sizes);

  // B1->B2 and C1->C2 should have consistent vertical ordering (no crossing between layer 1 and layer 2)
  const b1AboveC1 = res.nodes.B1.y < res.nodes.C1.y;
  const b2AboveC2 = res.nodes.B2.y < res.nodes.C2.y;
  assert.equal(b1AboveC1, b2AboveC2, 'parallel branches B1->B2 and C1->C2 must not cross');

  // D should be vertically centered near the average center of B2 and C2
  const centerB2 = res.nodes.B2.y + sizes.B2.h / 2;
  const centerC2 = res.nodes.C2.y + sizes.C2.h / 2;
  const avgCenter = (centerB2 + centerC2) / 2;
  const centerD = res.nodes.D.y + sizes.D.h / 2;
  assert.ok(Math.abs(centerD - avgCenter) <= 2, `D center (${centerD}) should be near average of B2 & C2 (${avgCenter})`);
});

test('3) hai luồng Start tách thành hai dải (lanes) riêng biệt, xếp chồng dọc theo laneGap, không chồng nhau', () => {
  const nodes = [
    { id: 's1', type: 'start', x: 50, y: 50 },
    { id: 'n1', type: 'load_image', x: 60, y: 60 },
    { id: 'n2', type: 'threshold', x: 70, y: 70 },
    { id: 's2', type: 'start', x: 55, y: 200 },
    { id: 'm1', type: 'load_image', x: 65, y: 210 },
    { id: 'm2', type: 'blob', x: 75, y: 220 }
  ];
  const links = [
    { id: 'l1', from: ['s1', 'flow'], to: ['n1', 'gate'] },
    { id: 'l2', from: ['n1', 'image'], to: ['n2', 'image'] },
    { id: 'l3', from: ['s2', 'flow'], to: ['m1', 'gate'] },
    { id: 'l4', from: ['m1', 'image'], to: ['m2', 'image'] }
  ];
  const sizes = Object.fromEntries(nodes.map(n => [n.id, { w: 240, h: 110 }]));
  const laneGap = 96;

  const res = computeLayout({ nodes, links, sizes, options: { gapX: 72, gapY: 36, laneGap, snap: 0 } });
  assertNoNodeOverlaps(nodes, res.nodes, sizes);

  const lane1MaxBottom = Math.max(res.nodes.s1.y + 110, res.nodes.n1.y + 110, res.nodes.n2.y + 110);
  const lane2MinTop = Math.min(res.nodes.s2.y, res.nodes.m1.y, res.nodes.m2.y);
  assert.ok(lane2MinTop >= lane1MaxBottom + laneGap, `Lane 2 top (${lane2MinTop}) must be >= Lane 1 bottom (${lane1MaxBottom}) + laneGap (${laneGap})`);
});

test('4) node lẻ loi (không nối với ai) xếp gọn thành lưới ở cuối thay vì rải rác', () => {
  const nodes = [
    { id: '1', type: 'start', x: 100, y: 100 },
    { id: '2', type: 'load_image', x: 400, y: 100 },
    { id: 'iso1', type: 'const', x: 2500, y: -900 },
    { id: 'iso2', type: 'const', x: -1200, y: 3400 },
    { id: 'iso3', type: 'const', x: 9999, y: 8888 },
    { id: 'iso4', type: 'const', x: 0, y: 5000 }
  ];
  const links = [
    { id: 'l1', from: ['1', 'flow'], to: ['2', 'gate'] }
  ];
  const sizes = Object.fromEntries(nodes.map(n => [n.id, { w: 200, h: 90 }]));

  const res = computeLayout({ nodes, links, sizes, options: { gapX: 60, gapY: 30, laneGap: 80, snap: 0 } });
  assertNoNodeOverlaps(nodes, res.nodes, sizes);

  const connectedBottom = Math.max(res.nodes['1'].y + 90, res.nodes['2'].y + 90);
  const isoIds = ['iso1', 'iso2', 'iso3', 'iso4'];
  for (const id of isoIds) {
    assert.ok(res.nodes[id].y >= connectedBottom + 80, `Isolated node ${id} should be placed in grid below connected lanes`);
  }
  // 4 isolated nodes should form a 2x2 grid (2 distinct x values, 2 distinct y values)
  const xs = new Set(isoIds.map(id => res.nodes[id].x));
  const ys = new Set(isoIds.map(id => res.nodes[id].y));
  assert.equal(xs.size, 2, '4 isolated nodes should have 2 grid columns');
  assert.equal(ys.size, 2, '4 isolated nodes should have 2 grid rows');
});

test('5) vòng lặp (dữ liệu xấu: chu trình 3 node, chu trình 2 node, tự nối) không treo và trả tọa độ hợp lệ', () => {
  const nodes = [
    { id: '1', type: 'start', x: 10, y: 10 },
    { id: '2', type: 'math', x: 10, y: 10 },
    { id: '3', type: 'math', x: 10, y: 10 },
    { id: '4', type: 'math', x: 10, y: 10 }
  ];
  const links = [
    { id: 'l1', from: ['1', 'out'], to: ['2', 'in'] },
    { id: 'l2', from: ['2', 'out'], to: ['3', 'in'] },
    { id: 'l3', from: ['3', 'out'], to: ['4', 'in'] },
    { id: 'l4', from: ['4', 'out'], to: ['2', 'in'] }, // 3-cycle 2->3->4->2
    { id: 'l5', from: ['3', 'out'], to: ['2', 'in'] }, // 2-cycle 2<->3
    { id: 'l6', from: ['2', 'out'], to: ['2', 'in'] }  // self-loop
  ];
  const sizes = Object.fromEntries(nodes.map(n => [n.id, { w: 220, h: 100 }]));

  const res = computeLayout({ nodes, links, sizes });
  assertNoNodeOverlaps(nodes, res.nodes, sizes);
  for (const n of nodes) {
    assert.ok(Number.isFinite(res.nodes[n.id].x) && Number.isFinite(res.nodes[n.id].y));
  }
  assert.ok(res.nodes['1'].x < res.nodes['2'].x, 'Start node remains before cycle nodes');
});

test('6) group: thành viên nằm trong khung, group không chồng nhau, không che node ngoài group, group thu gọn là một khối', () => {
  const nodes = [
    { id: '1', type: 'start', x: 20, y: 100 },      // center = (130, 145) -> outside g1
    { id: '2', type: 'blur', x: 220, y: 120 },      // center = (340, 175) -> inside group g1
    { id: '3', type: 'threshold', x: 360, y: 140 }, // center = (480, 195) -> inside group g1
    { id: '4', type: 'blob', x: 360, y: 500 },      // outside group g1, in same layer as 2/3!
    { id: '5', type: 'measure', x: 650, y: 120 },   // inside group g2
    { id: '6', type: 'result', x: 670, y: 240 },    // inside group g2
    { id: '7', type: 'const', x: 960, y: 120 },     // inside collapsed group g3
    { id: '8', type: 'const', x: 980, y: 180 }      // inside collapsed group g3
  ];
  const groups = [
    { id: 'g1', x: 200, y: 80, w: 360, h: 220, collapsed: false },
    { id: 'g2', x: 600, y: 80, w: 300, h: 300, collapsed: false },
    { id: 'g3', x: 940, y: 80, w: 320, h: 240, collapsed: true, members: ['7', '8'] }
  ];
  const links = [
    { id: 'l1', from: ['1', 'out'], to: ['2', 'in'] },
    { id: 'l2', from: ['1', 'out'], to: ['4', 'in'] },
    { id: 'l3', from: ['2', 'out'], to: ['3', 'in'] },
    { id: 'l4', from: ['3', 'out'], to: ['5', 'in'] },
    { id: 'l5', from: ['4', 'out'], to: ['6', 'in'] },
    { id: 'l6', from: ['5', 'out'], to: ['7', 'in'] } // links into collapsed group g3!
  ];
  const sizes = {
    1: { w: 220, h: 90 },
    2: { w: 240, h: 110 },
    3: { w: 240, h: 110 },
    4: { w: 240, h: 120 },
    5: { w: 240, h: 110 },
    6: { w: 240, h: 110 },
    7: { w: 220, h: 90 },
    8: { w: 220, h: 90 },
    'group:g3': { w: 230, h: 96 }
  };

  const res = computeLayout({ nodes, links, groups, sizes, options: { gapX: 72, gapY: 36, snap: 0 } });

  // Members of g1 (2, 3) must be strictly inside g1
  const g1 = res.groups.g1;
  for (const id of ['2', '3']) {
    const p = res.nodes[id], sz = sizes[id];
    assert.ok(p.x >= g1.x && p.y >= g1.y && p.x + sz.w <= g1.x + g1.w && p.y + sz.h <= g1.y + g1.h, `Node ${id} must be inside g1`);
  }

  // Non-member nodes (1, 4, 5, 6) must NOT overlap g1
  for (const id of ['1', '4', '5', '6']) {
    const p = res.nodes[id], sz = sizes[id];
    assert.equal(boxesOverlap({ x: p.x, y: p.y, w: sz.w, h: sz.h }, g1), false, `Non-member node ${id} must not overlap g1`);
  }

  // g1, g2, and collapsed g3 must not overlap each other
  const g2 = res.groups.g2;
  const g3 = { x: res.groups.g3.x, y: res.groups.g3.y, w: sizes['group:g3'].w, h: sizes['group:g3'].h };
  assert.equal(boxesOverlap(g1, g2), false, 'g1 and g2 must not overlap');
  assert.equal(boxesOverlap(g1, g3), false, 'g1 and collapsed g3 must not overlap');
  assert.equal(boxesOverlap(g2, g3), false, 'g2 and collapsed g3 must not overlap');

  // Collapsed group g3 is placed after g2 (since node 5 in g2 links to node 7 in g3) and preserves its expanded w/h
  assert.ok(g3.x > g2.x, 'Collapsed group g3 should be placed downstream of g2');
  assert.equal(res.groups.g3.w, 320, 'Collapsed group preserves saved expanded width');
  assert.equal(res.groups.g3.h, 240, 'Collapsed group preserves saved expanded height');
});

test('7) scope selection không di chuyển node không chọn, giữ điểm neo của vùng chọn và không đè lên node không chọn', () => {
  const nodes = [
    { id: 'u1', type: 'start', x: 100, y: 100 },
    { id: 'u2', type: 'blur', x: 420, y: 100 }, // unselected obstacle right where s2 would land!
    { id: 's1', type: 'load_image', x: 100, y: 100 },
    { id: 's2', type: 'threshold', x: 800, y: 500 },
    { id: 's3', type: 'blob', x: 200, y: 600 }
  ];
  const links = [
    { id: 'l1', from: ['s1', 'image'], to: ['s2', 'image'] },
    { id: 'l2', from: ['s2', 'region'], to: ['s3', 'region'] }
  ];
  const sizes = Object.fromEntries(nodes.map(n => [n.id, { w: 240, h: 110 }]));

  const res = computeLayout({
    nodes,
    links,
    sizes,
    options: { scope: 'selection', selectedNodeIds: ['s1', 's2', 's3'], gapX: 80, gapY: 36, snap: 0 }
  });

  // Unselected nodes u1, u2 must not move at all
  assert.deepEqual(res.nodes.u1, { x: 100, y: 100 });
  assert.deepEqual(res.nodes.u2, { x: 420, y: 100 });

  // Selected nodes must be ordered s1 -> s2 -> s3 and not overlap u1, u2, or each other
  assert.ok(res.nodes.s1.x < res.nodes.s2.x && res.nodes.s2.x < res.nodes.s3.x);
  assertNoNodeOverlaps(nodes, res.nodes, sizes);
});

test('8) idempotent (chạy 2 lần y hệt) và ổn định (xáo thứ tự nodes/links đầu vào vẫn cho cùng kết quả)', () => {
  const nodes = [
    { id: '1', type: 'start', x: 350, y: 420 },
    { id: '2', type: 'load_image', x: 90, y: 110 },
    { id: '3', type: 'blur', x: 640, y: 80 },
    { id: '4', type: 'threshold', x: 200, y: 310 },
    { id: '5', type: 'merge', x: 40, y: 500 },
    { id: '6', type: 'const', x: 1200, y: 900 }
  ];
  const links = [
    { id: 'l1', from: ['1', 'flow'], to: ['2', 'gate'] },
    { id: 'l2', from: ['2', 'image'], to: ['3', 'image'] },
    { id: 'l3', from: ['2', 'image'], to: ['4', 'image'] },
    { id: 'l4', from: ['3', 'image'], to: ['5', 'in1'] },
    { id: 'l5', from: ['4', 'region'], to: ['5', 'in2'] }
  ];
  const groups = [
    { id: 'g1', x: 180, y: 60, w: 520, h: 320, collapsed: false }
  ];
  const sizes = Object.fromEntries(nodes.map((n, i) => [n.id, { w: 240, h: 90 + (i % 3) * 40 }]));
  const options = { gapX: 72, gapY: 36, laneGap: 96, snap: 24 };

  const run1 = computeLayout({ nodes, links, groups, sizes, options });

  // Run 2 on the output of Run 1 -> must be 100% identical (idempotent)
  const nodesAfterRun1 = nodes.map(n => ({ ...n, ...run1.nodes[n.id] }));
  const groupsAfterRun1 = groups.map(g => ({ ...g, ...run1.groups[g.id] }));
  const run2 = computeLayout({ nodes: nodesAfterRun1, links, groups: groupsAfterRun1, sizes, options });
  assert.deepEqual(run2, run1, 'Second run must return identical node and group coordinates');

  // Permutation stability: reverse/shuffle nodes and links arrays -> must produce identical output
  const shuffledNodes = [nodes[4], nodes[1], nodes[5], nodes[0], nodes[3], nodes[2]];
  const shuffledLinks = [links[3], links[0], links[4], links[1], links[2]];
  const runPermuted = computeLayout({ nodes: shuffledNodes, links: shuffledLinks, groups, sizes, options });
  assert.deepEqual(runPermuted, run1, 'Permuted input arrays must return identical layout');
});

test('9) chế độ snap: mọi tọa độ node và group đều chia hết cho grid', () => {
  const grid = 24;
  const nodes = [
    { id: '1', type: 'start', x: 13, y: 29 },
    { id: '2', type: 'load_image', x: 117, y: 83 },
    { id: '3', type: 'threshold', x: 299, y: 141 },
    { id: '4', type: 'const', x: 777, y: 555 }
  ];
  const links = [
    { id: 'l1', from: ['1', 'flow'], to: ['2', 'gate'] },
    { id: 'l2', from: ['2', 'image'], to: ['3', 'image'] }
  ];
  const groups = [
    { id: 'g1', x: 100, y: 60, w: 300, h: 200, collapsed: false }
  ];
  const sizes = {
    1: { w: 215, h: 73 },
    2: { w: 256, h: 137 },
    3: { w: 256, h: 191 },
    4: { w: 199, h: 85 }
  };

  const res = computeLayout({ nodes, links, groups, sizes, options: { snap: grid, gapX: 70, gapY: 35 } });
  assertNoNodeOverlaps(nodes, res.nodes, sizes);

  for (const [id, pos] of Object.entries(res.nodes)) {
    assert.equal(pos.x % grid, 0, `Node ${id} x (${pos.x}) must be divisible by ${grid}`);
    assert.equal(pos.y % grid, 0, `Node ${id} y (${pos.y}) must be divisible by ${grid}`);
  }
  for (const [gid, g] of Object.entries(res.groups)) {
    assert.equal(g.x % grid, 0, `Group ${gid} x (${g.x}) must be divisible by ${grid}`);
    assert.equal(g.y % grid, 0, `Group ${gid} y (${g.y}) must be divisible by ${grid}`);
    assert.equal(g.w % grid, 0, `Group ${gid} w (${g.w}) must be divisible by ${grid}`);
    assert.equal(g.h % grid, 0, `Group ${gid} h (${g.h}) must be divisible by ${grid}`);
  }
});

test('10) hiệu năng: 300 node / 600 dây phải hoàn thành < 200 ms và không có 2 node chồng nhau', () => {
  const nodes = [];
  const links = [];
  const sizes = {};
  const numNodes = 300;

  for (let i = 1; i <= numNodes; i++) {
    const isStart = i === 1 || i === 151;
    nodes.push({
      id: String(i),
      type: isStart ? 'start' : 'blur',
      x: ((i * 97) % 1200),
      y: ((i * 53) % 900)
    });
    sizes[String(i)] = {
      w: i % 5 === 0 ? 220 : 256,
      h: 70 + (i % 4) * 35
    };
  }

  let lid = 1;
  // Create 600 directed links across two 150-node flows
  for (const offset of [0, 150]) {
    for (let i = 1; i <= 149; i++) {
      const u = offset + i;
      const v1 = offset + i + 1;
      links.push({ id: 'l' + (lid++), from: [String(u), 'out'], to: [String(v1), 'in1'] });
      if (i + 2 <= 150) {
        links.push({ id: 'l' + (lid++), from: [String(u), 'out'], to: [String(offset + i + 2), 'in2'] });
      }
      if (i + 5 <= 150) {
        links.push({ id: 'l' + (lid++), from: [String(u), 'out'], to: [String(offset + i + 5), 'p:sigma'] });
      }
      if (i + 9 <= 150 && links.length < (offset === 0 ? 300 : 600)) {
        links.push({ id: 'l' + (lid++), from: [String(u), 'out'], to: [String(offset + i + 9), 'gate'] });
      }
    }
  }
  while (links.length < 600) {
    const idx = (links.length % 140) + 1;
    links.push({ id: 'l' + (lid++), from: [String(idx), 'out'], to: [String(idx + 3), 'in'] });
  }

  const t0 = performance.now();
  const res = computeLayout({ nodes, links, sizes, options: { gapX: 72, gapY: 36, snap: 24 } });
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 200, `300 nodes / 600 links took ${elapsed.toFixed(2)} ms (limit: 200 ms)`);
  assert.equal(Object.keys(res.nodes).length, 300);
  assertNoNodeOverlaps(nodes, res.nodes, sizes);
});
