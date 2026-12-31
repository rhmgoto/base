"use strict";

// Historical pitch, contact and recording fixtures rely on the roster used
// when their expected trajectories and player IDs were recorded.
module.exports = `
  const recordedDodgers = {
    pitcher: "shohei", pitcher2: "yamamoto", pitcher3: "ediaz",
    pitcher4: "skubal", pitcher5: "enriquez", pitcher6: "", pitcher7: "", pitcher8: "",
    DH: "rushing", bench1: ""
  };
  Object.assign(teamPresets.dodgers.selection, recordedDodgers);
  for (const team of teamIds) {
    if (defaultTeamPresetBySide[team] === "dodgers") Object.assign(defaultMenuSelection[team], recordedDodgers);
    if (getSelectedTeamPresetId(team) === "dodgers") Object.assign(menuSelection[team], recordedDodgers);
  }
`;
