// The rules of Dream Street, a hidden-object game: lay out a whole scene (a night street of shops and flats, a space
// base of decks and rooms, or a deep sea station of decks under the waves), fill its shelves, sills, tables, crates and
// floors with small things the way a real lived-in place fills up, hide the things to find among them, decide what a
// click found, walk the little crew about, compose the scene's music, and keep the score. Plain JavaScript with no
// browser, so every rule is tested.
// What the player types shapes the game: the name seeds the layout, the crew and the tune, so every name builds a
// different place; the scene, the music's mood and the difficulty are picked on the title screen.
// Flow: settingsFor(input) cleans the title screen's choices; newGame(level, score, settings) builds the place with
// layout() then newLevel(); click(game, x, y) checks a click in scene coordinates; crewAt(member, t) says where a crew
// member is; song(seed, mood) gives the notes src/audio.js plays.
// Works with: src/game.js (draws and plays it), src/shapes.js (the drawings), src/audio.js (the sound), the tests.

// The world's size, the height of the sky band, and the three scenes.
export const WORLD = { w: 3600, h: 2200 };
export const SKY = 430;
export const SCENES = ['space', 'street', 'sea'];
// Every kind of thing each scene holds. A level picks some as targets; only the rest are used as decoys, so each
// target is the only one of its kind and a player is never asked to tell two of them apart.
export const KINDS = {
  space: [
    'wrench',
    'bolt',
    'helmet',
    'rocket',
    'satellite',
    'gear',
    'battery',
    'raygun',
    'planet',
    'saucer',
    'robothead',
    'crystal',
    'star',
    'comet',
    'flask',
    'keycard',
    'donut',
    'mug',
    'headphones',
    'joystick',
    'disk',
    'magnet',
    'plant',
    'duck',
    'sock',
    'telescope',
    'radio',
    'toolbox',
    'cube',
    'boot',
  ],
  street: [
    'key',
    'teacup',
    'crescent',
    'star',
    'umbrella',
    'fish',
    'balloon',
    'book',
    'clock',
    'cat',
    'hat',
    'boot',
    'bell',
    'feather',
    'lantern',
    'apple',
    'crown',
    'ring',
    'candle',
    'kite',
    'leaf',
    'mushroom',
    'bottle',
    'anchor',
    'heart',
    'glasses',
    'die',
    'shell',
    'bird',
    'snail',
  ],
  sea: [
    'fish',
    'shell',
    'anchor',
    'bottle',
    'crystal',
    'star',
    'snail',
    'wrench',
    'bolt',
    'gear',
    'helmet',
    'flask',
    'mug',
    'donut',
    'keycard',
    'headphones',
    'radio',
    'toolbox',
    'boot',
    'sock',
    'duck',
    'telescope',
    'crown',
    'ring',
    'key',
    'lantern',
    'battery',
    'pearl',
    'octopus',
    'crab',
  ],
};
// The story of each scene, and the part each room or shop plays in it: its sign, its furniture, the crew's job there
// and the things it is cluttered with.
export const STORY = {
  space:
    "Tonight is Captain Zorp's surprise party. The crew lost their things all over the base getting ready. Find them before the Captain wakes up!",
  street:
    'It is the night before the Dream Street Festival. Every shop is getting ready, and things got muddled up all along the street. Find them before morning!',
  sea: 'The Deep Sea Station opens its new glass dome at dawn. The crew dropped their things all over the station getting ready. Find them before the bubble-cutting ceremony!',
};
export const ROOMS = {
  space: [
    {
      id: 'galley',
      sign: 'Galley',
      furn: 'counter',
      job: 'cook',
      kinds: ['donut', 'mug', 'flask', 'duck'],
      say: "Baking the Captain's cake. Do not tell!",
    },
    {
      id: 'workshop',
      sign: 'Workshop',
      furn: 'bench',
      job: 'fix',
      kinds: ['wrench', 'bolt', 'gear', 'toolbox', 'battery', 'rocket'],
      say: 'Fixing the party rocket. It only exploded twice.',
    },
    {
      id: 'cargo',
      sign: 'Cargo Bay',
      furn: 'crates',
      job: 'carry',
      kinds: ['cube', 'toolbox', 'battery', 'keycard'],
      say: 'These presents are heavy. What did you get him, a planet?',
    },
    {
      id: 'garden',
      sign: 'Hydroponics',
      furn: 'planter',
      job: 'water',
      kinds: ['plant', 'duck', 'crystal', 'mug'],
      say: 'Growing party flowers. They keep trying to eat the duck.',
    },
    {
      id: 'control',
      sign: 'Control',
      furn: 'console',
      job: 'type',
      kinds: ['disk', 'keycard', 'joystick', 'radio', 'headphones'],
      say: 'Typing HAPPY BIRTHDAY in big glowing letters.',
    },
    {
      id: 'mess',
      sign: 'Mess Hall',
      furn: 'table',
      job: 'sit',
      kinds: ['donut', 'mug', 'sock', 'magnet'],
      say: 'Taste testing the snacks. For safety.',
    },
    {
      id: 'lab',
      sign: 'Lab',
      furn: 'bench',
      job: 'mix',
      kinds: ['flask', 'crystal', 'magnet', 'battery'],
      say: 'Mixing glitter that glows. Probably safe.',
    },
    {
      id: 'bunks',
      sign: 'Bunks',
      furn: 'bunk',
      job: 'nap',
      kinds: ['sock', 'boot', 'headphones', 'duck', 'helmet'],
      say: 'Zzz... five more minutes...',
    },
    {
      id: 'observatory',
      sign: 'Observatory',
      furn: 'porthole',
      job: 'gaze',
      kinds: ['telescope', 'planet', 'star', 'comet', 'satellite'],
      say: 'Looking for a comet to name after the Captain.',
    },
    {
      id: 'rec',
      sign: 'Rec Room',
      furn: 'table',
      job: 'sit',
      cards: true,
      kinds: ['joystick', 'raygun', 'saucer', 'robothead', 'cube'],
      say: 'Practising party games. I am winning. Do not check.',
    },
  ],
  street: [
    {
      id: 'bakery',
      sign: 'Bakery',
      kinds: ['apple', 'teacup', 'mushroom', 'heart'],
      say: 'Festival buns! Fresh from the oven!',
    },
    {
      id: 'books',
      sign: 'Books',
      kinds: ['book', 'glasses', 'feather', 'candle'],
      say: 'Shh. This is a bookshop. SHHH.',
    },
    {
      id: 'lanterns',
      sign: 'Lanterns',
      kinds: ['lantern', 'candle', 'crescent', 'star'],
      say: 'Every lantern for the parade, lit by hand.',
    },
    {
      id: 'fish',
      sign: 'Fishmonger',
      kinds: ['fish', 'shell', 'anchor', 'snail'],
      say: 'Fresh fish! Well, fresh-ish.',
    },
    {
      id: 'hats',
      sign: 'Hats',
      kinds: ['hat', 'crown', 'ring', 'umbrella'],
      say: 'A hat for the parade? This one has a hat on it.',
    },
    {
      id: 'toys',
      sign: 'Toys',
      kinds: ['balloon', 'kite', 'die', 'cat', 'bird'],
      say: 'Balloons for the festival. Hold on tight!',
    },
    {
      id: 'florist',
      sign: 'Florist',
      kinds: ['leaf', 'mushroom', 'feather', 'bird'],
      say: 'Flowers for every float. Mind the bees.',
    },
    {
      id: 'clocks',
      sign: 'Clocks',
      kinds: ['clock', 'bell', 'key', 'ring'],
      say: 'Ten hours to the festival. Nine fifty nine...',
    },
    {
      id: 'antiques',
      sign: 'Antiques',
      kinds: ['anchor', 'crown', 'bottle', 'key'],
      say: 'Everything here is old. Even the dust.',
    },
  ],
  // The deep sea station is built like the base, deck on deck, so its rooms use the same furniture and jobs.
  sea: [
    {
      id: 'galley',
      sign: 'Galley',
      furn: 'counter',
      job: 'cook',
      kinds: ['donut', 'mug', 'flask', 'duck'],
      say: 'Kelp cupcakes for the dome party. Do not tell the fish.',
    },
    {
      id: 'subbay',
      sign: 'Sub Bay',
      furn: 'bench',
      job: 'fix',
      kinds: ['wrench', 'bolt', 'gear', 'toolbox', 'battery'],
      say: 'Fixing the mini sub. It sank twice. Well, it is meant to sink.',
    },
    {
      id: 'hold',
      sign: 'Cargo Hold',
      furn: 'crates',
      job: 'carry',
      kinds: ['toolbox', 'battery', 'keycard', 'anchor'],
      say: 'These crates are heavy. Who packed an anchor?',
    },
    {
      id: 'kelp',
      sign: 'Kelp Farm',
      furn: 'planter',
      job: 'water',
      kinds: ['crystal', 'snail', 'shell', 'duck'],
      say: 'Watering the kelp. Yes, underwater. Do not ask.',
    },
    {
      id: 'sonar',
      sign: 'Sonar',
      furn: 'console',
      job: 'type',
      kinds: ['headphones', 'radio', 'keycard'],
      say: 'Ping... ping... that is either a whale or my lunch.',
    },
    {
      id: 'mess',
      sign: 'Mess Hall',
      furn: 'table',
      job: 'sit',
      kinds: ['donut', 'mug', 'sock', 'pearl'],
      say: 'Snack test. For science.',
    },
    {
      id: 'lab',
      sign: 'Marine Lab',
      furn: 'bench',
      job: 'mix',
      kinds: ['flask', 'crystal', 'pearl', 'octopus'],
      say: 'The octopus keeps opening my jars. All eight at once.',
    },
    {
      id: 'bunks',
      sign: 'Bunks',
      furn: 'bunk',
      job: 'nap',
      kinds: ['sock', 'boot', 'headphones', 'duck', 'helmet'],
      say: 'Zzz... bubbles... five more minutes...',
    },
    {
      id: 'dome',
      sign: 'Viewing Dome',
      furn: 'porthole',
      job: 'gaze',
      kinds: ['telescope', 'fish', 'star', 'crab'],
      say: 'Counting fish for the opening. I keep losing count at four.',
    },
    {
      id: 'treasure',
      sign: 'Treasure Room',
      furn: 'table',
      job: 'sit',
      cards: true,
      kinds: ['crown', 'ring', 'key', 'lantern', 'bottle'],
      say: 'We found a pirate chest. We are NOT giving it back.',
    },
  ],
};

// Hidden folk: little aliens peeking out of the clutter, and spacemen out on a space walk in the sky (divers out for a
// swim in the deep sea). Every level hides several of each; they are on the list as "alien 0 of 3" and are never
// decoys.
export const FOLK = ['alien', 'spaceman', 'diver'];
// The folk out in the open in each scene: spacemen in the sky, divers in the sea.
export const FLOATER = { space: 'spaceman', street: 'spaceman', sea: 'diver' };
// Special guests: DreamSuite's guide Samantha and its helper robot, one of each hidden in every level, drawn from art/.
export const GUESTS = ['samantha', 'robot'];
export const MOODS = ['chill', 'upbeat', 'spooky'];
// How much to find and how tightly the shelves are packed, per difficulty (a smaller gap packs more in).
export const LEVELS_OF_PLAY = {
  cadet: { targets: 8, gap: 1.35 },
  pilot: { targets: 12, gap: 1.15 },
  commander: { targets: 16, gap: 0.98 },
};
// How busy the place is (the mission's choice): a gap factor for the shelves and a share of the usual distractions.
export const CLUTTER = { calm: { gap: 1.15, busy: 0.6 }, busy: { gap: 1, busy: 1 }, packed: { gap: 0.9, busy: 1.4 } };
export const HINTS_PER_LEVEL = 3;
export const POINTS = { find: 100, miss: -10, hint: -50, secondsBonus: 2 };

// A small seeded random source (mulberry32): the same seed always gives the same numbers.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Turns any text into a seed (FNV-1a), ignoring case and spaces at the ends, so "Moon Base" and "moon base " match.
export function seedFrom(text) {
  let h = 0x811c9dc5;
  for (const ch of String(text || '')
    .trim()
    .toLowerCase()) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Cleans the title screen's choices into settings the game can trust: a name of up to 32 characters, a known scene,
// mood and difficulty, and a crew colour from 0 to 359.
export function settingsFor(input) {
  const i = input || {};
  const name =
    String(i.name || '')
      // eslint-disable-next-line no-control-regex -- strips control characters from text people type, on purpose
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 32) || 'Dream Street';
  const scene = SCENES.includes(i.scene) ? i.scene : 'space';
  const mood = MOODS.includes(i.mood) ? i.mood : 'upbeat';
  const difficulty = Object.hasOwn(LEVELS_OF_PLAY, i.difficulty) ? i.difficulty : 'pilot';
  const hue = Number.isFinite(Number(i.hue)) ? ((Math.round(Number(i.hue)) % 360) + 360) % 360 : 190;
  const clutter = Object.hasOwn(CLUTTER, i.clutter) ? i.clutter : 'busy';
  const levels = [3, 5, 8].includes(Number(i.levels)) ? Number(i.levels) : 5;
  const jokes = i.jokes !== false && i.jokes !== 'false';
  return { name, scene, mood, difficulty, hue, clutter, levels, jokes, seed: seedFrom(name) };
}

// How much there is to find at a level: the difficulty's start, then two more a level, and more hidden folk.
export function sizeFor(level, difficulty) {
  const n = Math.max(1, Math.floor(level));
  const base = LEVELS_OF_PLAY[difficulty] || LEVELS_OF_PLAY.pilot;
  return {
    targets: Math.min(base.targets + 2 * (n - 1), 22),
    folk: Math.min(3 + Math.floor((n - 1) / 2), 6),
    gap: Math.max(0.9, base.gap - 0.04 * (n - 1)),
  };
}

// Lays out the place: the furniture and fittings (props, drawn by game.js) and the surfaces things rest on, each a
// line from x0 to x1 at height y with the tallest thing it has room for (cap). The crew walk along `walks`.
export function layout(scene, seed) {
  const rand = rng((seed ^ 0x2545f491) >>> 0);
  const props = [];
  const surfaces = [];
  const walks = [];
  let room = null; // the room or shop being furnished; every surface and prop made meanwhile belongs to it
  const mix = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const surfaces0 = surfaces;
  const push = surfaces0.push.bind(surfaces0);
  surfaces.push = (...ss) => push(...ss.map((q) => Object.assign(q, { room: q.room ?? (room && room.id) })));
  const props0 = props.push.bind(props);
  props.push = (...ps) => props0(...ps.map((q) => Object.assign(q, { room: q.room ?? (room && room.id) })));
  const shelf = (x, floor, w, rows, gap) => {
    props.push({ type: 'rack', x, y: floor - rows * gap, w, h: rows * gap });
    for (let r = 0; r < rows; r++) surfaces.push({ x0: x + 8, x1: x + w - 8, y: floor - r * gap, cap: gap - 12 });
  };
  const table = (x, floor, w, h, type) => {
    props.push({ type, x, y: floor - h, w, h });
    surfaces.push({ x0: x + 6, x1: x + w - 6, y: floor - h, cap: 60 });
  };
  const crates = (x, floor) => {
    let y = floor;
    const n = 1 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const w = 70 + rand() * 40;
      props.push({ type: 'crate', x: x + (i ? (rand() - 0.5) * 14 : 0), y: y - 62, w, h: 62, base: i === 0 });
      y -= 62;
    }
    surfaces.push({ x0: x + 6, x1: x + 76, y, cap: 56 });
  };
  if (scene === 'street') {
    const ground = 1980;
    let x = 40;
    let shops = 0;
    const order = mix(ROOMS.street);
    while (x < WORLD.w - 260) {
      const w = Math.min(300 + rand() * 260, WORLD.w - 40 - x);
      const floors = 3 + Math.floor(rand() * 3);
      const fh = 260;
      const top = ground - 300 - floors * fh;
      props.push({ type: 'building', x, y: top, w, h: ground - top, hue: Math.floor(rand() * 360) });
      // Ground floor: a shop with its sign, shelves behind the glass and a stall on the pavement, all its own kinds.
      const shop = order[shops++ % order.length];
      room = shop;
      props.push({ type: 'shop', x: x + 20, y: ground - 270, w: w - 40, h: 250, room: shop.id, sign: shop.sign });
      shelf(x + 30, ground - 30, w - 60, 3, 70);
      if (rand() < 0.8) table(x + 20 + rand() * (w - 220), ground + 150, 170, 90, 'stall');
      room = null;
      // Upper floors: windows with sills, some with balconies, things on every sill.
      for (let f = 0; f < floors; f++) {
        const fy = ground - 300 - f * fh;
        const nWin = Math.max(1, Math.floor((w - 40) / 120));
        if (rand() < 0.35) {
          props.push({ type: 'balcony', x: x + 10, y: fy - 40, w: w - 20, h: 40 });
          surfaces.push({ x0: x + 16, x1: x + w - 16, y: fy - 40, cap: 70 });
        }
        for (let k = 0; k < nWin; k++) {
          const wx = x + 20 + k * ((w - 40) / nWin);
          const ww = (w - 40) / nWin - 30;
          props.push({ type: 'window', x: wx, y: fy - 200, w: ww, h: 150, lit: rand() < 0.55 });
          surfaces.push({ x0: wx - 4, x1: wx + ww + 4, y: fy - 44, cap: 48 });
        }
      }
      props.push({ type: 'roof', x, y: top, w, h: 0 });
      surfaces.push({ x0: x + 10, x1: x + w - 10, y: top, cap: 70 });
      x += w + 10;
    }
    surfaces.push({ x0: 40, x1: WORLD.w - 40, y: ground + 210, cap: 66 });
    for (let k = 0; k < 4; k++) walks.push({ y: ground + 205, x0: 60, x1: WORLD.w - 60 });
    return { scene, props, surfaces, walks, ground };
  }
  // The space base (or the deep sea station): decks of rooms under the starry sky or the open water. Each room has its
  // purpose from ROOMS (every purpose at least once, then again in a shuffled order): its sign, a storage rack, its own
  // furniture and a floor.
  const RS = ROOMS[scene === 'sea' ? 'sea' : 'space'];
  const floors = [790, 1140, 1490, 1840, 2170];
  let order = mix(RS);
  let n = 0;
  props.push({
    type: 'hull',
    x: 50,
    y: floors[0] - 340,
    w: WORLD.w - 100,
    h: floors[floors.length - 1] - floors[0] + 345,
  });
  for (const floor of floors) {
    props.push({ type: 'deck', x: 50, y: floor, w: WORLD.w - 100, h: 14 });
    walks.push({ y: floor, x0: 80, x1: WORLD.w - 80 });
    let x = 70;
    while (x < WORLD.w - 300) {
      const w = Math.min(480 + rand() * 240, WORLD.w - 70 - x);
      if (n && n % order.length === 0) order = mix(RS);
      room = order[n++ % order.length];
      props.push({
        type: 'room',
        x,
        y: floor - 330,
        w,
        h: 330,
        hue: Math.floor(rand() * 360),
        porthole: room.furn === 'porthole' || rand() < 0.4,
        sign: room.sign,
        purpose: room.id,
      });
      const rw = 140 + rand() * 70;
      const rx = rand() < 0.5 ? x + 20 : x + w - rw - 20;
      shelf(rx, floor - 6, rw, 4, 66);
      const left = rx > x + w / 2 ? x + 30 : rx + rw + 30;
      const right = rx > x + w / 2 ? rx - 20 : x + w - 20;
      const f = room.furn;
      const fw = Math.min(200, right - left - 20);
      if (f === 'crates') {
        for (let cx = left; cx < right - 90; cx += 110) crates(cx, floor);
      } else if (f === 'planter') {
        for (let k = 0; k < 2; k++) table(left + k * (fw / 2 + 10), floor, fw / 2, 40, 'planter');
      } else if (f === 'bunk') {
        table(left, floor, fw, 50, 'bunk');
        table(left, floor - 110, fw, 0, 'bunktop');
      } else if (f === 'porthole') {
        table(left, floor, Math.min(120, fw), 80, 'console');
      } else table(left, floor, fw, f === 'console' ? 80 : 75, f);
      surfaces.push({ x0: x + 10, x1: x + w - 10, y: floor, cap: 56 });
      props.push({ type: 'bulkhead', x: x + w, y: floor - 330, w: 10, h: 330 });
      room = null;
      x += w + 10;
    }
  }
  return { scene, props, surfaces, walks, floors };
}

// Builds one level: fills every surface with things resting on it, packed by the difficulty's gap, then turns some
// spots into the things to find (spread apart, their middles never covered), hides aliens in the clutter and sends
// spacemen out on a space walk in the sky.
export function newLevel(level, seed, difficulty, scene, clutter) {
  const sc = SCENES.includes(scene) ? scene : 'space';
  const s0 = ((seed ?? 7919) + Math.imul(level, 2654435761)) >>> 0;
  const rand = rng(s0);
  const place = layout(sc, (seed ?? 7919) >>> 0);
  const size = sizeFor(level, difficulty);
  size.gap *= (CLUTTER[clutter] || CLUTTER.busy).gap;
  const kinds = KINDS[sc].slice();
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  // Targets never take a room's last kind of its own, so every room keeps the clutter that tells its story.
  const wanted = [];
  for (const k of kinds) {
    if (wanted.length >= size.targets) break;
    const left = ROOMS[sc].every((r) => !r.kinds.includes(k) || r.kinds.some((q) => q !== k && !wanted.includes(q)));
    if (left) wanted.push(k);
  }
  for (const k of kinds) if (wanted.length < size.targets && !wanted.includes(k)) wanted.push(k);
  const rest = kinds.filter((k) => !wanted.includes(k));
  let slots = [];
  for (const s of place.surfaces) {
    let x = s.x0 + 8 + rand() * 10;
    while (x < s.x1 - 10) {
      const r = Math.min(s.cap / 2, 11 + rand() * 17);
      if (x + r > s.x1) break;
      slots.push({
        x,
        y: s.y - r * 0.9,
        r,
        rot: (rand() - 0.5) * (rand() < 0.8 ? 0.4 : 1.4),
        hue: Math.floor(rand() * 360),
        z: 0.3 + rand() * 0.4,
        surf: s,
      });
      // A pile now and then: something resting on top of the last thing, where the shelf has room.
      if (rand() < 0.22 && s.cap > r * 3.4)
        slots.push({
          x: x + (rand() - 0.5) * r,
          y: s.y - r * 2.6,
          r: r * 0.8,
          rot: (rand() - 0.5) * 0.8,
          hue: Math.floor(rand() * 360),
          z: 0.71 + rand() * 0.2,
          surf: s,
        });
      x += r * 2 * size.gap * (0.8 + rand() * 0.4);
    }
  }
  const picked = [];
  const pick = (ok) => {
    for (let tries = 0; tries < 400; tries++) {
      const i = Math.floor(rand() * slots.length);
      const s = slots[i];
      if (s.taken || !ok(s)) continue;
      if (picked.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 220)) continue;
      s.taken = true;
      picked.push(s);
      return s;
    }
    return null;
  };
  const items = [];
  let id = 0;
  for (const kind of wanted) {
    const s = pick((q) => q.r >= 13);
    if (s) Object.assign(s, { kind, target: true, r: Math.max(s.r, 17), z: 0.95 });
  }
  for (let i = 0; i < size.folk; i++) {
    const s = pick((q) => q.r >= 12);
    if (s) Object.assign(s, { kind: 'alien', target: true, z: 0.25 });
  }
  for (const kind of GUESTS) {
    const s = pick((q) => q.r >= 12 && q.surf.room);
    if (s) Object.assign(s, { kind, target: true, r: Math.max(18, s.r * 1.1), rot: (rand() - 0.5) * 0.3, z: 0.2 });
  }
  // An alien peeks from behind its neighbours (drawn under them), but no neighbour may cover its middle either.
  const targets = slots.filter((s) => s.target);
  slots = slots.filter(
    (s) =>
      s.target ||
      !targets.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < t.r * 0.75 + s.r * (t.kind === 'alien' ? 0.55 : 1)),
  );
  const ROOM = Object.fromEntries(ROOMS[sc].map((r) => [r.id, r.kinds.filter((k) => rest.includes(k))]));
  // A room's clutter is mostly its own kinds (a galley full of donuts and mugs), with some strays from elsewhere.
  const kindFor = (s) => {
    const own = ROOM[s.surf.room] || [];
    return own.length && rand() < 0.7 ? own[Math.floor(rand() * own.length)] : rest[Math.floor(rand() * rest.length)];
  };
  for (const s of slots)
    items.push({
      id: id++,
      room: s.surf.room || null,
      kind: s.target ? s.kind : kindFor(s),
      target: !!s.target,
      x: s.x,
      y: s.y,
      r: s.r,
      rot: s.rot,
      hue: s.hue,
      z: s.z,
    });
  for (let i = 0; i < size.folk; i++)
    items.push({
      id: id++,
      kind: FLOATER[sc],
      target: true,
      x: 140 + rand() * (WORLD.w - 280),
      y: 90 + rand() * (SKY - 200),
      r: 18 + rand() * 6,
      rot: (rand() - 0.5) * 2.4,
      hue: Math.floor(rand() * 360),
      z: 0.5,
      floats: true,
    });
  items.sort((a, b) => a.z - b.z);
  return { level, scene: sc, seed: s0, place, items, wanted: items.filter((o) => o.target).map((o) => o.id) };
}

// The crew of a place: every one has a job at a spot in the scene. In the base they type at consoles, stock the racks,
// carry crates, eat or play cards at tables, sweep, nap and gaze out of portholes; on the street they keep the stalls,
// read and wave in lit windows, water the balcony plants, sweep the shop fronts and stroll along the pavement. Jobs are
// listed in JOBS; each room's job comes from ROOMS.
export const JOBS = [
  'type',
  'cook',
  'fix',
  'mix',
  'stock',
  'sit',
  'carry',
  'sweep',
  'nap',
  'gaze',
  'patrol',
  'shop',
  'window',
  'read',
  'water',
  'stroll',
];
// Builds the crew of a place: one per job spot, with a voice, a colour and a beat to work to.
export function crewFor(seed, hue, place) {
  const rand = rng((seed ^ 0x9e3779b9) >>> 0);
  const kinds = ['robot', 'alien', 'astronaut'];
  const crew = [];
  const add = (job, x, y, more) =>
    crew.push(
      Object.assign(
        {
          id: crew.length,
          job,
          kind: kinds[Math.floor(rand() * kinds.length)],
          x,
          y,
          from: x,
          to: x,
          speed: 0,
          phase: rand() * 100,
          size: 26 + rand() * 8,
          hue: (hue + Math.floor((rand() - 0.5) * 120) + 360) % 360,
          voice: 0.8 + rand() * 0.8,
          face: rand() < 0.5 ? -1 : 1,
        },
        more || {},
      ),
    );
  const P = place.props;
  if (place.scene === 'street') {
    for (const p of P) {
      if (p.type === 'stall') add('shop', p.x + p.w / 2, p.y + p.h - 6, { face: 1, room: p.room });
      else if (p.type === 'window' && p.lit && rand() < 0.3)
        add(rand() < 0.5 ? 'window' : 'read', p.x + p.w * (0.3 + rand() * 0.4), p.y + p.h, {
          clip: { x: p.x, y: p.y, w: p.w, h: p.h },
        });
      else if (p.type === 'balcony' && rand() < 0.7) add('water', p.x + 30 + rand() * (p.w - 60), p.y, {});
      else if (p.type === 'shop' && rand() < 0.3)
        add('sweep', p.x + p.w / 2, place.ground + 205, { from: p.x, to: p.x + p.w, speed: 14 });
    }
    for (let i = 0; i < 6; i++) {
      const x = 100 + rand() * (WORLD.w - 900);
      add('stroll', x, place.ground + 205, { from: x, to: x + 400 + rand() * 400, speed: 28 + rand() * 20 });
    }
  } else {
    // Each room's crew does that room's job at that room's furniture; walkers and the odd sweeper fill the decks.
    let rid = 0;
    for (const r of P.filter((q) => q.type === 'room')) {
      const story = ROOMS[place.scene === 'sea' ? 'sea' : 'space'].find((q) => q.id === r.purpose);
      const floor = r.y + r.h;
      const mine = P.filter((q) => q.room === r.room && q !== r && q.y < floor + 1 && q.y > r.y - 1);
      const furn =
        mine.find((q) => q.type === story.furn) ||
        mine.find((q) => ['console', 'table', 'counter', 'bench', 'planter', 'bunk'].includes(q.type));
      const rack = mine.find((q) => q.type === 'rack');
      const tag = { room: story.id, roomN: rid++ };
      if (story.job === 'sit' && furn) {
        add('sit', furn.x - 8, floor, Object.assign({ face: 1, cards: !!story.cards }, tag));
        add('sit', furn.x + furn.w + 8, floor, Object.assign({ face: -1, cards: !!story.cards }, tag));
      } else if (story.job === 'nap' && furn) add('nap', furn.x + 40, furn.y, tag);
      else if (story.job === 'carry') {
        const c = mine.find((q) => q.type === 'crate' && q.base);
        if (c && rack)
          add(
            'carry',
            c.x,
            floor,
            Object.assign(
              { from: Math.min(c.x, rack.x + rack.w / 2), to: Math.max(c.x + 40, rack.x + rack.w / 2), speed: 26 },
              tag,
            ),
          );
      } else if (story.job === 'water' && furn)
        add('water', furn.x + furn.w * 0.6, floor, Object.assign({ face: -1 }, tag));
      else if (story.job === 'gaze') add('gaze', r.x + r.w / 2, floor, Object.assign({ face: 1 }, tag));
      else if (furn) add(story.job, furn.x + furn.w / 2, floor, Object.assign({ face: rand() < 0.5 ? 1 : -1 }, tag));
      if (rack && rand() < 0.3) add('stock', rack.x + rack.w / 2, floor, tag);
      if (rand() < 0.12)
        add('sweep', r.x + r.w / 2, floor, Object.assign({ from: r.x + 40, to: r.x + r.w - 40, speed: 12 }, tag));
    }
    for (const f of place.floors)
      if (rand() < 0.6) {
        const x = 200 + rand() * (WORLD.w - 900);
        add('patrol', x, f, { kind: 'robot', from: x, to: x + 500, speed: 22 });
      }
  }
  return crew;
}

// Where a crew member is at time t (seconds) and what they are doing: walkers go back and forth along their stretch,
// everyone else stays at their spot; `beat` drives each job's little movement (typing, sweeping, a wave).
export function crewAt(c, t) {
  const beat = t + c.phase;
  if (!c.speed || c.to <= c.from) return { x: c.x, y: c.y, face: c.face, step: 0, beat, job: c.job };
  const len = c.to - c.from;
  const run = (beat * c.speed) % (2 * len);
  const back = run > len;
  // A carrier holds the crate on the way to the rack and walks back empty.
  return {
    x: back ? c.to - (run - len) : c.from + run,
    y: c.y,
    face: back ? -1 : 1,
    step: (beat * c.speed) / 18,
    beat,
    job: c.job,
    loaded: c.job === 'carry' ? !back : false,
  };
}

// The crew member under a point at time t, if any.
export function crewHit(crew, x, y, t) {
  return (
    crew.find((c) => {
      const p = crewAt(c, t);
      const tall = c.job === 'nap' ? 0.9 : 2.9;
      const wide = c.job === 'nap' ? 1.6 : 0.7;
      return Math.abs(p.x - x) < c.size * wide && y < p.y + 4 && y > p.y - c.size * tall;
    }) || null
  );
}

// Distractions: busy little things that move about and catch the eye but are never on the list. Drones zip around the
// rooms, jelly pets bob, fireflies drift, and on the street birds and moths flit about. A tap on one only makes it
// squeak: it is not a miss.
export function distractionsFor(seed, place, clutter) {
  const rand = rng((seed ^ 0x7f4a7c15) >>> 0);
  const out = [];
  const types =
    place.scene === 'street'
      ? ['bird', 'moth', 'firefly', 'blob']
      : place.scene === 'sea'
        ? ['blob', 'firefly', 'blob', 'drone']
        : ['drone', 'blob', 'firefly', 'drone'];
  const many = Math.round((place.scene === 'street' ? 22 : 26) * (CLUTTER[clutter] || CLUTTER.busy).busy);
  for (let i = 0; i < many; i++) {
    const type = types[Math.floor(rand() * types.length)];
    const y = type === 'bird' ? 60 + rand() * 600 : SKY + 80 + rand() * (WORLD.h - SKY - 200);
    out.push({
      id: i,
      type,
      x: 100 + rand() * (WORLD.w - 200),
      y,
      ax: 80 + rand() * (type === 'drone' || type === 'bird' ? 420 : 140),
      ay: 20 + rand() * 60,
      sp: 0.2 + rand() * (type === 'drone' ? 0.7 : 0.4),
      phase: rand() * 10,
      hue: Math.floor(rand() * 360),
    });
  }
  return out;
}

// Where a distraction is at time t: a loop around its home spot, faster for drones, slow for jelly pets.
export function distractionAt(d, t) {
  const a = (t + d.phase) * d.sp;
  return {
    x: d.x + Math.sin(a) * d.ax,
    y: d.y + Math.sin(a * 2.3) * d.ay,
    face: Math.cos(a) >= 0 ? 1 : -1,
    flap: Math.sin((t + d.phase) * 14),
  };
}

// The distraction under a point at time t, if any.
export function distractionHit(list, x, y, t) {
  return (
    list.find((d) => {
      const p = distractionAt(d, t);
      return Math.hypot(p.x - x, p.y - y) < 26;
    }) || null
  );
}

// What a crew member says when poked: a line picked by their number and how often they were poked.
export const CREW_LINES = [
  'Hey! I was napping.',
  'Have you seen my sock?',
  'Gravity is on, I think.',
  'Beep boop. Hello!',
  'The coffee machine is plotting again.',
  'Do not touch the red button.',
  'I am on my break.',
  'Nice find, captain!',
  'Who left a duck in the airlock?',
  'Mind the floating donuts.',
  'Space joke? Never mind, no atmosphere.',
  'Zorp!',
];
// Picks a crew member's line: their room's part in the story, or a joke, turn about.
export function crewLine(c, pokes, scene, jokes) {
  // With jokes off (the mission's choice) the crew just say what they are doing, politely.
  if (jokes === false)
    return ['Hello!', 'Busy, busy!', 'Good luck finding everything.', 'Hi there.'][(c.id + pokes) % 4];
  const story = c.room && (ROOMS[scene] || []).find((r) => r.id === c.room);
  return story && pokes % 2 === 0 ? story.say : CREW_LINES[(c.id * 5 + pokes) % CREW_LINES.length];
}

// The find list: one line per kind to find, with how many there are and how many are found; guests and folk first.
export function findList(game) {
  const rows = new Map();
  for (const id of game.scene.wanted) {
    const o = game.scene.items.find((i) => i.id === id);
    const r = rows.get(o.kind) || {
      kind: o.kind,
      total: 0,
      found: 0,
      folk: FOLK.includes(o.kind) || GUESTS.includes(o.kind),
      guest: GUESTS.includes(o.kind),
    };
    r.total++;
    if (game.found.includes(id)) r.found++;
    rows.set(o.kind, r);
  }
  return [...rows.values()].sort((a, b) => Number(b.guest) - Number(a.guest) || Number(b.folk) - Number(a.folk));
}

// Starts a game at a level: the place, the crew, nothing found yet, the score carried over and the hints refilled.
export function newGame(level, score, settings) {
  const s = settings || settingsFor({});
  const scene = newLevel(level, s.seed, s.difficulty, s.scene, s.clutter);
  return {
    settings: s,
    scene,
    crew: crewFor(s.seed + level, s.hue, scene.place),
    distractions: distractionsFor(s.seed + level, scene.place, s.clutter),
    found: [],
    score: score || 0,
    misses: 0,
    hintsLeft: HINTS_PER_LEVEL,
    hinted: null,
    seconds: 0,
    done: false,
  };
}

// The target a click at (x, y) lands on, if any: anything within its drawn size plus a small allowance for fingers.
export function targetAt(game, x, y, slack) {
  const s = slack ?? 8;
  return (
    game.scene.items.find((o) => o.target && !game.found.includes(o.id) && Math.hypot(o.x - x, o.y - y) <= o.r + s) ||
    null
  );
}

// Handles a click in scene coordinates: a find scores and is crossed off, anything else costs a little.
export function click(game, x, y, slack) {
  if (game.done) return { kind: 'over' };
  const t = targetAt(game, x, y, slack);
  if (!t) {
    game.misses++;
    game.score = Math.max(0, game.score + POINTS.miss);
    return { kind: 'miss' };
  }
  game.found.push(t.id);
  game.score += POINTS.find;
  if (game.hinted === t.id) game.hinted = null;
  if (game.found.length === game.scene.wanted.length) {
    game.done = true;
    const bonus = Math.max(0, 600 - Math.floor(game.seconds)) * POINTS.secondsBonus;
    game.score += bonus;
    return { kind: 'cleared', item: t, bonus };
  }
  return { kind: 'found', item: t };
}

// Uses a hint: points at one thing not found yet, for a small cost, while hints are left.
export function hint(game) {
  if (game.done || game.hintsLeft <= 0) return null;
  const left = game.scene.items.filter((o) => o.target && !game.found.includes(o.id));
  if (!left.length) return null;
  const pick = left[Math.floor(rng(game.scene.seed + game.found.length + game.hintsLeft)() * left.length)];
  game.hintsLeft--;
  game.score = Math.max(0, game.score + POINTS.hint);
  game.hinted = pick.id;
  return pick;
}

// Runs the clock while a level is being played.
export function tick(game, dt) {
  if (!game.done) game.seconds += Math.max(0, dt);
}

// Stars for a cleared level: three for few misses and no hints, fewer as they add up.
export function stars(game) {
  const used = HINTS_PER_LEVEL - game.hintsLeft;
  return Math.max(1, 3 - (game.misses > 5 ? 1 : 0) - (used > 0 ? 1 : 0));
}

// MUSIC. The scales each mood draws from, as steps above the key's root.
export const SCALES = { chill: [0, 2, 4, 7, 9], upbeat: [0, 2, 4, 5, 7, 9, 11], spooky: [0, 2, 3, 5, 7, 8, 10] };
const STYLE = {
  chill: { bpm: [84, 96], swing: 0.12 },
  upbeat: { bpm: [116, 132], swing: 0 },
  spooky: { bpm: [72, 84], swing: 0.06 },
};
const PROGRESSIONS = {
  chill: [
    [0, 5, 3, 4],
    [0, 3, 5, 4],
    [5, 3, 0, 4],
  ],
  upbeat: [
    [0, 4, 5, 3],
    [0, 5, 3, 4],
    [0, 3, 4, 4],
  ],
  spooky: [
    [0, 5, 6, 4],
    [0, 3, 5, 4],
    [0, 6, 5, 4],
  ],
};

// The note `degree` steps up a scale from a root, climbing octaves as needed (MIDI numbers).
export function noteIn(root, scale, degree) {
  const n = scale.length;
  const o = Math.floor(degree / n);
  const i = ((degree % n) + n) % n;
  return root + 12 * o + scale[i];
}

// Composes the place's tune from its seed and mood: tempo, key, a four-chord loop, and 16-step patterns for the bass,
// the arpeggio, the lead and the drums. The same name and mood always play the same tune.
export function song(seed, mood) {
  const m = MOODS.includes(mood) ? mood : 'upbeat';
  const rand = rng((seed ^ 0x5bd1e995) >>> 0);
  const st = STYLE[m];
  const scale = SCALES[m];
  const chordScale = scale.length === 5 ? SCALES.upbeat : scale;
  const bpm = Math.round(st.bpm[0] + rand() * (st.bpm[1] - st.bpm[0]));
  const root = 45 + Math.floor(rand() * 7);
  const prog = PROGRESSIONS[m][Math.floor(rand() * PROGRESSIONS[m].length)];
  const chords = prog.map((d) => [0, 2, 4].map((k) => noteIn(root + 12, chordScale, d + k)));
  const shape = Array.from({ length: 16 }, () => Math.floor(rand() * 3));
  const lead = Array.from({ length: 32 }, () =>
    rand() < (m === 'upbeat' ? 0.5 : 0.32) ? noteIn(root + 24, scale, Math.floor(rand() * 8)) : null,
  );
  const kick = Array.from({ length: 16 }, (_, i) => i % 4 === 0 || (m === 'upbeat' && i === 10 && rand() < 0.7));
  const snare = Array.from({ length: 16 }, (_, i) => (m !== 'chill' ? i % 8 === 4 : i === 12));
  const hat = Array.from({ length: 16 }, (_, i) => (m === 'upbeat' ? i % 2 === 0 || rand() < 0.3 : i % 4 === 2));
  const bass = Array.from({ length: 16 }, (_, i) => i % 4 === 0 || (rand() < 0.25 && i % 2 === 0));
  return { mood: m, bpm, swing: st.swing, root, scale, chordScale, chords, shape, lead, kick, snare, hat, bass };
}
