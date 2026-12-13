(() => {
  try {
    const saved = localStorage.getItem("fde_pathfinder_theme_v1") || "system";
    if (saved === "light" || saved === "dark") {
      document.documentElement.setAttribute("data-theme", saved);
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  } catch {
    // Ignore storage restriction
  }
})();
