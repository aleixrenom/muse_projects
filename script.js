      (function () {
        var root = document.documentElement;

        /* ---------- App sheet data ---------- */
        var APPS = {
          divvy: {
            title: "Divvy",
            tagline: "Split players into teams, in one tap.",
            desc: "Add your players, pick how many teams you want, and hit Shuffle — Divvy deals everyone into even, random teams. Rename players and teams with a tap, and everything is remembered for next time.",
            tint: "tint-sky",
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5" /><path d="M4 20 21 3" /><path d="M21 16v5h-5" /><path d="m15 15 6 6" /><path d="M4 4l5 5" /></svg>',
            points: [
              "Add players to the bench and shuffle them into even, random teams",
              "Pick the team count — from 2 up to one fewer than your players",
              "Rename players and teams with a tap; your setup is saved between visits"
            ],
            href: "apps/divvy/"
          }
        };

        var backdrop = document.getElementById("backdrop");
        var sheet = document.getElementById("sheet");
        var lastFocus = null;

        function showBackdrop() { backdrop.classList.add("show"); }
        function hideBackdropIfIdle() {
          if (!sheet.classList.contains("show")) {
            backdrop.classList.remove("show");
          }
        }

        function openSheet(key) {
          var app = APPS[key];
          if (!app) return;
          lastFocus = document.activeElement;
          document.getElementById("sheetTitle").textContent = app.title;
          document.getElementById("sheetTagline").textContent = app.tagline;
          document.getElementById("sheetDesc").textContent = app.desc || "";
          document.getElementById("sheetCtaLabel").textContent = "Open " + app.title;
          document.getElementById("sheetCta").setAttribute("href", app.href);
          var icon = document.getElementById("sheetIcon");
          icon.className = "icon " + app.tint;
          icon.innerHTML = app.icon;
          var list = document.getElementById("sheetList");
          list.innerHTML = "";
          app.points.forEach(function (p) {
            var li = document.createElement("li");
            li.textContent = p;
            list.appendChild(li);
          });
          sheet.hidden = false;
          requestAnimationFrame(function () {
            requestAnimationFrame(function () { sheet.classList.add("show"); });
          });
          showBackdrop();
          document.getElementById("sheetClose").focus();
        }
        function closeSheet() {
          if (sheet.hidden) return;
          sheet.classList.remove("show");
          setTimeout(function () { sheet.hidden = true; }, 480);
          hideBackdropSoon();
          if (lastFocus && lastFocus.focus) lastFocus.focus();
        }
        function hideBackdropSoon() { setTimeout(hideBackdropIfIdle, 60); }

        document.querySelectorAll(".card[data-app]").forEach(function (card) {
          card.addEventListener("click", function () { openSheet(card.getAttribute("data-app")); });
          card.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openSheet(card.getAttribute("data-app"));
            }
          });
        });
        document.getElementById("sheetClose").addEventListener("click", closeSheet);

        backdrop.addEventListener("click", function () { closeSheet(); });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape") { closeSheet(); closeThemeDrawer(false); }
        });

        /* ---------- Theme drawer ---------- */
        var themeBtn = document.getElementById("themeBtn");
        var themeDrawer = document.getElementById("themeDrawer");
        var themeBackdrop = document.getElementById("themeBackdrop");
        var themePills = Array.prototype.slice.call(document.querySelectorAll("[data-workshop-theme-set]"));
        var themeReturnFocus = null;

        function syncThemePills() {
          var current = root.getAttribute("data-workshop-theme");
          themePills.forEach(function (pill) {
            pill.setAttribute("aria-pressed", pill.getAttribute("data-workshop-theme-set") === current ? "true" : "false");
          });
        }
        function openThemeDrawer() {
          themeReturnFocus = document.activeElement;
          closeSheet();
          syncThemePills();
          themeDrawer.hidden = false;
          requestAnimationFrame(function () {
            requestAnimationFrame(function () {
              themeDrawer.classList.add("show");
              themeBackdrop.classList.add("show");
            });
          });
          themeBtn.setAttribute("aria-expanded", "true");
          document.getElementById("themeClose").focus();
        }
        function closeThemeDrawer(restoreFocus) {
          if (themeDrawer.hidden) return;
          themeDrawer.classList.remove("show");
          themeBackdrop.classList.remove("show");
          setTimeout(function () { themeDrawer.hidden = true; }, 480);
          themeBtn.setAttribute("aria-expanded", "false");
          if (restoreFocus !== false && themeReturnFocus && themeReturnFocus.focus) themeReturnFocus.focus();
        }
        function applyWorkshopTheme(id) {
          root.setAttribute("data-workshop-theme", id);
          syncThemePills();
          setTimeout(function () { closeThemeDrawer(false); if (themeBtn.focus) themeBtn.focus(); }, 190);
        }
        /* Start on Midnight when the system prefers dark, Daybreak otherwise */
        if (window.matchMedia("(prefers-color-scheme: dark)").matches && root.getAttribute("data-workshop-theme") === "daybreak") {
          var hasExplicitTheme = false;
          if (!hasExplicitTheme) { root.setAttribute("data-workshop-theme", "midnight"); }
        }
        syncThemePills();
        themeBtn.addEventListener("click", function () {
          if (themeDrawer.classList.contains("show")) { closeThemeDrawer(false); } else { openThemeDrawer(); }
        });
        document.getElementById("themeClose").addEventListener("click", function () { closeThemeDrawer(true); });
        themeBackdrop.addEventListener("click", function () { closeThemeDrawer(true); });
        themePills.forEach(function (pill) {
          pill.addEventListener("click", function () { applyWorkshopTheme(pill.getAttribute("data-workshop-theme-set")); });
        });

        /* ---------- Search filter ---------- */
        var input = document.getElementById("searchInput");
        var form = document.getElementById("searchForm");
        var clearBtn = document.getElementById("clearSearch");
        var cards = Array.prototype.slice.call(document.querySelectorAll(".card[data-search]"));
        var emptyState = document.getElementById("emptyState");

        function applyFilter() {
          var q = input.value.trim().toLowerCase();
          form.classList.toggle("has-text", q.length > 0);
          var visible = 0;
          cards.forEach(function (card) {
            var match = !q || card.getAttribute("data-search").toLowerCase().indexOf(q) !== -1;
            card.classList.toggle("filtered-out", !match);
            if (match) visible++;
          });
          emptyState.classList.toggle("show", visible === 0);
        }
        input.addEventListener("input", applyFilter);
        form.addEventListener("submit", function (e) { e.preventDefault(); input.blur(); });
        clearBtn.addEventListener("click", function () {
          input.value = "";
          applyFilter();
          input.focus();
        });

        /* ---------- Card tilt (fine pointers only) ---------- */
        var fine = window.matchMedia("(pointer: fine)");
        var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
        cards.forEach(function (card) {
          card.addEventListener("pointermove", function (e) {
            if (!fine.matches || reduced.matches) return;
            var r = card.getBoundingClientRect();
            var x = (e.clientX - r.left) / r.width - 0.5;
            var y = (e.clientY - r.top) / r.height - 0.5;
            card.style.transform = "perspective(900px) rotateX(" + (-y * 5).toFixed(2) + "deg) rotateY(" + (x * 5).toFixed(2) + "deg) translateY(-6px)";
          });
          card.addEventListener("pointerleave", function () { card.style.transform = ""; });
        });
      })();
