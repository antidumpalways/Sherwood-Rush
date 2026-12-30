// The game keeps to the screen: no pinch or keyboard zoom, menus shrink until they fit,
// and the buttons of the top right corner sit behind one settings button.
(() => {
  const stop = event => event.preventDefault();
  addEventListener("wheel", event => { if (event.ctrlKey || event.metaKey) stop(event); }, { passive: false });
  addEventListener("keydown", event => { if ((event.ctrlKey || event.metaKey) && ["+", "-", "=", "0"].includes(event.key)) stop(event); });
  for (const type of ["gesturestart", "gesturechange"]) document.addEventListener(type, stop, { passive: false });

  const toggle = document.getElementById("settingsButton");
  const menu = document.getElementById("settingsMenu");
  if (toggle && menu) {
    const show = open => {
      if (menu.hidden !== open) return;
      menu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
      dispatchEvent(new CustomEvent("settings", { detail: open }));
    };
    toggle.addEventListener("click", () => { show(menu.hidden); toggle.blur(); });
    document.addEventListener("pointerdown", event => { if (!menu.contains(event.target) && !toggle.contains(event.target)) show(false); }, true);
    menu.addEventListener("click", event => { event.target.closest("a, button")?.blur(); show(false); });
    addEventListener("keydown", event => { if (event.key === "Escape") show(false); });
  }

  // Menus: everything on one screen where it can be, down to a readable size.
  const SMALLEST = .7;
  const fit = () => {
    for (const panel of document.querySelectorAll(".panel-screen, .start-screen")) {
      if (panel.hidden || !panel.clientHeight || panel.querySelector(".armory-tabs")) continue;
      const parts = [...panel.children];
      parts.forEach(part => { part.style.zoom = ""; });
      let scale = 1;
      for (let tries = 0; tries < 4 && scale > SMALLEST && panel.scrollHeight > panel.clientHeight + 1; tries += 1) {
        scale = Math.max(SMALLEST, scale * Math.max(.75, panel.clientHeight / panel.scrollHeight) - .01);
        parts.forEach(part => { part.style.zoom = scale; });
      }
    }
  };
  let queued = 0;
  const later = () => { queued ||= requestAnimationFrame(() => { queued = 0; fit(); }); };
  const main = document.querySelector(".app-shell > main");
  if (!main) return;
  new MutationObserver(later).observe(document.getElementById("appShell"), { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "inert"] });
  addEventListener("resize", later);
  document.addEventListener("load", later, true);
  document.fonts?.ready.then(later);
  later();
})();
