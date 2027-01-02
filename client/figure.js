// The screen id is the only selector. A student never receives a file id,
// a storage URL or an unselected page. Drop late replies after a page change.
export function lessonFigure({ el, button, screen, caption, display, active, view, report }) {
  const box = el("div", "figure");
  async function load(attempt = 0) {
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
      const stage = el("div", "figure-stage");
      stage.style.setProperty("--ratio", String(image.naturalWidth / image.naturalHeight));
      stage.append(image);
      panel.append(stage);
      const viewer = el("div", "figure-view");
      const tools = el("div", "figure-tools");
      const dialog = el("dialog", "figure-full");
      dialog.setAttribute("aria-label", "课件全屏");
      const levels = [1, 1.8, 2.4, 3];
      function resize(value) {
        const x = (panel.scrollLeft + panel.clientWidth / 2) / (panel.scrollWidth || 1);
        const y = (panel.scrollTop + panel.clientHeight / 2) / (panel.scrollHeight || 1);
        view.zoom = value;
        stage.style.setProperty("--zoom", String(value));
        reset.textContent = Math.round(value * 100) + "%";
        smaller.disabled = value === 1;
        larger.disabled = value === levels.at(-1);
        if (value === 1) panel.scrollTo(0, 0);
        else panel.scrollTo(x * panel.scrollWidth - panel.clientWidth / 2,
          y * panel.scrollHeight - panel.clientHeight / 2);
      }
      // These synchronous controls manage their own disabled state.
      function tool(label, text, fn) {
        const b = el("button", "", text);
        b.type = "button";
        b.title = label;
        b.setAttribute("aria-label", label);
        b.onclick = fn;
        return b;
      }
      const smaller = tool("缩小图表", "−", () => resize(levels[levels.indexOf(view.zoom) - 1]));
      const reset = tool("还原图表", "100%", () => resize(1));
      const larger = tool("放大图表", "+", () => resize(levels[levels.indexOf(view.zoom) + 1]));
      const expand = tool("全屏查看", "全屏", () => toggle(!dialog.open));
      function toggle(full) {
        if (full) {
          dialog.append(viewer);
          dialog.showModal();
        } else {
          dialog.close();
          box.prepend(viewer);
        }
        view.full = full;
        expand.textContent = full ? "退出全屏" : "全屏";
        expand.setAttribute("aria-label", full ? "退出全屏" : "全屏查看");
        expand.title = expand.getAttribute("aria-label");
        expand.focus({ preventScroll: true });
      }
      dialog.oncancel = (e) => {
        e.preventDefault();
        toggle(false);
      };
      const label = el("span", "figure-caption", caption);
      tools.append(label, smaller, reset, larger, expand);
      viewer.append(tools, panel);
      box.replaceChildren(viewer, dialog);
      if (view.full && box.isConnected) toggle(true);
      resize(view.zoom);
      panel.scrollTo(0, 0);
      box.dispatchEvent(new Event("classroom-figure", { bubbles: true }));
      report?.("ready");
    } catch (e) {
      if (!active()) return;
      const retired = [401, 403, 404, 409, 410].includes(e?.statusCode);
      if (!retired && attempt < 2 && (!e?.statusCode || e.statusCode >= 500 || e.statusCode === 408)) {
        status.textContent = "图表加载中断，正在重试 " + (attempt + 1) + "/2…";
        setTimeout(() => void load(attempt + 1), attempt ? 3000 : 1100);
        return;
      }
      if (retired)
        box.replaceChildren(el("p", "", "图表已收起"));
      else {
        report?.("failed");
        box.replaceChildren(
          el("p", "", "图表暂时无法显示"),
          button("重试加载图表", load),
        );
      }
    }
  }
  void load();
  return box;
}
