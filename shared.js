(function () {
  const root = document.documentElement;
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch (e) {}
  if (saved === "dark" || saved === "light") root.dataset.theme = saved;

  const moon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/></svg>';
  const sun = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';

  function isDark() {
    if (root.dataset.theme) return root.dataset.theme === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function paintToggle(btn) {
    btn.innerHTML = isDark() ? sun : moon;
    btn.setAttribute("aria-label", isDark() ? "Switch to light mode" : "Switch to dark mode");
  }

  document.addEventListener("DOMContentLoaded", () => {
    const btn = document.getElementById("themeToggle");
    if (btn) {
      paintToggle(btn);
      btn.addEventListener("click", () => {
        root.dataset.theme = isDark() ? "light" : "dark";
        try { localStorage.setItem("theme", root.dataset.theme); } catch (e) {}
        paintToggle(btn);
      });
    }

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (window.Lenis && !reduce && !coarse) {
      const lenis = new Lenis({ duration: 1.1, smoothWheel: true });
      window.__lenis = lenis;
      const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
      requestAnimationFrame(raf);
    }
  });

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  window.Scrapbook = {
    hackatimeUser: "hridhaan",
    duration(sec) {
      const h = Math.floor(sec / 3600);
      const m = Math.round((sec % 3600) / 60);
      return h ? `${h}h ${m}m` : `${m}m`;
    },
    url(u) {
      const s = String(u ?? "").trim();
      if (/^https?:\/\//i.test(s)) return s;
      if (/^[a-z0-9][a-z0-9._\/-]*$/i.test(s) && !s.includes("..")) return s;
      return "";
    },
    esc(s) {
      return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    },
    paragraphs(s) {
      return String(s ?? "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<p>${Scrapbook.linkify(Scrapbook.esc(p)).replace(/\n/g, "<br>")}</p>`)
        .join("");
    },
    linkify(html) {
      return html.replace(/(https?:\/\/[^\s<]+[^\s<.,)])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    },
    plain(s) {
      return String(s ?? "").replace(/\s+/g, " ").trim();
    },
    date(iso, long) {
      const d = new Date(iso + "T00:00:00");
      if (isNaN(d)) return "";
      return long ? `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}` : `${months[d.getMonth()]} ${d.getFullYear()}`;
    },
    year(iso) {
      return String(iso || "").slice(0, 4);
    },
    typeLabel(t) {
      const map = { ysws: "YSWS", ai: "AI", "web-app": "web app", git: "Git" };
      return map[t] || String(t || "").replace(/-/g, " ");
    },
    statusLabel(s) {
      return { active: "active", completed: "shipped", archived: "archived" }[s] || s || "";
    },
    tilt(slug) {
      let h = 0;
      for (const c of slug) h = (h * 31 + c.charCodeAt(0)) | 0;
      return ((Math.abs(h) % 9) - 4) * 0.25;
    },
    load() {
      if (!Scrapbook._data) {
        Scrapbook._data = fetch("./Data/projects.json")
          .then((r) => r.json())
          .then((list) => list.map((p, i) => ({ ...p, _i: i, _date: new Date(p.date + "T00:00:00").getTime() || 0 })));
      }
      return Scrapbook._data;
    },
  };
})();
