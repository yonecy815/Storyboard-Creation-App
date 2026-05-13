// 線の管理と交点分割
const LineManager = (() => {
  let segments = [];      // 全セグメント
  let nextId = 1;
  let nextLineId = 1;

  function generateId() {
    return nextId++;
  }

  function generateLineId() {
    return nextLineId++;
  }

  // 2線分の交点計算（線分同士、なければnull）
  function intersect(p1, p2, p3, p4) {
    const x1 = p1.x, y1 = p1.y;
    const x2 = p2.x, y2 = p2.y;
    const x3 = p3.x, y3 = p3.y;
    const x4 = p4.x, y4 = p4.y;

    const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(denom) < 1e-10) return null; // 平行

    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
    const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;

    // 端点ぴったりの交点（接続点）は除外（誤差±0.001）
    const EPS = 0.001;
    if (t < EPS || t > 1 - EPS) return null;
    if (u < EPS || u > 1 - EPS) return null;

    return {
      x: x1 + t * (x2 - x1),
      y: y1 + t * (y2 - y1),
      t, u
    };
  }

  // 新しい線を追加。既存セグメントとの交点で双方を分割。
  function addLine(start, end) {
    const lineId = generateLineId();

    // 新線が既存セグメントと交差する点を全て集める
    const newSegmentBreaks = []; // 新セグメント上での分割位置（t値）
    const toReplaceSegments = []; // 既存セグメント分割タスク

    for (const seg of segments) {
      const pt = intersect(start, end, seg.start, seg.end);
      if (pt) {
        newSegmentBreaks.push({ t: pt.t, point: { x: pt.x, y: pt.y } });
        toReplaceSegments.push({ seg, u: pt.u, point: { x: pt.x, y: pt.y } });
      }
    }

    // 既存セグメントを交点で分割
    // 同じセグメントに複数交点がある場合に対応するためグループ化
    const segGroups = new Map();
    for (const task of toReplaceSegments) {
      if (!segGroups.has(task.seg.id)) {
        segGroups.set(task.seg.id, { seg: task.seg, points: [] });
      }
      segGroups.get(task.seg.id).points.push({ u: task.u, point: task.point });
    }

    for (const { seg, points } of segGroups.values()) {
      points.sort((a, b) => a.u - b.u);
      const newSegs = [];
      let prev = seg.start;
      for (const pt of points) {
        newSegs.push({
          id: generateId(),
          lineId: seg.lineId,
          start: prev,
          end: pt.point,
          color: seg.color,
          width: seg.width
        });
        prev = pt.point;
      }
      newSegs.push({
        id: generateId(),
        lineId: seg.lineId,
        start: prev,
        end: seg.end,
        color: seg.color,
        width: seg.width
      });
      // 元セグメント削除、新セグメント追加
      segments = segments.filter(s => s.id !== seg.id);
      segments.push(...newSegs);
    }

    // 新線を交点で分割して追加
    newSegmentBreaks.sort((a, b) => a.t - b.t);
    let prev = start;
    for (const br of newSegmentBreaks) {
      segments.push({
        id: generateId(),
        lineId,
        start: prev,
        end: br.point,
        color: '#000',
        width: 2
      });
      prev = br.point;
    }
    segments.push({
      id: generateId(),
      lineId,
      start: prev,
      end: end,
      color: '#000',
      width: 2
    });

    return lineId;
  }

  function deleteSegment(segId) {
    segments = segments.filter(s => s.id !== segId);
  }

  function deleteByLineId(lineId) {
    segments = segments.filter(s => s.lineId !== lineId);
  }

  function getAll() {
    return segments;
  }

  function clear() {
    segments = [];
    nextId = 1;
    nextLineId = 1;
  }

  // 点と線分の距離（当たり判定用）
  function distancePointToSegment(px, py, seg) {
    const { start, end } = seg;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 1e-10) {
      const ddx = px - start.x;
      const ddy = py - start.y;
      return Math.sqrt(ddx * ddx + ddy * ddy);
    }
    let t = ((px - start.x) * dx + (py - start.y) * dy) / lengthSq;
    t = Math.max(0, Math.min(1, t));
    const cx = start.x + t * dx;
    const cy = start.y + t * dy;
    return Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);
  }

  // 指定点に最も近いセグメントを取得（閾値以内）
  function findSegmentAt(px, py, threshold) {
    let best = null;
    let bestDist = threshold;
    for (const seg of segments) {
      const d = distancePointToSegment(px, py, seg);
      if (d < bestDist) {
        bestDist = d;
        best = seg;
      }
    }
    return best;
  }

  function updateSegment(segId, updates) {
    const seg = segments.find(s => s.id === segId);
    if (seg) {
      Object.assign(seg, updates);
    }
  }

  // 線（lineId）に属する全セグメントの両端を取得して、元の線として復元
  function getLineEndpoints(lineId) {
    const segs = segments.filter(s => s.lineId === lineId);
    if (segs.length === 0) return null;
    // 端点を集めて、出現回数が1回の点が両端
    const pointMap = new Map();
    const key = (p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
    for (const s of segs) {
      const k1 = key(s.start), k2 = key(s.end);
      pointMap.set(k1, (pointMap.get(k1) || 0) + 1);
      pointMap.set(k2, (pointMap.get(k2) || 0) + 1);
    }
    const endpoints = [];
    for (const s of segs) {
      if (pointMap.get(key(s.start)) === 1) endpoints.push(s.start);
      if (pointMap.get(key(s.end)) === 1) endpoints.push(s.end);
    }
    return endpoints.length >= 2 ? { start: endpoints[0], end: endpoints[1] } : null;
  }

  // 2本の線の間を count 等分する線を追加
  function addDivisionLines(lineId1, lineId2, count) {
    const ep1 = getLineEndpoints(lineId1);
    const ep2 = getLineEndpoints(lineId2);
    if (!ep1 || !ep2) return;
    for (let i = 1; i < count; i++) {
      const t = i / count;
      addLine(
        { x: ep1.start.x + t * (ep2.start.x - ep1.start.x), y: ep1.start.y + t * (ep2.start.y - ep1.start.y) },
        { x: ep1.end.x   + t * (ep2.end.x   - ep1.end.x),   y: ep1.end.y   + t * (ep2.end.y   - ep1.end.y)   }
      );
    }
  }

  // lineId の線全体を dx,dy 移動して再追加（交点を再計算）
  function moveLine(lineId, dx, dy) {
    const endpoints = getLineEndpoints(lineId);
    let newStart, newEnd;
    if (endpoints) {
      newStart = { x: endpoints.start.x + dx, y: endpoints.start.y + dy };
      newEnd   = { x: endpoints.end.x   + dx, y: endpoints.end.y   + dy };
    } else {
      const seg = segments.find(s => s.lineId === lineId);
      if (!seg) return null;
      newStart = { x: seg.start.x + dx, y: seg.start.y + dy };
      newEnd   = { x: seg.end.x   + dx, y: seg.end.y   + dy };
    }
    deleteByLineId(lineId);
    return addLine(newStart, newEnd);
  }

  // シリアライズ
  function serialize() {
    return { segments, nextId, nextLineId };
  }

  function deserialize(data) {
    segments = data.segments || [];
    nextId = data.nextId || 1;
    nextLineId = data.nextLineId || 1;
  }

  // Undo用スナップショット（ディープコピー）
  function snapshot() {
    return {
      segments: segments.map(s => ({ ...s, start: { ...s.start }, end: { ...s.end } })),
      nextId,
      nextLineId
    };
  }

  function restore(data) {
    segments = data.segments.map(s => ({ ...s, start: { ...s.start }, end: { ...s.end } }));
    nextId = data.nextId;
    nextLineId = data.nextLineId;
  }

  return {
    addLine,
    deleteSegment,
    deleteByLineId,
    getAll,
    clear,
    findSegmentAt,
    updateSegment,
    getLineEndpoints,
    addDivisionLines,
    moveLine,
    serialize,
    deserialize,
    snapshot,
    restore
  };
})();
