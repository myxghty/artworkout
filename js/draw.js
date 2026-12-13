
export const BACKGROUND = "#ffffff";
export function setupCanvas(canvas, getBrush, { onStart, onPoint, onEnd }) {
  const ctx = canvas.getContext("2d");
  let stroke = null;

  function getPoint(e) {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    return [round(x), round(y)];
  }

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    const { color, size } = getBrush();
    const first = getPoint(e);
    stroke = { color, size, points: [first] };
    drawStroke(ctx, stroke);
    onStart({ color, size, points: [first] });
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!stroke) return;
    const p = getPoint(e);
    const last = stroke.points[stroke.points.length - 1];
    if (p[0] === last[0] && p[1] === last[1]) return;
    stroke.points.push(p);
    drawSegment(ctx, last, p, stroke.color, stroke.size);
    onPoint(p);
  });

  function finish() {
    if (!stroke) return;
    stroke = null;
    onEnd();
  }
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);

  return ctx;
}

export function drawStroke(ctx, stroke, fromIndex = 0) {
  const pts = stroke.points;
  if (!pts || pts.length === 0 || fromIndex >= pts.length) return;

  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  setStyle(ctx, stroke.color, stroke.size);

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0][0] * w, pts[0][1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = stroke.color;
    ctx.fill();
    return;
  }

  const start = Math.max(0, fromIndex - 1);
  ctx.beginPath();
  ctx.moveTo(pts[start][0] * w, pts[start][1] * h);
  for (let i = start + 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0] * w, pts[i][1] * h);
  }
  ctx.stroke();
}

export function clearCanvas(ctx) {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
}

function drawSegment(ctx, a, b, color, size) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  setStyle(ctx, color, size);
  ctx.beginPath();
  ctx.moveTo(a[0] * w, a[1] * h);
  ctx.lineTo(b[0] * w, b[1] * h);
  ctx.stroke();
}

function setStyle(ctx, color, size) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, (size * ctx.canvas.width) / 1000);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
}

function round(n) {
  const clamped = Math.min(1, Math.max(0, n));
  return Math.round(clamped * 10000) / 10000;
}