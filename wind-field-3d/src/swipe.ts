import type { ComparisonMode } from "./camera-sync.ts";

export function swipePosition(start: number, anchorX: number, clientX: number, left: number, width: number) {
  if (width <= 0 || clientX === anchorX) return start;
  if (clientX <= left) return 0;
  if (clientX >= left + width) return 100;
  return Math.min(100, Math.max(0, Math.round(start + 100 * (clientX - anchorX) / width)));
}

export function bindSwipe(stage: HTMLElement, handle: HTMLElement, slider: HTMLInputElement) {
  let mode: ComparisonMode = "compare";
  const render = () => {
    const january = slider.valueAsNumber;
    stage.style.setProperty("--split", `${january}%`);
    const visible = mode === "compare" ? january === 100 ? "january" : january === 0 ? "july" : undefined
      : mode === "unavailable" ? undefined : mode;
    if (visible) stage.dataset.visibleMonth = visible;
    else delete stage.dataset.visibleMonth;
    slider.setAttribute("aria-valuetext", january === 0 ? "July only" : january === 100 ? "January only" :
      `${january}% January on the left, ${100 - january}% July on the right`);
  };

  let drag: { id: number; x: number; value: number } | undefined;
  slider.addEventListener("input", render);
  handle.addEventListener("pointerdown", (event) => {
    if (drag || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, value: slider.valueAsNumber };
    handle.setPointerCapture(event.pointerId);
    slider.focus({ preventScroll: true });
    event.preventDefault();
  });
  handle.addEventListener("pointermove", (event) => {
    if (event.pointerId !== drag?.id) return;
    const { left, width } = stage.getBoundingClientRect();
    slider.valueAsNumber = swipePosition(drag.value, drag.x, event.clientX, left, width);
    render();
  });
  handle.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === drag?.id) drag = undefined;
  });
  render();
  return (next: ComparisonMode) => {
    mode = next;
    stage.dataset.comparisonMode = mode;
    handle.hidden = mode !== "compare";
    if (handle.hidden && drag) {
      if (handle.hasPointerCapture(drag.id)) handle.releasePointerCapture(drag.id);
      drag = undefined;
    }
    render();
  };
}
