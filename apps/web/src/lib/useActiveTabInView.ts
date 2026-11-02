import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/**
 * A tab bar that keeps its current tab in view.
 *
 * On a phone the tabs run past the edge and scroll sideways. Opening a page
 * whose tab is past the edge would otherwise show a bar with nothing selected.
 */
export function useActiveTabInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const bar = ref.current;
    const active = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar === null || bar === undefined || active === null || active === undefined) return;
    // The bar alone scrolls: scrollIntoView would move the page too.
    bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return ref;
}
