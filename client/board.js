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
export function paintBoard(svg, lines) {
  svg.setAttribute("viewBox", "0 0 1000 560");
  const drawing = document.createDocumentFragment();
  for (let y = 80; y < 560; y += 80) {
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
  for (const { points, width, color } of lines) {
    const ink = Object.hasOwn(inkColors, color)
      ? inkColors[color]
      : inkColors.navy;
    if (points.length === 1) {
      drawing.append(
        element("circle", {
          cx: points[0][0],
          cy: points[0][1],
          r: width / 2,
          fill: ink,
        }),
      );
    } else {
      drawing.append(
        element("polyline", {
          fill: "none",
          stroke: ink,
          "stroke-width": width,
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
          points: points.map(([x, y]) => x + "," + y).join(" "),
        }),
      );
    }
  }
  svg.replaceChildren(drawing);
}

export function showBoard(slot, board) {
  if (!slot || slot.dataset.revision === (board?.revision ?? "")) return;
  slot.dataset.revision = board?.revision ?? "";
  if (!board?.lines?.length) {
    slot.replaceChildren();
    slot.hidden = true;
    return;
  }
  const svg = element("svg", { role: "img", "aria-label": "老师展示的板书" });
  paintBoard(svg, board.lines);
  const title = document.createElement("strong");
  title.textContent = "随堂板书";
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
