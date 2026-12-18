import { useEffect, useEffectEvent } from "react";

const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function axis() {
  return { remaining: 0, velocity: 0 };
}

function advance(a: ReturnType<typeof axis>, dt: number) {
  const rate = 30;
  const decay = Math.exp(-rate * dt);
  const slope = rate * a.remaining - a.velocity;
  const next = (a.remaining + slope * dt) * decay;
  a.velocity = (a.velocity + rate * slope * dt) * decay;
  const previous = a.remaining;
  a.remaining = next;
  if (Math.abs(next) < 0.001 && Math.abs(a.velocity) < 0.025) {
    a.remaining = a.velocity = 0;
  }
  return previous - a.remaining;
}

export function useArrowMotion(
  graph: boolean,
  blocked: boolean,
  navigate: (x: number, y: number) => void,
) {
  const move = useEffectEvent(navigate);
  useEffect(() => {
    if (blocked) return;
    const held = new Map<string, number>();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let x = axis(),
      y = axis(),
      frame = 0,
      last = 0;

    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      held.clear();
      x = axis();
      y = axis();
    }
    function tick(time: number) {
      const dt = Math.max(0, Math.min(time - last, 64));
      last = time;
      for (const [key, start] of held) {
        const amount =
          Math.min(dt, Math.max(0, time - start - 100)) *
          (graph ? 0.006 : 0.004);
        const [dx, dy] = directions[key];
        x.remaining += dx * amount;
        y.remaining += dy * amount;
      }
      const dx = advance(x, dt / 1000),
        dy = advance(y, dt / 1000);
      if (dx || dy) move(dx, dy);
      frame =
        held.size || x.remaining || y.remaining || x.velocity || y.velocity
          ? requestAnimationFrame(tick)
          : 0;
    }
    function down(e: KeyboardEvent) {
      if (
        !Object.hasOwn(directions, e.key) ||
        e.defaultPrevented ||
        document.querySelector(".query-help:popover-open") ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest(
          "input, textarea, select, [contenteditable], .filemenu, .table, .detail",
        )
      )
        return;
      e.preventDefault();
      const [dx, dy] = directions[e.key];
      if (reduced.matches) {
        move(dx, dy);
        return;
      }
      if (e.repeat || held.has(e.key)) return;
      const now = performance.now();
      held.set(e.key, now);
      x.remaining += dx;
      y.remaining += dy;
      if (!frame) {
        last = now;
        frame = requestAnimationFrame(tick);
      }
    }
    function up(e: KeyboardEvent) {
      held.delete(e.key);
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    window.addEventListener("focusin", stop);
    window.addEventListener("pointerdown", stop, true);
    window.addEventListener("wheel", stop, { passive: true, capture: true });
    return () => {
      stop();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      window.removeEventListener("focusin", stop);
      window.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("wheel", stop, true);
    };
  }, [blocked, graph]);
}
