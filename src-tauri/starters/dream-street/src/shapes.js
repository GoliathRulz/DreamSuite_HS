// The drawings for Dream Street: every kind of thing in all three scenes and the hidden folk (aliens, spacemen, divers), each
// in a box from -1 to 1 so the game can draw it at any size, turn and colour.
// Plain canvas paths, no pictures to load.
// Flow: game.js sets the canvas to the item's place, turn and size, then calls draw(ctx, kind, hue); for the crew it
// draws the crew and the distractions with src/people.js.
// Works with: src/logic.js (KINDS and FOLK name every kind drawn here), src/game.js (the scene and the find list),
// src/people.js (the crew).

const P = (ctx) => {
  ctx.beginPath();
  return ctx;
};
const ring = (ctx, x, y, r) => {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, Math.PI * 2);
};
const fs = (c) => {
  c.fill();
  c.stroke();
};
const rr = (c, x, y, w, h, r) => {
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
};

// One drawing per kind: each fills and strokes its own paths with the colours the caller set.
const DRAW = {
  // The night street's things.
  key(c) {
    P(c);
    ring(c, -0.55, 0, 0.38);
    fs(c);
    P(c);
    c.rect(-0.2, -0.1, 1.1, 0.2);
    c.rect(0.55, 0.1, 0.12, 0.3);
    c.rect(0.8, 0.1, 0.12, 0.22);
    fs(c);
  },
  teacup(c) {
    P(c);
    c.moveTo(-0.7, -0.3);
    c.lineTo(0.5, -0.3);
    c.quadraticCurveTo(0.45, 0.6, -0.1, 0.6);
    c.quadraticCurveTo(-0.65, 0.6, -0.7, -0.3);
    fs(c);
    P(c);
    c.arc(0.55, 0.05, 0.22, -1.4, 1.4);
    c.stroke();
    P(c);
    c.ellipse(-0.1, 0.72, 0.8, 0.12, 0, 0, Math.PI * 2);
    fs(c);
  },
  crescent(c) {
    P(c);
    c.arc(0, 0, 0.85, 0.6, Math.PI * 2 - 0.6);
    c.arc(0.35, 0, 0.65, Math.PI * 2 - 1.0, 1.0, true);
    c.closePath();
    fs(c);
  },
  umbrella(c) {
    P(c);
    c.moveTo(-0.95, 0);
    c.quadraticCurveTo(0, -1.3, 0.95, 0);
    c.quadraticCurveTo(0.6, -0.2, 0.3, 0);
    c.quadraticCurveTo(0, -0.2, -0.3, 0);
    c.quadraticCurveTo(-0.6, -0.2, -0.95, 0);
    fs(c);
    P(c);
    c.moveTo(0, 0);
    c.lineTo(0, 0.75);
    c.arc(-0.15, 0.75, 0.15, 0, Math.PI);
    c.stroke();
  },
  fish(c) {
    P(c);
    c.ellipse(-0.1, 0, 0.65, 0.4, 0, 0, Math.PI * 2);
    fs(c);
    P(c);
    c.moveTo(0.5, 0);
    c.lineTo(0.95, -0.4);
    c.lineTo(0.95, 0.4);
    c.closePath();
    fs(c);
    P(c);
    ring(c, -0.45, -0.08, 0.07);
    c.stroke();
  },
  balloon(c) {
    P(c);
    c.ellipse(0, -0.25, 0.55, 0.68, 0, 0, Math.PI * 2);
    fs(c);
    P(c);
    c.moveTo(0, 0.43);
    c.quadraticCurveTo(0.2, 0.7, 0, 0.98);
    c.stroke();
  },
  book(c) {
    P(c);
    c.rect(-0.75, -0.55, 1.5, 1.1);
    fs(c);
    P(c);
    c.moveTo(0, -0.55);
    c.lineTo(0, 0.55);
    c.moveTo(-0.55, -0.25);
    c.lineTo(-0.15, -0.25);
    c.moveTo(0.15, -0.25);
    c.lineTo(0.55, -0.25);
    c.stroke();
  },
  clock(c) {
    P(c);
    ring(c, 0, 0, 0.85);
    fs(c);
    P(c);
    c.moveTo(0, 0);
    c.lineTo(0, -0.55);
    c.moveTo(0, 0);
    c.lineTo(0.4, 0.15);
    c.stroke();
  },
  cat(c) {
    P(c);
    c.moveTo(-0.6, 0.8);
    c.quadraticCurveTo(-0.8, 0, -0.5, -0.35);
    c.lineTo(-0.55, -0.85);
    c.lineTo(-0.2, -0.5);
    c.lineTo(0.2, -0.5);
    c.lineTo(0.55, -0.85);
    c.lineTo(0.5, -0.35);
    c.quadraticCurveTo(0.8, 0, 0.6, 0.8);
    c.closePath();
    fs(c);
    P(c);
    ring(c, -0.22, -0.15, 0.06);
    ring(c, 0.22, -0.15, 0.06);
    c.stroke();
  },
  hat(c) {
    P(c);
    c.rect(-0.45, -0.75, 0.9, 0.95);
    fs(c);
    P(c);
    c.ellipse(0, 0.25, 0.95, 0.18, 0, 0, Math.PI * 2);
    fs(c);
  },
  bell(c) {
    P(c);
    c.moveTo(-0.75, 0.55);
    c.quadraticCurveTo(-0.55, 0.4, -0.5, -0.1);
    c.quadraticCurveTo(-0.45, -0.75, 0, -0.75);
    c.quadraticCurveTo(0.45, -0.75, 0.5, -0.1);
    c.quadraticCurveTo(0.55, 0.4, 0.75, 0.55);
    c.closePath();
    fs(c);
    P(c);
    ring(c, 0, 0.7, 0.14);
    fs(c);
  },
  feather(c) {
    P(c);
    c.moveTo(-0.8, 0.8);
    c.quadraticCurveTo(-0.4, -0.2, 0.8, -0.85);
    c.quadraticCurveTo(0.4, 0.3, -0.8, 0.8);
    fs(c);
    P(c);
    c.moveTo(-0.8, 0.8);
    c.lineTo(0.5, -0.5);
    c.stroke();
  },
  lantern(c) {
    P(c);
    c.rect(-0.45, -0.55, 0.9, 1.15);
    fs(c);
    P(c);
    c.rect(-0.55, -0.7, 1.1, 0.15);
    c.rect(-0.55, 0.6, 1.1, 0.15);
    fs(c);
    P(c);
    c.arc(0, -0.75, 0.22, Math.PI, 0);
    c.stroke();
  },
  apple(c) {
    P(c);
    c.moveTo(0, -0.45);
    c.bezierCurveTo(0.9, -0.95, 1.05, 0.6, 0, 0.85);
    c.bezierCurveTo(-1.05, 0.6, -0.9, -0.95, 0, -0.45);
    fs(c);
    P(c);
    c.moveTo(0, -0.45);
    c.lineTo(0.1, -0.85);
    c.stroke();
  },
  crown(c) {
    P(c);
    c.moveTo(-0.85, 0.55);
    c.lineTo(-0.85, -0.5);
    c.lineTo(-0.42, -0.05);
    c.lineTo(0, -0.7);
    c.lineTo(0.42, -0.05);
    c.lineTo(0.85, -0.5);
    c.lineTo(0.85, 0.55);
    c.closePath();
    fs(c);
  },
  ring(c) {
    P(c);
    ring(c, 0, 0.15, 0.65);
    ring(c, 0, 0.15, 0.45);
    c.fill('evenodd');
    c.stroke();
    P(c);
    c.moveTo(-0.22, -0.5);
    c.lineTo(0, -0.85);
    c.lineTo(0.22, -0.5);
    c.closePath();
    fs(c);
  },
  candle(c) {
    P(c);
    c.rect(-0.3, -0.35, 0.6, 1.2);
    fs(c);
    P(c);
    c.moveTo(0, -0.45);
    c.quadraticCurveTo(0.25, -0.7, 0, -0.95);
    c.quadraticCurveTo(-0.25, -0.7, 0, -0.45);
    fs(c);
  },
  kite(c) {
    P(c);
    c.moveTo(0, -0.95);
    c.lineTo(0.55, -0.15);
    c.lineTo(0, 0.55);
    c.lineTo(-0.55, -0.15);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(0, 0.55);
    c.quadraticCurveTo(0.3, 0.75, 0.1, 0.95);
    c.stroke();
  },
  leaf(c) {
    P(c);
    c.moveTo(-0.85, 0.6);
    c.quadraticCurveTo(-0.6, -0.8, 0.85, -0.6);
    c.quadraticCurveTo(0.6, 0.8, -0.85, 0.6);
    fs(c);
    P(c);
    c.moveTo(-0.85, 0.6);
    c.lineTo(0.55, -0.35);
    c.stroke();
  },
  mushroom(c) {
    P(c);
    c.moveTo(-0.9, 0);
    c.quadraticCurveTo(0, -1.1, 0.9, 0);
    c.closePath();
    fs(c);
    P(c);
    c.rect(-0.22, 0, 0.44, 0.75);
    fs(c);
  },
  bottle(c) {
    P(c);
    c.moveTo(-0.15, -0.95);
    c.lineTo(0.15, -0.95);
    c.lineTo(0.15, -0.45);
    c.quadraticCurveTo(0.45, -0.3, 0.45, 0);
    c.lineTo(0.45, 0.9);
    c.lineTo(-0.45, 0.9);
    c.lineTo(-0.45, 0);
    c.quadraticCurveTo(-0.45, -0.3, -0.15, -0.45);
    c.closePath();
    fs(c);
  },
  anchor(c) {
    P(c);
    ring(c, 0, -0.7, 0.18);
    c.moveTo(0, -0.52);
    c.lineTo(0, 0.8);
    c.moveTo(-0.4, -0.3);
    c.lineTo(0.4, -0.3);
    c.moveTo(-0.75, 0.3);
    c.quadraticCurveTo(-0.6, 0.85, 0, 0.8);
    c.quadraticCurveTo(0.6, 0.85, 0.75, 0.3);
    c.stroke();
  },
  heart(c) {
    P(c);
    c.moveTo(0, 0.85);
    c.bezierCurveTo(-1.1, 0.05, -0.55, -0.95, 0, -0.35);
    c.bezierCurveTo(0.55, -0.95, 1.1, 0.05, 0, 0.85);
    fs(c);
  },
  glasses(c) {
    P(c);
    ring(c, -0.5, 0, 0.35);
    ring(c, 0.5, 0, 0.35);
    fs(c);
    P(c);
    c.moveTo(-0.15, 0);
    c.lineTo(0.15, 0);
    c.moveTo(-0.85, 0);
    c.lineTo(-0.98, -0.25);
    c.moveTo(0.85, 0);
    c.lineTo(0.98, -0.25);
    c.stroke();
  },
  die(c) {
    P(c);
    c.rect(-0.7, -0.7, 1.4, 1.4);
    fs(c);
    P(c);
    ring(c, -0.35, -0.35, 0.1);
    ring(c, 0, 0, 0.1);
    ring(c, 0.35, 0.35, 0.1);
    c.stroke();
  },
  shell(c) {
    P(c);
    c.moveTo(0, 0.85);
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI + (i * Math.PI) / 8;
      c.lineTo(Math.cos(a) * 0.9, -0.1 + Math.sin(a) * 0.85);
    }
    c.closePath();
    fs(c);
    P(c);
    for (let i = 1; i < 8; i++) {
      const a = Math.PI + (i * Math.PI) / 8;
      c.moveTo(0, 0.85);
      c.lineTo(Math.cos(a) * 0.85, -0.1 + Math.sin(a) * 0.8);
    }
    c.stroke();
  },
  bird(c) {
    P(c);
    c.ellipse(0, 0.1, 0.6, 0.42, 0, 0, Math.PI * 2);
    fs(c);
    P(c);
    ring(c, 0.5, -0.3, 0.3);
    fs(c);
    P(c);
    c.moveTo(0.78, -0.32);
    c.lineTo(1, -0.22);
    c.lineTo(0.78, -0.18);
    fs(c);
    P(c);
    c.moveTo(-0.55, 0);
    c.lineTo(-0.95, -0.25);
    c.lineTo(-0.85, 0.15);
    c.stroke();
  },
  snail(c) {
    P(c);
    c.moveTo(-0.95, 0.6);
    c.lineTo(0.9, 0.6);
    c.quadraticCurveTo(0.95, 0.3, 0.65, 0.3);
    c.lineTo(0.65, -0.2);
    c.stroke();
    P(c);
    ring(c, -0.05, 0.05, 0.55);
    fs(c);
    P(c);
    c.arc(-0.05, 0.05, 0.3, 0, Math.PI * 1.6);
    c.stroke();
  },
  // Hidden folk: an alien peeking over the clutter (big eyes, antennae), and a spaceman floating on a space walk.
  alien(c) {
    c.save();
    c.fillStyle = 'hsl(110 65% 58%)';
    P(c);
    c.arc(0, 0.3, 0.75, Math.PI, 0);
    c.lineTo(0.75, 0.6);
    c.lineTo(-0.75, 0.6);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.35, -0.35);
    c.lineTo(-0.55, -0.85);
    c.moveTo(0.35, -0.35);
    c.lineTo(0.55, -0.85);
    c.stroke();
    P(c);
    ring(c, -0.55, -0.9, 0.11);
    ring(c, 0.55, -0.9, 0.11);
    fs(c);
    c.fillStyle = '#fff';
    P(c);
    ring(c, -0.28, 0.12, 0.2);
    ring(c, 0.28, 0.12, 0.2);
    fs(c);
    c.fillStyle = '#140828';
    P(c);
    ring(c, -0.24, 0.16, 0.09);
    ring(c, 0.32, 0.16, 0.09);
    c.fill();
    c.restore();
  },
  spaceman(c) {
    c.save();
    c.fillStyle = '#eef0ff';
    P(c);
    rr(c, -0.42, -0.2, 0.84, 0.85, 0.2);
    fs(c);
    P(c);
    rr(c, -0.85, -0.1, 0.45, 0.22, 0.1);
    rr(c, 0.4, -0.1, 0.45, 0.22, 0.1);
    rr(c, -0.38, 0.6, 0.3, 0.4, 0.1);
    rr(c, 0.08, 0.6, 0.3, 0.4, 0.1);
    fs(c);
    P(c);
    ring(c, 0, -0.5, 0.42);
    fs(c);
    c.fillStyle = 'rgba(30,40,90,.92)';
    P(c);
    c.ellipse(0.08, -0.5, 0.27, 0.2, 0, 0, Math.PI * 2);
    fs(c);
    c.fillStyle = 'rgba(255,255,255,.75)';
    P(c);
    ring(c, 0.18, -0.58, 0.06);
    c.fill();
    c.restore();
  },
  wrench(c) {
    P(c);
    c.moveTo(-0.8, 0.65);
    c.lineTo(0.25, -0.4);
    c.lineTo(0.4, -0.25);
    c.lineTo(-0.65, 0.8);
    c.closePath();
    fs(c);
    P(c);
    c.arc(0.45, -0.45, 0.38, -0.3, Math.PI * 1.55);
    c.lineTo(0.42, -0.5);
    c.closePath();
    fs(c);
  },
  bolt(c) {
    P(c);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      c.lineTo(Math.cos(a) * 0.55, -0.45 + Math.sin(a) * 0.4);
    }
    c.closePath();
    fs(c);
    P(c);
    c.rect(-0.2, -0.1, 0.4, 0.95);
    fs(c);
    P(c);
    for (let y = 0.05; y < 0.8; y += 0.2) {
      c.moveTo(-0.2, y);
      c.lineTo(0.2, y + 0.1);
    }
    c.stroke();
  },
  helmet(c) {
    P(c);
    c.arc(0, 0, 0.85, Math.PI * 0.95, Math.PI * 2.05);
    c.lineTo(0.8, 0.55);
    c.lineTo(-0.8, 0.55);
    c.closePath();
    fs(c);
    c.save();
    c.fillStyle = 'rgba(20,30,70,.85)';
    P(c);
    c.ellipse(0, 0.05, 0.55, 0.38, 0, 0, Math.PI * 2);
    fs(c);
    c.restore();
  },
  rocket(c) {
    P(c);
    c.moveTo(0, -0.95);
    c.quadraticCurveTo(0.45, -0.4, 0.3, 0.55);
    c.lineTo(-0.3, 0.55);
    c.quadraticCurveTo(-0.45, -0.4, 0, -0.95);
    fs(c);
    P(c);
    c.moveTo(-0.3, 0.25);
    c.lineTo(-0.6, 0.8);
    c.lineTo(-0.25, 0.6);
    c.moveTo(0.3, 0.25);
    c.lineTo(0.6, 0.8);
    c.lineTo(0.25, 0.6);
    fs(c);
    P(c);
    ring(c, 0, -0.2, 0.15);
    c.stroke();
  },
  satellite(c) {
    P(c);
    c.rect(-0.25, -0.25, 0.5, 0.5);
    fs(c);
    P(c);
    c.rect(-0.95, -0.18, 0.6, 0.36);
    c.rect(0.35, -0.18, 0.6, 0.36);
    fs(c);
    P(c);
    c.moveTo(-0.65, -0.18);
    c.lineTo(-0.65, 0.18);
    c.moveTo(0.65, -0.18);
    c.lineTo(0.65, 0.18);
    c.moveTo(0, -0.25);
    c.lineTo(0, -0.6);
    c.stroke();
    P(c);
    ring(c, 0, -0.68, 0.1);
    fs(c);
  },
  gear(c) {
    P(c);
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 2 ? 0.62 : 0.88;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    ring(c, 0, 0, 0.25);
    c.fill('evenodd');
    c.stroke();
  },
  battery(c) {
    P(c);
    rr(c, -0.4, -0.75, 0.8, 1.55, 0.12);
    fs(c);
    P(c);
    c.rect(-0.15, -0.92, 0.3, 0.17);
    fs(c);
    P(c);
    c.moveTo(0.08, -0.45);
    c.lineTo(-0.15, 0.08);
    c.lineTo(0.12, 0.08);
    c.lineTo(-0.08, 0.5);
    c.stroke();
  },
  raygun(c) {
    P(c);
    c.moveTo(-0.85, -0.25);
    c.lineTo(0.35, -0.3);
    c.lineTo(0.35, 0.1);
    c.lineTo(-0.3, 0.12);
    c.lineTo(-0.45, 0.75);
    c.lineTo(-0.75, 0.75);
    c.lineTo(-0.7, 0.12);
    c.lineTo(-0.85, 0.1);
    c.closePath();
    fs(c);
    P(c);
    c.rect(0.35, -0.22, 0.45, 0.24);
    fs(c);
    P(c);
    ring(c, 0.88, -0.1, 0.1);
    fs(c);
  },
  planet(c) {
    P(c);
    ring(c, 0, 0, 0.55);
    fs(c);
    P(c);
    c.ellipse(0, 0, 0.98, 0.25, -0.3, 0, Math.PI * 2);
    c.stroke();
  },
  saucer(c) {
    P(c);
    c.ellipse(0, 0.1, 0.95, 0.3, 0, 0, Math.PI * 2);
    fs(c);
    c.save();
    c.fillStyle = 'rgba(180,240,255,.8)';
    P(c);
    c.arc(0, -0.05, 0.45, Math.PI, 0);
    fs(c);
    c.restore();
    P(c);
    ring(c, -0.5, 0.15, 0.07);
    ring(c, 0, 0.22, 0.07);
    ring(c, 0.5, 0.15, 0.07);
    c.stroke();
  },
  robothead(c) {
    P(c);
    rr(c, -0.65, -0.55, 1.3, 1.15, 0.2);
    fs(c);
    P(c);
    ring(c, -0.28, -0.05, 0.16);
    ring(c, 0.28, -0.05, 0.16);
    c.stroke();
    P(c);
    c.rect(-0.3, 0.28, 0.6, 0.12);
    c.moveTo(0, -0.55);
    c.lineTo(0, -0.85);
    c.stroke();
    P(c);
    ring(c, 0, -0.9, 0.08);
    fs(c);
  },
  crystal(c) {
    P(c);
    c.moveTo(0, -0.95);
    c.lineTo(0.45, -0.3);
    c.lineTo(0.3, 0.9);
    c.lineTo(-0.3, 0.9);
    c.lineTo(-0.45, -0.3);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(0, -0.95);
    c.lineTo(0, 0.9);
    c.moveTo(-0.45, -0.3);
    c.lineTo(0.45, -0.3);
    c.stroke();
  },
  star(c) {
    P(c);
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 0.4 : 0.95;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
    fs(c);
  },
  comet(c) {
    P(c);
    c.moveTo(0.55, -0.55);
    c.lineTo(-0.9, 0.2);
    c.lineTo(0.3, -0.25);
    c.lineTo(-0.7, 0.75);
    c.lineTo(0.5, -0.05);
    c.closePath();
    fs(c);
    P(c);
    ring(c, 0.55, -0.4, 0.32);
    fs(c);
  },
  flask(c) {
    P(c);
    c.moveTo(-0.18, -0.9);
    c.lineTo(0.18, -0.9);
    c.lineTo(0.18, -0.25);
    c.lineTo(0.75, 0.75);
    c.lineTo(-0.75, 0.75);
    c.lineTo(-0.18, -0.25);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.45, 0.25);
    c.lineTo(0.45, 0.25);
    c.stroke();
  },
  keycard(c) {
    P(c);
    rr(c, -0.85, -0.55, 1.7, 1.1, 0.15);
    fs(c);
    P(c);
    c.rect(-0.6, -0.3, 0.45, 0.35);
    c.moveTo(0.05, -0.2);
    c.lineTo(0.6, -0.2);
    c.moveTo(0.05, 0.05);
    c.lineTo(0.45, 0.05);
    c.moveTo(-0.6, 0.3);
    c.lineTo(0.6, 0.3);
    c.stroke();
  },
  donut(c) {
    P(c);
    ring(c, 0, 0, 0.85);
    ring(c, 0, 0, 0.3);
    c.fill('evenodd');
    c.stroke();
    P(c);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      c.moveTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55);
      c.lineTo(Math.cos(a) * 0.55 + 0.1, Math.sin(a) * 0.55 + 0.06);
    }
    c.stroke();
  },
  mug(c) {
    P(c);
    rr(c, -0.6, -0.6, 0.95, 1.3, 0.12);
    fs(c);
    P(c);
    c.arc(0.45, 0.05, 0.3, -1.4, 1.4);
    c.stroke();
    P(c);
    c.moveTo(-0.3, -0.75);
    c.quadraticCurveTo(-0.15, -0.95, -0.25, -1);
    c.moveTo(0.05, -0.75);
    c.quadraticCurveTo(0.2, -0.95, 0.1, -1);
    c.stroke();
  },
  headphones(c) {
    P(c);
    c.arc(0, 0.1, 0.7, Math.PI, 0);
    c.stroke();
    P(c);
    rr(c, -0.9, 0, 0.35, 0.7, 0.12);
    rr(c, 0.55, 0, 0.35, 0.7, 0.12);
    fs(c);
  },
  joystick(c) {
    P(c);
    rr(c, -0.8, 0.3, 1.6, 0.55, 0.15);
    fs(c);
    P(c);
    c.moveTo(0, 0.3);
    c.lineTo(0.1, -0.45);
    c.stroke();
    P(c);
    ring(c, 0.12, -0.6, 0.22);
    fs(c);
    P(c);
    ring(c, 0.5, 0.55, 0.1);
    fs(c);
  },
  disk(c) {
    P(c);
    c.moveTo(-0.8, -0.8);
    c.lineTo(0.6, -0.8);
    c.lineTo(0.8, -0.6);
    c.lineTo(0.8, 0.8);
    c.lineTo(-0.8, 0.8);
    c.closePath();
    fs(c);
    P(c);
    c.rect(-0.45, -0.8, 0.9, 0.5);
    c.rect(-0.55, 0.15, 1.1, 0.65);
    c.stroke();
  },
  magnet(c) {
    P(c);
    c.moveTo(-0.75, 0.8);
    c.lineTo(-0.75, -0.1);
    c.arc(0, -0.1, 0.75, Math.PI, 0);
    c.lineTo(0.75, 0.8);
    c.lineTo(0.35, 0.8);
    c.lineTo(0.35, -0.1);
    c.arc(0, -0.1, 0.35, 0, Math.PI, true);
    c.lineTo(-0.35, 0.8);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.75, 0.5);
    c.lineTo(-0.35, 0.5);
    c.moveTo(0.35, 0.5);
    c.lineTo(0.75, 0.5);
    c.stroke();
  },
  plant(c) {
    P(c);
    c.moveTo(-0.45, 0.25);
    c.lineTo(0.45, 0.25);
    c.lineTo(0.32, 0.9);
    c.lineTo(-0.32, 0.9);
    c.closePath();
    fs(c);
    P(c);
    c.ellipse(-0.3, -0.25, 0.18, 0.5, -0.6, 0, Math.PI * 2);
    c.ellipse(0.3, -0.25, 0.18, 0.5, 0.6, 0, Math.PI * 2);
    c.ellipse(0, -0.45, 0.16, 0.5, 0, 0, Math.PI * 2);
    fs(c);
  },
  duck(c) {
    P(c);
    c.ellipse(0, 0.35, 0.75, 0.45, 0, 0, Math.PI * 2);
    fs(c);
    P(c);
    ring(c, 0.35, -0.35, 0.35);
    fs(c);
    P(c);
    c.moveTo(0.65, -0.35);
    c.lineTo(0.98, -0.25);
    c.lineTo(0.65, -0.15);
    fs(c);
    P(c);
    ring(c, 0.42, -0.42, 0.05);
    c.stroke();
  },
  sock(c) {
    P(c);
    c.moveTo(-0.3, -0.9);
    c.lineTo(0.3, -0.9);
    c.lineTo(0.3, 0.2);
    c.quadraticCurveTo(0.9, 0.3, 0.8, 0.7);
    c.quadraticCurveTo(0.6, 0.95, -0.1, 0.8);
    c.quadraticCurveTo(-0.35, 0.7, -0.3, 0.3);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.3, -0.65);
    c.lineTo(0.3, -0.65);
    c.moveTo(-0.3, -0.45);
    c.lineTo(0.3, -0.45);
    c.stroke();
  },
  telescope(c) {
    P(c);
    c.moveTo(-0.85, 0.05);
    c.lineTo(0.55, -0.6);
    c.lineTo(0.7, -0.3);
    c.lineTo(-0.75, 0.3);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.1, 0);
    c.lineTo(-0.5, 0.9);
    c.moveTo(-0.1, 0);
    c.lineTo(0.3, 0.9);
    c.stroke();
  },
  radio(c) {
    P(c);
    rr(c, -0.85, -0.35, 1.7, 1.05, 0.12);
    fs(c);
    P(c);
    ring(c, -0.35, 0.18, 0.28);
    c.rect(0.15, -0.15, 0.5, 0.2);
    c.moveTo(0.5, -0.35);
    c.lineTo(0.8, -0.9);
    c.stroke();
  },
  // The deep sea station's own things, and the diver out for a swim.
  pearl(c) {
    P(c);
    c.moveTo(-0.9, 0.2);
    c.quadraticCurveTo(0, 1.1, 0.9, 0.2);
    c.closePath();
    fs(c);
    P(c);
    ring(c, 0, -0.05, 0.38);
    fs(c);
    P(c);
    ring(c, -0.12, -0.17, 0.09);
    c.stroke();
  },
  octopus(c) {
    P(c);
    c.moveTo(-0.6, 0.1);
    c.bezierCurveTo(-0.7, -1, 0.7, -1, 0.6, 0.1);
    c.closePath();
    fs(c);
    P(c);
    for (let k = 0; k < 4; k++) {
      const x = -0.55 + k * 0.37;
      c.moveTo(x, 0.1);
      c.quadraticCurveTo(x - 0.2, 0.5, x + 0.05, 0.9);
    }
    c.stroke();
    P(c);
    ring(c, -0.22, -0.3, 0.1);
    ring(c, 0.22, -0.3, 0.1);
    c.stroke();
  },
  crab(c) {
    P(c);
    c.ellipse(0, 0.15, 0.6, 0.38, 0, 0, Math.PI * 2);
    fs(c);
    P(c);
    c.arc(-0.72, -0.45, 0.22, 0.3, 5.4);
    c.arc(0.72, -0.45, 0.22, -2.2, 2.8);
    fs(c);
    P(c);
    c.moveTo(-0.45, 0);
    c.lineTo(-0.7, -0.25);
    c.moveTo(0.45, 0);
    c.lineTo(0.7, -0.25);
    for (const x of [-0.45, -0.2, 0.2, 0.45]) {
      c.moveTo(x, 0.45);
      c.lineTo(x * 1.5, 0.85);
    }
    c.stroke();
  },
  diver(c) {
    c.save();
    c.fillStyle = '#f0b44c';
    P(c);
    rr(c, -0.42, -0.2, 0.84, 0.85, 0.2);
    fs(c);
    P(c);
    rr(c, -0.85, -0.1, 0.45, 0.22, 0.1);
    rr(c, 0.4, -0.1, 0.45, 0.22, 0.1);
    fs(c);
    c.fillStyle = '#2fa8c8';
    P(c);
    c.moveTo(-0.38, 0.6);
    c.lineTo(-0.6, 1);
    c.lineTo(-0.05, 1);
    c.lineTo(-0.08, 0.6);
    c.moveTo(0.08, 0.6);
    c.lineTo(0.05, 1);
    c.lineTo(0.6, 1);
    c.lineTo(0.38, 0.6);
    fs(c);
    c.fillStyle = '#c9c2ea';
    P(c);
    ring(c, 0, -0.5, 0.42);
    fs(c);
    c.fillStyle = 'rgba(30,90,110,.9)';
    P(c);
    ring(c, 0.05, -0.5, 0.24);
    fs(c);
    c.fillStyle = 'rgba(255,255,255,.75)';
    P(c);
    ring(c, 0.5, -0.95, 0.07);
    ring(c, 0.6, -1.15, 0.05);
    c.fill();
    c.restore();
  },
  toolbox(c) {
    P(c);
    c.rect(-0.85, -0.25, 1.7, 0.95);
    fs(c);
    P(c);
    c.moveTo(-0.35, -0.25);
    c.lineTo(-0.35, -0.6);
    c.lineTo(0.35, -0.6);
    c.lineTo(0.35, -0.25);
    c.stroke();
    P(c);
    c.moveTo(-0.85, 0.1);
    c.lineTo(0.85, 0.1);
    c.stroke();
  },
  cube(c) {
    P(c);
    c.moveTo(0, -0.9);
    c.lineTo(0.8, -0.45);
    c.lineTo(0.8, 0.45);
    c.lineTo(0, 0.9);
    c.lineTo(-0.8, 0.45);
    c.lineTo(-0.8, -0.45);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.8, -0.45);
    c.lineTo(0, 0);
    c.lineTo(0.8, -0.45);
    c.moveTo(0, 0);
    c.lineTo(0, 0.9);
    c.stroke();
  },
  boot(c) {
    P(c);
    c.moveTo(-0.45, -0.9);
    c.lineTo(0.2, -0.9);
    c.lineTo(0.2, 0.15);
    c.lineTo(0.85, 0.35);
    c.lineTo(0.85, 0.85);
    c.lineTo(-0.45, 0.85);
    c.closePath();
    fs(c);
    P(c);
    c.moveTo(-0.45, 0.6);
    c.lineTo(0.85, 0.6);
    c.moveTo(-0.45, -0.5);
    c.lineTo(0.2, -0.5);
    c.stroke();
  },
};

// Draws one thing at the canvas's current place, turn and size, in its own colour with a dark outline.
export function draw(ctx, kind, hue, look) {
  // Exported helpers below are shared with src/people.js.
  const f = DRAW[kind];
  if (!f) return;
  const l = look || {};
  ctx.fillStyle = `hsl(${hue} ${l.sat ?? 62}% ${l.light ?? 62}%)`;
  ctx.strokeStyle = l.line || 'rgba(14, 8, 40, 0.9)';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  f(ctx);
}

// The kinds this file can draw, so a test can check every kind in the game has a drawing.
export const DRAWN = Object.keys(DRAW);

export { rr };
