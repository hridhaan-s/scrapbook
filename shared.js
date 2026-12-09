(function () {
  const root = document.documentElement;
  let saved = null;
  try { saved = localStorage.getItem("theme"); } catch (e) {}
  if (saved !== "dark" && saved !== "light") {
    saved = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  root.dataset.theme = saved;

  const moon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" fill="currentColor"/></svg>';
  const sun = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g></svg>';

  function isDark() {
    return root.dataset.theme !== "light";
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
