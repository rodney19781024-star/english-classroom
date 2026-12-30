// Mobile browsers can pan the visual viewport while the layout viewport
// stays full height. Resize the existing classroom without rebuilding the form.
export function followStudentViewport(host, root) {
  const win = host.ownerDocument.defaultView;
  const viewport = win?.visualViewport;
  if (!viewport) return;
  let frame;
  function update() {
    frame = undefined;
    const typing = !!root.activeElement?.closest(".submit-reply");
    const follow = typing && Math.abs(viewport.scale - 1) < 0.01;
    host.classList.toggle("writing", follow);
    if (follow) {
      host.style.setProperty("--student-height", viewport.height + "px");
      host.style.setProperty("--student-top", viewport.offsetTop + "px");
    }
  }
  function schedule() {
    if (frame === undefined) frame = win.requestAnimationFrame(update);
  }
  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  root.addEventListener("focusin", schedule);
  root.addEventListener("focusout", schedule);
  return () => {
    if (frame !== undefined) win.cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    root.removeEventListener("focusin", schedule);
    root.removeEventListener("focusout", schedule);
    host.classList.remove("writing");
    host.style.removeProperty("--student-height");
    host.style.removeProperty("--student-top");
  };
}
