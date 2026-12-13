export function initThemeToggle(): void {
  const modes = ["system", "light", "dark"];
  const btn = document.getElementById("theme-toggle");

  function setMode(mode: string) {
    if (mode === "light" || mode === "dark") {
      document.documentElement.setAttribute("data-theme", mode);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    try {
      localStorage.setItem("fde_pathfinder_theme_v1", mode);
    } catch {
      // Ignore storage restriction
    }
    const label = mode[0].toUpperCase() + mode.slice(1);
    if (btn) btn.textContent = `Theme: ${label}`;
  }

  let initial = "system";
  try {
    initial = localStorage.getItem("fde_pathfinder_theme_v1") || "system";
  } catch {
    initial = "system";
  }
  setMode(initial);

  btn?.addEventListener("click", () => {
    let current = "system";
    try {
      current = localStorage.getItem("fde_pathfinder_theme_v1") || "system";
    } catch {
      current = "system";
    }
    const next = modes[(modes.indexOf(current) + 1) % modes.length];
    setMode(next);
  });
}
