// モード設定の表示だけを更新する。試合開始時の値はこれまでどおり select から読む。
modeUI = (() => {
  // 球場の選択肢と値は通常対戦と共有し、表示中の設定欄だけに置く。
  const lineupStadium = stadiumSelect.parentElement;
  const setupStadium = menu.querySelector(".setup-stadium");
  const stadiumSlot = setupStadium.querySelector(".setup-select");

  function showPlayer(select, owner) {
    const pitcher = select === practicePitcherSelect;
    const player = findById(pitcher ? getPracticePitchers() : getAllHitters(), select.value);
    if (!player) return;
    const card = select.closest(".setup-player");
    const name = card.querySelector(".setup-name");
    name.textContent = player.name;
    name.style.setProperty("--letters", Math.max(8, Array.from(player.name).length));
    card.querySelector(".setup-owner").textContent = owner;
    select.setAttribute("aria-label", owner + " " + card.querySelector(".setup-role").textContent);
    const stats = pitcher
      ? [[handLabel(player.throws) + "投"], ["球速", player.fastKmh], ["制球", player.control], ["球威", player.stuff]]
      : [[handLabel(player.bats) + "打"], ["パワー", player.power], ["ミート", player.meet], ["走力", player.run]];
    card.querySelector(".setup-stats").replaceChildren(...stats.map(([label, value]) => {
      const stat = document.createElement("span");
      stat.textContent = label;
      if (value != null) {
        const number = document.createElement("strong");
        number.textContent = value;
        stat.append(number);
      }
      return stat;
    }));
  }

  function refresh() {
    const options = menu.querySelector(".setup-panel:not(.hidden) .setup-options");
    if (options && setupStadium.parentElement !== options) options.append(setupStadium);
    const slot = options ? stadiumSlot : lineupStadium;
    if (stadiumSelect.parentElement !== slot) slot.append(stadiumSelect);

    if (selectedMenuMode === "homerDerby") {
      showPlayer(homeRunDerbyAwayBatterSelect, "1P");
      showPlayer(homeRunDerbyHomeBatterSelect, homeRunDerbyPlayerCountSelect.value === "2" ? "2P" : "CPU");
      byId("derbyBalls").textContent = "1人 " + HOME_RUN_DERBY_REGULATION_BALLS + "球";
    } else if (selectedMenuMode === "practice" || selectedMenuMode === "pitchPractice") {
      const pitching = selectedMenuMode === "pitchPractice";
      const manual = !pitching && practicePitcherControlSelect.value === "manual";
      // 画面の上から順に Tab キーでも選べるよう、練習する側を先頭にする。
      const first = (pitching ? practicePitcherSelect : practiceBatterSelect).closest(".setup-player");
      const previous = first.previousElementSibling;
      if (previous.matches(".setup-player")) previous.before(first);
      showPlayer(practiceBatterSelect, pitching ? "CPU" : "1P");
      showPlayer(practicePitcherSelect, pitching ? "1P" : manual ? "手動" : "CPU");
      practicePitcherTypeSelect.disabled = manual;
    }
  }

  function padTarget(team) {
    if (selectedMenuMode === "homerDerby") return team === "home" ? homeRunDerbyHomeBatterSelect : homeRunDerbyAwayBatterSelect;
    if (selectedMenuMode === "pitchPractice") return practicePitcherSelect;
    if (selectedMenuMode === "practice") return practiceBatterSelect;
    return null;
  }

  function key(event) {
    if (gamePhase !== "menu" || selectedMenuMode === "versus") return false;
    if (event.defaultPrevented) return true;
    // base-select で候補を開くとキーイベントは option に届く。
    const select = event.target.closest?.("select");
    if (select && (event.key !== "Escape" || (CSS.supports("selector(:open)") && select.matches(":open")))) return true;
    if (selectedMenuMode === "main" && event.code.startsWith("Arrow")) {
      event.preventDefault();
      const index = menuModeButtons.indexOf(event.target);
      const columns = getComputedStyle(byId("menuModeTabs")).gridTemplateColumns.split(" ").length;
      const stride = columns === 2 && ["ArrowUp", "ArrowDown"].includes(event.code) ? 2 : 1;
      const delta = ["ArrowLeft", "ArrowUp"].includes(event.code) ? -stride : stride;
      menuModeButtons[index < 0 ? 0 : (index + delta + menuModeButtons.length) % menuModeButtons.length].focus();
      return true;
    }
    if (event.key === "Escape" && selectedMenuMode !== "main") {
      event.preventDefault();
      menuBackButton.click();
      return true;
    }
    return event.code === "Space" || event.code === "Enter";
  }

  menu.addEventListener("change", event => {
    if (event.target.closest(".setup-panel")) refresh();
  });
  window.addEventListener("resize", resetMenuGamepadCursors);
  refresh();
  return { refresh, padTarget, key };
})();
