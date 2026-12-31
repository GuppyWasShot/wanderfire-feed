"use strict";
// The hero's forest, drawn one art pixel per canvas pixel from the game's own
// layers. The light follows the visitor's clock, as it does in the game.
{
const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const load = (name) => { const image = new Image(); image.src = `img/scene/${name}.png`; return image; };
const art = Object.fromEntries(["sky", "clouds", "far", "near", "ground", "mira_walk", "ember_walk", "sylva_walk", "ashen_walk"].map((name) => [name, load(name)]));
// Back to front in the marching order of a Journey.
const PARTY = ["mira_walk", "ember_walk", "sylva_walk", "ashen_walk"];
const FRAMES = 24, FRAME_W = 48, FRAME_H = 32, STEP = 26, SPEED = 14;
// [until this hour, colour multiplied over the scene, whether stars show]
const LIGHT = [[5, "#33427a", true], [8, "#d9a6c6", false], [16, "", false], [19, "#dba48c", false], [24, "#33427a", true]];

const world = document.createElement("canvas");
const w = world.getContext("2d");
let ready = false, visible = true, last = 0;

function tile(image, offset, y) {
  for (let x = -(((offset % image.width) + image.width) % image.width); x < world.width; x += image.width) w.drawImage(image, Math.round(x), y);
}

function draw(seconds) {
  const { width, height } = canvas;
  const ground = Math.round(height * 0.8);
  world.width = width;
  world.height = ground + 22;
  const travel = seconds * SPEED;
  tile(art.sky, 0, ground - 320);
  if (ground > 320) { w.fillStyle = "#9fd0ff"; w.fillRect(0, 0, width, ground - 320); }
  const [, tint, stars] = LIGHT.find(([hour]) => new Date().getHours() < hour);
  tile(art.clouds, travel * 0.1, Math.max(ground - 190, 6));
  tile(art.far, travel * 0.25, ground - 146);
  tile(art.near, travel * 0.55, ground - 152);
  tile(art.ground, travel, ground - 10);
  const left = Math.round((width - STEP * 3 - FRAME_W) / 2);
  const frame = Math.floor(seconds * 14);
  PARTY.forEach((name, index) => {
    w.drawImage(art[name], ((frame + index * 5) % FRAMES) * FRAME_W, 0, FRAME_W, FRAME_H, left + index * STEP, ground - 27, FRAME_W, FRAME_H);
  });
  if (tint) {
    w.globalCompositeOperation = "multiply";
    w.fillStyle = tint;
    w.fillRect(0, 0, width, world.height);
    w.globalCompositeOperation = "source-over";
  }
  if (stars) {
    for (let i = 0; i < width / 6; i++) {
      const twinkle = Math.sin(seconds * 1.5 + i * 2.1);
      w.fillStyle = `rgb(200 220 255 / ${(0.35 + 0.3 * twinkle).toFixed(2)})`;
      w.fillRect((i * 97) % width, (i * i * 13 + i * 31) % Math.max(ground - 100, 1), 1, 1);
    }
  }
  ctx.drawImage(world, 0, 0);
  // The water mirrors the bank, each row shifted a little.
  const bank = world.height;
  for (let y = bank; y < height; y++) {
    const depth = y - bank;
    const shift = Math.round(Math.sin(depth * 0.55 + seconds * 1.6) * Math.min(depth / 14, 1.4));
    ctx.drawImage(world, 0, bank - 1 - depth, width, 1, shift, y, width, 1);
  }
  ctx.fillStyle = "rgb(20 22 58 / .62)";
  ctx.fillRect(0, bank, width, height - bank);
}

function resize() {
  const box = canvas.getBoundingClientRect();
  const scale = Math.max(2, Math.round(Math.min(box.height / 210, box.width / 130)));
  canvas.width = Math.ceil(box.width / scale);
  canvas.height = Math.ceil(box.height / scale);
  // Whole art pixels: the canvas may run a little past the hero's edge.
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
  if (ready) draw(last);
}

function tick(ms) {
  if (still.matches || !visible) return;
  if (ms / 1000 - last >= 1 / 30) { last = ms / 1000; draw(last); }
  requestAnimationFrame(tick);
}

new IntersectionObserver(([entry]) => {
  const shown = entry.isIntersecting;
  if (shown && !visible) { visible = true; if (ready) requestAnimationFrame(tick); }
  visible = shown;
}).observe(canvas);
still.addEventListener("change", () => requestAnimationFrame(tick));
addEventListener("resize", () => { canvas.style.width = canvas.style.height = ""; resize(); });
resize();
Promise.all(Object.values(art).map((image) => image.decode())).then(() => {
  ready = true;
  draw(0);
  requestAnimationFrame(tick);
}, () => {});
}
