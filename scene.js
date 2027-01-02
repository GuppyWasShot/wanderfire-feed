"use strict";
// The road behind the pages, from the game's own pictures. It stays in place while the
// page scrolls: morning at the top, dusk at the fight, night at the Camp.
//
// How it stays smooth: every part of the scenery and every character is a small canvas of
// its own, one pixel per art pixel. Scenery is painted again only when the light changes,
// a character only when its animation shows the next frame. In between they are only
// enlarged and slid by single screen pixels, and whatever comes to rest does so on whole
// art pixels. The water mirrors all of them, mixed as the game's water shader does.
{
const ART = new URL("img/scene/", document.currentScript.src);
// Pictures a second, as in the game: one speed for everything a character does.
const FPS = 10;
const DEATH_FPS = 15;
const FIRE_FPS = 1000 / 70;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value, low = 0, high = 1) => Math.min(Math.max(value, low), high);
const mix = (from, to, part) => from + (to - from) * part;

// --- Pictures ----------------------------------------------------------------

const images = new Map();
function load(name) {
  if (!images.has(name)) {
    const image = new Image();
    image.src = new URL(`${name}.png`, ART);
    images.set(name, { image, ready: image.decode() });
  }
  return images.get(name).ready;
}
const art = (name) => images.get(name).image;

// Frame size, the middle of the body and the row the feet stand on.
const SMALL = { w: 48, h: 32, middle: 18, feet: 27 };
const LARGE = { w: 112, h: 80, middle: 56, feet: 63 };
const SHEETS = {
  campfire: { w: 32, h: 64, middle: 16, feet: 47 },
  chest: { w: 64, h: 48, middle: 32, feet: 32 },
  arrow_rain: { w: 80, h: 144, middle: 40, feet: 126 },
};
const sheet = (name) => SHEETS[name] ?? (/^(ashen|sylva|ember|mira)_(walk|idle)$/.test(name) ? SMALL : LARGE);
const frames = (name) => Math.floor(art(name).width / sheet(name).w);

function blank(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  return canvas;
}

const whites = new Map();
function white(name) {
  if (!whites.has(name)) {
    const copy = blank(art(name).width, art(name).height), c = copy.getContext("2d");
    c.drawImage(art(name), 0, 0);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = "#fff";
    c.fillRect(0, 0, copy.width, copy.height);
    whites.set(name, copy);
  }
  return whites.get(name);
}

// --- The light: [top, bottom] multiplied over each part, at morning, dusk and night ------

const LIGHT = {
  sky: [[[255, 255, 255], [255, 255, 255]], [[92, 72, 128], [214, 138, 134]], [[36, 42, 88], [58, 84, 148]]],
  clouds: [[[255, 255, 255], [255, 255, 255]], [[116, 84, 138], [150, 100, 142]], [[60, 72, 126], [60, 72, 126]]],
  far: [[[255, 255, 255], [255, 255, 255]], [[172, 112, 128], [172, 112, 128]], [[38, 58, 104], [38, 58, 104]]],
  near: [[[255, 255, 255], [255, 255, 255]], [[150, 100, 122], [150, 100, 122]], [[38, 52, 96], [38, 52, 96]]],
  ground: [[[255, 255, 255], [255, 255, 255]], [[196, 150, 168], [196, 150, 168]], [[110, 124, 176], [110, 124, 176]]],
};
const SHADE = [[0, 0, 0, 0], [58, 30, 74, 0.2], [14, 20, 62, 0.34]]; // over the characters
function at(stops, time) {
  const from = Math.min(Math.floor(time * 2), 1), part = time * 2 - from;
  return stops[from].map((value, index) => Array.isArray(value)
    ? value.map((channel, place) => mix(channel, stops[from + 1][index][place], part))
    : mix(value, stops[from + 1][index], part));
}
const rgb = (color) => `rgb(${color.map(Math.round).join(" ")})`;

// --- The fight -----------------------------------------------------------------

const PARTY = ["mira", "ember", "sylva", "ashen"]; // back to front, as on a Journey
const PLACES = { mira: 0, ember: 21, sylva: 43, ashen: 66 };
// [body, light over it, the frame that hits, damage, what appears on the enemy, width of the hit]
const BASIC = {
  mira: ["mira_attack", "mira_attack_fx", 3, 1],
  ember: ["ember_attack", "ember_attack_fx", 5, 1, "flame", 16],
  sylva: ["sylva_shot", "sylva_shot_fx", 6, 1],
  ashen: ["ashen_slash", "ashen_slash_fx", 3, 1],
};
const SKILLS = {
  mira: ["mira_vanish", "mira_vanish_fx", 5, 6, "shadow", 0],
  ember: ["ember_cast", "ember_cast_fx", 5, 4, "fireball", 34],
  sylva: ["sylva_shot", "sylva_shot_fx", 6, 4, "arrow_rain", 40],
  ashen: ["ashen_sweep", "ashen_sweep_fx", 4, 4, "", 30],
};
const PAUSE = { mira: 1.3, ember: 1.9, sylva: 0.95, ashen: 0.9 };
const FOES = { skeleton: 7, orc: 10 };
const ORDER = ["skeleton", "orc", "skeleton", "skeleton", "orc"];
const SKILL_EVERY = 2.6; // seconds; the four take turns

function createFight() {
  const front = PLACES.ashen + 32;
  const heroes = PARTY.map((name) => ({ name, wait: 0, frame: -1, move: null, hit: false, skill: false }));
  let foes = [], effects = [], spawned = 0, nextSpawn = 0, nextSkill = 0, turn = 3;

  function reset() {
    foes = [];
    effects = [];
    nextSpawn = 0.2;
    nextSkill = 1.2;
    heroes.forEach((hero, index) => Object.assign(hero, { wait: 0.2 + index * 0.35, frame: -1, move: null, skill: false }));
  }

  function strike(hero, targets) {
    const [, , , damage, effect, wide] = hero.move;
    // Mira goes for the most HP, the others for whoever is closest.
    const target = hero.name === "mira" ? [...targets].sort((a, b) => b.health - a.health)[0] : targets[0];
    if (!target) return;
    for (const foe of targets) {
      if (foe !== target && !(wide && Math.abs(foe.x - target.x) <= wide)) continue;
      foe.health -= damage;
      foe.flash = 0.1;
      if (foe.health <= 0) { foe.state = "death"; foe.frame = 0; }
    }
    if (effect) effects.push({ name: effect, x: target.x, frame: 0 });
  }

  // `arrived`: the party stands at its place, so it may strike.
  function step(dt, edge, arrived) {
    nextSpawn -= dt;
    const line = foes.filter((foe) => foe.health > 0);
    if (nextSpawn <= 0 && line.length < 4) {
      const kind = ORDER[spawned % ORDER.length];
      foes.push({ kind, x: edge + 24, health: FOES[kind], full: FOES[kind], state: "run", frame: spawned * 3 % 8, flash: 0, wait: 0.6 });
      spawned += 1;
      nextSpawn = 1.3;
    }
    for (const foe of foes) {
      foe.flash = Math.max(foe.flash - dt, 0);
      foe.frame += dt * (foe.state === "death" ? DEATH_FPS : FPS);
      if (foe.state === "death") continue;
      const goal = front + line.indexOf(foe) * 22;
      if (foe.x > goal) {
        foe.x = Math.max(foe.x - 46 * dt, goal);
        foe.state = "run";
      } else if (foe.state === "attack") {
        if (foe.frame >= frames(`${foe.kind}_attack`)) { foe.state = "idle"; foe.wait = 1.4; }
      } else {
        foe.state = "idle";
        foe.wait -= dt;
        if (foe.wait <= 0 && line[0] === foe) { foe.state = "attack"; foe.frame = 0; }
      }
      if (foe.state !== "attack") foe.frame %= frames(`${foe.kind}_${foe.state}`);
    }
    foes = foes.filter((foe) => foe.state !== "death" || foe.frame < frames(`${foe.kind}_death`));

    const targets = foes.filter((foe) => foe.health > 0 && foe.x < edge - 6).sort((a, b) => a.x - b.x);
    if (arrived && targets.length > 1 && (nextSkill -= dt) <= 0) {
      heroes[turn].skill = true;
      turn = (turn + 3) % 4; // from the front to the back
      nextSkill = SKILL_EVERY;
    }
    for (const hero of heroes) {
      if (hero.frame < 0) {
        if (!arrived) continue;
        hero.wait -= dt;
        const near = targets[0], inReach = near && (hero.name !== "ashen" || near.x <= front + 8);
        if (inReach && (hero.skill || hero.wait <= 0)) {
          hero.move = (hero.skill ? SKILLS : BASIC)[hero.name];
          hero.skill = false;
          hero.frame = 0;
          hero.hit = false;
        }
        continue;
      }
      hero.frame += dt * FPS;
      if (!hero.hit && hero.frame >= hero.move[2]) { hero.hit = true; strike(hero, targets); }
      if (hero.frame >= frames(hero.move[0])) { hero.frame = -1; hero.wait = PAUSE[hero.name]; }
    }
    for (const effect of effects) effect.frame += dt * FPS;
    effects = effects.filter((effect) => effect.frame < frames(effect.name));
  }

  return { reset, step, heroes, get foes() { return foes; }, get effects() { return effects; } };
}

// --- The stage -----------------------------------------------------------------

const SCENERY = [
  { name: "sky", top: 320, speed: 0, solid: true },
  { name: "clouds", top: 192, speed: 0.1, drift: 1.4 },
  { name: "far", top: 146, speed: 0.25 },
  { name: "near", top: 152, speed: 0.55 },
  { name: "ground", top: 10, speed: 1 },
];
const WALK = 12; // art pixels a second, as in the game's Camp
const BANK = 22; // from the ground down to the water
const SPARE = 16; // scenery kept ready beyond both edges, for the waves
// The game's water: this much of it is the mirrored scene, the rest its own colour.
const MIRRORED = 0.275;
const DEPTHS = ["rgb(9 8 25)", "rgb(18 16 50)"]; // at the bank, at the bottom

function createStage(box) {
  const quiet = box.classList.contains("quiet");
  const layers = SCENERY.map((part) => ({ ...part, canvas: blank(1, 1), base: null, at: 0, shift: NaN }));
  const soil = layers.at(-1);
  const lake = blank(1, 1), mirror = blank(1, 1), depths = blank(1, 1);
  const surface = lake.getContext("2d", { alpha: false }), upside = mirror.getContext("2d", { alpha: false });
  const fight = quiet ? null : createFight();
  let scale = 4, device = 4, fine = 4, ratio = 1, cols = 1, ground = 1, width = 0, height = 0;
  let act = quiet ? "empty" : "road", time = quiet ? 1 : 0, painted = -1, goal = time;
  let seconds = 0, pace = 1, camera = 0, sinceWater = 1, drawnTick = -1, tint = [0, 0, 0, 0];
  // Where the last of the party stands, and how fast that moves across the screen.
  let lead = NaN, leadSpeed = 0;
  layers.forEach(({ canvas }) => box.append(canvas));
  box.append(lake);

  const needs = [...SCENERY.map(({ name }) => name), ...(quiet ? [] : [
    ...PARTY.flatMap((name) => ["walk", "guard", "idle"].map((state) => `${name}_${state}`)),
    ...Object.keys(FOES).flatMap((kind) => ["run", "idle", "attack", "attack_fx", "death"].map((state) => `${kind}_${state}`)),
    ...[...Object.values(BASIC), ...Object.values(SKILLS)].flatMap(([body, light, , , effect]) => [body, light, effect].filter(Boolean)),
    "campfire", "chest",
  ])];

  function resize() {
    width = box.clientWidth;
    height = box.clientHeight;
    ratio = window.devicePixelRatio || 1;
    // A whole number of screen pixels for every art pixel.
    device = Math.max(1, Math.round(Math.min(height / (quiet ? 118 : 208), width / 150) * ratio));
    scale = device / ratio;
    // The water does with half the detail where the screen's pixels are that small.
    fine = device >= 6 && device % 2 === 0 ? device / 2 : device;
    cols = Math.ceil(width / scale);
    const rows = Math.ceil(height / scale);
    ground = quiet ? Math.round(rows * 0.82) : rows - BANK - clamp(Math.round(rows * 0.205), 38, 72);
    for (const layer of layers) {
      const image = art(layer.name);
      layer.tile = image.width;
      layer.base = blank(cols + image.width + SPARE * 2, image.height);
      const b = layer.base.getContext("2d");
      for (let x = 0; x < layer.base.width; x += image.width) b.drawImage(image, x, 0);
      layer.canvas.width = layer.base.width;
      layer.canvas.height = layer.base.height;
      // On a wide screen there is little sky: the clouds stay below its top edge.
      layer.y = layer.drift ? Math.max(ground - layer.top, 2) : ground - layer.top;
      layer.canvas.style.width = `${layer.base.width * scale}px`;
      layer.canvas.style.height = `${layer.base.height * scale}px`;
      layer.canvas.style.top = `${layer.y * scale}px`;
      layer.shift = NaN;
    }
    const deep = Math.max(rows - ground - BANK, 0);
    lake.hidden = deep < 2;
    lake.width = Math.ceil(width / scale * fine);
    mirror.width = lake.width + SPARE * 2 * fine;
    lake.height = mirror.height = depths.height = Math.max(deep, 1);
    lake.style.width = `${lake.width / fine * scale}px`;
    lake.style.height = `${lake.height * scale}px`;
    lake.style.top = `${(ground + BANK) * scale}px`;
    surface.imageSmoothingEnabled = upside.imageSmoothingEnabled = false;
    const d = depths.getContext("2d"), shades = d.createLinearGradient(0, 0, 0, deep);
    DEPTHS.forEach((color, index) => shades.addColorStop(index, color));
    d.fillStyle = shades;
    d.fillRect(0, 0, 1, deep);
    if (glow) {
      glow.style.width = `${150 * scale}px`;
      glow.style.height = `${110 * scale}px`;
      glow.style.top = `${(ground - 66) * scale}px`;
      glow.style.transform = `translate3d(${(fire() - 75) * scale}px, 0, 0)`;
    }
    sprites.forEach((sprite) => sprite.fit());
    painted = -1;
    lead = NaN;
  }

  function paint() {
    if (Math.abs(time - painted) < 0.012 && !(time === goal && painted !== time)) return;
    painted = time;
    for (const layer of layers) {
      const p = layer.canvas.getContext("2d"), [top, bottom] = at(LIGHT[layer.name], time);
      const { width: w, height: h } = layer.base;
      p.globalCompositeOperation = "copy";
      p.drawImage(layer.base, 0, 0);
      p.globalCompositeOperation = "multiply";
      const light = p.createLinearGradient(0, layer.solid ? h * 0.34 : 0, 0, layer.solid ? h * 0.8 : h);
      light.addColorStop(0, rgb(top));
      light.addColorStop(1, rgb(bottom));
      p.fillStyle = light;
      p.fillRect(0, 0, w, h);
      if (!layer.solid) {
        p.globalCompositeOperation = "destination-in";
        p.drawImage(layer.base, 0, 0);
      } else if (time > 0.62) {
        p.globalCompositeOperation = "source-over";
        for (let star = 0; star < w / 5; star++) {
          p.fillStyle = `rgb(206 222 255 / ${((time - 0.62) * (0.8 + star % 4 * 0.5)).toFixed(2)})`;
          p.fillRect((star * 97) % w, 60 + (star * star * 13 + star * 31) % 190, 1, 1);
        }
      }
      if (layer.solid) {
        const high = p.getImageData(0, 0, 1, 1).data;
        box.style.backgroundColor = `rgb(${high[0]} ${high[1]} ${high[2]})`;
      }
    }
    tint = at(SHADE.map((stop) => [stop]), time)[0];
    drawnTick = -1;
  }

  // While the camera moves, everything slides by screen pixels. When it stands, every
  // layer goes on to its next whole art pixel, so all of them share one grid.
  function slide(dt) {
    for (const layer of layers) {
      layer.at += (camera * layer.speed + (layer.drift ?? 0)) * dt;
      if (!camera && !layer.drift) layer.at = still.matches ? Math.round(layer.at) : Math.min(Math.ceil(layer.at - 0.001), layer.at + 3 * dt);
      const tile = layer.tile * device, moved = (Math.round(layer.at * device) - SPARE * device) % tile;
      const shift = SPARE * device + (moved < 0 ? moved + tile : moved);
      if (shift === layer.shift) continue;
      layer.shift = shift;
      layer.canvas.style.transform = `translate3d(${-shift / ratio}px, 0, 0)`;
    }
  }

  // --- Characters

  // One character, or one effect. `x` is where its middle is, in screen pixels.
  const sprites = [];
  function createSprite(order, { half = 56, feet = LARGE.feet, tall = LARGE.h } = {}) {
    const canvas = blank(half * 2, tall), c = canvas.getContext("2d");
    canvas.className = "cast";
    canvas.style.zIndex = order;
    canvas.hidden = true;
    box.append(canvas);
    let key = "", place = NaN, wounded = false;

    function part(name, frame, flip, picture = art(name)) {
      const { w, h, middle, feet: foot } = sheet(name), index = Math.floor(frame);
      if (index < 0 || index >= frames(name)) return;
      c.setTransform(flip ? -1 : 1, 0, 0, 1, half, feet);
      c.drawImage(picture, index * w, 0, w, h, -middle, -foot, w, h);
    }
    const sprite = {
      order,
      fit() {
        canvas.style.width = `${canvas.width * scale}px`;
        canvas.style.height = `${canvas.height * scale}px`;
        canvas.style.top = `${(ground - feet) * scale}px`;
        key = "";
        place = NaN;
      },
      hide() { canvas.hidden = true; },
      // `body` takes the colour of the evening, the `light` over it does not.
      show(x, body, light, { flip = false, flash = false, health = 1 } = {}) {
        canvas.hidden = false;
        const left = Math.round((x - half) * device);
        if (left !== place) { place = left; canvas.style.transform = `translate3d(${left / ratio}px, 0, 0)`; }
        const shade = tint[3] * (act === "camp" ? 0.4 : 1);
        const next = [body?.[0], Math.floor(body?.[1] ?? 0), light?.[0], Math.floor(light?.[1] ?? 0), flip, flash, health, shade.toFixed(2)].join();
        if (next === key) return;
        key = next;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, canvas.width, canvas.height);
        if (body) {
          part(...body, flip, flash ? white(body[0]) : undefined);
          if (shade > 0.01 && !flash) {
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.globalCompositeOperation = "source-atop";
            c.fillStyle = `rgb(${tint.slice(0, 3).map(Math.round).join(" ")} / ${shade.toFixed(3)})`;
            c.fillRect(0, 0, canvas.width, canvas.height);
            c.globalCompositeOperation = "source-over";
          }
        }
        if (light) part(...light, flip);
        c.setTransform(1, 0, 0, 1, 0, 0);
        wounded = health < 1 && health > 0;
        if (wounded) {
          c.fillStyle = "#111";
          c.fillRect(half - 9, feet - 23, 18, 4);
          c.fillStyle = "#e2413a";
          c.fillRect(half - 8, feet - 22, Math.max(1, Math.round(16 * health)), 2);
        }
      },
      // Into the water, without the bar that shows an enemy's HP.
      reflect() {
        if (canvas.hidden) return;
        const from = wounded ? feet - 19 : 0;
        upside.drawImage(canvas, 0, from, canvas.width, tall - from, onWater(place), ground - feet + from, canvas.width, tall - from);
      },
    };
    sprite.fit();
    sprites.push(sprite);
    sprites.sort((a, b) => a.order - b.order);
    return sprite;
  }

  // As many as are needed at once, used again and again.
  function createPool(order, size) {
    const pool = [];
    return (items, show) => {
      while (pool.length < items.length) pool.push(createSprite(order, size));
      pool.forEach((sprite, index) => index < items.length ? show(sprite, items[index]) : sprite.hide());
    };
  }
  const foes = createPool(3), bursts = createPool(6);
  const rains = createPool(6, { half: 40, feet: SHEETS.arrow_rain.feet, tall: SHEETS.arrow_rain.h });
  const heroes = quiet ? [] : PARTY.map((_, index) => createSprite(4 + (index === 3)));
  const camp = quiet ? [] : [createSprite(3), createSprite(4)]; // the chest, the fire
  const glow = quiet ? null : fireGlow();

  const origin = () => Math.round(clamp(cols / 2 - 84, 15, cols * 0.34));
  const home = () => act === "fight" ? origin() : Math.round((cols - PLACES.ashen) / 2);
  const fire = () => Math.round(Math.max(cols / 2 - 14, 52));
  const SEATS = { sylva: -43, ashen: -23, ember: 23, mira: 43 };

  function fireGlow() {
    const canvas = blank(150, 110), g = canvas.getContext("2d");
    for (let ring = 0; ring < 8; ring++) {
      const reach = 74 - ring * 8;
      g.fillStyle = `rgb(255 122 44 / ${0.028 + ring * 0.009})`;
      for (let y = -reach; y <= reach; y++) {
        const half = Math.round(Math.sqrt(reach * reach - y * y)), row = Math.round(y * 0.7) + 55;
        if (Math.round((y - 1) * 0.7) + 55 !== row) g.fillRect(75 - half, row, half * 2, 1);
      }
    }
    canvas.className = "cast";
    canvas.hidden = true;
    box.append(canvas);
    return canvas;
  }

  function draw() {
    const tick = seconds * FPS, left = origin(), fighting = act === "fight", walking = pace > 0.12;
    PARTY.forEach((name, index) => {
      const x = lead + PLACES[name], fighter = fighting && fight.heroes[index];
      if (act === "camp") heroes[index].show(fire() + SEATS[name], [`${name}_idle`, (tick + index * 7) % frames(`${name}_idle`)], null, { flip: SEATS[name] > 0 });
      else if (fighter && fighter.frame >= 0) heroes[index].show(x, [fighter.move[0], fighter.frame], [fighter.move[1], fighter.frame]);
      else if (walking) heroes[index].show(x, [`${name}_walk`, (tick + index * 5) % 24]);
      else heroes[index].show(x, [`${name}_guard`, (tick + index * 5) % frames(`${name}_guard`)]);
    });
    foes(fighting ? fight.foes : [], (sprite, foe) => sprite.show(left + foe.x, [`${foe.kind}_${foe.state}`, foe.frame],
      foe.state === "attack" ? [`${foe.kind}_attack_fx`, foe.frame] : null, { flip: true, flash: foe.flash > 0, health: foe.health / foe.full }));
    const show = (sprite, effect) => sprite.show(left + effect.x, null, [effect.name, effect.frame]);
    bursts(fighting ? fight.effects.filter(({ name }) => name !== "arrow_rain") : [], show);
    rains(fighting ? fight.effects.filter(({ name }) => name === "arrow_rain") : [], show);
    glow.hidden = act !== "camp";
    if (act === "camp") {
      const stir = tick % 50; // the chest stirs every few seconds, as when it is full
      camp[0].show(Math.min(fire() + 78, cols - 19), ["chest", stir < 16 ? stir : 0]);
      camp[1].show(fire(), null, ["campfire", seconds * FIRE_FPS % frames("campfire")]);
      glow.style.opacity = (0.85 + Math.sin(seconds * 2.6) * 0.15).toFixed(2);
    } else camp.forEach((sprite) => sprite.hide());
  }

  // --- The water: everything above it, upside down, each row pushed sideways by the waves.

  // A place in screen pixels, in art pixels, on the water's own pixels.
  function onWater(place) { return Math.round(place / device * fine) / fine; }

  function water() {
    const deep = lake.height, wide = lake.width;
    upside.setTransform(fine, 0, 0, -1, SPARE * fine, ground + BANK);
    // The trees hide what is behind them, up to these heights.
    for (const layer of layers) {
      if (layer.drift || (layer.solid && deep < BANK + 34) || (layer.name === "far" && deep < BANK + 23)) continue;
      upside.drawImage(layer.canvas, -onWater(layer.shift), layer.y);
      if (layer === soil) for (const sprite of sprites) sprite.reflect();
    }
    surface.globalCompositeOperation = "source-over";
    surface.globalAlpha = 1;
    surface.drawImage(depths, 0, 0, wide, deep);
    surface.globalCompositeOperation = "lighter";
    surface.globalAlpha = MIRRORED;
    for (let row = 0; row < deep; row++) {
      const wave = Math.sin(row * 0.62 + seconds * 1.3) + Math.sin(row * 0.23 - seconds * 0.8) * 0.9 + Math.sin(row * 1.7 + seconds * 0.9) * 0.35;
      surface.drawImage(mirror, Math.round((SPARE + wave * (0.5 + row / deep)) * fine), row, wide, 1, 0, row, wide, 1);
    }
    // Light on the water: each streak grows, drifts, shrinks away and comes back elsewhere.
    surface.fillStyle = "#fff";
    const span = cols + 40;
    for (let index = 0; index < cols * deep / 640; index++) {
      const age = seconds / 11 + index * 0.371, life = Math.floor(age), depth = (index * 0.618 + life * 0.27) % 1;
      const size = Math.sin((age - life) * Math.PI) * (4 + depth * 13) * (0.6 + index % 3 * 0.3);
      if (size < 1.5) continue;
      const along = (index * 61.7 + life * 37.3 - (soil.at + seconds * 1.6) * (1 + depth)) % span;
      const x = (along < 0 ? along + span : along) - 20, row = 2 + Math.floor(depth * (deep - 4));
      const line = (from, long, y) => surface.fillRect(Math.round((x + from) * fine), y, Math.round(long * fine), 1);
      line(0, size, row);
      if (size > 8) line(size * 0.12, size * 0.7, row - 1);
    }
  }

  // --- Time

  function step(dt) {
    seconds += dt;
    time = Math.abs(goal - time) < 0.004 ? goal : mix(time, goal, 1 - Math.exp(-dt * 9));
    // To make room for the fight the camera goes ahead, and the party drops back on the
    // screen while it still walks forward. On the way back the party catches up.
    const gap = home() - lead, settled = !(Math.abs(gap) > 0.12);
    if (settled || act === "camp" || still.matches) {
      lead = home();
      leadSpeed = 0;
    } else {
      leadSpeed = mix(leadSpeed, clamp(gap * 2, -44, 24), 1 - Math.exp(-dt * 8));
      lead += leadSpeed * dt;
    }
    const wanted = { road: 1, empty: 0.3, camp: 0 }[act] ?? (settled ? 0 : clamp(Math.abs(gap) / 5));
    pace = mix(pace, wanted, 1 - Math.exp(-dt * 7));
    if (pace < 0.01) pace = 0;
    camera = still.matches ? 0 : Math.max(WALK * pace - leadSpeed, 0);
    if (act === "fight") fight.step(dt, cols - origin(), pace < 0.12);
    paint();
    slide(dt);
    const tick = Math.floor(seconds * FPS) + (act === "camp" ? Math.floor(seconds * FIRE_FPS) : 0);
    if (!quiet && (act === "fight" || leadSpeed || tick !== drawnTick)) draw();
    drawnTick = tick;
    // Standing water needs only half the pictures.
    sinceWater += dt;
    if (!lake.hidden && (camera || sinceWater > 1 / 32)) { water(); sinceWater = 0; }
  }

  // What the scroll position asks for.
  function show(nextAct, nextTime, hidden) {
    goal = nextTime;
    if (hidden) time = goal;
    if (act === nextAct) return;
    if (act === "camp") lead = NaN;
    act = nextAct;
    if (act === "fight") {
      fight.reset();
      // Without animations, a moment from the middle of the fight.
      for (let passed = 0; still.matches && passed < 5; passed += 1 / 30) fight.step(1 / 30, cols - origin(), true);
    }
    drawnTick = -1;
  }

  return { needs, resize, step, show, get width() { return width; }, get height() { return height; }, get ratio() { return ratio; } };
}

// --- The Wanderers' own sprites, in the part about them ------------------------------

function createPortrait(canvas) {
  const name = canvas.dataset.hero, c = canvas.getContext("2d");
  const [body, light] = name === "ashen" ? SKILLS.ashen : BASIC[name];
  let attack = -1, wait = 1.5 + PARTY.indexOf(name) * 1.4, seconds = PARTY.indexOf(name), drawn = -1;
  canvas.width = 96;
  canvas.height = 64;
  const panel = canvas.parentElement;
  panel.addEventListener("pointerenter", () => { if (attack < 0) attack = 0; });
  // The four panels share one grid: the ground runs on from one to the next.
  function place() {
    const { left, width } = panel.getBoundingClientRect(), style = getComputedStyle(panel);
    const dot = parseFloat(document.documentElement.style.getPropertyValue("--px"));
    const middle = Math.round((left + width * parseFloat(style.getPropertyValue("--middle"))) / dot);
    canvas.style.left = `${(middle - 32) * dot - left}px`;
    panel.style.setProperty("--along", `${-left}px`);
  }
  function step(dt) {
    seconds += dt;
    if (attack >= 0) attack += dt * FPS;
    else if ((wait -= dt) <= 0) { attack = 0; wait = 6; }
    if (attack >= frames(body)) attack = -1;
    const key = Math.floor(attack >= 0 ? 1000 + attack : seconds * FPS);
    if (key === drawn) return;
    drawn = key;
    c.clearRect(0, 0, 96, 64);
    const copy = (sheetName, frame) => c.drawImage(art(sheetName), Math.floor(frame) * 112 + 24, 8, 88, 64, 0, 0, 88, 64);
    if (attack >= 0) { copy(body, attack); copy(light, attack); } else copy(`${name}_guard`, (seconds * FPS) % frames(`${name}_guard`));
  }
  return { step, place };
}

// --- The page -----------------------------------------------------------------

const box = document.querySelector(".stage");
const stage = createStage(box);
const portraits = [...document.querySelectorAll("canvas[data-hero]")].map(createPortrait);
const beats = [...document.querySelectorAll(".beat")].map((section) => ({ section, words: section.firstElementChild, shown: -1 }));
const named = (name) => beats.find(({ section }) => section.classList.contains(name));
const row = document.querySelector(".four");
let stageSeen = true, rowSeen = false, last = 0, running = false;

function measure() {
  for (const beat of beats) {
    beat.top = beat.section.offsetTop;
    beat.bottom = beat.top + beat.section.offsetHeight;
  }
}

function follow() {
  if (!beats.length) return;
  const y = scrollY, view = innerHeight;
  const [hero, fight, camp] = [named("hero"), named("fight"), named("camp")];
  const covered = y >= fight.bottom && y + view <= camp.top;
  const night = y > (fight.bottom + camp.top) / 2;
  stageSeen = !covered;
  stage.show(night ? "camp" : y > fight.top - view * 0.3 ? "fight" : "road", night ? 1 : clamp(y / fight.top) * 0.5, covered || still.matches);
  for (const beat of beats) {
    const coming = beat === hero ? 1 : clamp((y - beat.top + view * 0.34) / (view * 0.24));
    const going = beat === camp ? 1 : clamp(1 - (y - (beat.bottom - view)) / (view * 0.34));
    const shown = Math.round(Math.min(coming, going) * 50) / 50;
    if (shown === beat.shown) continue;
    beat.shown = shown;
    beat.words.style.opacity = shown;
    beat.words.style.visibility = shown ? "" : "hidden";
  }
}

// Pictures that are drawn in pixels take a whole number of screen pixels for each of theirs.
function fit() {
  const ratio = devicePixelRatio || 1, wide = document.documentElement.clientWidth, style = document.documentElement.style;
  const whole = (size, round = Math.floor) => `${Math.max(1, round(size * ratio)) / ratio}px`;
  style.setProperty("--title", whole(Math.min(wide - 48, 864, innerHeight * 0.95) / 144));
  style.setProperty("--brand", whole(wide > 640 ? 1.5 : 1, Math.round));
  style.setProperty("--px", whole(clamp(wide / (wide > 860 ? 176 : wide > 520 ? 100 : 76), 5, 10)));
  portraits.forEach((portrait) => portrait.place());
}

function tick(ms) {
  const dt = Math.min((ms - last) / 1000, 0.05);
  last = ms;
  if (stageSeen) stage.step(dt);
  if (rowSeen) portraits.forEach((portrait) => portrait.step(dt));
  if (!still.matches && (stageSeen || rowSeen)) requestAnimationFrame(tick);
  else running = false;
}
function wake() {
  if (running) return;
  running = true;
  requestAnimationFrame((ms) => { last = ms - 16; tick(ms); });
}

fit();
Promise.all(stage.needs.map(load)).then(() => {
  document.documentElement.classList.add("live");
  stage.resize();
  measure();
  follow();
  wake();
  let waiting = false;
  addEventListener("scroll", () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => { waiting = false; follow(); wake(); });
  }, { passive: true });
  addEventListener("resize", () => {
    // A phone's address bar comes and goes without changing the stage.
    if (box.clientWidth !== stage.width || box.clientHeight !== stage.height || devicePixelRatio !== stage.ratio) stage.resize();
    fit();
    measure();
    follow();
    wake();
  });
  new ResizeObserver(() => { measure(); follow(); }).observe(document.querySelector("main"));
  if (row) new IntersectionObserver(([entry]) => { rowSeen = entry.isIntersecting; if (rowSeen) wake(); }).observe(row);
  still.addEventListener("change", wake);
}, () => {});
}
