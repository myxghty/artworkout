import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import {
  getDatabase, ref, push, set, get, remove, update,
  onChildAdded, onChildChanged, onChildRemoved, onValue, onDisconnect,
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-database.js";
import { setupCanvas, drawStroke, clearCanvas } from "./draw.js";
import { firebaseConfig } from "./config.js";
import { createColorPicker } from "./picker.js";

// ---------- Firebase ----------
let db = null;
try {
  db = getDatabase(initializeApp(firebaseConfig));
} catch (err) {
  console.error(err);
  const box = document.getElementById("lobby-error");
  box.textContent = "Firebase isn't set up yet: paste your config into js/config.js.";
  box.hidden = false;
}

// ---------- Room codes ----------
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;

function makeCode() {
  const random = crypto.getRandomValues(new Uint32Array(CODE_LENGTH));
  return Array.from(random, (n) => CODE_CHARS[n % CODE_CHARS.length]).join("");
}

function isValidCode(code) {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_CHARS.includes(c));
}

// ---------- Page elements ----------
const $ = (id) => document.getElementById(id);

const lobby = $("lobby");
const room = $("room");
const createBtn = $("create-btn");
const joinForm = $("join-form");
const codeInput = $("code-input");
const lobbyError = $("lobby-error");
const roomCodeLabel = $("room-code");
const copyBtn = $("copy-btn");
const onlineCount = $("online-count");
const sizeInput = $("size-input");
const eraserBtn = $("eraser-btn");
const clearBtn = $("clear-btn");
const leaveBtn = $("leave-btn");
const undoBtn = $("undo-btn");
const redoBtn = $("redo-btn");
const canvas = $("canvas");
const toast = $("toast");
const cursorLayer = $("cursors");
const meLabel = $("me-label");
const nameInput = $("name-input");
const inviteHint = $("invite-hint");
const swatchBox = $("swatches");
const saveBtn = $("save-btn");
const musicBtn = $("music-btn");
const nextBtn = $("next-btn");
const NAMES = ["Panda", "Fox", "Otter", "Koala", "Tiger", "Owl", "Penguin", "Bunny", "Dolphin", "Raccoon"];
const COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899"];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const me = { name: pick(NAMES), color: pick(COLORS) };

const NAME_KEY = "sharedCanvasName";
try {
  nameInput.value = localStorage.getItem(NAME_KEY) || "";
} catch {}

function chooseName() {
  const typed = nameInput.value.trim().slice(0, 20);
  if (typed) me.name = typed;
  try {
    localStorage.setItem(NAME_KEY, typed);
  } catch {}
}

// ---------- State ----------
let roomCode = null;
let strokesRef = null;
let meRef = null;
let eraser = false;

const strokes = new Map();
const drawnCount = new Map();
const myKeys = new Set();
const myStrokeOrder = [];
const redoStack = [];

let liveKey = null;
let pending = {};
let nextIndex = 0;
let flushTimer = null;

const SEND_EVERY_MS = 50;

let cursorRef = null;
let cursorPending = null;
let cursorTimer = null;
const cursorEls = new Map();

// ---------- Colours ----------
const PALETTE = [
  "#1f2937", "#ef4444", "#f97316", "#eab308", "#22c55e",
  "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#92400e",
];
let currentColor = PALETTE[0];

for (const color of PALETTE) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "swatch";
  btn.style.background = color;
  btn.dataset.color = color;
  btn.title = color;
  btn.addEventListener("click", () => setColor(color));
  swatchBox.appendChild(btn);
}

const picker = createColorPicker({
  button: $("picker-btn"),
  panel: $("picker-panel"),
  onChange: (hex) => setColor(hex, "picker"),
});

function setColor(color, source) {
  currentColor = color.toLowerCase();
  if (source !== "picker") picker.setColor(currentColor);
  for (const btn of swatchBox.children) {
    btn.classList.toggle("active", btn.dataset.color === currentColor);
  }
  eraser = false;
  eraserBtn.classList.remove("active");
}

setColor(currentColor);

// ---------- Canvas ----------
function getBrush() {
  const size = Number(sizeInput.value);
  if (eraser) {
    return { color: "#ffffff", size: Math.min(size * 3, 60) };
  }
  return { color: currentColor, size };
}

const ctx = setupCanvas(canvas, getBrush, {
  onStart: startLiveStroke,
  onPoint: addLivePoint,
  onEnd: endLiveStroke,
});

function redrawAll() {
  clearCanvas(ctx);
  for (const [key, stroke] of strokes) {
    drawStroke(ctx, stroke);
    drawnCount.set(key, stroke.points.length);
  }
}

function resizeCanvas() {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  redrawAll();
}
new ResizeObserver(resizeCanvas).observe(canvas);

// ---------- Sending my stroke live ----------
function startLiveStroke(stroke) {
  if (!strokesRef) return;
  const newRef = push(strokesRef);
  liveKey = newRef.key;
  myKeys.add(liveKey);
  myStrokeOrder.push(liveKey);
  redoStack.length = 0;
  updateUndoRedo();
  nextIndex = 1;
  pending = {};
  set(newRef, stroke).catch(() => {
    showToast("Couldn't save that stroke. Check your Firebase rules.");
  });
}

function addLivePoint(point) {
  if (!liveKey) return;
  pending[nextIndex] = point;
  nextIndex++;
  if (!flushTimer) {
    flushTimer = setTimeout(sendPending, SEND_EVERY_MS);
  }
}

function sendPending() {
  flushTimer = null;
  if (!liveKey || Object.keys(pending).length === 0) return;
  const pointsRef = ref(db, `rooms/${roomCode}/strokes/${liveKey}/points`);
  update(pointsRef, pending).catch(() => {});
  pending = {};
}

function endLiveStroke() {
  clearTimeout(flushTimer);
  sendPending();
  liveKey = null;
}
// ---------- Undo/Redo --------------
function updateUndoRedo() {
  undoBtn.disabled = myStrokeOrder.length === 0;
  redoBtn.disabled = redoStack.length === 0;
}

function undoLastStroke() {
  const key = myStrokeOrder.pop();
  if (!key) return;
  const stroke = strokes.get(key);
  if (stroke) redoStack.push(stroke);
  remove(ref(db, `rooms/${roomCode}/strokes/${key}`)).catch(() => {});
  updateUndoRedo();
}

function redoStroke() {
  const stroke = redoStack.pop();
  if (!stroke || !strokesRef) return;
  const newRef = push(strokesRef);
  myStrokeOrder.push(newRef.key);
  set(newRef, stroke).catch(() => {});
  updateUndoRedo();
}

// ---------- Receiving strokes ----------
function toPoints(points) {
  if (Array.isArray(points)) return points.filter(Boolean);
  return Object.values(points || {});
}

function handleStroke(snap) {
  const data = snap.val();
  if (!data || !data.points) return;
  const stroke = { color: data.color, size: data.size, points: toPoints(data.points) };
  strokes.set(snap.key, stroke);

  if (myKeys.has(snap.key)) {
    drawnCount.set(snap.key, stroke.points.length);
    return;
  }

  const from = drawnCount.get(snap.key) || 0;
  drawStroke(ctx, stroke, from);
  drawnCount.set(snap.key, stroke.points.length);
}

// ---------- Live cursors ----------
canvas.addEventListener("pointermove", (e) => {
  if (!cursorRef) return;
  const r = canvas.getBoundingClientRect();
  cursorPending = {
    x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000,
    y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000,
  };
  if (!cursorTimer) {
    cursorTimer = setTimeout(sendCursor, SEND_EVERY_MS);
  }
});

canvas.addEventListener("pointerleave", () => {
  if (!cursorRef) return;
  clearTimeout(cursorTimer);
  cursorTimer = null;
  cursorPending = null;
  remove(cursorRef).catch(() => {});
});

function sendCursor() {
  cursorTimer = null;
  if (!cursorRef || !cursorPending) return;
  const x = Math.min(1, Math.max(0, cursorPending.x));
  const y = Math.min(1, Math.max(0, cursorPending.y));
  set(cursorRef, { x, y, name: me.name, color: me.color }).catch(() => {});
  cursorPending = null;
}

function showCursor(snap) {
  if (meRef && snap.key === meRef.key) return;
  const data = snap.val();
  if (!data) return;

  let el = cursorEls.get(snap.key);
  if (!el) {
    el = document.createElement("div");
    el.className = "cursor";
    el.innerHTML = `<span class="dot"></span><span class="name"></span>`;
    cursorLayer.appendChild(el);
    cursorEls.set(snap.key, el);
  }
  el.style.setProperty("--c", data.color);
  el.querySelector(".name").textContent = data.name;
  el.style.left = `${data.x * 100}%`;
  el.style.top = `${data.y * 100}%`;
}

function hideCursor(snap) {
  const el = cursorEls.get(snap.key);
  if (el) {
    el.remove();
    cursorEls.delete(snap.key);
  }
}

// ---------- Joining a room ----------
async function enterRoom(code) {
  if (!db) return;
  chooseName();
  roomCode = code;
  history.replaceState(null, "", `?room=${code}`);
  roomCodeLabel.textContent = code;
  meLabel.textContent = `You are ${me.name}`;
  meLabel.style.background = me.color;
  lobby.hidden = true;
  room.hidden = false;
  resizeCanvas();
  strokesRef = ref(db, `rooms/${code}/strokes`);
  onChildAdded(strokesRef, handleStroke);
  onChildChanged(strokesRef, handleStroke);

  onChildRemoved(strokesRef, (snap) => {
    strokes.delete(snap.key);
    drawnCount.delete(snap.key);
    const i = myStrokeOrder.indexOf(snap.key);
    if (i !== -1) myStrokeOrder.splice(i, 1);
    updateUndoRedo();
    redrawAll();
  });

  const usersRef = ref(db, `rooms/${code}/users`);

  try {
    const existing = await get(usersRef);
    const alreadyHere = new Set(Object.keys(existing.val() || {}));

    meRef = push(usersRef);
    await set(meRef, true);
    onDisconnect(meRef).remove();

    onChildAdded(usersRef, (snap) => {
      if (snap.key !== meRef.key && !alreadyHere.has(snap.key)) {
        showToast("🎉 Someone joined the room!");
      }
    });

    onValue(usersRef, (snap) => {
      onlineCount.textContent = `${snap.size} online`;
    });

    cursorRef = ref(db, `rooms/${code}/cursors/${meRef.key}`);
    onDisconnect(cursorRef).remove();

    const cursorsRef = ref(db, `rooms/${code}/cursors`);
    onChildAdded(cursorsRef, showCursor);
    onChildChanged(cursorsRef, showCursor);
    onChildRemoved(cursorsRef, hideCursor);
  } catch {
    showToast("Couldn't connect. Check your Firebase config and rules.");
  }
}

// ---------- Lobby buttons ----------
createBtn.addEventListener("click", () => {
  enterRoom(makeCode());
});

joinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  if (!isValidCode(code)) {
    lobbyError.textContent = "Room codes are 6 letters/numbers, like K7MQ2P.";
    lobbyError.hidden = false;
    return;
  }
  enterRoom(code);
});

// ---------- Toolbar buttons ----------
copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    showToast("Invite link copied!");
  } catch {
    showToast(`Share this code: ${roomCode}`);
  }
});

saveBtn.addEventListener("click", ()=>{
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "drawing-" + roomCode + ".png"; 
    link.click();
})

eraserBtn.addEventListener("click", () => {
  eraser = !eraser;
  eraserBtn.classList.toggle("active", eraser);
});

clearBtn.addEventListener("click", () => {
  if (!strokesRef) return;
  if (confirm("Clear the canvas for everyone in this room?")) {
    remove(strokesRef).catch(() => showToast("Couldn't clear the canvas."));
  }
});

undoBtn.addEventListener("click", undoLastStroke);
redoBtn.addEventListener("click", redoStroke);

leaveBtn.addEventListener("click", async () => {
  if (cursorRef) {
    await remove(cursorRef).catch(() => {});
  }
  if (meRef) {
    await remove(meRef).catch(() => {});
  }
  location.href = location.pathname;
});

// ---------- Lofi music ----------
const TRACKS = [
  "lofi-chill.mp3",
  "lofi-gaming.mp3",
  "lofi-relaxing.mp3",
  "lofi-romantic.mp3",
  "lofi-vlog.mp3",
];
const music = new Audio();
music.volume = 0.4;
let trackIndex = Math.floor(Math.random() * TRACKS.length);

const trackName = (i) => TRACKS[i].replace("lofi-", "").replace(".mp3", "");

function loadTrack(i) {
  trackIndex = (i + TRACKS.length) % TRACKS.length;
  music.src = `assets/music/${TRACKS[trackIndex]}`;
}

function playMusic() {
  music.play()
    .then(() => {
      musicBtn.textContent = "Music: On";
      musicBtn.classList.add("active");
      showToast(`Now playing: ${trackName(trackIndex)}`);
    })
    .catch(() => showToast("Couldn't play the music file."));
}

function pauseMusic() {
  music.pause();
  musicBtn.textContent = "Music: Off";
  musicBtn.classList.remove("active");
}

musicBtn.addEventListener("click", () => (music.paused ? playMusic() : pauseMusic()));

nextBtn.addEventListener("click", () => {
  loadTrack(trackIndex + 1);
  playMusic();
});

music.addEventListener("ended", () => {
  loadTrack(trackIndex + 1);
  playMusic();
});

loadTrack(trackIndex);

// ---------- Toast messages ----------
let toastTimer = null;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2500);
}

document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (!roomCode) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === "z" && !e.shiftKey) {
    e.preventDefault();
    undoLastStroke();
  } else if ((e.ctrlKey || e.metaKey) && (key === "y" || (e.shiftKey && key === "z"))) {
    e.preventDefault();
    redoStroke();
  }
});

// ---------- Start ----------
const codeFromUrl = (new URLSearchParams(location.search).get("room") || "").toUpperCase();
if (isValidCode(codeFromUrl)) {
  codeInput.value = codeFromUrl;
  inviteHint.textContent = `You've been invited to room ${codeFromUrl}. Type your name and press Join.`;
  inviteHint.hidden = false;
  nameInput.focus();
}

updateUndoRedo();