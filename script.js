      (function () {
        var root = document.documentElement;

        /* ---------- Preview sheet data ---------- */
        var APPS = {
          pomodoro: {
            title: "Pomodoro Timer",
            tagline: "Focus, in sprints.",
            desc: "Focus in quiet 25-minute sprints, with gentle breaks in between to reset. Made for deep work without the pressure — start a sprint, let the timer hold your place, and rest when it tells you to.",
            tint: "tint-mint",
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2.5h6" /><path d="M12 2.5V6" /><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.8v3.9l2.6 1.8" /></svg>',
            points: [
              "Big, calm timer with soft start, pause and reset controls",
              "Adjustable focus and break lengths",
              "A gentle chime when a sprint ends — no jarring alarms"
            ]
          },
          converter: {
            title: "Unit Converter",
            tagline: "Every unit, one tap away.",
            desc: "Flip between units without the mental maths — length, weight, temperature and more. Type once and see the answer in every unit at the same time.",
            tint: "tint-sky",
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h13" /><path d="M14 3.8L17.2 7 14 10.2" /><path d="M20 17H7" /><path d="M10 13.8L6.8 17l3.2 3.2" /></svg>',
            points: [
              "Length, weight, temperature, volume and more in one place",
              "Type a value and every unit updates at once",
              "One tap to swap direction or copy a result"
            ]
          },
          notes: {
            title: "Notes — Quick Capture",
            tagline: "Jot it down, find it fast.",
            desc: "A calm place to jot things down in the moment and find them again later. No folders, no setup — just open it and type, then search by a single word when you need it back.",
            tint: "tint-violet",
            icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5H14l4 4v13h-11.5z" /><path d="M14 3.5v4h4" /><path d="M9.3 12.2h5.4" /><path d="M9.3 15.8h5.4" /></svg>',
            points: [
              "Open it and type — no folders or setup in the way",
              "Search finds any note from a single word",
              "Notes are the first thing this shelf will need storage for"
            ]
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
        var slot = document.querySelector(".card.slot");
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
          if (slot) slot.classList.toggle("filtered-out", q.length > 0);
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
