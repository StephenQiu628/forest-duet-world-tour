// Node.js 20+，只读，不联网。默认检查同目录修订版，也可指定原版 HTML。
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const crypto = require("node:crypto"),
  assert = require("node:assert/strict");
const data = require("./routes.json");
const file =
  process.argv.slice(2).find((x) => !x.startsWith("--")) ||
  path.join(__dirname, data.game);
const html = fs.readFileSync(file, "utf8");
const hash = crypto.createHash("sha256").update(html).digest("hex");
const version = Object.keys(data.sha256).find((k) => data.sha256[k] === hash);
assert(version, "HTML 文件与本次审查的两个版本均不匹配");
const original = version === "original";
function segment(start, end) {
  const i = html.indexOf(start),
    j = html.indexOf(end, i);
  assert(i > 0 && j > i);
  return html.slice(i, j);
}
new vm.Script(segment("<script>(()=>", "</script>").slice(8));
const engine = "var " + segment("Tv=[{id:1,name:", ',Ig=["day"') + ";";
const keys = segment(
  "let W=de=>{let Le=d.current;",
  ';return window.addEventListener("keydown"',
);
// 复用游戏监听器。未加载 React 视图，回调只记录状态，不写存档。
const context = vm.createContext(
  {},
  { codeGeneration: { strings: false, wasm: false } },
);
const { pa, hy, bt, _c, Vv, bind } = vm.runInContext(
  engine +
    `
({pa,hy,bt,_c,Vv,bind(g){
  const d={current:g}, y=()=>{},fe=()=>{},be=()=>{g.clearInput();g.setStatus("playing")};
  ${keys};
  return {down:W,up:Ye,blur:Be};
}})`,
  context,
  { timeout: 5000 },
);
assert.equal(hy, 1 / 60);
const load = (country, id) => {
  const g = new Vv();
  g.loadLevel(country, id - 1);
  return g;
};
const event = (code) => ({ code, repeat: false, preventDefault() {} });
const names = ["ArrowLeft", "ArrowRight", "ArrowUp", "KeyA", "KeyD", "KeyW"];
function input(g) {
  const driver = bind(g);
  return (f = 0, w = 0) => {
    const state = f | (w << 3);
    for (let i = 0; i < 6; i++) {
      const held = !!(state & (1 << i));
      if (held !== !!g.keys[names[i]])
        (held ? driver.down : driver.up)(event(names[i]));
    }
    g.step(hy);
  };
}
const senders = new WeakMap();
function step(g, f, w) {
  if (!senders.has(g)) senders.set(g, input(g));
  senders.get(g)(f, w);
}
function play(c, id, moves, blocked = false) {
  const g = load(c, id),
    history = [],
    overlap = {},
    wins = [];
  g.callbacks.onStatusChange = (s) => history.push(s);
  g.callbacks.onWin = (result) => wins.push(result);
  let frames = 0,
    fallen = 0,
    revived = 0,
    old = 0,
    portals = 0,
    apex = 540;
  for (let [count, f, w] of moves) {
    assert(Number.isInteger(count) && count > 0 && count < 10000);
    for (const v of [f, w]) assert([0, 1, 2, 4, 5, 6].includes(v));
    while (count--) {
      assert.equal(g.status, "playing", c + id + " 提前结束于 " + frames);
      step(g, f, w);
      frames++;
      const n = +g.fire.fallen + +g.water.fallen;
      if (n > old) fallen++;
      if (n < old) revived++;
      old = n;
      for (const p of [...g.activeHeroes(), ...g.crates]) {
        assert(Number.isFinite(p.x + p.y + p.vx + p.vy));
        if (p.type) apex = Math.min(apex, p.y + p.h);
        if (p.portalCd === 0.75) portals++;
        for (const b of g.getSolids(p.type || "crate").concat(g.crates)) {
          if (p === b || !_c(p, b)) continue;
          const k =
            (p.type || "crate") + "-" + (b.isIce ? "ice" : b.kind || "solid");
          overlap[k] ??= [];
          overlap[k].push(frames);
        }
      }
    }
  }
  assert(Math.abs(g.elapsed - frames / 60) < 1e-7);
  const won = g.status === "win",
    gems = g.gems.filter((b) => b.collected).length;
  if (blocked) {
    assert(!won && wins.length === 0);
    const tag = c + id;
    if (tag === "russia3" || tag === "antarctica3") {
      assert.equal(apex, 220);
      assert.equal(g.water.x, c === "russia" ? 279 : 289);
    } else if (tag === "greenland4") assert.equal(apex, 248);
    else if (tag === "italy2") assert.equal(g.water.x, 696);
    else if (tag === "france2" && frames > 84)
      assert.equal(g.status, "playing");
    else assert.equal(g.status, "dying");
  } else {
    assert(won && g.fire.inDoor && g.water.inDoor, c + id + " 未双人进门");
    assert.deepEqual(history, ["win"]);
    assert.equal(wins.length, 1);
    const result = wins[0];
    assert.equal(result.countryId, c);
    assert.equal(result.levelId, id);
    assert.equal(result.gotGems, gems);
    assert.equal(result.elapsed, g.elapsed);
    assert.equal(result.hasNext, id < pa.find((x) => x.id === c).levels.length);
    assert.equal(
      result.stars,
      gems < 6 ? 1 : g.elapsed <= g.getStarTimeLimit() ? 3 : 2,
    );
    if (!original) assert.deepEqual(overlap, {}, c + id + " 实体重叠");
  }
  return {
    id: c + id,
    region: pa.find((x) => x.id === c).name,
    index: id,
    name: g.level.name,
    won,
    frames,
    gems,
    stars: wins[0]?.stars || 0,
    relics: g.relics.filter((x) => x.collected).length,
    totalRelics: g.relics.length,
    fallen,
    revived,
    portals,
    overlap,
    status: g.status,
    apex,
    water: [g.water.x, g.water.y + 38],
    message: g.statusBanner?.text,
  };
}
const rows = [];
for (const c of pa)
  for (const l of c.levels) {
    const r = data.cases[c.id + l.id],
      blocked = original && !!r.blocked;
    rows.push(
      play(
        c.id,
        l.id,
        original ? r.blocked || r.original || r.route : r.route,
        blocked,
      ),
    );
  }
assert.equal(rows.length, 90);
const pass = rows.filter((r) => r.won);
assert.equal(pass.length, original ? 78 : 90);
const sum = (field) => pass.reduce((n, r) => n + r[field], 0);
const totals = {
  won: pass.length,
  frames: sum("frames"),
  gems: sum("gems"),
  stars: sum("stars"),
  full: pass.filter((r) => r.gems === 6).length,
  relics: sum("relics"),
  totalRelics: sum("totalRelics"),
  fallen: sum("fallen"),
  revived: sum("revived"),
  portals: sum("portals"),
};
const checks = {};
if (!process.argv.includes("--quick")) {
  for (const c of pa)
    for (const l of c.levels) {
      const g = load(c.id, l.id),
        io = bind(g);
      for (let i = 0; i < 8; i++) step(g, 2, 1);
      const t = g.elapsed;
      io.blur();
      g.step(hy);
      assert.equal(g.status, "paused");
      assert.equal(g.elapsed, t);
      assert(!Object.values(g.keys).some(Boolean));
      io.down(event("Enter"));
      assert.equal(g.status, "playing");
      io.down(event("KeyR"));
      assert.equal(g.elapsed, 0);
      assert.equal(g.level.id, l.id);
      assert.equal(g.countryId, c.id);
      assert(
        !g.fire.fallen && !g.water.fallen && !g.gems.some((x) => x.collected),
      );
    }
  checks.restart = 90;
  const soul = load("greece", 4);
  for (let i = 0; i < 41; i++) step(soul, 2, 0);
  assert.equal(soul.fire.fallen, original);
  assert.equal(soul.status, original ? "playing" : "dying");
  checks.wrongSacrifice = soul.status;
  if (original) checks.france2Gap = play("france", 2, data.france2Gap, true);
  const transfers = {};
  for (const country of ["france", "india", "norway"]) {
    const g = load(country, 3),
      tally = [];
    const a = data.cases[country + 3];
    for (let [t, f, w] of [
      ...(original ? a.original : a.route).slice(0, 5),
      [165, 0, 0],
    ]) {
      while (t--) {
        step(g, f, w);
        if (g.crates[0].portalCd === 0.75)
          tally.push(Math.round(g.elapsed * 60));
      }
    }
    assert.equal(g.status, "playing");
    assert.equal(tally.length, original ? 4 : 1);
    if (!original) assert(g.crates[0].x < 120 && g.crates[0].grounded);
    transfers[country] = tally;
  }
  checks.cratePortal = transfers;
  if (!original) assert.equal(totals.relics, totals.totalRelics);
  checks.hazards = hazards();
  assert.equal(checks.hazards.idle.length, original ? 12 : 0);
  assert.deepEqual(checks.hazards.problems, []);
}
if (process.argv.includes("--json"))
  console.log(JSON.stringify({ version, hash, totals, rows, checks }, null, 2));
else {
  console.table(
    rows.map((r) => ({
      关卡: r.region + r.index,
      名称: r.name,
      结果: r.won ? "双人胜利" : "原版卡点复现",
      帧数: r.frames,
      宝石: r.gems,
      星数: r.stars,
    })),
  );
  console.log(version, totals, checks.hazards?.stats || "仅回放");
}
// 以下为独立定点测试。为覆盖每一处危险区，直接初始化位置和相位，不计入通关。
function hazards() {
  const stats = {},
    problems = [],
    idle = [],
    types = ["fire", "water"];
  const tick = (g, n, f = 0, w = 0) => {
    while (n-- > 0) step(g, f, w);
  };
  function check(k, v, ...data) {
    stats[k] ??= { pass: 0, total: 0 };
    stats[k].total++;
    if (v) stats[k].pass++;
    else problems.push([k, ...data]);
  }
  const pos = (p, x, y) => {
    p.x = x - p.w / 2;
    p.y = y - p.h;
  };
  function recover(g, c, i) {
    let t = 0;
    while (g.status === "dying" && t < 60) {
      step(g);
      t++;
    }
    return (
      t === 54 &&
      g.status === "playing" &&
      g.elapsed === 0 &&
      g.countryId === c &&
      g.levelIdx === i - 1 &&
      g.activeHeroes().length === 2 &&
      g.gems.every((g) => !g.collected) &&
      g.relics.every((r) => !r.collected) &&
      g.pools.every((p) => p.freezeTimer === 0) &&
      !Object.values(g.keys).some(Boolean) &&
      !g.soulLatched &&
      !g.fire.invulnTimer &&
      !g.water.invulnTimer
    );
  }
  for (const c of pa)
    for (const l of c.levels) {
      const get = () => load(c.id, l.id),
        n = c.id + l.id,
        g = get();
      let frame = 0,
        embedded = false;
      while (
        frame < 2700 &&
        g.status === "playing" &&
        g.activeHeroes().length === 2
      ) {
        step(g);
        frame++;
        for (const h of g.activeHeroes())
          if (
            g
              .getSolids(h.type)
              .concat(g.crates)
              .some((b) => _c(h, b))
          )
            embedded = true;
      }
      check("no idle embedding", !embedded, n);
      check("first six seconds idle", frame > 360, n, frame);
      if (g.status !== "playing" || g.activeHeroes().length !== 2) {
        idle.push([
          n,
          frame,
          +(frame / 60).toFixed(2),
          g.statusBanner.text,
          g.sandstorm?.config.direction,
        ]);
        check("idle auto-reset", recover(g, c.id, l.id), n);
        tick(g, frame - 1);
        let last = g.status;
        step(g);
        check("idle repeats", last === "playing" && g.status === "dying", n);
      }
      for (let j = 0; j < l.pools.length; j++) {
        const p = g.pools[j],
          x = p.x + p.w / 2;
        check("no solid cover", !g.level.walls.some((b) => _c(b, p)), n, j);
        for (const h of types) {
          let a = get();
          pos(a[h], x, p.y);
          step(a);
          let died = a[h].fallen || a.status === "dying";
          check(
            h === p.type ? "own pool safe" : "other pool lethal",
            died === (h !== p.type),
            n,
            j,
            h,
            a.statusBanner?.text,
          );
          if (died && !a[h].fallen)
            check("pool reset", recover(a, c.id, l.id), n, j, h);
        }
        if (p.freezable) {
          let a = get();
          pos(a.water, x, p.y);
          pos(a.fire, x, p.y);
          tick(a, 10);
          check(
            "freeze protects",
            a.status === "playing" &&
              a.activeHeroes().length === 2 &&
              a.pools[j].freezeTimer > 0 &&
              a.fire.y + 38 === p.y &&
              a.water.y + 38 === p.y,
            n,
            j,
          );
          pos(a.fire, x, p.y + 4);
          step(a);
          check(
            "under ice lethal",
            a.status === "dying" || a.fire.fallen,
            n,
            j,
          );
          let b = get();
          pos(b.water, x, p.y);
          step(b);
          b.water = b.makePlayer("water", b.level.waterSpawn);
          pos(b.fire, x, p.y);
          b.pools[j].freezeTimer = 0.12;
          tick(b, 8);
          check("thaw danger", b.status === "dying" || b.fire.fallen, n, j);
        }
      }
      for (let j = 0; j < g.quicksand.length; j++)
        for (let h of types) {
          let a = get(),
            p = a.quicksand[j];
          pos(a[h], p.x + p.w / 2, p.y);
          let t = 0;
          while (a.status === "playing" && t++ < 190) step(a);
          check(
            "quicksand sinks",
            a.status === "dying" && a[h].quicksandDepth >= 1.25,
            n,
            j,
            h,
            t,
            a.statusBanner?.text,
            Math.round(a[h].x),
            Math.round(a[h].y),
          );
          a = get();
          pos(a[h], p.x + p.w / 2, p.y);
          tick(a, 38);
          step(a, h === "fire" ? 4 : 0, h === "water" ? 4 : 0);
          check(
            "quicksand escape jump",
            a[h].vy < -300 && a.status === "playing",
            n,
            j,
            h,
          );
        }
      for (let j = 0; j < g.pulseLasers.length; j++)
        for (let h of types) {
          let a = get(),
            p = a.pulseLasers[j],
            enable = p.onDuration >= p.period;
          for (let on of enable ? [true] : [true, false]) {
            a = get();
            a.elapsed =
              (p.period * 2 -
                p.phaseOffset -
                (on ? p.onDuration / 2 : p.onDuration + 0.25)) %
              p.period;
            pos(a[h], p.x + p.w / 2, p.y + p.h / 2 + 19);
            step(a);
            let died = a[h].fallen || a.status === "dying";
            check(
              on ? "laser hit" : "laser warning safe",
              died === on && a.pulseLasers[j].active === on,
              n,
              j,
              h,
              a.statusBanner?.text,
              a[h].x,
              a[h].y,
            );
          }
        }
    }
  return { stats, problems, idle };
}
