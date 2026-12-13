
export function createColorPicker({ button, panel, onChange }) {
  const q = (sel) => panel.querySelector(sel);

  const wheel = q(".color-wheel");
  const darkOverlay = q(".wheel-dark");
  const marker = q(".wheel-marker");
  const preview = q(".picker-preview");
  const hexBox = q(".hex-box");
  const hexInput = q(".hex-input");

  const sliders = {
    r: q('[data-slider="r"]'),
    g: q('[data-slider="g"]'),
    b: q('[data-slider="b"]'),
    s: q('[data-slider="s"]'),
    v: q('[data-slider="v"]'),
  };
  const outputs = {
    r: q('[data-out="r"]'),
    g: q('[data-out="g"]'),
    b: q('[data-out="b"]'),
    s: q('[data-out="s"]'),
    v: q('[data-out="v"]'),
  };

  const state = { h: 0, s: 0, v: 0 };

  // ---------- Redraw everything from the current state ---------
  function render(source, exactRgb, silent = false) {
    const rgb = exactRgb || hsvToRgb(state.h, state.s, state.v);
    const hex = rgbToHex(rgb);

    const angle = (state.h * Math.PI) / 180;
    marker.style.left = `${50 + Math.sin(angle) * state.s * 50}%`;
    marker.style.top = `${50 - Math.cos(angle) * state.s * 50}%`;
    marker.style.setProperty("--c", hex);
    darkOverlay.style.opacity = String(1 - state.v);

    preview.style.setProperty("--c", hex);
    button.style.setProperty("--c", hex);
    if (source !== "hex") {
      hexInput.value = hex;
      hexBox.classList.remove("invalid");
    }

    if (source !== "rgb") {
      sliders.r.value = rgb.r;
      sliders.g.value = rgb.g;
      sliders.b.value = rgb.b;
    }
    if (source !== "s") sliders.s.value = Math.round(state.s * 100);
    if (source !== "v") sliders.v.value = Math.round(state.v * 100);
    outputs.r.textContent = rgb.r;
    outputs.g.textContent = rgb.g;
    outputs.b.textContent = rgb.b;
    outputs.s.textContent = `${Math.round(state.s * 100)}%`;
    outputs.v.textContent = `${Math.round(state.v * 100)}%`;

    const { r, g, b } = rgb;
    setTrack(sliders.r, `rgb(0,${g},${b})`, `rgb(255,${g},${b})`);
    setTrack(sliders.g, `rgb(${r},0,${b})`, `rgb(${r},255,${b})`);
    setTrack(sliders.b, `rgb(${r},${g},0)`, `rgb(${r},${g},255)`);
    setTrack(sliders.s, rgbToHex(hsvToRgb(state.h, 0, state.v)), rgbToHex(hsvToRgb(state.h, 1, state.v)));
    setTrack(sliders.v, "#000000", rgbToHex(hsvToRgb(state.h, state.s, 1)));

    if (!silent) onChange(hex);
  }

  function setTrack(slider, from, to) {
    slider.style.setProperty("--track", `linear-gradient(to right, ${from}, ${to})`);
  }

  // ---------- Colour wheel: click or drag ----------
  let dragging = false;

  function pickFromWheel(e) {
    const rect = wheel.getBoundingClientRect();
    const radius = rect.width / 2;
    const dx = e.clientX - (rect.left + radius);
    const dy = e.clientY - (rect.top + radius);
    state.h = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    state.s = Math.min(1, Math.hypot(dx, dy) / radius);
    if (state.v < 0.3) state.v = 1;
    render("wheel");
  }

  wheel.addEventListener("pointerdown", (e) => {
    dragging = true;
    wheel.setPointerCapture(e.pointerId);
    pickFromWheel(e);
  });
  wheel.addEventListener("pointermove", (e) => {
    if (dragging) pickFromWheel(e);
  });
  wheel.addEventListener("pointerup", () => (dragging = false));
  wheel.addEventListener("pointercancel", () => (dragging = false));

  // ---------- RGB sliders ----------
  for (const key of ["r", "g", "b"]) {
    sliders[key].addEventListener("input", () => {
      const rgb = {
        r: Number(sliders.r.value),
        g: Number(sliders.g.value),
        b: Number(sliders.b.value),
      };
      const hsv = rgbToHsv(rgb);
      if (hsv.h !== null) state.h = hsv.h;
      if (hsv.v > 0) state.s = hsv.s;
      state.v = hsv.v;
      render("rgb", rgb);
    });
  }

  // ---------- Saturation and brightness sliders ----------
  sliders.s.addEventListener("input", () => {
    state.s = Number(sliders.s.value) / 100;
    render("s");
  });
  sliders.v.addEventListener("input", () => {
    state.v = Number(sliders.v.value) / 100;
    render("v");
  });

  // ---------- Hex box ----------
  hexInput.addEventListener("input", () => {
    const hex = parseHex(hexInput.value);
    if (!hex) {
      hexBox.classList.add("invalid");
      return;
    }
    hexBox.classList.remove("invalid");
    loadHex(hex);
    render("hex");
  });
  hexInput.addEventListener("change", () => {
    hexInput.value = rgbToHex(hsvToRgb(state.h, state.s, state.v));
    hexBox.classList.remove("invalid");
  });

  function loadHex(hex) {
    const hsv = rgbToHsv(hexToRgb(hex));
    if (hsv.h !== null) state.h = hsv.h;
    if (hsv.v > 0) state.s = hsv.s;
    state.v = hsv.v;
  }

  // ---------- Opening and closing ----------
  function open() {
    panel.hidden = false;
    const b = button.getBoundingClientRect();
    const w = panel.offsetWidth;
    const left = Math.min(Math.max(8, b.left + b.width / 2 - w / 2), window.innerWidth - w - 8);
    panel.style.left = `${left}px`;
    panel.style.top = `${b.bottom + 8}px`;
  }

  function close() {
    panel.hidden = true;
  }

  button.addEventListener("click", () => (panel.hidden ? open() : close()));

  document.addEventListener("pointerdown", (e) => {
    if (!panel.hidden && !panel.contains(e.target) && !button.contains(e.target)) close();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  window.addEventListener("resize", close);

  // ---------- Used by app.js ----------
  return {
    setColor(hex) {
      loadHex(hex);
      render(null, hexToRgb(hex), true);
    },
  };
}

// ---------- Colour maths ----------
export function parseHex(text) {
  let hex = text.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    hex = hex.split("").map((ch) => ch + ch).join("");
  }
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex({ r, g, b }) {
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function hsvToRgb(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60)       [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else              [r, g, b] = [c, 0, x];
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

function rgbToHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = null;
  if (d !== 0) {
    if (max === r)      h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else                h = 60 * ((r - g) / d + 4); 
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}