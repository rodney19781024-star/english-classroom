// One renderer for the instructor's preview and the public student display.
// Only fixed attributes and normalized points can be projected.
const ns = "http://www.w3.org/2000/svg";
export const inkColors = Object.freeze({
  navy: "#183b61",
  red: "#c33034",
  green: "#086f55",
  purple: "#6942a3",
});
function element(name, attributes) {
  const node = document.createElementNS(ns, name);
  for (const [key, value] of Object.entries(attributes))
    node.setAttribute(key, String(value));
  return node;
}
// Break the explicitly projected text into fixed logical pages, so a mark
// stays on its target despite different device sizes or system font settings.
export function boardSections(text = "") {
  const rows = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    let row = "",
      used = 0;
    for (const letter of paragraph) {
      const size = letter.codePointAt(0) > 255 ? 2 : 1;
      if (used + size > 56) {
        rows.push(row);
        used = 0;
        row = "";
      }
      row += letter;
      used += size;
    }
    rows.push(row);
  }
  const pages = [];
  for (let i = 0; i < rows.length && pages.length < 500; i += 10)
    pages.push(rows.slice(i, i + 10));
  return pages;
}
function write(parent, value, x, y, size, color, maxWidth, center = false) {
  const attrs = {
    x,
    y,
    fill: color,
    "font-size": size,
    "font-family": "ui-monospace, Consolas, monospace",
    "text-anchor": center ? "middle" : "start",
    "xml:space": "preserve",
  };
  const estimated = Array.from(value).reduce(
    (n, ch) => n + (ch.codePointAt(0) > 255 ? size : size * 0.61),
    0,
  );
  if (estimated > 0) {
    attrs.textLength = Math.min(maxWidth, estimated);
    attrs.lengthAdjust = "spacingAndGlyphs";
  }
  const node = element("text", attrs);
  node.textContent = value;
  parent.append(node);
}
function backdrop(drawing, { background, slide, picture }) {
  if (background?.kind === "figure") {
    if (
      picture &&
      (/^data:image\/jpeg;base64,\/9j\//.test(picture) ||
        picture.startsWith("blob:"))
    ) {
      drawing.append(
        element("image", {
          href: picture,
          x: 0,
          y: 0,
          width: 1000,
          height: 560,
          preserveAspectRatio: "xMidYMid meet",
        }),
      );
    } else
      write(drawing, "图表加载中", 500, 274, 29, inkColors.navy, 880, true);
  } else if (background?.kind === "slide" && slide) {
    const lines = boardSections(slide.text)[background.section] ?? [];
    if (lines.length === 1 && lines[0].length < 26 && slide.large)
      write(drawing, lines[0], 500, 294, 74, inkColors.navy, 934, true);
    else
      lines.forEach((line, i) =>
        write(drawing, line, 32, 52 + i * 50, 27, inkColors.navy, 932),
      );
  } else
    for (let y = 80; y < 560; y += 80)
      drawing.append(
        element("line", {
          x1: 0,
          y1: y,
          x2: 1000,
          y2: y,
          stroke: "#dce7f0",
          "stroke-width": 1.5,
        }),
      );
}
export function paintBoard(svg, lines, options = {}) {
  svg.setAttribute("viewBox", "0 0 1000 560");
  const drawing = document.createDocumentFragment();
  if (!options.inkOnly) backdrop(drawing, options);
  for (const item of lines) {
    const { points, width, color, tool = "pen" } = item;
    const ink = Object.hasOwn(inkColors, color)
      ? inkColors[color]
      : inkColors.navy;
    const [x, y] = points[0],
      [u, v] = points.at(-1);
    const stroke = tool === "marker" ? width * 4 : width;
    const style = {
      stroke: ink,
      "stroke-width": stroke,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      opacity: tool === "marker" ? 0.28 : 1,
      fill: "none",
    };
    if (tool === "text") {
      if (item.covered)
        drawing.append(
          element("rect", {
            x,
            y: Math.max(0, y - 40),
            width: 286,
            height: 48,
            rx: 5,
            fill: ink,
          }),
        );
      else
        write(
          drawing,
          item.text,
          x,
          y,
          width === 6 ? 29 : 40,
          ink,
          Math.max(1, 992 - x),
        );
    } else if (tool === "mask" || tool === "rectangle") {
      drawing.append(
        element("rect", {
          ...style,
          x: Math.min(x, u),
          y: Math.min(y, v),
          width: Math.abs(u - x),
          height: Math.abs(v - y),
          fill: tool === "mask" ? ink : "none",
        }),
      );
    } else if (tool === "ellipse") {
      drawing.append(
        element("ellipse", {
          ...style,
          cx: (x + u) / 2,
          cy: (y + v) / 2,
          rx: Math.abs(u - x) / 2,
          ry: Math.abs(v - y) / 2,
        }),
      );
    } else if (tool === "line" || tool === "arrow") {
      drawing.append(element("line", { ...style, x1: x, y1: y, x2: u, y2: v }));
      if (tool === "arrow") {
        const angle = Math.atan2(v - y, u - x);
        const length = Math.min(Math.hypot(v - y, u - x) * 0.52, width * 4.5);
        for (const offset of [-0.52, 0.52])
          drawing.append(
            element("line", {
              ...style,
              x1: u,
              y1: v,
              x2: u - length * Math.cos(angle + offset),
              y2: v - length * Math.sin(angle + offset),
            }),
          );
      }
    } else if (points.length === 1)
      drawing.append(
        element("circle", {
          cx: x,
          cy: y,
          r: stroke / 2,
          fill: ink,
          opacity: style.opacity,
        }),
      );
    else
      drawing.append(
        element("polyline", {
          ...style,
          points: points.map(([a, b]) => a + "," + b).join(" "),
        }),
      );
  }
  svg.replaceChildren(drawing);
}
export function eraseIndex(lines, [x, y]) {
  const dist = (a, b) => {
    const [u, v] = a,
      dx = b[0] - u,
      dy = b[1] - v;
    const f = Math.max(
      0,
      Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy || 1)),
    );
    return Math.hypot(u + dx * f - x, v + dy * f - y);
  };
  for (let i = lines.length - 1; i >= 0; i--) {
    const { points, tool, width, text } = lines[i],
      tolerance = 14 + width;
    const [a, b] = points[0],
      [u, v] = points.at(-1);
    if (tool === "text") {
      if (
        y >= b - 45 &&
        y <= b + 10 &&
        x >= a - 6 &&
        x <= a + Math.max(286, (text?.length || 0) * 23)
      )
        return i;
    } else if (tool === "mask" || tool === "rectangle") {
      if (
        x >= Math.min(a, u) - tolerance &&
        x <= Math.max(a, u) + tolerance &&
        y >= Math.min(b, v) - tolerance &&
        y <= Math.max(b, v) + tolerance &&
        (tool === "mask" ||
          Math.min(
            Math.abs(x - a),
            Math.abs(x - u),
            Math.abs(y - b),
            Math.abs(y - v),
          ) <= tolerance)
      )
        return i;
    } else if (tool === "ellipse") {
      const rx = Math.max(1, Math.abs(a - u) / 2),
        ry = Math.max(1, Math.abs(b - v) / 2);
      if (
        Math.abs(
          Math.hypot((x - (a + u) / 2) / rx, (y - (b + v) / 2) / ry) - 1,
        ) *
          Math.min(rx, ry) <=
        tolerance
      )
        return i;
    } else if (
      points.some((p, j) => dist(p, points[Math.max(0, j - 1)]) <= tolerance)
    )
      return i;
  }
  return -1;
}
export function laserPoint(svg, laser) {
  if (!svg) return;
  const old = svg.querySelector("[data-laser]");
  if (old && old.getAttribute("data-laser") === laser?.id) return;
  old?.remove();
  if (!laser || laser.remainingMs <= 0) return;
  const [cx, cy] = laser.point;
  const marker = element("g", { "data-laser": laser.id });
  marker.append(
    element("circle", { cx, cy, r: 23, fill: "#e83535", opacity: 0.29 }),
    element("circle", {
      cx,
      cy,
      r: 10,
      fill: "#db2525",
      stroke: "white",
      "stroke-width": 3,
    }),
  );
  svg.append(marker);
  setTimeout(() => marker.remove(), Math.min(laser.remainingMs, 3500));
}
// The presenter paints a centered, aspect-fit image on a 1000 x 560 board.
// Crop the empty margins in board coordinates, before CSS scales the page.
export function paintFigureInk(svg, lines, width, height) {
  if (!(width > 0 && height > 0)) return;
  const scale = Math.min(1000 / width, 560 / height);
  const w = width * scale, h = height * scale;
  paintBoard(svg, lines, { inkOnly: true });
  svg.setAttribute("viewBox", [(1000 - w) / 2, (560 - h) / 2, w, h].join(" "));
}

export function showBoard(slot, board, options = {}) {
  if (!slot) return;
  const stamp = board?.revision ?? "";
  const stage = slot.parentElement?.querySelector(".figure-stage");
  const overlay = stage?.querySelector("svg");
  if (slot.dataset.revision === stamp) {
    laserPoint(overlay ?? slot.querySelector("svg"), options.laser);
    return;
  }
  overlay?.remove();
  slot.dataset.revision = stamp;
  if (board?.background?.kind === "figure" && options.slide?.figure) {
    slot.replaceChildren();
    slot.hidden = true;
    // If decoding is pending, studentBoard redraws on classroom-figure.
    const image = stage?.querySelector("img");
    if (!image?.naturalWidth) return;
    const svg = element("svg", { role: "img", "aria-label": "老师展示的板书" });
    paintFigureInk(svg, board.lines, image.naturalWidth, image.naturalHeight);
    laserPoint(svg, options.laser);
    stage.append(svg);
    return;
  }
  if (!board?.lines?.length && !board?.background) {
    slot.replaceChildren();
    slot.hidden = true;
    return;
  }
  const svg = element("svg", { role: "img", "aria-label": "老师展示的板书" });
  const draw = () => {
    const picture = slot.parentElement?.querySelector(".figure img")?.src;
    paintBoard(svg, board.lines, {
      ...options,
      background: board.background,
      picture,
    });
    laserPoint(svg, options.laser);
  };
  draw();
  const title = document.createElement("strong");
  title.textContent =
    "随堂板书" + (board.page ? " · 第 " + board.page + " 页" : "");
  const panel = document.createElement("div");
  panel.className = "figure-area";
  panel.append(svg);
  const zoom = document.createElement("button");
  zoom.type = "button";
  zoom.textContent = "放大板书";
  zoom.setAttribute("aria-pressed", "false");
  zoom.onclick = () => {
    const on = panel.classList.toggle("magnify");
    zoom.textContent = on ? "还原板书" : "放大板书";
    zoom.setAttribute("aria-pressed", String(on));
    panel.scrollTo(0, 0);
  };
  const head = document.createElement("div");
  head.append(title, zoom);
  slot.hidden = false;
  slot.replaceChildren(head, panel);
}
