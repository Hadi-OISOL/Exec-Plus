/* Use case: The 3D Osalytix logo layer over the hero orb on the landing page.
What it does: Loads the vendored three.js logo only in the browser and only without reduced motion, mounts it into its slot, and releases the WebGL canvas on unmount; the CSS orb behind it stays as the fallback when WebGL or the script is unavailable. */

"use client";

import { useEffect, useRef } from "react";

export function HeroMark() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const slot = ref.current;
    if (!slot || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let active = true;
    import("./hero3d.js").then(module => { if (active && !slot.querySelector("canvas")) module.mountHeroMark(slot); }).catch(() => undefined);
    return () => {
      active = false;
      const canvas = slot.querySelector("canvas");
      (canvas?.getContext("webgl2") ?? canvas?.getContext("webgl"))?.getExtension("WEBGL_lose_context")?.loseContext();
      canvas?.remove();
      slot.classList.remove("is-3d");
    };
  }, []);
  return <div ref={ref} className="mark3d" />;
}
