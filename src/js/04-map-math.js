  // =========================================================================
  // 5. COORDINATE MATH & COLLISION (HiDPI Vector Canvas)
  // =========================================================================
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  function centerCamera() {
    state.camera.x = viewW / 2 + 24;
    state.camera.y = viewH / 2 - (GRID_SIZE * TILE_H * state.camera.zoom) / 2;
  }

  function cornerScreen(cx, cy) {
    const z = state.camera.zoom;
    const h = state.corners[cy]?.[cx] || 0;
    return {
      x: state.camera.x + (cx - cy) * (TILE_W / 2) * z,
      y: state.camera.y + (cx + cy) * (TILE_H / 2) * z - h * ELEV_STEP * z,
    };
  }

  function tileElev(gx, gy) {
    const n = state.corners[gy]?.[gx] || 0;
    const e = state.corners[gy]?.[gx + 1] || 0;
    const s = state.corners[gy + 1]?.[gx + 1] || 0;
    const w = state.corners[gy + 1]?.[gx] || 0;
    return (n + e + s + w) / 4;
  }

  function gridToScreen(gx, gy, elev = 0) {
    const z = state.camera.zoom;
    return {
      x: state.camera.x + (gx - gy) * (TILE_W / 2) * z,
      y: state.camera.y + (gx + gy) * (TILE_H / 2) * z - elev * ELEV_STEP * z,
    };
  }

  function pointInQuad(px, py, p0, p1, p2, p3) {
    const cross = (a, b) => (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    return cross(p0, p1) >= 0 && cross(p1, p2) >= 0 && cross(p2, p3) >= 0 && cross(p3, p0) >= 0;
  }

  function screenToGrid(sx, sy) {
    // Check in front-to-back order using true 4-corner sloped tile quads
    for (let sum = (GRID_SIZE - 1) * 2; sum >= 0; sum--) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const gy = sum - gx;
        if (gy < 0 || gy >= GRID_SIZE) continue;
        const pN = cornerScreen(gx, gy);
        const pE = cornerScreen(gx + 1, gy);
        const pS = cornerScreen(gx + 1, gy + 1);
        const pW = cornerScreen(gx, gy + 1);
        if (pointInQuad(sx, sy, pN, pE, pS, pW)) return { x: gx, y: gy };
      }
    }
    return null;
  }

  function getObjectMetrics(obj) {
    const z = state.camera.zoom;
    const s = obj.size || 1;
    const sc = obj.scale || 1;
    const objElev = tileElev(obj.x, obj.y);
    const anchor = gridToScreen(obj.x + s - 1, obj.y + s - 1, objElev);
    const ox = (obj.ox || 0) * z;
    const oy = (obj.oy || 0) * z;
    const anchorX = anchor.x + ox;
    const footCenterY = anchor.y + TILE_H * z + oy;
    const spr = getObjectSprite(obj, 0);
    const drawW = (spr.width / SPRITE_SS) * z * sc;
    const drawH = (spr.height / SPRITE_SS) * z * sc;
    const drawX = anchorX - drawW / 2;
    const drawY = footCenterY - drawH + 10 * z * sc;
    return { anchorX, footCenterY, drawX, drawY, drawW, drawH, sc };
  }

  function getSortedObjects() {
    return state.objects
      .map(obj => ({ obj, m: getObjectMetrics(obj) }))
      .sort((a, b) => (a.m.footCenterY - b.m.footCenterY) || (a.obj.id - b.obj.id));
  }

  function findObjectsOnTile(gx, gy) {
    const sorted = getSortedObjects();
    const res = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const o = sorted[i].obj;
      const s = o.size || 1;
      if (gx >= o.x && gx < o.x + s && gy >= o.y && gy < o.y + s) res.push(o);
    }
    return res;
  }

  function findObjectsInBiggestFootprint(gx, gy) {
    const onTile = findObjectsOnTile(gx, gy);
    if (onTile.length === 0) return [];
    let biggest = onTile[0];
    for (const o of onTile) {
      if ((o.size || 1) > (biggest.size || 1)) biggest = o;
    }
    const bs = biggest.size || 1;
    if (bs <= 1) return onTile;
    const bx1 = biggest.x, by1 = biggest.y, bx2 = bx1 + bs, by2 = by1 + bs;
    const sorted = getSortedObjects();
    const res = [];
    for (let i = sorted.length - 1; i >= 0; i--) {
      const o = sorted[i].obj;
      const os = o.size || 1;
      if (o.x < bx2 && o.x + os > bx1 && o.y < by2 && o.y + os > by1) {
        res.push(o);
      }
    }
    return res;
  }

  function findAllObjectsAt(gx, gy, sx = null, sy = null) {
    const sorted = getSortedObjects();
    const hits = [];
    const seen = new Set();
    if (sx !== null && sy !== null) {
      for (let i = sorted.length - 1; i >= 0; i--) {
        const { obj, m } = sorted[i];
        if (sx >= m.drawX && sx <= m.drawX + m.drawW && sy >= m.drawY && sy <= m.drawY + m.drawH) {
          hits.push(obj);
          seen.add(obj.id);
        }
      }
    }
    for (const o of findObjectsInBiggestFootprint(gx, gy)) {
      if (!seen.has(o.id)) hits.push(o);
    }
    return hits;
  }

  function findObjectAtScreen(sx, sy) {
    const sorted = getSortedObjects();
    for (let i = sorted.length - 1; i >= 0; i--) {
      const { obj, m } = sorted[i];
      if (sx >= m.drawX && sx <= m.drawX + m.drawW && sy >= m.drawY && sy <= m.drawY + m.drawH) {
        return obj;
      }
    }
    return null;
  }

  function findObjectAt(gx, gy) {
    return findObjectsOnTile(gx, gy)[0] || null;
  }

  function canPlaceObject(gx, gy, size, type, ignoreObjId = null) {
    if (gx < 0 || gy < 0 || gx + size > GRID_SIZE || gy + size > GRID_SIZE) return false;
    // Allow stacking different items/positions on the same square, but prevent accidental exact-spot duplicate
    const dup = state.objects.find(o =>
      o.id !== ignoreObjId &&
      o.type === type && o.x === gx && o.y === gy &&
      Math.abs(o.ox || 0) < 2 && Math.abs(o.oy || 0) < 2
    );
    return !dup;
  }

  // =========================================================================
  // 6. UNDO / REDO & MUTATION
  // =========================================================================
  function captureSnapshot() {
    return JSON.stringify({ terrain: state.terrain, corners: state.corners, objects: state.objects, nextObjId: state.nextObjId });
  }

  function pushUndo() {
    state.undoStack.push(captureSnapshot());
    if (state.undoStack.length > 60) state.undoStack.shift();
    state.redoStack = [];
    updateUndoButtons();
  }

  function restoreSnapshot(snapStr) {
    const data = JSON.parse(snapStr);
    state.terrain = data.terrain;
    state.corners = data.corners || Array.from({ length: GRID_SIZE + 1 }, () => Array.from({ length: GRID_SIZE + 1 }, () => 0));
    state.objects = data.objects;
    state.nextObjId = data.nextObjId || 1;
    state.inspectedObjId = null;
    state.movingObjId = null;
    renderConfigPanel();
    autoSave();
  }

  function undo() {
    if (!state.undoStack.length) return;
    state.redoStack.push(captureSnapshot());
    restoreSnapshot(state.undoStack.pop());
    updateUndoButtons();
    audio.playClick(380);
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.undoStack.push(captureSnapshot());
    restoreSnapshot(state.redoStack.pop());
    updateUndoButtons();
    audio.playClick(460);
  }

  function updateUndoButtons() {
    document.getElementById('btn-undo').disabled = state.undoStack.length === 0;
    document.getElementById('btn-redo').disabled = state.redoStack.length === 0;
  }

