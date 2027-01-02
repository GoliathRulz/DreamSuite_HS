// talk-poses.js - How a person sits, kneels, leans and bends, what they do with their hands on purpose, and the jobs
//   those belong to: teaching, selling, showing a thing, guiding a player, helping. Plain data, like the personalities.
// Flow: rig/talk-moves.js reads a pose for the hips, legs and resting hands, plays an action when a page asks for one,
//   and adds a scene's gestures to the ones a personality already picks from.
// Works with: rig/talk-moves.js (moves the body), rig/talk-people.js (hand shapes and the key format) and
//   rig/talk-props.js (a plain chair, stool, table and box to preview with).

// A leg is flat: [out, forward] for a foot on the floor (hip joint widths out, shin lengths ahead of where it stands),
// or air: which way the thigh and shin go (out, up, forward) and how the foot hangs (toes down, toes out, tipped, in
// degrees). over = 1 rests it on the other thigh, and rest is how far above that thigh it lies, in thigh thicknesses.
// hips: 'seat' sits at the height of the person's own knees or of the chair asked for, 'knee' stands on one knee, and
// a number is a share of standing height. back: how far the hips go behind the feet, in thigh lengths. tip: how far the
// pelvis rolls forward and bow how far the trunk leans, in degrees. loose: how much of their standing sway is left.
// rest: where the hands wait, by weight; keep: resting places of their own that still suit the pose.
const SEATED = ['steeple', 'crossed', 'mic'];
const FLAT = { flat: [1.15, 0] };
export const POSES = {
  stand: { name: 'Standing' },
  standEasy: {
    name: 'Standing easy, one foot forward',
    legs: { l: { flat: [1.1, 0.26], turn: 20 }, r: { flat: [1.15, -0.05], turn: 8 } },
    loose: 0.5,
  },
  sit: {
    name: 'Sitting, both feet down',
    hips: 'seat',
    back: 0.97,
    tip: -7,
    bow: -2,
    legs: { l: FLAT, r: FLAT },
    loose: 0.25,
    rest: { thighs: 4, lap: 3 },
    keep: SEATED,
  },
  sitCrossed: {
    name: 'Sitting, legs crossed',
    via: 'sit',
    hips: 'seat',
    back: 0.97,
    tip: -8,
    bow: -3,
    legs: {
      l: { flat: [0.5, 0.02] },
      r: { air: { thigh: [-0.3, 0, 1], shin: [-0.34, -0.86, 0.42], foot: [26, 4, 0] }, over: 1, rest: 1.5 },
    },
    loose: 0.2,
    rest: { knee: 5, lap: 2 },
    keep: SEATED,
  },
  sitAnkles: {
    name: 'Sitting, ankles crossed',
    via: 'sit',
    hips: 'seat',
    back: 0.97,
    tip: -6,
    bow: -1,
    legs: {
      l: { air: { thigh: [0.05, -0.03, 1], shin: [-0.2, -0.9, 0.28], foot: [-6, 8, 0] } },
      r: { air: { thigh: [0.05, 0, 1], shin: [-0.3, -0.82, 0.5], foot: [4, 8, 0] } },
    },
    loose: 0.2,
    rest: { lap: 4, thighs: 1 },
    keep: SEATED,
  },
  sitForward: {
    name: 'Sitting, leaning in',
    via: 'sit',
    hips: 'seat',
    back: 0.9,
    tip: 8,
    bow: 24,
    legs: { l: { flat: [1.7, 0] }, r: { flat: [1.7, -0.08] } },
    loose: 0.25,
    rest: { between: 5, thighs: 1 },
  },
  perch: {
    name: 'Perched on a stool or a desk edge',
    hips: 0.84,
    back: 0.5,
    tip: -4,
    bow: 0,
    legs: {
      l: { flat: [1.3, 0.05], turn: 10 },
      r: { flat: [1.4, -0.3], turn: 10 },
    },
    loose: 0.3,
    rest: { thighs: 4, lap: 3 },
    keep: SEATED,
  },
  kneel: {
    name: 'Down on one knee',
    hips: 'knee',
    back: 0,
    tip: 0,
    bow: 3,
    legs: {
      l: { flat: [1.3, 0.98] },
      r: { air: { thigh: [0.06, -1, -0.03], shin: [0, 0.15, -1], foot: [58, 0, 0] } },
    },
    loose: 0.25,
    rest: { kneel: 1 },
  },
  leanTable: {
    name: 'Standing, hands on a table',
    hips: 0.975,
    back: 0.12,
    tip: 8,
    bow: 22,
    legs: { l: { flat: [1.5, 0.12] }, r: { flat: [1.5, -0.12] } },
    loose: 0.4,
    rest: { table: 1 },
  },
};

// Where hands rest in those poses. thigh: [whose, how far along it from hip to knee, how far to its outer side]: 1 is
// their own side's, -1 the other, 'top' the crossed one. spot: a place that stays put while the body moves, as out
// (half shoulder widths), up (hip heights; 'table' is the table's top) and forward of the feet (arm lengths).
const THIGH = { thigh: [1, 0.55, 0.1], f: [-0.22, -0.1, 1], n: [0.05, -1, 0], e: [1, -0.5, -0.5], h: 'soft', touch: 1 };
export const POSE_RESTS = {
  thighs: { lead: THIGH },
  lap: {
    pair: 1,
    lead: {
      p: [0.42, 0.3, 0.12],
      f: [-0.85, -0.15, 0.5],
      n: [-0.2, -0.85, -0.5],
      h: 'cup',
      fix: 1,
      at: 'pelvis',
      touch: 1,
    },
    other: {
      p: [0.5, 0.24, 0.1],
      f: [-0.85, -0.15, 0.5],
      n: [-0.1, 0.9, -0.4],
      h: 'cup',
      fix: 1,
      at: 'pelvis',
      touch: 1,
    },
  },
  knee: {
    pair: 1,
    lead: {
      thigh: ['top', 0.62, 0.25],
      f: [-0.75, -0.2, 0.65],
      n: [-0.1, -1, 0],
      e: [1, -0.6, -0.3],
      h: 'soft',
      touch: 1,
    },
    other: {
      thigh: ['top', 0.66, -0.2],
      lift: 0.02,
      f: [-0.85, -0.15, 0.5],
      n: [-0.1, -1, 0],
      e: [1, -0.6, -0.3],
      h: 'soft',
      touch: 1,
    },
  },
  between: {
    pair: 1,
    lead: { spot: [0.34, 0.66, 0.02], f: [-0.7, -0.35, 0.65], n: [-0.55, -0.6, -0.55], h: 'cup', touch: 1 },
    other: { spot: [0.38, 0.64, -0.01], f: [-0.75, -0.3, 0.6], n: [-0.4, 0.75, -0.5], h: 'cup', touch: 1 },
  },
  kneel: {
    lead: THIGH,
    other: { p: [1.25, 0.0, -0.04], f: [0, -1, 0.2], n: [-1, 0, 0], e: [0.5, -0.3, -0.8], h: 'relaxed', fix: 1 },
    lead2: 'l',
  },
  table: {
    lead: {
      spot: [1.25, 'table', 0.62],
      f: [-0.15, 0, 1],
      n: [0, -1, 0.05],
      e: [0.7, -0.2, -0.7],
      h: 'open',
      touch: 1,
    },
  },
  carry: {
    lead: { p: [0.72, 0.5, 0.36], f: [-0.28, 0.12, 0.95], n: [-0.95, 0.1, -0.28], h: 'grip', fix: 1 },
  },
};

const UP = [-0.15, 0.9, 0.3]; // a palm turned up
// What a person does because a page asked for it, in the gestures' own key format. held: the hand that holds something
// does it. aim: the hand goes to the place asked for and the body bends as low as that needs. take and give: that is
// when the thing changes hands. bow and drop bend the body down: degrees, and a share of standing height.
export const ACTIONS = {
  wave: {
    name: 'Wave',
    keys: [
      { lead: { p: [1.35, 1.12, 0.3], f: [0.12, 1, 0.05], n: [0, 0, 1], h: 'open', e: [0.8, -0.6, 0] }, s: 0.5 },
      { lead: { p: [1.55, 1.1, 0.3], f: [0.42, 0.9, 0.05], n: [0, 0, 1], h: 'open', e: [0.8, -0.6, 0] }, s: 0.24 },
      { lead: { p: [1.25, 1.12, 0.3], f: [-0.15, 1, 0.05], n: [0, 0, 1], h: 'open', e: [0.8, -0.6, 0] }, s: 0.26 },
      { lead: { p: [1.55, 1.1, 0.3], f: [0.42, 0.9, 0.05], n: [0, 0, 1], h: 'open', e: [0.8, -0.6, 0] }, s: 0.26 },
      {
        lead: { p: [1.35, 1.12, 0.3], f: [0.05, 1, 0.05], n: [0, 0, 1], h: 'open', e: [0.8, -0.6, 0] },
        s: 0.26,
        hold: 0.2,
      },
    ],
  },
  thumbsUp: {
    name: 'Thumbs up',
    keys: [
      {
        lead: { p: [0.9, 0.66, 0.5], f: [-0.8, 0.05, 0.6], n: [-0.6, 0, -0.8], h: 'thumb' },
        nod: 1,
        s: 0.45,
        hold: 1,
      },
    ],
  },
  welcome: {
    name: 'Welcome, both arms open',
    keys: [
      { both: 1, lead: { p: [0.7, 0.5, 0.42], f: [0, 0.2, 1], n: [-0.6, 0.75, 0], h: 'soft' }, s: 0.5 },
      {
        both: 1,
        lead: { p: [2, 0.56, 0.5], f: [0.6, 0.12, 0.8], n: [-0.2, 0.9, 0.3], h: 'open' },
        lean: 2,
        nod: 0.6,
        s: 0.7,
        hold: 0.9,
      },
    ],
  },
  pointBoard: {
    name: 'Point to a board beside them',
    keys: [
      {
        lead: { p: [2.2, 1.12, 0.12], f: [0.9, 0.35, 0.05], n: [0, -0.2, 1], e: [0.3, -1, -0.2], h: 'point', fix: 1 },
        turn: 16,
        look: [34, -6],
        s: 0.7,
        hold: 0.9,
      },
      {
        lead: { p: [2.2, 0.98, 0.14], f: [0.9, 0.25, 0.05], n: [0, 0.1, 1], e: [0.3, -1, -0.2], h: 'open', fix: 1 },
        turn: 12,
        look: [0, 0],
        s: 0.5,
        hold: 1.1,
      },
    ],
  },
  write: {
    name: 'Write on a board beside them',
    keys: [
      [1.95, 1.16, 0.6],
      [2.02, 1.22, 0.3],
      [2.1, 1.13, 0.3],
      [2.18, 1.22, 0.3],
      [2.26, 1.14, 0.3],
      [2.3, 1.05, 0.35],
      [2.05, 1.03, 0.45],
      [2.28, 1.02, 0.5],
    ].map(([x, y, s]) => ({
      lead: { p: [x, y, 0.1], f: [0.85, 0.5, 0.1], n: [0.2, -0.5, 0.85], e: [0.3, -1, -0.2], h: 'pinch', fix: 1 },
      turn: 24,
      look: [46, -6],
      s,
    })),
  },
  tapScreen: {
    name: 'Tap a screen in front of them',
    keys: [
      { lead: { p: [0.6, 0.7, 0.62], f: [-0.05, 0.3, 1], n: [-0.2, -0.95, 0.1], h: 'point' }, look: [-4, 9], s: 0.5 },
      { lead: { p: [0.6, 0.72, 0.76], f: [-0.05, 0.22, 1], n: [-0.2, -0.95, 0.1], h: 'point' }, s: 0.2, hold: 0.15 },
      { lead: { p: [0.6, 0.72, 0.62], f: [-0.05, 0.3, 1], n: [-0.2, -0.95, 0.1], h: 'point' }, s: 0.25, hold: 0.3 },
    ],
  },
  pointDown: {
    name: 'Point to the link or button below',
    keys: [
      { lead: { p: [0.7, 0.5, 0.5], f: [-0.1, -0.5, 0.85], n: [-0.6, -0.5, -0.6], h: 'point' }, s: 0.45 },
      {
        lead: { p: [0.62, 0.3, 0.5], f: [-0.05, -0.92, 0.35], n: [-0.6, -0.2, -0.75], h: 'point' },
        nod: 1,
        s: 0.3,
        hold: 0.25,
      },
      { lead: { p: [0.62, 0.38, 0.5], f: [-0.05, -0.85, 0.45], n: [-0.6, -0.2, -0.75], h: 'point' }, s: 0.25 },
      {
        lead: { p: [0.62, 0.3, 0.5], f: [-0.05, -0.92, 0.35], n: [-0.6, -0.2, -0.75], h: 'point' },
        s: 0.25,
        hold: 0.7,
      },
    ],
  },
  showcase: {
    name: 'Show a thing beside them with both hands',
    keys: [
      {
        lead: { p: [2, 0.78, 0.4], f: [0.5, 0.35, 0.8], n: [0.1, 0.85, 0.5], h: 'open' },
        other: { p: [-0.35, 0.42, 0.46], f: [-0.8, 0.1, 0.6], n: [0, 0.95, 0.3], h: 'open' },
        turn: 12,
        look: [26, 4],
        s: 0.8,
        hold: 0.7,
      },
      {
        lead: { p: [2, 0.74, 0.42], f: [0.5, 0.3, 0.8], n: [0.1, 0.85, 0.5], h: 'open' },
        look: [0, 0],
        s: 0.4,
        hold: 1.1,
      },
    ],
  },
  showHeld: {
    name: 'Hold the product up by the face',
    held: 1,
    keys: [
      {
        lead: { p: [1.15, 1.02, 0.42], f: [-0.3, 0.5, 0.8], n: [-0.9, 0, -0.35], h: 'grip', e: [0.5, -0.9, 0] },
        tilt: -6,
        look: [18, 5],
        s: 0.7,
        hold: 0.6,
      },
      {
        lead: { p: [1.15, 1.04, 0.46], f: [-0.3, 0.5, 0.8], n: [-0.9, 0, -0.35], h: 'grip', e: [0.5, -0.9, 0] },
        look: [0, 0],
        s: 0.4,
        hold: 1.6,
      },
    ],
  },
  pointHeld: {
    name: 'Point to the product in the other hand',
    held: 1,
    keys: [
      {
        lead: { p: [0.72, 0.72, 0.46], f: [-0.28, 0.25, 0.93], n: [-0.95, 0.1, -0.28], h: 'grip', fix: 1 },
        other: { p: [0.42, 0.68, 0.3], f: [-0.75, 0.25, 0.6], n: [-0.3, -0.5, -0.8], h: 'point', fix: 1 },
        look: [10, 12],
        s: 0.6,
        hold: 0.8,
      },
      {
        other: { p: [0.36, 0.76, 0.3], f: [-0.75, 0.2, 0.6], n: [-0.3, -0.5, -0.8], h: 'point', fix: 1 },
        look: [0, 0],
        s: 0.35,
        hold: 1,
      },
    ],
  },
  handOver: {
    name: 'Hand it to someone',
    held: 1,
    keys: [
      {
        lead: { p: [0.5, 0.66, 0.9], f: [-0.1, 0.1, 1], n: [-0.8, 0.6, 0], h: 'grip' },
        lean: 7,
        nod: 0.8,
        s: 0.8,
        hold: 1.2,
      },
    ],
  },
  reachUp: {
    name: 'Reach up to a shelf',
    keys: [
      {
        lead: { p: [0.85, 1.75, 0.5], f: [0, 0.8, 0.6], n: [-0.6, -0.2, 0.7], h: 'claw', e: [0.9, -0.3, 0.2], fix: 1 },
        look: [-8, -16],
        lift: 1,
        s: 0.9,
        hold: 0.5,
        take: 1,
      },
    ],
  },
  pickUp: {
    name: 'Bend down and pick something up',
    aim: 1,
    keys: [
      {
        lead: {
          spot: [0.5, 0.14, 0.75],
          f: [-0.1, -0.5, 0.85],
          n: [-1, 0, 0],
          e: [0.8, 0.3, -0.4],
          h: 'cup',
          touch: 1,
        },
        other: { thigh: [1, 0.72, 0], f: [-0.3, -0.1, 1], n: [0.1, -1, 0], e: [1, 0, -0.5], h: 'soft', touch: 1 },
        low: 1,
        s: 1.5,
        hold: 0.25,
        take: 1,
      },
      { lead: POSE_RESTS.carry.lead, other: POSE_RESTS.kneel.other, low: 0, s: 1.2, hold: 0.3 },
    ],
  },
  putDown: {
    name: 'Put it down',
    held: 1,
    aim: 1,
    keys: [
      {
        lead: {
          spot: [0.5, 0.14, 0.75],
          f: [-0.1, -0.5, 0.85],
          n: [-1, 0, 0],
          e: [0.8, 0.3, -0.4],
          h: 'grip',
          touch: 1,
        },
        other: { thigh: [1, 0.72, 0], f: [-0.3, -0.1, 1], n: [0.1, -1, 0], e: [1, 0, -0.5], h: 'soft', touch: 1 },
        low: 1,
        s: 1.5,
        hold: 0.2,
        give: 1,
      },
      { lead: POSE_RESTS.kneel.other, other: POSE_RESTS.kneel.other, low: 0, s: 1.1 },
    ],
  },
  offerHelp: {
    name: 'Offer help, a hand out and a lean in',
    keys: [
      {
        lead: { p: [0.85, 0.44, 0.7], f: [0.05, 0, 1], n: UP, h: 'open' },
        other: {
          p: [0.2, 0.7, 0.05],
          f: [-0.9, 0.3, -0.1],
          n: [0, 0, -1],
          e: [0.7, -0.65, 0],
          h: 'flat',
          fix: 1,
          touch: 1,
        },
        lean: 6,
        tilt: 6,
        s: 0.7,
        hold: 1.3,
      },
    ],
  },
};

// The jobs a talking person is put to. pose: how they start; gestures: what they add to their own, by weight: an
// action's name or a gesture's.
export const SCENES = {
  teach: { name: 'Teaching', pose: 'stand', gestures: { pointBoard: 3, count: 2, precise: 2, finger: 1, frame: 1 } },
  advertise: {
    name: 'Advertising',
    pose: 'standEasy',
    gestures: { showcase: 2, present: 3, pointDown: 1, welcome: 1 },
  },
  product: { name: 'Showing a product', pose: 'standEasy', gestures: { showHeld: 4, pointHeld: 4, present: 1 } },
  game: {
    name: 'Talking about the game',
    pose: 'sitForward',
    gestures: { tapScreen: 2, walkOut: 2, big: 2, farPoint: 1 },
  },
  help: { name: 'Helping with materials', pose: 'sit', gestures: { offerHelp: 2, tapScreen: 2, count: 2, aside: 1 } },
};
