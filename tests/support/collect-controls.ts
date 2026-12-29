import type { Page } from "@playwright/test";
import type { ControlObservation } from "./visual-checks";

/**
 * Every interactive element in the main landmark, with what covers it after it
 * has been scrolled to the middle of the viewport.
 *
 * The scroll is the point. An element under the fixed footer at the current
 * offset is usually reachable one scroll later and is not a defect; an element
 * under the fixed header is not reachable at any offset. Only a reading taken
 * after scrolling tells them apart. The judgement lives in unreachableControls;
 * this function only observes.
 *
 * It lives here rather than in the spec so it can have control rows of its own.
 * It needed them: an adversarial review proved that two of its three
 * false-positive guards had blinded it. The clip walk counted `body`, which is
 * one viewport tall and scrolls, so 86 of the 89 controls on /node/manchester
 * were being skipped as "clipped"; and the ancestor exemption hid any overlay an
 * ancestor painted. tests/e2e/collect-controls-control.spec.ts injects both
 * faults and requires this function to object.
 */
export async function collectControls(page: Page): Promise<ControlObservation[]> {
  return page.evaluate(() => {
    const main = document.getElementById("main-content");
    if (!main) return [];
    const selector =
      "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";
    const out: {
      label: string;
      selector: string;
      coveredBy: string | null;
      scrolledIntoView: boolean;
    }[] = [];
    for (const el of Array.from(main.querySelectorAll<HTMLElement>(selector))) {
      const first = el.getBoundingClientRect();
      if (first.width === 0 || first.height === 0) continue;
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // The FIRST line box, not the bounding box. A wrapped inline link spans
      // every line it occupies, so its bounding-box centre can land in the gap
      // between two lines and hit-test to the parent LI.
      const lineBox = el.getClientRects()[0] ?? r;
      const centreX = lineBox.left + Math.min(lineBox.width / 2, 40);
      const centreY = lineBox.top + lineBox.height / 2;
      // A non-zero rect is not visibility: the accessible list alternative on
      // /explore sits inside an overflow:hidden container in Graph mode, and all
      // 270 of its buttons report the same clipped 26x72 rect. Walk the clipping
      // ancestors and drop anything whose centre falls outside one of them --
      // but NEVER count html or body. Both are one viewport tall here and body
      // is the page's scroller, so counting them skipped every control below the
      // fold and left the check blind to most of every long page.
      let clipped = false;
      for (let anc = el.parentElement; anc !== null && !clipped; anc = anc.parentElement) {
        if (anc === document.body || anc === document.documentElement) continue;
        const cs = getComputedStyle(anc);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        const ar = anc.getBoundingClientRect();
        if (centreX < ar.left || centreX > ar.right || centreY < ar.top || centreY > ar.bottom) clipped = true;
      }
      if (clipped) continue;
      // Outside the viewport after a scroll that tried to centre it: there is
      // nothing to hit-test against, and elementFromPoint would answer about
      // some other part of the page.
      if (centreX < 0 || centreX > window.innerWidth || centreY < 0 || centreY > window.innerHeight) continue;
      const hit = document.elementFromPoint(centreX, centreY);
      // Anything that is not the control and not inside it is in the way,
      // ANCESTORS INCLUDED. An earlier version exempted ancestors, which read as
      // reasonable and was not: a full-viewport overlay painted by body::after
      // made every control on three routes unreachable and the collector
      // reported none of them. The wrapped-link case that exemption was added
      // for is already handled by the first-line-box probe above.
      const covered = hit !== null && hit !== el && !el.contains(hit);
      const name = (el.getAttribute("aria-label") ?? el.textContent ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 60);
      const id = el.id === "" ? "" : "#" + el.id;
      const coveredBy = covered
        ? (hit.tagName + "." + (hit as HTMLElement).className).trim()
        : null;
      out.push({
        label: name === "" ? el.tagName.toLowerCase() : name,
        selector: el.tagName.toLowerCase() + id,
        coveredBy,
        scrolledIntoView: true,
      });
    }
    return out;
  });
}
