// Drag a box with the mouse to select many items at once. Items carry data-select="<key>" inside the container the
// returned handler is put on. Touch is left alone, so swiping still scrolls.
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';

export interface Box { left: number; top: number; right: number; bottom: number }

export const boxBetween = (x1: number, y1: number, x2: number, y2: number): Box =>
  ({ left: Math.min(x1, x2), top: Math.min(y1, y2), right: Math.max(x1, x2), bottom: Math.max(y1, y2) });

export const overlaps = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const DRAG_FROM = 5;    // pixels the mouse moves before a click becomes a drag
const EDGE = 40;        // pixels from the top or bottom at which the list scrolls by itself
const SCROLL_STEP = 14;

export function useDragSelect(selected: Set<string>, onSelect: (keys: Set<string>) => void) {
  const [box, setBox] = useState<Box | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  function onMouseDown(event: ReactMouseEvent<HTMLElement>) {
    const area = event.currentTarget;
    if (event.button !== 0 || (event.target as HTMLElement).closest('input, textarea, select, a, form, .uf-dz')) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const startScroll = area.scrollTop;
    const kept = new Set(selected);   // a new drag adds to what is already selected
    let x = startX, y = startY, dragging = false, timer = 0;

    const update = () => {
      // the starting corner stays with the content while the list scrolls
      const next = boxBetween(startX, startY - (area.scrollTop - startScroll), x, y);
      const keys = new Set(kept);
      area.querySelectorAll<HTMLElement>('[data-select]').forEach(item => {
        if (overlaps(next, item.getBoundingClientRect())) keys.add(item.dataset.select!);
      });
      const view = area.getBoundingClientRect();
      setBox({ left: next.left, right: next.right, top: Math.max(next.top, view.top), bottom: Math.min(next.bottom, view.bottom) });
      onSelect(keys);
    };
    const move = (e: MouseEvent) => {
      x = e.clientX; y = e.clientY;
      if (!dragging) {
        if (Math.hypot(x - startX, y - startY) < DRAG_FROM) return;
        dragging = true;
        window.getSelection()?.removeAllRanges();
        timer = window.setInterval(() => {
          const view = area.getBoundingClientRect();
          const step = y > view.bottom - EDGE ? SCROLL_STEP : y < view.top + EDGE ? -SCROLL_STEP : 0;
          const before = area.scrollTop;
          area.scrollTop += step;
          if (area.scrollTop !== before) update();
        }, 30);
      }
      e.preventDefault();
      update();
    };
    const end = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
      window.clearInterval(timer);
      document.body.style.userSelect = '';
      stop.current = null;
      setBox(null);
      if (dragging) {   // the click that ends a drag must not open a heading or delete it
        const swallow = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };
        window.addEventListener('click', swallow, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      }
    };
    stop.current?.();
    stop.current = end;
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
  }

  return { box, onMouseDown };
}
