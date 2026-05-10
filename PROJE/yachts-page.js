// yachts-page.js
// Renders the "Our Yachts" list on yachts.html from DataService (localStorage).

(function () {
  function escapeHTML(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function titleCaseType(t) {
    const map = {
      motor: "Motor",
      sailing: "Sailing",
      gulet: "Gulet",
      catamaran: "Catamaran",
    };
    const key = (t || "").toLowerCase();
    return map[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : "Yacht");
  }

  function defaultDescFor(y) {
    const type = (y.type || "").toLowerCase();
    const loc = y.location ? ` around ${y.location}` : "";

    if (type === "motor") return `A premium motor yacht focused on comfort and performance${loc}.`;
    if (type === "sailing") return `A calm sailing yacht for wind-powered, relaxing routes${loc}.`;
    if (type === "gulet") return `A traditional gulet with spacious decks and a classic Mediterranean vibe${loc}.`;
    if (type === "catamaran") return `A wide and stable catamaran offering extra living space and balance${loc}.`;
    return `A newly added yacht${loc}.`;
  }

  function groupByTypeKeepOrder(yachts) {
    const order = ["motor", "sailing", "gulet", "catamaran", "other"];
    const buckets = { motor: [], sailing: [], gulet: [], catamaran: [], other: [] };

    (yachts || []).forEach((y) => {
      const t = (y.type || "").toLowerCase();
      if (buckets[t]) buckets[t].push(y);
      else buckets.other.push(y);
    });

    return order.flatMap((k) => buckets[k]);
  }

  async function renderInto(gridEl, countEl) {
    const yachts = (await window.DataService?.getYachts?.()) || [];
    const list = groupByTypeKeepOrder(yachts);

    if (countEl) {
      countEl.textContent = `Explore ${list.length} yacht(s) with different styles, capacities, and experiences.`;
    }

    if (!list.length) {
      gridEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⛵️</div>
          <div class="empty-title">No yachts yet</div>
          <div class="empty-desc">Admin hasn't added any yachts to the system yet. Add yachts from the Admin Panel.</div>
          <div class="empty-actions">
            <a class="btn-primary" href="admin.html">Go to Admin Panel</a>
            <a class="btn-secondary" href="index.html#search">Back to Search</a>
          </div>
        </div>
      `;
      return;
    }

    gridEl.innerHTML = "";

    list.forEach((y) => {
      const name = escapeHTML(y.name || "Unnamed Yacht");
      const typeLabel = escapeHTML(titleCaseType(y.type));
      const location = escapeHTML(y.location || "—");
      const guests = Number.isFinite(Number(y.guests)) ? Number(y.guests) : "—";
      const cabins = Number.isFinite(Number(y.cabins)) ? Number(y.cabins) : "—";
      const price = Number.isFinite(Number(y.price)) ? Number(y.price) : "—";

      const desc = escapeHTML(y.desc || defaultDescFor(y));

      const card = document.createElement("article");
      card.className = "yacht-page-card";
      card.innerHTML = `
        <h3>${name}</h3>
        <p class="yacht-meta">${typeLabel} · ${location} · ${guests} Guests · ${cabins} Cabins · <strong>$${price}/night</strong></p>
        <p class="yacht-desc">${desc}</p>
      `;

      gridEl.appendChild(card);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const grid = document.getElementById("yachtsPageGrid");
    if (!grid) return;

    const countEl = document.getElementById("yachtsCountText");
    renderInto(grid, countEl);

    // When navigating back from admin panel, Safari/Chromium can restore page from bfcache.
    // pageshow fires; re-render to pick up newly-added yachts.
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) renderInto(grid, countEl);
    });

    // If admin adds a yacht in another tab, update this list automatically.
    window.addEventListener("storage", (e) => {
      // API modunda localStorage değişimini takip etmek gerekmeyebilir,
      // ama eski tarayıcılar/sekme senkronu için bu kalsın.
      if (e && (e.key === "bw_yachts" || e.key === "bw_yachts_touch")) renderInto(grid, countEl);
    });

    // Also re-render when the user comes back to this tab.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        renderInto(grid, countEl);
      }
    });
  });
})();
