import { useEffect, useRef, useState } from "react";
import { clamp } from "./geometry";

export function useOutlook(
  w: number,
  h: number,
  zoom: number,
  columnX: number,
  count: number,
) {
  const [offset, setOffset] = useState(0);
  const mobile = w < 620;
  const list = useRef<HTMLDivElement>(null);
  const wide = w >= 2300;
  const insetTop = wide ? 12 : mobile ? 181 : h < 530 ? 115 : 154;
  const insetBottom = wide
    ? 84
    : h < 530
      ? 133
      : mobile
        ? 202
        : w <= 1250
          ? 184
          : 155;
  const rowH = mobile ? 148 : 100;
  const destinationR = clamp(
    rowH * 0.235 * Math.sqrt(zoom),
    15,
    mobile ? 21 : 30,
  );
  const maxScroll = Math.max(0, insetTop + count * rowH + insetBottom - h);
  const scrollY = clamp(offset, 0, maxScroll);
  const hasTopics = count > 0;
  const outlook = hasTopics && columnX - destinationR < w / 2;
  const listWidth =
    w * (mobile ? 0.535 : 0.43) + destinationR - (wide ? 292 : 12);
  function scrollOutlook(value: number) {
    const node = list.current;
    if (node) node.scrollTop = value;
    setOffset(node?.scrollTop ?? 0);
  }
  useEffect(() => {
    const node = list.current;
    if (!node || !outlook) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      target = 0,
      last = 0;
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    function tick(now: number) {
      const remaining = target - node!.scrollTop;
      const dt = clamp(now - last, 8, 64);
      last = now;
      const step = remaining * (1 - Math.exp(-dt / 58));
      if (Math.abs(step) < 1) {
        node!.scrollTop = target;
        frame = 0;
        return;
      }
      node!.scrollTop += step;
      frame = requestAnimationFrame(tick);
    }
    function wheel(e: WheelEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
      ) {
        stop();
        e.preventDefault();
        return;
      }
      if (reduced.matches || (!e.deltaMode && Math.abs(e.deltaY) < 50)) {
        stop();
        return;
      }
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
      target = clamp(
        (frame ? target : node!.scrollTop) + e.deltaY * unit,
        0,
        maxScroll,
      );
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    node.addEventListener("wheel", wheel, { passive: false });
    node.addEventListener("pointerdown", stop);
    window.addEventListener("keydown", stop);
    return () => {
      stop();
      node.removeEventListener("wheel", wheel);
      node.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [outlook, h, maxScroll]);

  return {
    list,
    wide,
    insetTop,
    insetBottom,
    rowH,
    destinationR,
    scrollY,
    hasTopics,
    outlook,
    listWidth,
    scrollOutlook,
    setOffset,
  };
}
