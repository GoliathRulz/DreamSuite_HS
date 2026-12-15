// The little people of Dream Street drawn at their jobs: robots, aliens and astronauts typing, stocking shelves,
// carrying crates, eating, playing cards, sweeping, napping (with Zzz), gazing out of portholes, keeping stalls,
// reading and waving in windows, watering plants and strolling; and the distractions (drones, jelly pets, fireflies,
// birds and moths) that only flit about to catch the eye.
// Flow: game.js calls drawCrew(ctx, member, at, time) with crewAt from src/logic.js for every crew member in view,
// and drawDistraction(ctx, d, at, time) with distractionAt for every distraction.
// Works with: src/logic.js (crewFor, crewAt, distractionsFor, distractionAt), src/shapes.js (rr), src/game.js.
import { rr } from './shapes.js';

// Draws a limb as a thick rounded line from a joint, turned by an angle (radians, 0 = straight down).
function limb(ctx, x, y, len, ang, w, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.strokeStyle = 'rgba(14,8,40,.95)';
  ctx.lineWidth = w + 2.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, len);
  ctx.stroke();
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, len);
  ctx.stroke();
  ctx.restore();
}

// Works out the arm and leg angles for a job at this moment: the job's little movement, looped.
function pose(job, at) {
  const b = at.beat;
  const s = Math.sin(at.step || 0) * 0.45;
  const walk = { legs: [s, -s], arms: [-s * 0.8, s * 0.8] };
  switch (job) {
    case 'type':
      return { legs: [0, 0], arms: [-1.2 + Math.sin(b * 18) * 0.12, -1.3 + Math.cos(b * 17) * 0.12], sit: true };
    case 'stock':
      return { legs: [0, 0], arms: [-2.9 + Math.sin(b * 3) * 0.3, 0.2] };
    case 'sit':
      return { legs: [0, 0], arms: [-1.1 + Math.max(0, Math.sin(b * 2.5)) * -0.9, 0.3], sit: true };
    case 'carry':
      return at.loaded ? { legs: walk.legs, arms: [-1.6, -1.6], box: true } : walk;
    case 'sweep':
      return {
        legs: walk.legs,
        arms: [-0.6 + Math.sin(b * 5) * 0.5, -0.4 + Math.sin(b * 5) * 0.5],
        broom: Math.sin(b * 5) * 0.5,
      };
    case 'gaze':
      return { legs: [0, 0], arms: [0.1, -2.3], scope: true };
    case 'window':
      return { legs: [0, 0], arms: [0.15, -2.6 + Math.sin(b * 7) * 0.5] };
    case 'read':
      return { legs: [0, 0], arms: [-1.3, -1.3], book: true };
    case 'water':
      return { legs: [0, 0], arms: [-1.2 + Math.sin(b * 1.5) * 0.2, 0.2], can: Math.sin(b * 1.5) };
    case 'shop':
      return { legs: [0, 0], arms: [-0.3, -2.4 + Math.sin(b * 2) * 0.8] };
    case 'nap':
      return { legs: [0, 0], arms: [0, 0], lying: true };
    default:
      return walk;
  }
}

// Draws one crew member at their job, feet on the floor at (at.x, at.y), facing at.face.
export function drawCrew(ctx, c, at, time) {
  const p = pose(c.job, at);
  const blink = (time * 0.7 + c.phase) % 4 < 0.12 || p.lying;
  const body = c.kind === 'astronaut' ? '#eef0ff' : `hsl(${c.hue} 70% 62%)`;
  const dark = `hsl(${c.hue} 45% 38%)`;
  ctx.save();
  if (c.clip) {
    ctx.beginPath();
    ctx.rect(c.clip.x, c.clip.y, c.clip.w, c.clip.h);
    ctx.clip();
  }
  ctx.translate(at.x, at.y);
  ctx.scale(((at.face || 1) * c.size) / 30, c.size / 30);
  if (p.lying) {
    ctx.rotate(-Math.PI / 2);
    ctx.translate(-6, 4);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(14,8,40,.95)';
  ctx.lineWidth = 2.6;
  const hip = p.sit ? -12 : -20;
  if (p.sit) {
    limb(ctx, -5, hip, 12, -1.5, 6, dark);
    limb(ctx, 5, hip, 12, -1.5, 6, dark);
    limb(ctx, 7, hip + 1, 12, 0, 6, dark);
    limb(ctx, 17, hip + 1, 12, 0, 6, dark);
  } else {
    limb(ctx, -6, hip, 20, p.legs[0], 7, dark);
    limb(ctx, 6, hip, 20, p.legs[1], 7, dark);
  }
  const top = hip - 30; // shoulders
  limb(ctx, -12, top + 6, 18, p.arms[0], 6, body);
  ctx.fillStyle = body;
  if (c.kind === 'robot') {
    ctx.beginPath();
    rr(ctx, -15, top, 30, 30, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#8ff0e4';
    ctx.fillRect(-6, top + 9, 12, 5);
  } else if (c.kind === 'alien') {
    ctx.beginPath();
    ctx.ellipse(0, top + 15, 13, 16, 0, 0, 7);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    rr(ctx, -14, top, 28, 32, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `hsl(${c.hue} 70% 55%)`;
    ctx.fillRect(-6, top + 6, 12, 8);
    ctx.strokeRect(-6, top + 6, 12, 8);
  }
  // Head.
  const hy = top - 14;
  ctx.fillStyle = body;
  if (c.kind === 'robot') {
    ctx.beginPath();
    rr(ctx, -13, hy - 10, 26, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, hy - 10);
    ctx.lineTo(0, hy - 20);
    ctx.stroke();
    ctx.fillStyle = time % 1 < 0.5 ? '#ff8fa3' : '#ffd68a';
    ctx.beginPath();
    ctx.arc(0, hy - 22, 3, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#8ff0e4';
    ctx.fillRect(-9, hy - 4, 18, blink ? 2 : 8);
  } else if (c.kind === 'alien') {
    ctx.beginPath();
    ctx.ellipse(0, hy, 17, 15, 0, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8, hy - 12);
    ctx.lineTo(-14, hy - 26);
    ctx.moveTo(8, hy - 12);
    ctx.lineTo(14, hy - 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-14, hy - 27, 3, 0, 7);
    ctx.arc(14, hy - 27, 3, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(5, hy - 1, 7, blink ? 1 : 7, 0, 0, 7);
    ctx.fill();
    ctx.stroke();
    if (!blink) {
      ctx.fillStyle = '#140828';
      ctx.beginPath();
      ctx.arc(7, hy - 1, 3, 0, 7);
      ctx.fill();
    }
  } else {
    ctx.beginPath();
    ctx.arc(0, hy, 15, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(30,40,90,.92)';
    ctx.beginPath();
    ctx.ellipse(4, hy, 9, 7, 0, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath();
    ctx.arc(8, hy - 3, 2, 0, 7);
    ctx.fill();
  }
  // Props in hand, then the front arm over them.
  if (p.box) {
    ctx.fillStyle = '#c98f35';
    ctx.fillRect(4, top - 4, 30, 24);
    ctx.strokeRect(4, top - 4, 30, 24);
    ctx.beginPath();
    ctx.moveTo(4, top + 8);
    ctx.lineTo(34, top + 8);
    ctx.stroke();
  }
  if (p.book) {
    ctx.fillStyle = '#e86a7e';
    ctx.fillRect(10, top + 4, 16, 20);
    ctx.strokeRect(10, top + 4, 16, 20);
  }
  if (p.scope) {
    ctx.save();
    ctx.translate(10, hy - 2);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#c9c2ea';
    ctx.fillRect(0, -4, 26, 8);
    ctx.strokeRect(0, -4, 26, 8);
    ctx.restore();
  }
  if (p.broom != null) {
    ctx.save();
    ctx.translate(14, top + 16);
    ctx.rotate(0.5 + p.broom);
    ctx.strokeStyle = '#a0683a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 34);
    ctx.stroke();
    ctx.fillStyle = '#e8d38a';
    ctx.strokeStyle = 'rgba(14,8,40,.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-8, 34);
    ctx.lineTo(8, 34);
    ctx.lineTo(10, 46);
    ctx.lineTo(-10, 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (p.can != null) {
    ctx.save();
    ctx.translate(18, top + 14);
    ctx.rotate(0.3 + p.can * 0.3);
    ctx.fillStyle = '#7be8b4';
    ctx.fillRect(-6, -8, 14, 14);
    ctx.strokeRect(-6, -8, 14, 14);
    ctx.beginPath();
    ctx.moveTo(8, -4);
    ctx.lineTo(18, -10);
    ctx.stroke();
    if (p.can > 0.3) {
      ctx.strokeStyle = '#8ff0e4';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(18 + i * 3, -8);
        ctx.lineTo(22 + i * 3, 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  limb(ctx, 12, top + 6, 18, p.arms[1], 6, body);
  ctx.restore();
  if (p.lying) {
    ctx.fillStyle = 'rgba(243,239,255,.85)';
    ctx.font = 'bold 16px system-ui';
    const z = (time * 0.8 + c.phase) % 2;
    ctx.fillText('z', at.x + 10 + z * 10, at.y - 30 - z * 18);
    ctx.fillText('Z', at.x + 20 + z * 6, at.y - 50 - z * 12);
  }
}

// Draws one distraction where it is now: a buzzing drone, a wobbling jelly pet, a glowing firefly, a bird or a moth.
export function drawDistraction(ctx, d, at, time) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(at.face, 1);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(14,8,40,.95)';
  ctx.lineJoin = 'round';
  if (d.type === 'drone') {
    ctx.fillStyle = '#c9c2ea';
    ctx.beginPath();
    rr(ctx, -12, -6, 24, 12, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(200,220,255,.5)';
    for (const x of [-16, 16]) {
      ctx.beginPath();
      ctx.ellipse(x, -10, 10 * Math.abs(at.flap), 2.5, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = time % 0.6 < 0.3 ? '#ff8fa3' : '#7be8b4';
    ctx.beginPath();
    ctx.arc(8, 0, 3, 0, 7);
    ctx.fill();
  } else if (d.type === 'blob') {
    const sq = 1 + Math.sin(time * 6 + d.phase) * 0.12;
    ctx.fillStyle = `hsla(${d.hue} 80% 65% / .85)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16 * sq, 14 / sq, 0, 0, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-5, -3, 4, 0, 7);
    ctx.arc(6, -3, 4, 0, 7);
    ctx.fill();
    ctx.fillStyle = '#140828';
    ctx.beginPath();
    ctx.arc(-4, -2, 2, 0, 7);
    ctx.arc(7, -2, 2, 0, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(1, 3, 4, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else if (d.type === 'firefly') {
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 16);
    g.addColorStop(0, 'rgba(255,240,150,.95)');
    g.addColorStop(1, 'rgba(255,240,150,0)');
    ctx.fillStyle = g;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 5 + d.phase);
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, 7);
    ctx.fill();
  } else if (d.type === 'bird') {
    ctx.strokeStyle = '#f3efff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, -6 * at.flap);
    ctx.quadraticCurveTo(-6, -2, 0, 2);
    ctx.quadraticCurveTo(6, -2, 14, -6 * at.flap);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#e8d8b8';
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(k * 8, 0, 8, 5 + 4 * Math.abs(at.flap), k * 0.4, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
