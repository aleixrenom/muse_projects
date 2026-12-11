(function () {
        "use strict";

        var TEAM_COLORS = [
          "#e05260", "#2f8fdd", "#1fa97a", "#e8930c",
          "#7c5cd6", "#e56aa0", "#0e9594", "#5b8c3e"
        ];
        var MIN_TEAMS = 2;

        var state = {
          players: [],        // [{ id: number, name: string }]
          teamOf: {},         // id -> team index, or -1 for the bench
          teamCount: 2,
          nextId: 1,
          editingId: null,
          teamNames: {},      // team index -> custom name (absent = "Team N")
          editingTeam: null   // team index being renamed, or null
        };

        var teamsBox = document.getElementById("teamsBox");
        var benchPills = document.getElementById("benchPills");
        var teamNum = document.getElementById("teamNum");
        var minusBtn = document.getElementById("minusBtn");
        var plusBtn = document.getElementById("plusBtn");
        var shuffleBtn = document.getElementById("shuffleBtn");
        var addBtn = document.getElementById("addBtn");

        var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        /* ---------------- Persistence ----------------
           Everything Divvy needs to remember — players, where they sit,
           team count, custom team names and the chosen theme — is tiny,
           so it all lives in one localStorage entry and is restored on
           the next visit. Reset all wipes it. Storage can be unavailable
           (private browsing), so every access is guarded: the app then
           just behaves as it did before, session-only. */
        var STORAGE_KEY = "divvy:v1";

        function save() {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
              players: state.players,
              teamOf: state.teamOf,
              teamCount: state.teamCount,
              teamNames: state.teamNames,
              nextId: state.nextId,
              theme: chosenTheme
            }));
          } catch (e) { /* storage unavailable: carry on without it */ }
        }

        function load() {
          var raw;
          try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { return; }
          if (!raw) return;
          var data;
          try { data = JSON.parse(raw); } catch (e) { return; }
          if (!data || !Array.isArray(data.players)) return;
          state.players = data.players.filter(function (p) {
            return p && typeof p.id === "number" && typeof p.name === "string" && p.name !== "";
          });
          state.teamOf = (data.teamOf && typeof data.teamOf === "object") ? data.teamOf : {};
          state.players.forEach(function (p) {
            if (typeof state.teamOf[p.id] !== "number") state.teamOf[p.id] = -1;
          });
          if (typeof data.teamCount === "number") state.teamCount = data.teamCount;
          if (data.teamNames && typeof data.teamNames === "object") state.teamNames = data.teamNames;
          if (typeof data.nextId === "number" && data.nextId > 0) state.nextId = data.nextId;
          clampTeamCount();
          if (typeof data.theme === "string" && THEME_SCHEMES[data.theme]) {
            chosenTheme = data.theme;
            document.documentElement.dataset.theme = data.theme;
            document.documentElement.style.colorScheme = THEME_SCHEMES[data.theme];
          }
        }

        function maxTeams() {
          // Most teams allowed: players - 1 (so one team still gets 2 people).
          // Never below the minimum of 2.
          return Math.max(MIN_TEAMS, state.players.length - 1);
        }

        function clampTeamCount() {
          var max = maxTeams();
          if (state.teamCount > max) setTeamCount(max, true);
          if (state.teamCount < MIN_TEAMS) setTeamCount(MIN_TEAMS, true);
        }

        function setTeamCount(n, silent) {
          state.teamCount = n;
          // Players in teams that no longer exist go back to the bench.
          state.players.forEach(function (p) {
            if (state.teamOf[p.id] >= n) state.teamOf[p.id] = -1;
          });
          if (!silent) render();
        }

        function teamMembers(i) {
          return state.players.filter(function (p) { return state.teamOf[p.id] === i; });
        }
        function benchMembers() {
          return state.players.filter(function (p) { return state.teamOf[p.id] === -1; });
        }
        function defaultTeamName(i) {
          return "Team " + (i + 1);
        }
        function teamName(i) {
          return state.teamNames[i] || defaultTeamName(i);
        }

        /* ---------------- Rendering ---------------- */

        function makePill(player, color) {
          var pill = document.createElement("div");
          pill.className = "pill";
          pill.dataset.id = String(player.id);
          pill.style.setProperty("--tc", color);
          pill.setAttribute("role", "button");
          pill.setAttribute("tabindex", "0");
          pill.setAttribute("aria-label", "Rename " + player.name);
          pill.title = "Tap to rename";
          var span = document.createElement("span");
          span.className = "pill-name";
          span.textContent = player.name;
          pill.appendChild(span);
          pill.addEventListener("click", function () { startEdit(player.id); });
          pill.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              startEdit(player.id);
            }
          });
          return pill;
        }

        function render() {
          // Never rebuild the DOM mid-edit: it destroys the name field and
          // its focus, and the resulting blur commits the (still empty)
          // name — which deletes a brand-new player. This is what made a
          // fresh pill vanish the moment the mobile keyboard opened.
          // Every edit commit/cancel sets editingId / editingTeam back to
          // null and then renders, so nothing is lost by skipping here.
          if (state.editingId !== null || state.editingTeam !== null) return;
          teamNum.textContent = String(state.teamCount);
          minusBtn.disabled = state.teamCount <= MIN_TEAMS;
          plusBtn.disabled = state.teamCount >= maxTeams();
          shuffleBtn.disabled = state.players.length < 2;

          // Teams box: evenly distributed sections.
          teamsBox.innerHTML = "";
          var n = state.teamCount;
          var wide = window.innerWidth >= 560;
          var cols;
          if (n <= 2) cols = n;
          else if (!wide) cols = 2;
          else if (n === 3) cols = 3;
          else if (n === 4) cols = 2;
          else if (n <= 6) cols = 3;
          else cols = 4;
          teamsBox.style.gridTemplateColumns = "repeat(" + cols + ", 1fr)";

          for (var i = 0; i < n; i++) {
            var color = TEAM_COLORS[i % TEAM_COLORS.length];
            var section = document.createElement("div");
            section.className = "team";
            section.style.setProperty("--tc", color);

            var head = document.createElement("div");
            head.className = "team-head";
            var dot = document.createElement("span");
            dot.className = "team-dot";
            var name = document.createElement("span");
            name.className = "team-name";
            name.dataset.teamIndex = String(i);
            name.textContent = teamName(i);
            name.setAttribute("role", "button");
            name.setAttribute("tabindex", "0");
            name.setAttribute("aria-label", "Rename " + teamName(i));
            name.title = "Tap to rename team";
            (function (idx) {
              name.addEventListener("click", function () { startTeamEdit(idx); });
              name.addEventListener("keydown", function (e) {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  startTeamEdit(idx);
                }
              });
            })(i);
            var members = teamMembers(i);
            var count = document.createElement("span");
            count.className = "team-count";
            count.textContent = String(members.length);
            head.appendChild(dot);
            head.appendChild(name);
            head.appendChild(count);
            section.appendChild(head);

            var wrap = document.createElement("div");
            wrap.className = "team-pills";
            if (members.length === 0) {
              var empty = document.createElement("span");
              empty.className = "team-empty";
              empty.textContent = "Waiting for players…";
              wrap.appendChild(empty);
            } else {
              members.forEach(function (p) { wrap.appendChild(makePill(p, color)); });
            }
            section.appendChild(wrap);
            teamsBox.appendChild(section);
          }

          // Bench.
          benchPills.innerHTML = "";
          var bench = benchMembers();
          if (bench.length === 0 && state.players.length === 0) {
            var hint = document.createElement("span");
            hint.className = "bench-hint";
            hint.textContent = "Tap + to add players";
            benchPills.appendChild(hint);
          } else {
            bench.forEach(function (p) { benchPills.appendChild(makePill(p, "#8a87a6")); });
          }

          // Every render reflects the latest committed state, so this is
          // the one place persistence needs to hook into.
          save();
        }

        /* ---------------- Editing a pill ---------------- */

        function startEdit(id) {
          if (state.editingId === id) return;
          if (state.editingTeam !== null) commitTeamEdit();
          if (state.editingId !== null) commitEdit();
          state.editingId = id;
          var pill = document.querySelector('.pill[data-id="' + id + '"]');
          if (!pill) { state.editingId = null; return; }
          var player = state.players.find(function (p) { return p.id === id; });
          pill.classList.add("editing");
          pill.removeAttribute("role");
          pill.removeAttribute("tabindex");
          pill.innerHTML = "";
          var input = document.createElement("input");
          input.type = "text";
          input.value = player ? player.name : "";
          input.placeholder = "Player name";
          input.setAttribute("aria-label", "Player name");
          input.maxLength = 40;
          input.autocomplete = "off";
          pill.appendChild(input);
          input.focus();
          input.select();
          input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") { e.preventDefault(); commitEdit(); }
            else if (e.key === "Escape") { e.preventDefault(); cancelEdit(); }
            e.stopPropagation();
          });
          input.addEventListener("blur", function () {
            if (state.editingId === id) commitEdit();
          });
          input.addEventListener("click", function (e) { e.stopPropagation(); });
        }

        function currentEditValue() {
          var input = document.querySelector(".pill.editing input");
          return input ? input.value.trim() : null;
        }

        function commitEdit() {
          var id = state.editingId;
          if (id === null) return;
          var value = currentEditValue();
          state.editingId = null;
          if (value === "") {
            removePlayer(id);
          } else if (value !== null) {
            var player = state.players.find(function (p) { return p.id === id; });
            if (player) player.name = value;
          }
          render();
        }

        function cancelEdit() {
          var id = state.editingId;
          if (id === null) return;
          state.editingId = null;
          var player = state.players.find(function (p) { return p.id === id; });
          // A brand-new pill cancelled before naming is dropped.
          if (player && player.name === "") removePlayer(id);
          render();
        }

        /* ---------------- Editing a team name ---------------- */

        function startTeamEdit(idx) {
          if (state.editingTeam === idx) return;
          if (state.editingId !== null) commitEdit();
          if (state.editingTeam !== null) commitTeamEdit();
          state.editingTeam = idx;
          var el = document.querySelector('.team-name[data-team-index="' + idx + '"]');
          if (!el) { state.editingTeam = null; return; }
          el.classList.add("editing");
          el.removeAttribute("role");
          el.removeAttribute("tabindex");
          el.innerHTML = "";
          var input = document.createElement("input");
          input.type = "text";
          input.value = teamName(idx);
          input.placeholder = defaultTeamName(idx);
          input.setAttribute("aria-label", "Team name");
          input.maxLength = 40;
          input.autocomplete = "off";
          el.appendChild(input);
          input.focus();
          input.select();
          input.addEventListener("keydown", function (e) {
            if (e.key === "Enter") { e.preventDefault(); commitTeamEdit(); }
            else if (e.key === "Escape") { e.preventDefault(); cancelTeamEdit(); }
            e.stopPropagation();
          });
          input.addEventListener("blur", function () {
            if (state.editingTeam === idx) commitTeamEdit();
          });
          input.addEventListener("click", function (e) { e.stopPropagation(); });
        }

        function currentTeamEditValue() {
          var input = document.querySelector(".team-name.editing input");
          return input ? input.value.trim() : null;
        }

        function commitTeamEdit() {
          var idx = state.editingTeam;
          if (idx === null) return;
          var value = currentTeamEditValue();
          state.editingTeam = null;
          if (value === null || value === "" || value === defaultTeamName(idx)) {
            // Empty (or back to the default) restores "Team N".
            delete state.teamNames[idx];
          } else {
            state.teamNames[idx] = value;
          }
          render();
        }

        function cancelTeamEdit() {
          if (state.editingTeam === null) return;
          state.editingTeam = null;
          render();
        }

        function removePlayer(id) {
          state.players = state.players.filter(function (p) { return p.id !== id; });
          delete state.teamOf[id];
          clampTeamCount();
        }

        /* ---------------- Actions ---------------- */

        addBtn.addEventListener("click", function () {
          if (state.editingTeam !== null) commitTeamEdit();
          if (state.editingId !== null) commitEdit();
          var player = { id: state.nextId++, name: "" };
          state.players.push(player);
          state.teamOf[player.id] = -1;
          render();
          startEdit(player.id);
        });

        minusBtn.addEventListener("click", function () {
          if (state.teamCount > MIN_TEAMS) {
            if (state.editingTeam !== null) commitTeamEdit();
            if (state.editingId !== null) commitEdit();
            setTeamCount(state.teamCount - 1);
          }
        });

        plusBtn.addEventListener("click", function () {
          if (state.teamCount < maxTeams()) {
            if (state.editingTeam !== null) commitTeamEdit();
            if (state.editingId !== null) commitEdit();
            setTeamCount(state.teamCount + 1);
          }
        });

        shuffleBtn.addEventListener("click", function () {
          if (state.players.length < 2) return;
          if (state.editingTeam !== null) commitTeamEdit();
          if (state.editingId !== null) commitEdit();

          // Fisher–Yates shuffle of every player, wherever they currently sit.
          var order = state.players.slice();
          for (var i = order.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = order[i]; order[i] = order[j]; order[j] = tmp;
          }
          // Deal round-robin so team sizes differ by at most one.
          order.forEach(function (p, idx) {
            state.teamOf[p.id] = idx % state.teamCount;
          });

          flipRender();
        });

        /* FLIP: measure pill positions, re-render, then slide each pill
           from its old spot to its new one. */
        function flipRender() {
          if (reduceMotion) { render(); return; }
          var first = {};
          document.querySelectorAll(".pill[data-id]").forEach(function (el) {
            first[el.dataset.id] = el.getBoundingClientRect();
          });
          render();
          document.querySelectorAll(".pill[data-id]").forEach(function (el, idx) {
            var f = first[el.dataset.id];
            if (!f) return;
            var l = el.getBoundingClientRect();
            var dx = f.left - l.left;
            var dy = f.top - l.top;
            if (dx === 0 && dy === 0) return;
            el.style.transition = "none";
            el.style.transform = "translate(" + dx + "px, " + dy + "px)";
            requestAnimationFrame(function () {
              requestAnimationFrame(function () {
                el.style.transition = "transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)";
                el.style.transitionDelay = Math.min(idx * 28, 220) + "ms";
                el.style.transform = "";
                el.addEventListener("transitionend", function tidy() {
                  el.style.transition = "";
                  el.style.transitionDelay = "";
                  el.removeEventListener("transitionend", tidy);
                });
              });
            });
          });
        }

        // Only the teams-box column count depends on width, so only
        // re-render when the wide/narrow layout actually flips. Height-only
        // resizes — the mobile keyboard opening and closing fires those —
        // must not re-render, or they'd destroy an in-progress name edit.
        var lastWide = window.innerWidth >= 560;
        window.addEventListener("resize", function () {
          var wide = window.innerWidth >= 560;
          if (wide === lastWide) return;
          lastWide = wide;
          render();
        });

        /* ---------------- Themes + drawer ---------------- */

        var THEME_SCHEMES = {
          daybreak: "light", midnight: "dark", blossom: "light",
          paper: "light", starship: "dark", cozywood: "dark"
        };
        var themeBtn = document.getElementById("themeBtn");
        var themeDrawer = document.getElementById("themeDrawer");
        var drawerOverlay = document.getElementById("drawerOverlay");
        var drawerClose = document.getElementById("drawerClose");
        var themePills = document.querySelectorAll(".theme-pill");
        // Until the user picks one, the app follows the system setting,
        // which corresponds to Daybreak (light) or Midnight (dark).
        var chosenTheme = null;

        function activeTheme() {
          if (chosenTheme) return chosenTheme;
          return window.matchMedia("(prefers-color-scheme: dark)").matches ? "midnight" : "daybreak";
        }

        function markActiveTheme() {
          var active = activeTheme();
          themePills.forEach(function (pill) {
            pill.classList.toggle("active", pill.dataset.themeKey === active);
          });
        }

        function applyTheme(key) {
          chosenTheme = key;
          document.documentElement.dataset.theme = key;
          document.documentElement.style.colorScheme = THEME_SCHEMES[key] || "";
          markActiveTheme();
          save();
        }

        function openDrawer() {
          if (state.editingTeam !== null) commitTeamEdit();
          if (state.editingId !== null) commitEdit();
          markActiveTheme();
          themeDrawer.classList.add("open");
          drawerOverlay.classList.add("open");
          themeDrawer.setAttribute("aria-hidden", "false");
          themeBtn.setAttribute("aria-expanded", "true");
          drawerClose.focus();
        }

        function closeDrawer() {
          themeDrawer.classList.remove("open");
          drawerOverlay.classList.remove("open");
          themeDrawer.setAttribute("aria-hidden", "true");
          themeBtn.setAttribute("aria-expanded", "false");
          themeBtn.focus();
        }

        function drawerIsOpen() {
          return themeDrawer.classList.contains("open");
        }

        themeBtn.addEventListener("click", openDrawer);
        drawerClose.addEventListener("click", closeDrawer);
        drawerOverlay.addEventListener("click", closeDrawer);
        themePills.forEach(function (pill) {
          pill.addEventListener("click", function () {
            applyTheme(pill.dataset.themeKey);
            closeDrawer();
          });
        });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && drawerIsOpen()) closeDrawer();
        });

        /* ---------------- Reset all ---------------- */

        var resetBtn = document.getElementById("resetBtn");
        var resetOverlay = document.getElementById("resetOverlay");
        var resetCancel = document.getElementById("resetCancel");
        var resetConfirm = document.getElementById("resetConfirm");

        function resetIsOpen() {
          return resetOverlay.classList.contains("open");
        }

        function openReset() {
          if (state.editingTeam !== null) commitTeamEdit();
          if (state.editingId !== null) commitEdit();
          resetOverlay.classList.add("open");
          resetCancel.focus();
        }

        function closeReset() {
          resetOverlay.classList.remove("open");
          resetBtn.focus();
        }

        function resetAll() {
          try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* nothing saved */ }
          state.players = [];
          state.teamOf = {};
          state.teamNames = {};
          state.teamCount = MIN_TEAMS;
          state.nextId = 1;
          state.editingId = null;
          state.editingTeam = null;
          // Back to following the system light/dark setting.
          chosenTheme = null;
          delete document.documentElement.dataset.theme;
          document.documentElement.style.colorScheme = "";
          markActiveTheme();
          closeReset();
          render();
        }

        resetBtn.addEventListener("click", openReset);
        resetCancel.addEventListener("click", closeReset);
        resetConfirm.addEventListener("click", resetAll);
        resetOverlay.addEventListener("click", function (e) {
          if (e.target === resetOverlay) closeReset();
        });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && resetIsOpen()) closeReset();
        });

        load();
        markActiveTheme();
        render();
      })();
