// mission.js - The choices made when this game was set up as a mission in DreamSuite (Initiate Setup Project): the
// theme, the music, the difficulty, how many levels, the crew's jokes, how busy the place is, and whether the game
// has its VR view. DreamSuite writes this file from a fixed list of answers; the game cleans every value again
// (settingsFor in src/logic.js), so a hand edit can only pick among the same choices.
// Flow: src/game.js reads it for the title screen's first choices and the last level; src/vr.js only offers Enter VR
// when vr is 'on'.
// Works with: src/game.js, src/logic.js, src/vr.js, DreamSuite's missions.rs (writes it).
export const MISSION = {
  theme: 'space',
  mood: 'upbeat',
  difficulty: 'pilot',
  levels: 5,
  jokes: true,
  clutter: 'busy',
  vr: 'off',
};
