// The screen id is the only selector. A student never receives a file id,
// a storage URL or an unselected page. Drop late replies after a page change.
export function lessonFigure({ el, button, screen, caption, display, active }) {
  const box = el("div", "figure");
  async function load() {
    if (!active()) return;
    const status = el("p", "", "正在加载图表…");
    status.role = "status";
    box.replaceChildren(status);
    try {
      const { jpeg } = await display({ type: "figure", screen });
      if (!active()) return;
      if (
        typeof jpeg !== "string" ||
        !jpeg.startsWith("/9j/") ||
        jpeg.length > 8 * 1024 * 1024
      )
        throw Error("图表无效");
      const image = el("img");
      image.alt = caption || "课堂图表";
      image.src = "data:image/jpeg;base64," + jpeg;
      await image.decode();
      if (!active()) return;
      const panel = el("div", "figure-area");
      panel.append(image);
      const zoom = button("放大图表", () => {
        const on = panel.classList.toggle("magnify");
        zoom.textContent = on ? "还原图表" : "放大图表";
        zoom.setAttribute("aria-pressed", String(on));
        panel.scrollTo(0, 0);
      });
      zoom.setAttribute("aria-pressed", "false");
      box.replaceChildren(panel, zoom);
      box.dispatchEvent(new Event("classroom-figure", { bubbles: true }));
    } catch (e) {
      if (!active()) return;
      if ([401, 403, 404, 409, 410].includes(e?.statusCode))
        box.replaceChildren(el("p", "", "图表已收起"));
      else
        box.replaceChildren(
          el("p", "", "图表暂时无法显示"),
          button("重试加载图表", load),
        );
    }
  }
  void load();
  return box;
}
