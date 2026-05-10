// script.js  (DB'ye geçişe hazır - DataService üzerinden çalışır)

function getDateFromInput(el) {
    if (!el) return null;
  
    if (el.valueAsDate instanceof Date && !isNaN(el.valueAsDate.getTime())) {
      const d = el.valueAsDate;
      return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
  
    const v = (el.value || "").trim();
  
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const [y, m, d] = v.split("-").map(Number);
      return new Date(y, m - 1, d);
    }
  
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(v)) {
      const [dd, mm, yyyy] = v.split(".").map(Number);
      return new Date(yyyy, mm - 1, dd);
    }
  
    return null;
  }
  
  function nightsBetween(inDate, outDate) {
    if (!inDate || !outDate) return 0;
    const diff = outDate.getTime() - inDate.getTime();
    if (diff <= 0) return 0;
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }
  
  function escapeHTML(s) {
    return String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }
  
  document.addEventListener("DOMContentLoaded", () => {
    // ---- DOM ----
    const searchForm = document.getElementById("searchForm");
    const yachtGrid = document.getElementById("yachtGrid");
    const resultText = document.getElementById("searchResultText");
  
    const pricePanel = document.getElementById("pricePanel");
    const priceText = document.getElementById("priceText");
    const bookNowBtn = document.getElementById("bookNowBtn"); // HTML’de olmalı
  
    const checkinEl = document.getElementById("checkin");
    const checkoutEl = document.getElementById("checkout");
  
    // Eğer bu sayfada yachtGrid yoksa (başka sayfalarda script yüklenmiş olabilir)
    if (!yachtGrid) return;
  
    // ---- State ----
    let selectedYachtId = null;
    let yachtsCache = [];
    let lastRenderedList = [];
    let activeTypeFilter = "all";
  
    // ✅ Tek Select & Calculate butonu (seçilen karta taşınır)
    const selectCalcBtn = document.createElement("button");
    selectCalcBtn.className = "btn-primary";
    selectCalcBtn.textContent = "Select & Calculate";
    selectCalcBtn.style.width = "100%";
    selectCalcBtn.style.marginTop = "10px";
    selectCalcBtn.style.display = "none";
  
    selectCalcBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      calculateTotal();
    });
  
    function resetPriceUI() {
      if (pricePanel) pricePanel.style.display = "block";
      if (priceText) priceText.textContent = "Select a yacht to see total cost.";
      selectCalcBtn.style.display = "none";
      if (bookNowBtn) bookNowBtn.style.display = "none";
    }
  
    function getSelectedYacht() {
      if (!selectedYachtId) return null;
      return (yachtsCache || []).find((y) => String(y.id) === String(selectedYachtId)) || null;
    }
  
    function renderYachts(list) {
      lastRenderedList = Array.isArray(list) ? list : [];
      yachtGrid.innerHTML = "";
  
      if (!list || list.length === 0) {
        yachtGrid.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">🌊</div>
            <div class="empty-title">No yachts found</div>
            <div class="empty-desc">Try changing destination, yacht type, or guest count — or reset filters to see all yachts.</div>
            <div class="empty-actions">
              <button class="btn-primary" id="emptyResetBtn" type="button">Reset Filters</button>
              <a class="btn-secondary" href="yachts.html">Browse All Yachts</a>
            </div>
          </div>
        `;

        // Reset filters (if this page has the search form)
        const btn = document.getElementById("emptyResetBtn");
        if (btn) {
          btn.addEventListener("click", () => {
            const destinationEl = document.getElementById("destination");
            const guestsEl = document.getElementById("guests");
            const typeEl = document.getElementById("yachtType");
            if (destinationEl) destinationEl.value = "";
            if (typeEl) typeEl.value = "any";
            if (guestsEl) guestsEl.value = "";
            loadAll();
            window.Toast?.info?.("Filters reset.");
          });
        }
        return;
      }
  
      list.forEach((y) => {
        const card = document.createElement("article");
        card.className = "yacht-card";
        card.dataset.id = y.id;
  
        card.innerHTML = `
          <div class="yacht-info">
            <h3>${escapeHTML(y.name)}</h3>
            <p class="yacht-location">${escapeHTML(y.location)}, Turkey</p>
            <p class="yacht-details">${Number(y.guests)} Guests · ${Number(y.cabins)} Cabins · ${escapeHTML(y.type)}</p>
            <p class="yacht-price">$${Number(y.price)} / night</p>
          </div>
        `;
  
        const onSelect = () => setSelected(y.id, card);
  
        card.addEventListener("click", onSelect);
        const info = card.querySelector(".yacht-info");
        if (info) info.addEventListener("click", onSelect);
  
        yachtGrid.appendChild(card);
      });
    }

    function normalizeType(t) {
      return String(t || "").trim().toLowerCase();
    }

    function setActiveFilterButton(type) {
      document.querySelectorAll(".filter-btn").forEach((btn) => {
        const isActive = String(btn.dataset.filter || "").toLowerCase() === type;
        btn.classList.toggle("active", isActive);
      });
    }

    function applyTypeFilter(type) {
      activeTypeFilter = type;
      setActiveFilterButton(type);

      // Filter is applied on the full cache so it always works.
      const base = Array.isArray(yachtsCache) ? yachtsCache : [];
      const filtered = type === "all" ? base : base.filter((y) => normalizeType(y.type) === type);

      selectedYachtId = null;
      resetPriceUI();
      renderYachts(filtered);

      if (resultText) {
        resultText.textContent = `Showing available yachts: ${filtered.length} found`;
      }
    }
  
    function setSelected(yachtId, cardEl) {
      selectedYachtId = yachtId;
  
      document.querySelectorAll(".yacht-card").forEach((el) => el.classList.remove("selected"));
      cardEl.classList.add("selected");
  
      if (bookNowBtn) bookNowBtn.style.display = "none";
  
      // ✅ butonu seçilen karta taşı
      selectCalcBtn.style.display = "block";
      if (selectCalcBtn.parentElement) selectCalcBtn.parentElement.removeChild(selectCalcBtn);
      const info = cardEl.querySelector(".yacht-info");
      if (info) info.appendChild(selectCalcBtn);
  
      const y = getSelectedYacht();
      if (pricePanel) pricePanel.style.display = "block";
      if (priceText && y) {
        priceText.innerHTML = `<div><strong>Selected:</strong> ${escapeHTML(y.name)} · ${escapeHTML(
          y.location
        )} — <strong>$${Number(y.price)}</strong>/night</div>`;
      }
    }
  
    function calculateTotal() {
      const y = getSelectedYacht();
      if (!y) {
        if (priceText) priceText.textContent = "Please select a yacht first.";
        if (bookNowBtn) bookNowBtn.style.display = "none";
        return;
      }
  
      const inDate = getDateFromInput(checkinEl);
      const outDate = getDateFromInput(checkoutEl);
  
      if (!inDate || !outDate) {
        if (priceText) priceText.innerHTML = `Please select valid <strong>Check-in</strong> and <strong>Check-out</strong> dates.`;
        if (bookNowBtn) bookNowBtn.style.display = "none";
        return;
      }
  
      const nights = nightsBetween(inDate, outDate);
      if (nights <= 0) {
        if (priceText) priceText.innerHTML = `Check-out date must be after Check-in date.`;
        if (bookNowBtn) bookNowBtn.style.display = "none";
        return;
      }
  
      const total = nights * Number(y.price);
  
      if (pricePanel) pricePanel.style.display = "block";
      if (priceText) {
        priceText.innerHTML = `
          <div><strong>${escapeHTML(y.name)}</strong> · ${escapeHTML(y.location)}</div>
          <div style="margin-top:6px;">$${Number(y.price)} / night × ${nights} night(s)</div>
          <div style="margin-top:8px; font-size:18px; color:#4ade80;"><strong>Total: $${total}</strong></div>
        `;
      }
  
      // ✅ Book Now göster
      if (bookNowBtn) bookNowBtn.style.display = "block";
  
      if (pricePanel) pricePanel.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  
    // ✅ Tarih değişince Book Now gizle
    [checkinEl, checkoutEl].forEach((el) => {
      if (!el) return;
      el.addEventListener("change", () => {
        if (bookNowBtn) bookNowBtn.style.display = "none";
      });
    });
  
    // ✅ Book Now -> payment.html?...
    if (bookNowBtn) {
      bookNowBtn.addEventListener("click", () => {
        const y = getSelectedYacht();
        if (!y) return;
  
        const params = new URLSearchParams({
          yachtId: y.id,
          checkin: checkinEl?.value || "",
          checkout: checkoutEl?.value || "",
          guests: document.getElementById("guests")?.value || "",
        });
  
        const auth = window.DataService?.getAuthUser?.() || null;
        if (!auth) {
          const returnUrl = encodeURIComponent(`payment.html?${params.toString()}`);
          window.location.href = `login.html?returnUrl=${returnUrl}`;
          return;
        }

        window.location.href = `payment.html?${params.toString()}`;
      });
    }
  
    // ✅ Search submit (form yoksa patlamasın)
    if (searchForm) {
      searchForm.addEventListener("submit", async (e) => {
        e.preventDefault();
  
        const destination = document.getElementById("destination")?.value || "";
        const guests = Number(document.getElementById("guests")?.value || 0);
        const type = document.getElementById("yachtType")?.value || "";
  
        const yachtData = await window.DataService.getYachts();
        yachtsCache = yachtData;
  
        const filteredBySearch = yachtData.filter((y) => {
          if (destination && y.location !== destination) return false;
          if (type && type !== "any" && y.type !== type) return false;
          if (guests && Number(y.guests) < guests) return false;
          return true;
        });

        const filtered =
          activeTypeFilter && activeTypeFilter !== "all"
            ? filteredBySearch.filter((y) => normalizeType(y.type) === activeTypeFilter)
            : filteredBySearch;
  
        if (resultText) resultText.textContent = `Showing available yachts: ${filtered.length} found`;
  
        selectedYachtId = null;
        resetPriceUI();
        renderYachts(filtered);
      });
    }
  
    async function loadAll() {
      const yachtData = await window.DataService.getYachts();
      yachtsCache = yachtData;

      const list =
        activeTypeFilter && activeTypeFilter !== "all"
          ? yachtData.filter((y) => normalizeType(y.type) === activeTypeFilter)
          : yachtData;

      renderYachts(list);
      if (resultText) resultText.textContent = `Showing available yachts: ${list.length} found`;
      resetPriceUI();
    }
  
    // ✅ Filter buttons (Featured Yachts)
    const filterBtns = document.querySelectorAll(".filter-btn");
    if (filterBtns && filterBtns.length) {
      filterBtns.forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.preventDefault();
          const t = normalizeType(btn.dataset.filter || "all") || "all";
          if (!Array.isArray(yachtsCache) || yachtsCache.length === 0) {
            yachtsCache = (await window.DataService.getYachts()) || [];
          }
          applyTypeFilter(t);
        });
      });
      // keep initial UI consistent
      setActiveFilterButton(activeTypeFilter);
    }

    // ✅ INIT
    loadAll();
  
    // ✅ Admin panelden ekleme/silme yapıp geri dönünce otomatik güncellensin
    window.addEventListener("pageshow", () => {
      loadAll();
    });
  });
  

// CONTACT FORM -> DB
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("contactForm");
  if (!form) return;

  const nameEl = document.getElementById("c_name");
  const emailEl = document.getElementById("c_email");
  const msgEl = document.getElementById("c_message");
  const successEl = document.getElementById("contactSuccess");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const name = (nameEl?.value || "").trim();
    const email = (emailEl?.value || "").trim();
    const message = (msgEl?.value || "").trim();

    if (!name || !email || !message) {
      window.Toast ? window.Toast.error("Please fill in all fields.") : alert("Please fill in all fields.");
      return;
    }

    try {
      const res = await fetch("api/contact.php", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ name, email, message }),
        credentials: "same-origin",
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        const msg = data.message || "Failed to send message.";
        window.Toast ? window.Toast.error(msg) : alert(msg);
        return;
      }

      if (successEl) successEl.style.display = "block";
      form.reset();
      window.Toast ? window.Toast.success("Message sent!") : null;
      setTimeout(() => { if (successEl) successEl.style.display = "none"; }, 3500);
    } catch (err) {
      window.Toast ? window.Toast.error("Network error. Please try again.") : alert("Network error. Please try again.");
    }
  });
});
