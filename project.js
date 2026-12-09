const S = window.Scrapbook;
const page = document.getElementById("projectPage");
const slug = new URLSearchParams(location.search).get("slug");

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 1800);
}

function related(p, all) {
  return all
    .filter((o) => o.slug !== p.slug)
    .map((o) => {
      let score = 0;
      o.tags.forEach((t) => p.tags.includes(t) && (score += 2));
      o.technologies.forEach((t) => p.technologies.includes(t) && t !== "HTML" && t !== "CSS" && (score += 1));
      if (o.type === p.type) score += 2;
      return { o, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.o._date - a.o._date)
    .slice(0, 3)
    .map((x) => x.o);
}

function rowCard(p) {
  return `
    <a class="card row-card" href="project.html?slug=${encodeURIComponent(p.slug)}">
      <h3>${S.esc(p.title)}</h3>
      <p>${S.esc(S.typeLabel(p.type))} · ${S.date(p.date)}</p>
      <span class="go">→</span>
    </a>`;
}

function render(p, all) {
  const chrono = [...all].sort((a, b) => b._date - a._date || a._i - b._i);
  const idx = chrono.findIndex((x) => x.slug === p.slug);
  const newer = chrono[idx - 1];
  const older = chrono[idx + 1];
  const gallery = [...new Set((p.gallery || []).map(S.url).filter(Boolean))];
  const rel = related(p, all);

  document.title = `${p.title} — The Scrapbook`;
  const md = document.querySelector('meta[name="description"]');
  if (md) md.content = S.plain(p.description).slice(0, 160);

  const links = [
    S.url(p.live) && `<a href="${S.esc(S.url(p.live))}" target="_blank" rel="noopener">Visit →</a>`,
    S.url(p.github) && `<a href="${S.esc(S.url(p.github))}" target="_blank" rel="noopener">Code on GitHub →</a>`,
    S.url(p.playable) && `<a href="${S.esc(S.url(p.playable))}" target="_blank" rel="noopener">Project file →</a>`,
    `<button class="text-btn" type="button" id="copyLink">Copy link</button>`,
  ]
    .filter(Boolean)
    .join("");

  const hack = p.hackatime && p.hackatime.length;
  const meta = [
    `<span>${S.esc(S.typeLabel(p.type))}</span>`,
    `<span class="dot">${S.date(p.date)}</span>`,
    `<span class="badge s-${S.esc(p.status)}">${S.esc(S.statusLabel(p.status))}</span>`,
    hack && `<span class="dot"><span id="hackTime">${p.hackatimeSeconds ? S.duration(p.hackatimeSeconds) : "—"}</span> on Hackatime</span>`,
  ]
    .filter(Boolean)
    .join("");

  page.innerHTML = `
    <a class="back-link" href="index.html">← Back to the scrapbook</a>

    <section class="intro">
      <p class="entry-meta">${meta}</p>
      <h1>${S.esc(p.title)}</h1>
      <div class="entry-lede">${S.paragraphs(p.description)}</div>
      <p class="entry-links">${links}</p>
    </section>

    ${S.url(p.coverImage) ? `<figure class="entry-cover"><img src="${S.esc(S.url(p.coverImage))}" alt="${S.esc(p.title)} screenshot"></figure>` : ""}

    ${p.story ? `<section class="block"><h2>The story</h2><div class="prose">${S.paragraphs(p.story)}</div></section>` : ""}
    ${p.impact && p.impact.length ? `<section class="block"><h2>What came out of it</h2><ul class="points">${p.impact.map((i) => `<li>${S.esc(i)}</li>`).join("")}</ul></section>` : ""}
    ${!p.story && !(p.impact && p.impact.length) ? `<section class="block"><p class="sub">The full story for this one is still being written.</p></section>` : ""}

    ${p.technologies.length ? `<section class="block"><h2>Built with</h2><p class="tags">${p.technologies.map((t) => `<a href="index.html?stack=${encodeURIComponent(t)}#archive">${S.esc(t)}</a>`).join("")}</p>${p.skills && p.skills.length ? `<p class="sub skills">Also involved: ${p.skills.map(S.esc).join(", ")}</p>` : ""}</section>` : ""}

    ${
      gallery.length
        ? `<section class="block"><div class="block-head"><h2>Gallery</h2><span class="view-all">${gallery.length} ${gallery.length === 1 ? "image" : "images"}</span></div>
        <div class="gallery">${gallery.map((src, i) => `<button type="button" class="shot" data-i="${i}"><img src="${S.esc(src)}" alt="${S.esc(p.title)}, image ${i + 1}" loading="lazy"></button>`).join("")}</div>
      </section>`
        : ""
    }

    ${rel.length ? `<section class="block"><h2>Related</h2>${rel.map(rowCard).join("")}</section>` : ""}

    <nav class="pager" aria-label="More projects">
      ${newer ? `<a class="card" href="project.html?slug=${encodeURIComponent(newer.slug)}"><span>← Newer</span><strong>${S.esc(newer.title)}</strong></a>` : "<span></span>"}
      ${older ? `<a class="card next" href="project.html?slug=${encodeURIComponent(older.slug)}"><span>Older →</span><strong>${S.esc(older.title)}</strong></a>` : "<span></span>"}
    </nav>
  `;

  document.getElementById("copyLink").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("Link copied");
    } catch (e) {
      toast("Couldn't copy, sorry");
    }
  });

  setupLightbox(gallery, p.title);
  liveHackatime(p);
}

function liveHackatime(p) {
  if (!p.hackatime || !p.hackatime.length) return;
  fetch(`https://hackatime.hackclub.com/api/v1/users/${S.hackatimeUser}/stats?features=projects`)
    .then((r) => r.json())
    .then((j) => {
      const names = new Set(p.hackatime);
      const sec = ((j.data && j.data.projects) || []).filter((x) => names.has(x.name)).reduce((a, x) => a + x.total_seconds, 0);
      const el = document.getElementById("hackTime");
      if (sec && el) el.textContent = S.duration(sec);
    })
    .catch(() => {});
}

function setupLightbox(images, title) {
  if (!images.length) return;
  const lb = document.getElementById("lightbox");
  const img = lb.querySelector("img");
  const cap = lb.querySelector("figcaption");
  let i = 0;
  let lastFocus = null;

  const show = (n) => {
    i = (n + images.length) % images.length;
    img.src = images[i];
    img.alt = `${title}, image ${i + 1}`;
    cap.textContent = `${i + 1} / ${images.length}`;
  };
  const open = (n) => {
    lastFocus = document.activeElement;
    show(n);
    lb.hidden = false;
    document.body.classList.add("no-scroll");
    lb.querySelector(".lb-close").focus();
  };
  const close = () => {
    lb.hidden = true;
    document.body.classList.remove("no-scroll");
    lastFocus && lastFocus.focus();
  };

  page.addEventListener("click", (e) => {
    const b = e.target.closest(".shot");
    if (b) open(+b.dataset.i);
  });
  lb.addEventListener("click", (e) => {
    if (e.target.closest(".lb-prev")) show(i - 1);
    else if (e.target.closest(".lb-next")) show(i + 1);
    else if (e.target.closest(".lb-close") || e.target === lb) close();
  });
  document.addEventListener("keydown", (e) => {
    if (lb.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft") show(i - 1);
    if (e.key === "ArrowRight") show(i + 1);
  });
}

S.load()
  .then((all) => {
    const p = all.find((x) => x.slug === slug);
    if (!p) {
      page.innerHTML = `<div class="empty"><p>This page fell out of the scrapbook.</p><p><a href="index.html">← Back to the scrapbook</a></p></div>`;
      return;
    }
    render(p, all);
  })
  .catch(() => {
    page.innerHTML = `<div class="empty"><p>Couldn't load this one. Try refreshing?</p></div>`;
  });
