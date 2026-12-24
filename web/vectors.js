// PawDesk vector artwork. Only numeric geometry, drawing attributes and labels
// are stored in the bundled JSON files. All transforms stay in stage units.
'use strict';
(() => {
  const pending = new Map();
  const paths = new WeakMap();
  const patterns = new Map();
  let scratch;
  const drawing = new Set([
    'save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo',
    'rect', 'bezierCurveTo', 'quadraticCurveTo', 'ellipse', 'fillRect', 'strokeRect',
    'translate', 'scale', 'rotate', 'transform', 'fillText'
  ]);
  const attributes = new Set([
    'fillStyle', 'strokeStyle', 'lineWidth', 'lineJoin', 'lineCap', 'shadowColor',
    'shadowBlur', 'globalAlpha', 'globalCompositeOperation', 'textAlign', 'textBaseline',
    'font', 'filter'
  ]);
  const geometry = new Set([
    'rect', 'moveTo', 'lineTo', 'closePath', 'arcTo', 'bezierCurveTo', 'quadraticCurveTo'
  ]);

  async function read(name) {
    const response = await fetch('vectors/' + name + '.json');
    if (!response.ok) throw new Error('Missing artwork: ' + name);
    return response.json();
  }
  function load(name) {
    // Share a single read across a batch of layers. The finished images have
    // their own cache, so don't pin all the source books for the whole session.
    if (!pending.has(name)) {
      pending.set(name, read(name).finally(() => pending.delete(name)));
    }
    return pending.get(name);
  }
  function release() {
    patterns.clear();
    scratch = null;
  }

  function path(shape) {
    let result = paths.get(shape);
    if (result) return result;
    if (shape[0] === 'svg') {
      result = new Path2D(shape[1]);
    } else {
      result = new Path2D();
      for (let i = 1; i < shape.length; i++) {
        const [op, ...args] = shape[i];
        if (op === 'add') result.addPath(path(args[0]), new DOMMatrix(args.slice(1)));
        else if (op === 'svg') result.addPath(new Path2D(args[0]));
        else if (geometry.has(op)) result[op](...args);
        else throw new Error('Unknown outline: ' + op);
      }
    }
    paths.set(shape, result);
    return result;
  }

  // Stripes repeat across poses. Compositing masks change every frame, so
  // share a single scratch surface rather than retaining a canvas per frame.
  function surface(spec, repeat) {
    const key = repeat && JSON.stringify(spec);
    if (key && patterns.has(key)) return patterns.get(key);
    const canvas = (!repeat && scratch) || document.createElement('canvas');
    canvas.width = spec[1];
    canvas.height = spec[2];
    const ctx = canvas.getContext('2d');
    for (const row of spec[3]) paint(ctx, row);
    if (key) patterns.set(key, canvas);
    else scratch = canvas;
    return canvas;
  }
  function color(c, spec) {
    if (!Array.isArray(spec)) return spec;
    if (spec[0] === 'pattern') {
      const brush = c.createPattern(surface(spec[1], true), spec[2]);
      brush.setTransform(new DOMMatrix(spec.slice(3)));
      return brush;
    }
    const brush = spec[0] === 'linear' ? c.createLinearGradient(...spec[1]) : c.createRadialGradient(...spec[1]);
    for (let i = 2; i < spec.length; i += 2) brush.addColorStop(spec[i], spec[i + 1]);
    return brush;
  }
  function paint(c, row) {
    const op = row[0];
    if (op[0] === '=') {
      const name = op.slice(1);
      if (!attributes.has(name)) throw new Error('Unknown style: ' + name);
      c[name] = color(c, row[1]);
    } else if (op === 'fill' || op === 'stroke' || op === 'clip') {
      if (row.length === 1) c[op]();
      else if (row.length === 2) c[op](path(row[1]));
      else c[op](path(row[1]), row[2]);
    } else if (op === 'drawImage') {
      c.drawImage(surface(row[1], false), ...row.slice(2));
    } else if (drawing.has(op)) {
      c[op](...row.slice(1));
    } else throw new Error('Unknown drawing primitive: ' + op);
  }
  function render(c, book, ids) {
    c.save();
    c.lineCap = c.lineJoin = 'round';
    for (const id of ids) paint(c, book.ops[id]);
    c.restore();
  }
  async function layer(name, bounds, source) {
    const book = source || await load(bounds.src.startsWith('gear/') ? 'gear' : 'cats');
    const [x, y, w, h] = bounds.rect;
    const canvas = document.createElement('canvas');
    // Cache at the same resolution as the earlier still layers for the
    // existing limb, torso and eyelid warps, but only for requested poses.
    canvas.width = Math.round(w * 2.5);
    canvas.height = Math.round(h * 2.5);
    const c = canvas.getContext('2d', {willReadFrequently:true});
    c.setTransform(2.5, 0, 0, 2.5, -x * 2.5, -y * 2.5);
    render(c, book, book.items[name]);
    // Decode once as a regular image. WebView2 can then reuse its filtered
    // downscales at small sizes instead of point-sampling a mutable canvas.
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    if (!blob) return createImageBitmap(canvas);
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // An exchange uses a shared set of contours and just two coats. Drop all
  // three when the exchange finishes. Negative indices select coat details.
  async function pair(from, to) {
    const [shared, a, b] = await Promise.all([read('shared'), read('actors/' + from), read('actors/' + to)]);
    return function draw(c, role, index, x, y) {
      const book = role === 'resident' ? a : b;
      c.save();
      c.translate(x, y);
      c.lineCap = c.lineJoin = 'round';
      for (const id of book[role][index]) paint(c, id < 0 ? book.ops[-1 - id] : shared[id]);
      c.restore();
    };
  }
  window.PawVectors = {layer, pair, load, render, release, color};
})();
