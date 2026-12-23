// 通常対戦の選手選択。編成・ポイント判定は script.js の既存処理を使う。
lineupUI = (() => {
  const active = () => gamePhase === "menu" && selectedMenuMode === "versus";
  const twoPlayers = () => modeSelect.value === "versus";
  const openButton = byId("lineupOpen");
  const names = [...menu.querySelectorAll(".lineup-name")];
  const cursors = {};
  let lastPlayer = "away";
  let previousMode;
  let fitFrame;

  function resetCursors() {
    previousMode = modeSelect.value;
    lastPlayer = "away";
    for (const team of teamIds) {
      const card = getLineupCard(team, "R");
      cursors[team] = { card, target: card, direction: "", repeatAt: 0 };
    }
  }

  function paint() {
    menu.querySelectorAll("[data-cursor]").forEach(el => el.removeAttribute("data-cursor"));
    menu.querySelectorAll(".pad-target").forEach(el => el.classList.remove("pad-target"));
    for (const player of teamIds) {
      if (player === "home" && !twoPlayers()) continue;
      const { target } = cursors[player];
      const card = target.closest(".menu-player-card");
      if (card) card.dataset.cursor = player === "away" ? "1P" : "2P";
      if (target !== card) target.classList.add("pad-target");
    }
  }

  function pointTo(target, player) {
    const state = cursors[player];
    lastPlayer = player;
    if (target === state.target) return;
    const card = target.closest(".menu-player-card");
    if (card) state.card = card;
    state.target = target;
    paint();
  }

  // カードの幅とフォントの読込後の実寸で、収まらない名前だけ縮める。
  function fitNames() {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => {
      if (!active()) return;
      names.forEach(el => {
        el.style.removeProperty("font-size");
        el.classList.remove("wrap-name");
      });
      const ratios = names.map(el => el.clientWidth && el.clientWidth / el.scrollWidth);
      ratios.forEach((ratio, i) => {
        if (!ratio || ratio >= 1) return;
        const name = names[i];
        if (ratio < .74 && name.closest(".lineup-slots") && [...name.textContent].length >= 7) {
          name.classList.add("wrap-name");
          // 文字数が奇数でも、長い方の行が収まるようにする。
          const chars = [...name.textContent].length;
          name.style.fontSize = Math.min(.82, ratio * chars / Math.ceil(chars / 2) * .96) + "em";
        } else {
          name.style.fontSize = (ratio * .975) + "em";
        }
      });
    });
  }

  function refresh() {
    if (!active()) return;
    if (previousMode !== modeSelect.value) resetCursors();
    for (const cursor of Object.values(cursors)) {
      if (!cursor.target.isConnected) cursor.target = cursor.card;
    }
    for (const team of teamIds) {
      const owner = byId(team + "Owner");
      owner.textContent = twoPlayers() ? (team === "away" ? "1P" : "2P")
        : team === "away" && modeSelect.value === "single" ? "1P" : "CPU";
      owner.classList.toggle("cpu", owner.textContent === "CPU");
    }
    for (const select of [stadiumSelect, awayPresetSelect, homePresetSelect]) {
      select.parentElement.classList.toggle("long", select.selectedOptions[0].text.length > (select === stadiumSelect ? 9 : 5));
    }
    paint();
    fitNames();
  }

  function screen(mode) {
    activeLineupOrderPicker = null;
    if (mode !== "versus") {
      if (hasOpenChooserPane()) closePlayerChooser();
      return;
    }
    resetCursors();
    readMenu();
    updateMenuAbilityPanels();
  }

  function changed(card) {
    if (active() && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      card.animate([{ transform: "scale(.95)" }, { transform: "scale(1.035)" }, { transform: "scale(1)" }], { duration: 175 });
    }
  }

  function track(event) {
    if (!active()) return;
    const card = event.target.closest(".menu-player-card");
    if (card && activeLineupOrderPicker?.team !== card.dataset.team) pointTo(card, playerFor(card.dataset.team));
  }

  menu.addEventListener("pointermove", track);
  menu.addEventListener("pointerdown", track);
  menu.addEventListener("focusin", track);
  openButton.addEventListener("click", () => openPlayerChooser(cursors[lastPlayer].card));
  window.addEventListener("resize", fitNames);
  document.fonts.addEventListener("loadingdone", fitNames);

  const toolbar = [menuBackButton, openButton, modeSelect, firstBatSelect, startButton, inningsSelect, stadiumSelect];
  const rolesByRow = [
    ["L", "C", "R"], ["SS", "2B"], ["pitcher"], ["CA", "DH"],
    [...pitcherRoles.slice(1), ...benchRoles]
  ];
  const playerFor = team => twoPlayers() ? team : "away";
  const paneFor = team => getChooserElements(team).pane;
  const isOpen = team => !paneFor(team).classList.contains("hidden");
  const center = el => {
    const rect = el.getBoundingClientRect();
    return rect.left + rect.width / 2;
  };

  function opened(team, card) {
    if (!active()) return;
    const player = playerFor(team);
    const { title, pane } = getChooserElements(team);
    title.textContent = [byId(team + "Owner").textContent, teamLabel(team), getMenuRoleLabel(card.dataset.role)].join("　");
    pane.scrollTop = 0;
    pointTo(card, player);
    if (usingPad) {
      const target = pane.querySelector(".chooser-option.selected:not(:disabled)") ||
        pane.querySelector(".chooser-option:not(:disabled)") || pane.querySelector(".chooser-header button");
      focusChoice(target, player);
    } else if (document.activeElement.matches(":focus-visible")) {
      pane.querySelector(".chooser-header button").focus({ preventScroll: true });
    }
  }

  function closing(team) {
    if (!active()) return;
    for (const side of team ? [team] : teamIds) {
      if (!isOpen(side)) continue;
      const player = playerFor(side);
      const card = cursors[player].card;
      if (card.dataset.team === side) pointTo(card, player);
      if (paneFor(side).contains(document.activeElement)) card.focus({ preventScroll: true });
    }
  }

  function cancelOrder() {
    if (!activeLineupOrderPicker) return;
    const { team, role } = activeLineupOrderPicker;
    activeLineupOrderPicker = null;
    updateMenuAbilityPanels();
    pointTo(getLineupCard(team, role), playerFor(team));
  }

  // 打順のメニューは再描画されるため、操作元のカードを覚えておく。
  function orderChanged(card, event) {
    const target = card.querySelector(".lineup-order-choice.selected") || card;
    pointTo(target, playerFor(card.dataset.team));
    if (!usingPad && !event.detail) target.focus({ preventScroll: true });
  }

  menu.addEventListener("click", event => {
    if (!active() || !activeLineupOrderPicker || event.target.closest(".lineup-order-button,.lineup-order-picker")) return;
    const team = event.target.closest(".lineup-team,.chooser-pane");
    const side = team?.dataset.team || team?.dataset.chooserTeam;
    if (!side || !twoPlayers() || side === activeLineupOrderPicker.team) cancelOrder();
  }, true);
  menu.addEventListener("change", event => {
    if (!active()) return;
    if (event.target === modeSelect) closePlayerChooser();
    else if (event.target === awayPresetSelect) closePlayerChooser("away");
    else if (event.target === homePresetSelect) closePlayerChooser("home");
  }, true);

  function lineupRows(player, keyboard) {
    const sides = twoPlayers() && !keyboard ? [player] : teamIds;
    const rows = [toolbar.filter(el => !el.disabled), []];
    for (const team of sides) {
      const panel = getLineupCard(team, "R").closest(".lineup-team");
      rows[1].push(...panel.querySelectorAll(".lineup-heading :is(select,button)"));
      rolesByRow.forEach((roles, i) => {
        rows[i + 2] ||= [];
        rows[i + 2].push(...roles.map(role => getLineupCard(team, role)));
      });
    }
    return rows;
  }

  // 一覧では、列数が画面幅で変わるため、実際の描画位置で行をまとめる。
  function chooserRows(pane) {
    const rows = [[pane.querySelector(".chooser-header button")]];
    const controls = [...pane.querySelectorAll(".chooser-options :is(button:enabled,select,input:not([readonly]))")];
    const y = el => {
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };
    controls.sort((a, b) => y(a) - y(b));
    for (const control of controls) {
      const row = rows.at(-1);
      if (rows.length === 1 || Math.abs(y(row[0]) - y(control)) > 7) rows.push([control]);
      else row.push(control);
    }
    for (const row of rows) row.sort((a, b) => center(a) - center(b));
    return rows;
  }

  function focusChoice(target, player) {
    pointTo(target, player);
    if (target.closest(".chooser-options")) target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function navigate(player, direction, keyboard = false) {
    let current = keyboard ? document.activeElement : cursors[player].target;
    const pane = current.closest(".chooser-pane");
    const order = current.closest(".lineup-order-picker");
    if (current.matches(".lineup-order-button")) current = current.closest(".menu-player-card");
    const rows = order ? [[...order.querySelectorAll("button")]]
      : pane ? chooserRows(pane) : lineupRows(player, keyboard);
    let index = rows.findIndex(row => row.includes(current));
    if (index < 0) {
      current = cursors[player].card;
      index = rows.findIndex(row => row.includes(current));
      if (index < 0) return;
    }
    const row = rows[index];
    let target;
    if (direction === "up" || direction === "down") {
      const next = rows[index + (direction === "up" ? -1 : 1)];
      if (!next) return;
      const distance = el => Math.abs(center(el) - center(current));
      target = next.reduce((best, el) => distance(el) < distance(best) ? el : best);
    } else {
      target = row[row.indexOf(current) + (direction === "left" ? -1 : 1)];
    }
    if (!target) return;
    const side = target.closest(".lineup-team")?.dataset.team;
    if (keyboard && side) player = playerFor(side);
    focusChoice(target, player);
    if (keyboard) target.focus({ preventScroll: true });
  }

  function key(event) {
    if (!active()) return false;
    const target = event.target;
    if (event.defaultPrevented || (target.matches("input,select,textarea") && event.key !== "Escape")) return true;
    if (event.key === "Escape") {
      if (target.matches("select") && CSS.supports("selector(:open)") && target.matches(":open")) return true;
      event.preventDefault();
      if (activeLineupOrderPicker) {
        const { team, role } = activeLineupOrderPicker;
        cancelOrder();
        getLineupCard(team, role).focus({ preventScroll: true });
      } else if (hasOpenChooserPane()) {
        closePlayerChooser(target.closest(".chooser-pane")?.dataset.chooserTeam || null);
      } else menuBackButton.click();
      return true;
    }
    if (event.code.startsWith("Arrow")) {
      event.preventDefault();
      navigate(lastPlayer, event.code.slice(5).toLowerCase(), true);
      return true;
    }
    if (target === document.body && (event.code === "Enter" || event.code === "Space")) {
      event.preventDefault();
      if (!event.repeat) cursors[lastPlayer].target.click();
      return true;
    }
    if (event.code === "KeyT" || event.code === "KeyO") {
      modeSelect.value = event.code === "KeyT" ? "versus" : "single";
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    return event.code === "Space" || event.code === "Enter";
  }

  let usingPad = false;
  // 試合の1台兼用設定で同じボタンが2回処理されるのを防ぐ。
  const mirror = team => team === "home" && gamepadState.teamIndexes.home === null;
  function movePad(pad, player) {
    if (!active()) return false;
    if (mirror(player)) return true;
    const state = cursors[player];
    const direction = getGamepadDirections(pad).values().next().value;
    const now = performance.now();
    if (direction && (state.direction !== direction || now >= state.repeatAt)) {
      state.repeatAt = now + (state.direction === direction ? 135 : 295);
      navigate(player, direction);
    }
    state.direction = direction;
    return true;
  }

  function pressPad(player, pressed) {
    if (!active()) return false;
    if (mirror(player)) return true;
    const { target, card } = cursors[player];
    const side = card.dataset.team;
    if (pressed(gamepadButtons.B)) {
      if (isOpen(side)) closePlayerChooser(side);
      else if (activeLineupOrderPicker?.team === side) cancelOrder();
      else closeMenuGamepadOverlay(player);
    } else if (pressed(gamepadButtons.A) || pressed(gamepadButtons.X)) {
      usingPad = true;
      lastPlayer = player;
      try {
        if (pressed(gamepadButtons.X)) target.querySelector(".lineup-order-button")?.click();
        else if (target.matches("input")) target.focus({ preventScroll: true });
        else if (!handleMenuCursorSelectChoice(target)) target.click();
        else if (target === modeSelect && (player === "away" || twoPlayers())) pointTo(target, player);
      } finally {
        usingPad = false;
      }
    }
    return true;
  }

  return { screen, refresh, changed, orderChanged, key, movePad, pressPad, opened, closing, usesCardCursor: active };
})();
