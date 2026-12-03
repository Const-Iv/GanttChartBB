type Options = {
  threshold: number;
  dayWidth: number;
  offset: (event: MouseEvent) => number;
  finish: (offset: number, event: MouseEvent) => void;
  click: () => void;
  release: () => void;
};

// Keep the transient gesture local to the row. The committed schedule stays visible behind the preview.
export function trackTaskBarMove(bar: HTMLElement, start: MouseEvent, options: Options) {
  const controller = new AbortController();
  const ghosts: {element: HTMLElement; left: number}[] = [];
  let dragged = false;
  const clear = () => {
    controller.abort();
    ghosts.forEach(({element}) => element.remove());
    options.release();
  };
  const move = (event: MouseEvent) => {
    if (!dragged && Math.max(Math.abs(event.clientX - start.clientX), Math.abs(event.clientY - start.clientY)) <= options.threshold) return;
    if (!dragged) {
      dragged = true;
      const segments = bar.parentElement?.querySelectorAll<HTMLElement>('[data-gantt-bar="true"]') ?? [bar];
      for (const segment of segments) {
        const element = segment.cloneNode(true) as HTMLElement;
        element.removeAttribute("data-gantt-bar");
        element.setAttribute("aria-hidden", "true");
        element.inert = true;
        element.style.pointerEvents = "none";
        element.style.opacity = "0.65";
        segment.after(element);
        ghosts.push({element, left:segment.offsetLeft});
      }
    }
    const dx = options.offset(event) * options.dayWidth;
    ghosts.forEach(({element,left}) => { element.style.left = (left + dx) + "px"; });
  };
  const listener = { signal:controller.signal };
  window.addEventListener("mousemove", move, listener);
  window.addEventListener("mouseup", event => {
    const offset = options.offset(event);
    clear();
    if (dragged) options.finish(offset, event);
    else options.click();
  }, listener);
  window.addEventListener("blur", clear, listener);
  window.addEventListener("keydown", event => { if (event.key === "Escape") clear(); }, listener);
  return clear;
}
