/**
 * Standalone renderer. The launcher serializes this function without its module.
 * Four companions from AGY Claude Style 4.2.0 and an original pixel kitten.
 * See studio-mascots-LICENSE.txt. No access to editor state, disk or network.
 */
export function mountStudioMascots(host) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new win.AbortController();
  const { signal } = controller;
  const { ACTION_META, COMPANIONS, EXTRAS } = artwork();
  const now = () => win.performance.now();
  const zh = /^zh/i.test(doc.documentElement.lang || win.navigator.language);
  const names = zh
    ? { girl: '女孩', bunny: '小兔', pig: '小猪', turtle: '小龟', cat: '小橘猫' }
    : { girl: 'Girl', bunny: 'Bunny', pig: 'Pig', turtle: 'Turtle', cat: 'Ginger kitten' };
  const wrapper = doc.createElement('div');
  wrapper.style.cssText = 'position:absolute;inset:0;pointer-events:none;user-select:none;-webkit-app-region:no-drag';
  const shadow = wrapper.attachShadow({ mode: 'open' });
  const style = doc.createElement('style');
  style.textContent = css();
  shadow.append(style);
  let disposed = false;
  let timer = 0;
  let previous;
  let level = 'idle';
  let moment = null;
  let quietSince = now();

  function span(parent, className) {
    const node = doc.createElement('span');
    node.className = className;
    parent.append(node);
    return node;
  }

  const cat = makeKitten();
  const actors = COMPANIONS.map((def, i) => {
    const root = span(shadow, 'ag-cs-companion');
    root.dataset.companionId = def.id;
    root.style.setProperty('--delay', (-i * .083) + 's');
    span(root, 'ag-cs-companion-shadow');
    const figure = span(root, 'ag-cs-companion-figure');
    const img = doc.createElement('img');
    img.className = 'ag-cs-companion-img';
    img.draggable = false;
    img.alt = '';
    img.addEventListener('error', () => {
      if (img.getAttribute('src') !== def.POSES.idle.src) img.src = def.POSES.idle.src;
      else img.hidden = true;
    }, { signal });
    figure.append(img);
    const fx = span(root, 'ag-cs-companion-fx');
    fx.setAttribute('aria-hidden', 'true');
    return { id: def.id, def, root, hit: root, figure, img, fx };
  });
  actors.push(cat);
  for (const actor of actors) {
    actor.hit.tabIndex = 0;
    actor.hit.setAttribute('role', 'button');
    actor.hit.setAttribute('aria-label', (zh ? '和它互动 · ' : 'Play with ') + names[actor.id]);
    bind(actor);
  }
  host.append(wrapper);

  // The kitten is drawn here on a 32 x 28 pixel grid. Grouping horizontal
  // runs by color makes each movable part a handful of SVG paths. All poses
  // share this drawing and the browser can animate them without a frame timer.
  function makeKitten() {
    const root = span(shadow, 'ag-cs-crab san-kitten');
    root.dataset.companionId = 'cat';
    span(root, 'ag-cs-companion-shadow');
    const figure = span(root, 'ag-cs-companion-figure');
    const ns = 'http://www.w3.org/2000/svg';
    function add(parent, tag, attrs = {}) {
      const node = doc.createElementNS(ns, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      parent.append(node);
      return node;
    }
    const svg = add(figure, 'svg', {
      viewBox: '0 0 32 28', width: 64, height: 56,
      'aria-hidden': 'true', 'shape-rendering': 'crispEdges'
    });
    const palette = {
      '#':'#814632', o:'#f9a052', s:'#dd7034', h:'#ffc17c', a:'#ee8743',
      w:'#fff7de', c:'#f4d6a8', p:'#ff967d', n:'#b64949', k:'#402b2c',
      b:'#495572', d:'#677998', l:'#a6bfcb', m:'#baffee', '*':'#ffffff'
    };
    function pixels(parent, name, x, y, rows) {
      const part = add(parent, 'g', {class:'kitten-' + name});
      const paths = new Map();
      for (const row of rows) {
        for (const match of row.matchAll(/([^.])\1*/g)) {
          const color = palette[match[1]], width = match[0].length;
          const run = 'M' + (x + match.index) + ' ' + y + 'h' + width + 'v1h-' + width + 'Z';
          paths.set(color, (paths.get(color) || '') + run);
        }
        y++;
      }
      for (const [fill, d] of paths) add(part, 'path', { fill, d });
      return part;
    }
    pixels(svg, 'tail', 19, 9, [
      '......###', '.....#www#', '....#wwwww#', '....#occcw#', '.....#oooo#',
      '......#sso#', '......#oos#', '......#ooo#', '.....#oohs#', '.....#ssh#',
      '....#oos#', '...#oooh#', '.##ssoh#', '#oooso#', '#sooo#', '.####'
    ]);
    pixels(svg, 'body', 4, 15, [
      '....#########', '...#ooooosooo##', '..#ooccccccsooo#', '.#hoowwwwwwwooss#',
      '.#hoowwwwwwwoooss#', '#hoooocwwwwcooooh#', '#hooaoowwwwooaoso#',
      '#hooa#oowwoo#assso#', '#aooa#oooooo#oooso#', '#scca#oassaoccaooo#',
      '#cwwc#as##acwwc#cc#', '#wwww###..#wwww#wc#', '.####......#######'
    ]);
    const head = add(svg, 'g', {class:'kitten-head'});
    pixels(head, 'fur', 0, 0, [
      '...##.......', '..#ho#......', '..#who#.....', '..#wpho#....',
      '..#wppho####', '..#wppohhhhs', '..#hhoooooss', '..#hoooosooo',
      '.#hooooosooo', '.#ooooohooow', '.#soooooooow', '.#ossoooooww',
      '##oopppoowwn', '.#aooppwkwwk', '.##aowwwwkkw', '...##cwwwwww',
      '.....##ccccc', '.......#####'
    ].map(half => half + [...half].slice(0,-1).reverse().join('')));
    const eyes = add(head, 'g', {class:'kitten-gaze'});
    for (const x of [6, 15]) {
      pixels(eyes, 'eye', x, 9, ['*k', 'kk', 'kk']);
      pixels(eyes, 'lid', x - 1, 10, ['k..k', '.kk.']);
      pixels(eyes, 'smile', x - 1, 10, ['.kk.', 'k..k']);
    }
    pixels(svg, 'paw', 15, 21, ['.###', '#wwc#', '#wcc#', '.###']);
    pixels(svg, 'wave', 17, 15, ['..###', '.#www#', '.#cwc#', '.#oo#', '#aoo#', '#as#', '.##']);
    pixels(svg, 'laptop', 0, 18, [
      '.#############', '#lllllllllllll#', '#ddddddddddddb#',
      '#ddddmdddddddb#', '.#ddddmddddddb#', '.#dddmddmmmddb#',
      '.#dddddddddddb#', '..#bbbbbbbbbbb#######', '..###################'
    ]);
    const fx = span(root, 'ag-cs-companion-fx');
    fx.setAttribute('aria-hidden', 'true');
    return {id:'cat', root, hit:root, figure, fx};
  }

  function show(actor, key, restart) {
    if (!restart && actor.key === key) return;
    actor.key = key;
    actor.root.dataset.animation = key;
    const meta = ACTION_META[key];
    if (actor !== cat) {
      const pose = actor.def.POSES[meta.pose];
      if (actor.img.getAttribute('src') !== pose.src) {
        actor.img.hidden = false;
        actor.img.style.height = pose.cssH + 'px';
        actor.img.src = pose.src;
      }
    }
    actor.root.dataset.pose = meta.pose;
    actor.fx.textContent = meta.fx;
    actor.fx.dataset.fx = meta.fx ? 'on' : 'off';
    if (restart && !motion.matches) {
      for (const anim of actor.figure.getAnimations?.() || []) anim.currentTime = 0;
    }
    actor.root.dataset.ready = '';
  }

  function resetIdle(t) {
    quietSince = t;
    for (const a of actors) {
      a.extra = null;
      a.nextExtra = t + (a.def?.extraOffsetMs ?? 20000) + Math.random() * 14000;
    }
  }

  // One shared alarm for interaction deadlines, moments, sleep and idle extras.
  // Steady work only uses compositor animations. Updates never rewind a loop.
  function render(force = false) {
    win.clearTimeout(timer);
    if (disposed) return;
    const paused = host.hidden || doc.hidden;
    if (paused) {
      wrapper.hidden = true;
      for (const a of actors) a.press = a.reaction = null;
      return;
    }
    if (wrapper.hidden) { wrapper.hidden = false; force = true; }
    const t = now();
    let deadline = Infinity;
    if (moment && moment.until <= t) moment = null;
    if (moment) deadline = moment.until;
    const state = moment?.key ?? level;
    const sleeping = state === 'idle' && t >= quietSince + 60000;
    if (state === 'idle' && !sleeping) deadline = Math.min(deadline, quietSince + 60000);
    for (const a of actors) {
      if (a.reaction && t >= a.reaction.until) a.reaction = null;
      if (state !== 'idle' || sleeping || motion.matches || a.reaction) a.extra = null;
      else {
        if (a.extra && t >= a.extra.until) {
          a.extra = null;
          a.nextExtra = t + 20000 + Math.random() * 20000;
        }
        if (!a.extra && t >= a.nextExtra) {
          const key = EXTRAS[Math.floor(Math.random() * EXTRAS.length)];
          a.extra = { key, until: t + ACTION_META[key].ms };
        }
        deadline = Math.min(deadline, a.extra?.until ?? a.nextExtra);
      }
      const event = a.reaction || a.extra;
      let key = event?.key ?? (sleeping ? 'sleeping' : state);
      if (!ACTION_META[key]) {
        key = key === 'notification' ? 'idle-wave' : 'typing';
      }
      if (a.reaction) deadline = Math.min(deadline, a.reaction.until);
      show(a, key, force || !!a.reaction?.fresh);
      if (a.reaction) a.reaction.fresh = false;
    }
    if (Number.isFinite(deadline)) {
      timer = win.setTimeout(render, Math.max(1, Math.ceil(deadline - now())));
    }
  }

  function react(actor, key) {
    const t = now();
    // After sleep, stagger the other actors' idle actions again.
    if (t >= quietSince + 60000) resetIdle(t);
    actor.reaction = { key, fresh: true, until: key === 'drag' ? Infinity : t + ACTION_META[key].ms };
    actor.nextExtra = t + 20000 + 20000 * Math.random();
    quietSince = t;
    render();
  }

  function poke(actor, left) {
    const t = now();
    actor.taps = actor.lastTap != null && t - actor.lastTap <= 450 ? actor.taps + 1 : 1;
    actor.lastTap = t;
    if (actor.key === 'sleeping') return react(actor, 'waking');
    if (actor.taps >= 4) { actor.taps = 0; return react(actor, 'tickle'); }
    react(actor, left ? 'poke-left' : 'poke-right');
  }

  function bind(actor) {
    const target = actor.hit;
    const listen = (type, fn) => target.addEventListener(type, fn, { signal });
    listen('pointerdown', e => {
      if (e.button !== 0 || actor.press) return;
      e.preventDefault();
      e.stopPropagation();
      actor.press = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { target.setPointerCapture(e.pointerId); } catch {}
    });
    listen('pointermove', e => {
      const p = actor.press;
      if (p?.id !== e.pointerId || p.lifted || Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) return;
      p.lifted = true;
      actor.taps = 0;
      react(actor, 'drag');
    });
    function release(e) {
      const p = actor.press;
      if (p?.id !== e.pointerId) return;
      actor.press = null;
      e.stopPropagation();
      if (p.lifted) {
        actor.reaction = null;
        render();
      } else if (e.type === 'pointerup') {
        const rect = target.getBoundingClientRect();
        poke(actor, e.clientX < rect.left + rect.width / 2);
      }
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(type, release);
    listen('click', e => {
      e.stopPropagation();
      if (e.detail === 0) poke(actor, false);
    });
    listen('dblclick', e => e.stopPropagation());
    listen('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.stopPropagation();
      e.preventDefault();
      if (!e.repeat) poke(actor, e.shiftKey);
    });
  }

  function update({ working, thinking, typing, waiting, error, subs, threadId, compacting } = {}) {
    if (disposed) return;
    const t = now();
    const changed = !previous || previous.threadId !== threadId;
    const running = !!(working || thinking || compacting || Number(subs) > 0);
    const next = error ? 'error' : waiting ? 'notification' : Number(subs) > 0 ? 'conducting'
      : compacting ? 'compacting' : thinking ? 'thinking' : typing ? 'typing' : working ? 'building' : 'idle';
    if (!changed && next === level && previous.running === running) return;
    if (changed) {
      for (const a of actors) {
        a.reaction = a.press = a.lastTap = null;
        a.taps = 0;
      }
      moment = null;
    } else if (next === 'idle' && level === 'error') {
      if (previous.errorUntil > t) moment = { key: 'error', until: previous.errorUntil };
    } else if (next === 'idle' && previous.running && level !== 'notification') {
      moment = { key: 'happy', until: t + 5200 };
    } else if (next !== 'idle') {
      moment = null;
      if (level === 'idle' && t >= quietSince + 60000 && !waiting && !error) {
        for (const a of actors) a.reaction = { key: 'waking', until: t + ACTION_META.waking.ms };
      }
    }
    previous = { threadId, running, errorUntil: next === 'error' ? t + 4800 : 0 };
    level = next;
    resetIdle(t);
    render(changed);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    win.clearTimeout(timer);
    controller.abort();
    observer.disconnect();
    wrapper.remove();
  }

  const observer = new win.MutationObserver(() => render());
  observer.observe(host, { attributes: true, attributeFilter: ['hidden'] });
  doc.addEventListener('visibilitychange', () => render(), { signal });
  motion.addEventListener('change', () => render(true), { signal });
  update();
  return { update, dispose };

  function css() {
    return `
.san-kitten, .ag-cs-companion { -webkit-app-region: no-drag; }
.san-kitten:focus-visible, .ag-cs-companion:focus-visible { border-radius: 6px; outline: 2px solid var(--color-icon-accent, #3196E1); outline-offset: 1px; }
.san-kitten {
  position:absolute; right:2px; bottom:0; width:64px; height:56px; z-index:8;
  pointer-events:auto; cursor:grab; touch-action:none; user-select:none;
}
.san-kitten:active { cursor:grabbing }
.san-kitten:not([data-ready]) { visibility:hidden }
.san-kitten .ag-cs-companion-figure { display:block; filter:drop-shadow(0 1px 1px #6a3c261a) }
.san-kitten svg { display:block; overflow:visible }
.san-kitten .ag-cs-companion-fx { top:0; right:3px }
.san-kitten .kitten-tail { transform-origin:22px 22px; animation:tailSwing 3.1s steps(5) infinite }
.san-kitten .kitten-head { animation:catBreath 3.3s steps(2) infinite }
.san-kitten .kitten-eye { animation:catBlink 4.6s steps(1) infinite }
.san-kitten .kitten-lid { opacity:0; animation:catLids 4.6s steps(1) infinite }
.san-kitten :is(.kitten-laptop,.kitten-paw,.kitten-wave,.kitten-smile) { display:none }
.san-kitten:is([data-pose=typing],[data-pose=thinking],[data-pose=conducting]) :is(.kitten-laptop,.kitten-paw) { display:inline }
.san-kitten:is([data-pose=typing],[data-pose=thinking],[data-pose=conducting]) .kitten-gaze { transform:translate(-1px,1px) }
.san-kitten:is([data-pose=typing],[data-pose=conducting]) .kitten-paw { animation:catType .36s steps(2) infinite }
.san-kitten:is([data-pose=typing],[data-pose=thinking],[data-pose=conducting]) .kitten-head { transform:translateY(3px); animation:catWork 1.35s steps(2) infinite }
.san-kitten[data-pose=thinking] .kitten-head { animation:catThink 2.7s steps(3) infinite }
.san-kitten[data-pose=sleeping] .kitten-head { transform:translate(1px,7px); animation:catSleep 4s steps(2) infinite }
.san-kitten[data-pose=sleeping] .kitten-tail { transform:rotate(12deg); animation:none }
.san-kitten[data-pose=sleeping] .kitten-eye,
.san-kitten[data-pose=happy] :is(.kitten-eye,.kitten-lid) { display:none }
.san-kitten[data-pose=sleeping] .kitten-lid { opacity:1; animation:none }
.san-kitten[data-pose=happy] .kitten-smile { display:inline }
.san-kitten[data-pose=wave] .kitten-wave { display:inline; transform-origin:18px 21px; animation:catWave .45s steps(3) infinite }
.san-kitten[data-pose=look] .kitten-gaze { animation:catLook 2.2s steps(2) infinite }
.san-kitten[data-animation=idle-wave] .ag-cs-companion-figure { animation:agCsCompanionWave .72s ease-in-out infinite }
.san-kitten[data-animation=drag] .ag-cs-companion-figure { transform-origin:50% 0; animation:agCsCompanionDrag .75s ease-in-out infinite }
.san-kitten[data-animation=happy] .ag-cs-companion-figure { animation:agCsCompanionHappy .85s ease-in-out infinite }
.san-kitten[data-animation=waking] .ag-cs-companion-figure { animation:agCsCompanionWake .65s ease-in-out forwards }
.san-kitten[data-animation=error] .ag-cs-companion-figure { animation:agCsCompanionError .36s ease-in-out infinite }
.san-kitten[data-animation=poke-left] .ag-cs-companion-figure { animation:agCsCompanionPokeLeft .55s ease-out forwards }
.san-kitten[data-animation=poke-right] .ag-cs-companion-figure { animation:agCsCompanionPokeRight .55s ease-out forwards }
.san-kitten[data-animation=tickle] .ag-cs-companion-figure { animation:agCsCompanionTickle .3s ease-in-out infinite }
@keyframes tailSwing { 0%,100% { transform:rotate(-5deg) } 50% { transform:rotate(7deg) } }
@keyframes catBreath { 0%,100% { transform:translateY(0) } 50% { transform:translateY(-1px) } }
@keyframes catBlink { 0%,70%,82% { opacity:1 } 67%,79% { opacity:0 } }
@keyframes catLids { 0%,70%,82% { opacity:0 } 67%,79% { opacity:1 } }
@keyframes catType { 0%,100% { transform:translateY(1px) } 50% { transform:translateY(-1px) } }
@keyframes catWork { 0%,100% { transform:translateY(3px) } 50% { transform:translateY(2px) } }
@keyframes catThink { 0%,100% { transform:translateY(3px) } 50% { transform:translate(-1px,1px) } }
@keyframes catWave { 0%,100% { transform:rotate(0deg) } 50% { transform:rotate(12deg) } }
@keyframes catSleep { 0%,100% { transform:translate(1px,7px) } 50% { transform:translate(1px,6px) } }
@keyframes catLook { 0%,100% { transform:translateX(-1px) } 50% { transform:translateX(1px) } }

.ag-cs-companion {
  position: absolute;
  right: 68px;
  bottom: 0;
  z-index: 8;
  width: 52px;
  height: 62px;
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: auto;
  user-select: none;
  touch-action: none;
  cursor: grab;
  transition: opacity 120ms ease;
}

.ag-cs-companion.is-compact-hidden {
  display: none !important;
}

.ag-cs-companion[data-companion-id="bunny"] {
  right: 120px;
  width: 54px;
  height: 56px;
}

.ag-cs-companion[data-companion-id="pig"] {
  right: 174px;
  width: 52px;
  height: 50px;
}

.ag-cs-companion[data-companion-id="turtle"] {
  right: 226px;
  width: 48px;
  height: 48px;
}

.ag-cs-companion:not([data-ready]) {
  visibility: hidden;
}

.ag-cs-companion:active {
  cursor: grabbing;
}

.ag-cs-companion-shadow {
  position: absolute;
  bottom: -1px;
  left: 50%;
  transform: translateX(-50%);
  width: 30px;
  height: 5px;
  border-radius: 50%;
  background: radial-gradient(ellipse, rgba(0, 0, 0, 0.16) 0%, rgba(0, 0, 0, 0) 72%);
  pointer-events: none;
  transition: transform 180ms ease, opacity 180ms ease;
}

.ag-cs-companion[data-companion-id="bunny"] .ag-cs-companion-shadow {
  width: 32px;
}

:host-context(.dark) .ag-cs-companion-shadow {
  background: radial-gradient(ellipse, rgba(0, 0, 0, 0.28) 0%, rgba(0, 0, 0, 0) 72%);
}

.ag-cs-companion[data-animation="happy"] .ag-cs-companion-shadow,
.ag-cs-companion[data-animation="drag"] .ag-cs-companion-shadow {
  transform: translateX(-50%) scaleX(0.66) scaleY(0.75);
  opacity: 0.4;
}

.ag-cs-companion[data-pose="typing"] .ag-cs-companion-shadow,
.ag-cs-companion[data-pose="sleeping"] .ag-cs-companion-shadow {
  transform: translateX(-50%) scaleX(1.18);
  opacity: 0.85;
}

.ag-cs-companion-figure {
  position: relative;
  display: inline-flex;
  align-items: flex-end;
  justify-content: center;
  transform-origin: center bottom;
  pointer-events: none;
  transition: transform 150ms cubic-bezier(0.22, 1, 0.36, 1), filter 160ms ease;
}

.ag-cs-companion:hover .ag-cs-companion-figure {
  filter: brightness(1.03);
}

.ag-cs-companion-img {
  display: block;
  height: 58px;
  width: auto;
  max-width: 56px;
  object-fit: contain;
  image-rendering: auto;
  pointer-events: none;
  filter: drop-shadow(0 1px 2px rgba(72, 64, 112, 0.14));
}

:host-context(.dark) .ag-cs-companion-img {
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.16));
}

.ag-cs-companion[data-pose="typing"] .ag-cs-companion-img,
.ag-cs-companion[data-pose="sleeping"] .ag-cs-companion-img {
  height: 48px;
}

.ag-cs-companion[data-companion-id="bunny"] .ag-cs-companion-img {
  height: 52px;
  max-width: 58px;
}

.ag-cs-companion[data-companion-id="bunny"][data-pose="typing"] .ag-cs-companion-img {
  height: 44px;
}

.ag-cs-companion[data-companion-id="bunny"][data-pose="sleeping"] .ag-cs-companion-img {
  height: 42px;
}

.ag-cs-companion[data-companion-id="pig"] .ag-cs-companion-img {
  height: 46px;
  max-width: 54px;
}

.ag-cs-companion[data-companion-id="pig"][data-pose="typing"] .ag-cs-companion-img {
  height: 41px;
}

.ag-cs-companion[data-companion-id="pig"][data-pose="sleeping"] .ag-cs-companion-img {
  height: 31px;
}

.ag-cs-companion[data-companion-id="turtle"] .ag-cs-companion-img {
  height: 44px;
  max-width: 50px;
}

.ag-cs-companion[data-companion-id="turtle"][data-pose="typing"] .ag-cs-companion-img {
  height: 39px;
}

.ag-cs-companion[data-companion-id="turtle"][data-pose="sleeping"] .ag-cs-companion-img {
  height: 38px;
}

.ag-cs-companion-fx {
  position: absolute;
  top: -4px;
  right: 0;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.02em;
  color: var(--ag-cs-accent, #d97757);
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
  pointer-events: none;
  opacity: 0;
  white-space: nowrap;
}

.ag-cs-companion-fx[data-fx="on"] {
  opacity: 1;
  animation: agCsCompanionFxPop 1.4s ease-in-out infinite;
}

.ag-cs-companion[data-animation="sleeping"] .ag-cs-companion-fx[data-fx="on"] {
  color: var(--muted-foreground, #9aa4b2);
  animation: agCsCompanionFxSleep 2.6s ease-in-out infinite;
}

.ag-cs-companion[data-animation="thinking"] .ag-cs-companion-fx[data-fx="on"] {
  animation: agCsCompanionFxPulse 1.3s ease-in-out infinite;
}

.ag-cs-companion[data-animation="error"] .ag-cs-companion-fx[data-fx="on"],
.ag-cs-companion[data-animation="poke-left"] .ag-cs-companion-fx[data-fx="on"],
.ag-cs-companion[data-animation="drag"] .ag-cs-companion-fx[data-fx="on"] {
  color: #ef4444;
  animation: agCsCompanionFxAlert 0.45s ease-in-out infinite;
}

.ag-cs-companion[data-animation="idle"] .ag-cs-companion-figure {
  animation: agCsCompanionIdle 3.6s ease-in-out infinite;
}
.ag-cs-companion[data-animation="idle-wave"] .ag-cs-companion-figure {
  animation: agCsCompanionWave 0.72s ease-in-out infinite;
}
.ag-cs-companion[data-animation="idle-look"] .ag-cs-companion-figure {
  animation: agCsCompanionLook 2.4s ease-in-out infinite;
}
.ag-cs-companion[data-animation="typing"] .ag-cs-companion-figure,
.ag-cs-companion[data-animation="idle-laptop"] .ag-cs-companion-figure {
  animation: agCsCompanionTyping 0.38s ease-in-out infinite;
}
.ag-cs-companion[data-animation="thinking"] .ag-cs-companion-figure {
  animation: agCsCompanionThinking 2.1s ease-in-out infinite;
}
.ag-cs-companion[data-animation="conducting"] .ag-cs-companion-figure {
  animation: agCsCompanionConduct 0.78s ease-in-out infinite;
}
.ag-cs-companion[data-animation="happy"] .ag-cs-companion-figure {
  animation: agCsCompanionHappy 0.85s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
.ag-cs-companion[data-animation="sleeping"] .ag-cs-companion-figure {
  animation: agCsCompanionSleep 3.2s ease-in-out infinite;
}
.ag-cs-companion[data-animation="waking"] .ag-cs-companion-figure {
  animation: agCsCompanionWake 0.65s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-cs-companion[data-animation="error"] .ag-cs-companion-figure {
  animation: agCsCompanionError 0.36s ease-in-out infinite;
}
.ag-cs-companion[data-animation="poke-left"] .ag-cs-companion-figure {
  animation: agCsCompanionPokeLeft 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-cs-companion[data-animation="poke-right"] .ag-cs-companion-figure {
  animation: agCsCompanionPokeRight 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-cs-companion[data-animation="tickle"] .ag-cs-companion-figure {
  animation: agCsCompanionTickle 0.3s ease-in-out infinite;
}
.ag-cs-companion[data-animation="drag"] .ag-cs-companion-figure {
  transform-origin: center top;
  animation: agCsCompanionDrag 0.75s ease-in-out infinite;
}

@keyframes agCsCompanionIdle {
  0%, 100% {
    transform: translateY(0) scale(1, 1) rotate(0deg);
  }
  50% {
    transform: translateY(-1.5px) scale(0.99, 1.02) rotate(0.8deg);
  }
}

@keyframes agCsCompanionWave {
  0%, 100% {
    transform: translateY(0) rotate(-2deg);
  }
  50% {
    transform: translateY(-3px) rotate(3deg) scale(1.02);
  }
}

@keyframes agCsCompanionLook {
  0%, 100% {
    transform: translateX(0) rotate(0deg);
  }
  25% {
    transform: translateX(-2px) rotate(-4deg);
  }
  75% {
    transform: translateX(2px) rotate(4deg);
  }
}

@keyframes agCsCompanionTyping {
  0%, 100% {
    transform: translateY(0) scaleY(1);
  }
  50% {
    transform: translateY(-1.5px) scale(1.015, 0.985);
  }
}

@keyframes agCsCompanionThinking {
  0%, 100% {
    transform: translateY(0) rotate(-1.5deg);
  }
  50% {
    transform: translateY(-2.5px) rotate(2deg);
  }
}

@keyframes agCsCompanionConduct {
  0%, 100% {
    transform: translateY(0) rotate(-3deg) scale(1);
  }
  50% {
    transform: translateY(-4px) rotate(3.5deg) scale(1.03);
  }
}

@keyframes agCsCompanionHappy {
  0%, 100% {
    transform: translateY(0) scale(1.04, 0.94);
  }
  42% {
    transform: translateY(-10px) scale(0.97, 1.05);
  }
  75% {
    transform: translateY(0) scale(1.05, 0.95);
  }
}

@keyframes agCsCompanionSleep {
  0%, 100% {
    transform: translateY(0) scale(1, 1);
  }
  50% {
    transform: translateY(0.5px) scale(1.025, 0.975);
  }
}

@keyframes agCsCompanionWake {
  0% {
    transform: translateY(2px) scale(1.06, 0.9);
  }
  55% {
    transform: translateY(-5px) scale(0.96, 1.07);
  }
  100% {
    transform: translateY(0) scale(1, 1);
  }
}

@keyframes agCsCompanionError {
  0%, 100% {
    transform: translateX(0) rotate(0deg);
  }
  25% {
    transform: translateX(-2.5px) rotate(-3deg);
  }
  75% {
    transform: translateX(2.5px) rotate(3deg);
  }
}

@keyframes agCsCompanionPokeLeft {
  0% {
    transform: translateX(0) rotate(0deg) scale(1);
  }
  25% {
    transform: translateX(4px) translateY(-2px) rotate(6deg) scale(1.04, 0.95);
  }
  65% {
    transform: translateX(-1px) rotate(-2deg) scale(0.99, 1.02);
  }
  100% {
    transform: translateX(0) rotate(0deg) scale(1);
  }
}

@keyframes agCsCompanionPokeRight {
  0% {
    transform: translateX(0) rotate(0deg) scale(1);
  }
  25% {
    transform: translateX(-4px) translateY(-3px) rotate(-6deg) scale(1.03);
  }
  65% {
    transform: translateX(1px) rotate(2deg);
  }
  100% {
    transform: translateX(0) rotate(0deg) scale(1);
  }
}

@keyframes agCsCompanionTickle {
  0%, 100% {
    transform: translateY(-2px) rotate(-5deg) scale(1.03);
  }
  50% {
    transform: translateY(-5px) rotate(5deg) scale(1.06);
  }
}

@keyframes agCsCompanionDrag {
  0%, 100% {
    transform: translateY(-11px) rotate(-5deg);
  }
  50% {
    transform: translateY(-13px) rotate(5deg);
  }
}

@keyframes agCsCompanionFxPop {
  0%, 100% {
    transform: translateY(0) scale(0.95);
    opacity: 0.85;
  }
  50% {
    transform: translateY(-4px) scale(1.12);
    opacity: 1;
  }
}

@keyframes agCsCompanionFxSleep {
  0% {
    transform: translate(0, 2px) scale(0.8);
    opacity: 0;
  }
  30% {
    opacity: 0.9;
  }
  100% {
    transform: translate(6px, -10px) scale(1.08);
    opacity: 0;
  }
}

@keyframes agCsCompanionFxPulse {
  0%, 100% {
    transform: translateY(0);
    opacity: 0.5;
  }
  50% {
    transform: translateY(-2px);
    opacity: 1;
  }
}

@keyframes agCsCompanionFxAlert {
  0%, 100% {
    transform: translateY(0) scale(1);
  }
  50% {
    transform: translateY(-3px) scale(1.2);
  }
}

.ag-cs-companion-figure, .ag-cs-companion-fx[data-fx=on] { animation-delay: var(--delay, 0s) !important; }
.ag-cs-companion-img[hidden] { display:none; }
@media (prefers-reduced-motion: reduce) { *,*::before,*::after { animation:none !important; transition:none !important; } }
    `;
  }

  function artwork() {
      const ACTION_META = {
      "idle": {
        "pose": "idle",
        "ms": 2400,
        "fx": ""
      },
      "idle-wave": {
        "pose": "wave",
        "ms": 2200,
        "fx": "✦"
      },
      "idle-look": {
        "pose": "look",
        "ms": 2400,
        "fx": ""
      },
      "idle-laptop": {
        "pose": "typing",
        "ms": 4200,
        "fx": "</>"
      },
      "typing": {
        "pose": "typing",
        "ms": 1200,
        "fx": "· ·"
      },
      "thinking": {
        "pose": "thinking",
        "ms": 2000,
        "fx": "···"
      },
      "conducting": {
        "pose": "conducting",
        "ms": 1800,
        "fx": "♪"
      },
      "happy": {
        "pose": "happy",
        "ms": 2200,
        "fx": "★"
      },
      "error": {
        "pose": "error",
        "ms": 1800,
        "fx": "!"
      },
      "sleeping": {
        "pose": "sleeping",
        "ms": 3000,
        "fx": "z Z"
      },
      "waking": {
        "pose": "idle",
        "ms": 900,
        "fx": "✦"
      },
      "poke-left": {
        "pose": "error",
        "ms": 780,
        "fx": "!"
      },
      "poke-right": {
        "pose": "wave",
        "ms": 820,
        "fx": "♥"
      },
      "tickle": {
        "pose": "happy",
        "ms": 1450,
        "fx": "♥ ★"
      },
      "drag": {
        "pose": "error",
        "ms": 1000,
        "fx": "!"
      }
    };
      const EXTRAS = ["idle-wave","idle-look","idle-laptop"];
      const GIRL_POSES = {
      "idle": {
        "src": "data:image/webp;base64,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",
        "w": 65,
        "h": 116,
        "cssH": 58
      },
      "wave": {
        "src": "data:image/webp;base64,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",
        "w": 72,
        "h": 116,
        "cssH": 58
      },
      "look": {
        "src": "data:image/webp;base64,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",
        "w": 66,
        "h": 116,
        "cssH": 58
      },
      "typing": {
        "src": "data:image/webp;base64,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",
        "w": 90,
        "h": 96,
        "cssH": 48
      },
      "thinking": {
        "src": "data:image/webp;base64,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",
        "w": 68,
        "h": 116,
        "cssH": 58
      },
      "conducting": {
        "src": "data:image/webp;base64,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",
        "w": 77,
        "h": 116,
        "cssH": 58
      },
      "happy": {
        "src": "data:image/webp;base64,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",
        "w": 92,
        "h": 116,
        "cssH": 58
      },
      "sleeping": {
        "src": "data:image/webp;base64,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",
        "w": 75,
        "h": 94,
        "cssH": 47
      },
      "error": {
        "src": "data:image/webp;base64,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",
        "w": 68,
        "h": 116,
        "cssH": 58
      }
    };
      const BUNNY_POSES = {
      "idle": {
        "src": "data:image/webp;base64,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",
        "w": 80,
        "h": 104,
        "cssH": 52
      },
      "wave": {
        "src": "data:image/webp;base64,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",
        "w": 76,
        "h": 104,
        "cssH": 52
      },
      "look": {
        "src": "data:image/webp;base64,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",
        "w": 102,
        "h": 104,
        "cssH": 52
      },
      "typing": {
        "src": "data:image/webp;base64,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",
        "w": 80,
        "h": 88,
        "cssH": 44
      },
      "thinking": {
        "src": "data:image/webp;base64,UklGRsgPAABXRUJQVlA4WAoAAAAQAAAAUAAAZwAAQUxQSFsEAAABoEVtmyFJ+iNLbY5t27ZtW2vbtm3bGtu27anT21Y5K/6LzIzI/GNwGxETADeI7qSUmi9M6lU5I+Gq4G5w5w9b/EVlcT1WWrJ9SKJyqWNWlaCwfu6xqkwlz7BjMZTPvT1NFa1qh0+jaCv/p5oSrP3PhTravqeOAtpNpejozor0JoTQ4eUN0hit2pfR8dDFr+szQt6fkWTeXI3ObToNDD/CqGSfRaqBjkTYw5wMrvPQqHIF6UbGkGDPcEJ4NJlCQz9S5osI+JYh7U1ux9iCKLHIbMdq+pH6ZrdDvpWcXLi1M2xBDOl/qznSPAcVDLR0otVxVPIHzb46p1DN8ADbPMtQ1RPZdjXNUwY/cdmTugVpc6FgJ3sWxGkdfzkkgoey7ah2HknnNvPtFuIfueS0tzip0rEAPwlhoJtcm2KkfHEAA3hXDJe5ZHyLkTDfWQcA4D6JcAcJtjBKaXEmGMdwMfzDLVb3AhLWx4Npk5BEdKiQ+y8kfba+SUauBJ6tLtKyjBbuq2HwHpDhLzIr7wqkvrkOALCvZfBcilWTADlclgYAM7iMfpvV40iff+QGaBaSwUNpZq41CmDsCRfUKZcKNDLL8quA0Vu15BwpfMSsXUQJDN+UsE9us9tkmq4Ghn4skCupZXKLKrbyMSYv8qsHfsYM715N9ngNO/Aq+n+W4djVJNLR4L+a8LmGMjHO1cL35GJPPFms1mJDrgj/xMPqv7rqlztWK7PFcF7kUAYAAAN4QpnDhr0ChW3BXNugTK5htVXJGGbRqFwZNHxj4R/IwPJBVGuq2YEWYJ26Xx3d0CiAiPrv1UDwpjitSEgk1+D+mfNLt3vBWht5BWl/PuWEQJ4BkqdOqAyiAwqQ+AfQ/LjVeRPp5DXUjvqgzm5utsueWgepBRoAZC/lJott8bzBqfGJAJDybcTwgi3sTnL4EgCAZ/jhQHB/VVtgZJzcnwaAxBp1k8De6Zzcdo+Jg7fRO55wzZlIb63LqWY6uW/A6cqF5G5yzLOHWn5Nx+BhYuGbmXO1C2nE/9gWQsSyezVwnj1NY3uCp+3HB/9qpwHFyicphLsDgOZ1A9GB5QQ+dgFpNivk2OmqQJxNLXIopzOQZ4PDjoRHgILuLY4cTFQBbuZOnPAqUa9chHPO41yktLYSyfkCGxYsmDlx6JxzAvHpSvhyrPSBYHqXAL7OVEjMs+KTzcbEBV4EFXuHrfBpG/xV6bGO51DwS83kbhS9g1ylF0tRdLfPkH1AJN6XWMq8KxyFz6cAQNLXXIQPolV9TRwlizIBqq/iKDyWVOZ2lC7JguZHUXIuJfYolyvKan0GZW+ilHkZ5WMf+FFW70OppW6DnSVVKbWNk7jgo1TFL5X/1zI5/jGjBL1PcxF++c0qWuOg1MZsoF3rxXxuwkt33pTFAHyHJeKLqwF1rerkD5etXfnZrJoeMO0VFMq9IwmUdLlcDKy1KUd1Ex7Y+3BVBlfF5AFfb9u78oHRjXzgOABWUDggRgsAABAvAJ0BKlEAaAA+KRKHQqGhCbznBgwBQljANMh7F5egWaPj89ZeI+F9Lp2Szpvuq9w3nNeYDza/RT6Bv9A/xHWe+gB5cvs4f3z/mYSB/Fvor+OXe7926NTyT7Tctrmn/T+Rb7Sfcf6X+4v9a9ru/n4jagX47/Of8F+YPna7RKu3oBezf1f/S8ZP1R/135HfQB/HP5x/j/VH/KeEJ3v7AH8d/oH+x/yv5T/TB/Hf9f/E/k97XPzL+2/7X/H/kn9gn8m/nf+i/uv74f5n5mfYr+ynsO/q59/7VrWAsYTv4+Csa8dZ697u88RQMwxED/T9imXLwCgbj18HcdC+V5hoBJ5q5D2RPcFem6nFHw8TWuu2HjOz19ZlQscCwYv7YobaMU9RjJtl14eTxAkNgkmlpQa+k8ks0sbb4L1Ect2z7iNll7mrwFWtlzn53Nrul1kvVqLcHdKx23INg2oe05hxS/ewy00eEjBUYbM008OW6Yd6MWqN1rW7gz85dkHaimz62AAA/v+PyLv4oLHyuJ7PaOrQATWKCJtm/RNNUrzng/9+PPRFcZFEpcRBdhKlJSeycGEODTwax4R3lkE+Rpx6Q9WYs6NgZKXLAbkA2iC98gXXmvhN2c3JDn/B9sUZgGIKPQc+GVmS/e0F4NfTH/SbEVt/pOf70czNHShmycd6cMBLiDg8Fr/w45g/WEZoVCvWI+3nkNsW/xAt/Uug1d/sIpgS/ozTruUWtocagi5Yywjc/yf8HV8fMYTcv5RfUjIy4jdbrl6B9WOjPWl4HUNihaordROs0uLAuXuT2CBzPH/UfPBiUCgI62SeXhJ9wDAdTcr9AKtVDhAraJ/xAmaihseh5YYvQT0/2+Vx3bqI1QpkN5lQ5q81wjF/CvhuPGef57dTvI8TYXmQjuusXbsAkbR5MVSfBdP/vvg+DPyP/Q7ffFl48bZ6nbhMzFLfWn3a4fy+Eb3ALGXrfc1RVzAFbVGx6PmSeWRzb1DW/5ZViwOLEARCh7TYpMD6owS8IzBDGuREWaC2xgSIKOUj/Z7zEaCXthUiRjeb5N+dfMtftMOT8mvK5GLUu6H/c3C40ZTg4hThWidOSbUTflu6N+rlabtPRxOkgXVzM33VB+KE1Z2K13SM1v8EPxdMoZQc8hMhPFzfREB5/3Iz4NcimxLjId1QPZ6lBs0bk1UqPuwjvAb0cgDvGzbuuujjbGCXuyyVDdTstuUTXNTYPZSVYzOJL8IQcZHCZLjp/lytkYVqnq6xZPSd2RZIZPao7CJ+SuOiY227G25tiqPmFdoNhJRg80hgqU9nEcK6euO/4lk7Vr01s3IRT8dLs9K9oTBCG7PYBWJIXB0TVz/ZdSsB31es/LrLJU+8o/i6AP54GhY24/L+aI7sc/tLLj5xOvQuzm/Pr/7zKOEZcG5+3vF9WttCBi9LXFuf95F3i184hZOkvuqk4qYvmqQzqWSQYms3IuN+qo9Wek2gPU0C0KCdXxes9sNSRWJoxI2dJ+mLV3aF88G8mzRE5fEXQ6t7eUJnkHx+9pJP574P0PPFtdH+JHPSCORmPjZKuCflXXHMV6z4nT+YXVSsnn5r/jCKJncbkvGDZGNeMWmKYT+wZwVYJ/DroWO+4SWu8xDJ7XIPcKzdjjm2tZPiVVjAD9LT7w8a9Iv+8ShJKCen5rc4D3wbhWnEfRY8Bfe3P7mHCUZrsBa675BMPzGBGRCyc4yJAOsYOjaEQbQiE1wExqaI2S141+WOuUzG4zsJItgguyqB335015hxPG3jXfgjsv8rTNgUe16nNc/tfHUgiKyIOHk1RNuxm7DbEn5Q3Cn7FI0Vpg/xBF4aZJMiZ8y3gtBweLIqNPG+8OEvurnZACA4i19KqWwlyLWk+QleGam9tRhRlQgQ5QBfoO08n/Cyr/Zkwb0v3vCneefapbpq8oiqVk6UpKo3sH4XpGKD+qu1zEW4P7taTQHwDNLEL1bftSRpKDHeIdc3mCynKjD965p0435fwluvqnxL/dSdKJw5eS4vBaGzxKvW06SvQ5Oa5LIJO+Qng+wl2cIQHRuD5kDFMP3c84sY4BaKhB6moHtk7MQdjxrpPnjrUCPb/BPmXYzed9b/7edJh9qWisSuJbNWJVs/A/lkyl9ImuigGYWiPX/6jfP6HoZQ5hKnoqFbHRRde/s+beaYOY8BBRjY/TbWt/MLVhHspZPxHVVcAugagMnhRPxIk/4sH2TMFMiIrdY73nXoQ898yb3qTZ1NaqzA9IcfV/XbWfEbXf+Mgs7BQYhnjeRxnPbp2Kwc4rFhz4N39mU1c500vkshmK9IaBPPMt8CnkM+O0kLVp4tuSDri3II/wW7K1oqy/kFZfAR8O3wDlueYgeOwV9oN9hpFLNkYxj5nkSm1Down779foksYdT61H4F1xcOFrGbja0JDrU/OXafZIRIb0Bdd7Z+LSiTfGlf1IUi35fUPGq16MamiWRz+gboAjDAXivpaqRCePxzjWFvFdwiZE7GH11nT00KdFGBh3yNkKBtxIM9raOArttGau0GIi+S5tAbX7DjzBabvTxOPcZqLcITVUyBJneAv2rfouEShrIhPUXhK/l/SBHhzDsOx8a+ixrtzAugI4zPNC3LrByDW2AC24dAZUGYx4qKmIdejhY2wiG23hYo4U8QPa7IbDHAEERmvOIi7UpS0RKp87Rt1QNsKQ4RDJKSj4o4aHX6ePKI4MMTTeN5avUd6DYqljrCeE+bBS+eXGNmExJM82C1UxBOp//4+lOWLnmH/5mFxEtOxTmiw0uRP02MLX//EfoTCrkNglPMhNGCmmj8Y+TwZP2gZd/kjANw6cCYYNEFfDeXEy+yQPp4G1dRnM3ULEzxHxbUVoSxdCheXVK79vk6+ODKz04AHC5ryA91DCMqhYqBpKTa5UKqff7KdmEWda5M+CynYERliDOzsF0fYmzLg3qggGrHnvkTKlul0np7hQj34m/DO6oN5xgopc2jS4NIKsoXNM5Gk7WkQgAvuIr8rjTIsm+TeHnEskxLCgc/Ad5rc2P2u7KsTWw0Uug6wI6PUa0z2mqT5+MgWa0YydKUhSv71RdyExo90f32zkOKCPNzLDdzIYmZIKMfou1LaE63rBAilVOeABpGm7wak0IX4UI9kq1RjgZ757uH1IkjIE5/KPgXINjzI4oxh8n7nWbYN2YjwSURE+fXYHl9zab8hMR03Ucfsn88II+S9NtwidrHd9FJwfGj782y8RSetYexJaP88/lTgxROJaP+4Vv3BIX4lJDkHQvU5jaNza44xXhpCgS2HqtHff8sWQ8FYv4gLURRpCEUnpHhm+3Fp//YLqWqX6C9XJ7VBFV3pUQPHZXoZrdWpXJRDMR+fwDAjRDWXDjOPzRfGbh5d2RuF61Q5Ig8wgeQTnyRV9dIOVfuiMgkOlP+HcX5Kr7UYOaYCjIHSusBaus+kgFOLF47O4zxclY/5FysSYHm9o2ur9m4P4lDD/vGf1VMf5YW7OT0ojz/ubFtM7T9hi2AZhRDa4uaW4AALXTciFONJvqM7WPuc8ohTcvHpv5fVJkO6Bek1J3Gdp4D5yXHc/Kkf/LKKPrE/wn+f/3D/3ZaL2JahSfdGyYUey5TBgK3Q/BDSf+ljkDsT2fdmx84l2DlywMZQzJYGKtpeZr+gKh4kz3lMzY1vTDtIv89eeg2DJ4W7D6Yr1SXe4sMZOSLp78rWSh/AylJzTZvv/ZwNfc1ib1BouQq4/CtdudBTimzrZlm9KW1p5l3jCHCNXfMmEKdE8qWr0EoP0D4WvdeDSYEn2AeTQSq3tZT7ja4DCzdHZtUnpqYb5+zlCq7Lg107hKvgJkg5AF8HUnYAAAAAA==",
        "w": 81,
        "h": 104,
        "cssH": 52
      },
      "conducting": {
        "src": "data:image/webp;base64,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",
        "w": 102,
        "h": 104,
        "cssH": 52
      },
      "happy": {
        "src": "data:image/webp;base64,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",
        "w": 102,
        "h": 104,
        "cssH": 52
      },
      "sleeping": {
        "src": "data:image/webp;base64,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",
        "w": 62,
        "h": 84,
        "cssH": 42
      },
      "error": {
        "src": "data:image/webp;base64,UklGRggOAABXRUJQVlA4WAoAAAAQAAAAOgAAZwAAQUxQSBcEAAABoEVtkyFpimxW97B7Zm3btm3btm3btm3bNse2Paf6n+qqjIvqiozIPXsfERMA/+MZxzLn4L+nrlIltqr/95xym5Z4o4g4tFAo+SmifnsRe1b/CxFRHxpaeBYRsfuAuCVr92DJW0NreyH0rnWs2KgDSz8T2tovgcEDGQvW7sXI+0N76FKoHymTUms0YvQtoQMwWj/mCC38NxIvCe1LwOCyuEj520g9MrSVT8C5g5VA7IaA4m8XWrpAwfHdBXabRWpx41DlMAl/qGar+QvJ/lGh1Wdp+hrFpK7TtOkVQ7t6NBxegGmJUaRPzh9ao2CgT2S6Eg319aGHXQP8IcmS/tNk6oRQciPXoLAayyoFA322CkH6bwO8lOV8NHSXgNLXmtRnGFI/mjRlIjbwDObWYlhs2uRxFeHUGeBFDIdog+IWEH2TyecxI/U6Gv7iEFacMhiuNUrVGRQPBWL8I4PgYKOFZw3qsxRYYYKGbyqT7XyadwSQ1Q2a9nvS5GpNezNBg3wDbWpxA/UhkvuWBdOtZkh6H5NvSd6+ykid4lHwFoPkHxT9SALMk3cGlE8ULdtO+bwMOJ3XNKE5Q6scJLQtA7zz/URwlyyljGb2Au6VuqL0vgAxZ6GD79kgV6GgZjrCvzjGBpuMRmDD0Td+0j4doDs58NbZlwel9FMpENx2KoL51zxIqv0LEoOrgmzsQp/PPxKkk+/ytZeJwUmabXJhMXUn8t+ipBbpExhdSOp8lLxCydQ2i4yvKeK8q0XwyyqJJVyU7c9J5AaEWjMS1aNC9WmJ+V2hP1MSuQmhj2MSTp3QeSCpnpEprCGSeVemt0oi8ZiWCc6T2MhD4WZH4FiUnl1I4CC5hQU2LUp1ZASq+qTeiAmo24X0niC5/DyZYDeR/KQMflcmsV8gpB9I8C3ag9LexYor8Q7Kz+zMdYxvAX6X5ClvQRunFuE5NrDCW4PnGbRS78GiXrdkCxZ4yA53OZ5NXRv0k3Ge2LW+mB6/owyY4wd8P9g7oAX8qxZSwB/PVS47IuAuCMIbewL+tkKx51HyzUXiEs5hBRHduLjAgXUeyj4A/OpWH4U/j/OB84rUzFoC8LgUPpetjXMlfhErdo0+OT9TWYcYIuq6FY0qNt1yvaU2mLEB9YkmuQ8DXZwYRzv/zNESz6LNU0vTtves6q0kqTfR6maHFG+w60tFSrdZNbcNkFMtNunn4rRYvUXew+VAV2/bov99bOsEmB6hLenOAeOCI5Z8HudQV2o7HgfW7Kc03Xrri60TxUAH7jxSsCsPLPijJhTuz4NKLbjadntstNTuLuXvMibIveSX0i1bx4AYe4bg7Qzs2QNbi4he61k1QF9mMMK/I8kHULb5+aevWwbGq37rh8bOTsN/0Nnt/e6mx1ZRYAoAVlA4IMoJAADQKgCdASo7AGgAPikSh0KhoQl2ZrIMAUJYgC2+4nNhI7tL4AcpAaHtqnYeYNzgPMB5rPo+3lD0buly/dX0gM0x/h/4Qd+X9M/HnrZO9/sd6wTpH7Pfbfy05Dd4z/Jv81+VX5b+1zspK0+gF7GfSP9h9t3oLalneP+we4B/H/5n/mfy3/qvx5/RPAGoAfxz+hf7v/Bflv9KX8Z/yfuv9pX5X/cf9t/nP3i+gL+Qfy7/Jf3L/Jf+//L///6p/YP+x/scfqwId5gqEkt1W3oh9gbi82Sb+GXXd5qZdNfaP9NZB9YPMA4SF2sshZQc6U5/jXg2Yj/Dcz0+15R9OhACf7Tnid47euwcXPD5Eqo0MpzOS4fnMMFP8Slz1HDkByveUfXQytAph1Up6YR2MhgAW5j8DlZTn3DGgeYK9d2PiV4oYfM+KKIxSIeozu9GUJGSOK5PCqB8mhjmCCAJu+grMAAA7yv/ON1XowF4MQ4vinf3/3QgJhnk/IolDUd6t90oeNr9kkeGk8QMxHNVeqyWsaTjMKfSSwexC90XttMK+VVGMq6UWinMxsGCdVXp/vF9UhUqho6XV1wRWM7SYZg/v9aH4zqU5eXvvHSsUC+qeb9SBCilWUbZf/aEm+VzEh4AOVpdXAcFfPmUyuLdFwnnFSoIgLg3wTqIzaaMcVpi2+oyZqT+AXyfL7k+QptvTDTuf38Ru4Zg1O6HYOMSq50gHbwJ5ooeQT+Vb3oLDXwTUV7S70uDLt+n/Dm+/SHe2qprmfgJvc62gNDeHq541b+4Xrm2BOopDQJjAWovYAqcbq8rX2PdafSYI/KzdcmMpLIGG1o3Xpvu5NiEwzeDr8e/Cur6X/YYRFhbeeoAw6fLxNyg6KFZIvet1IWNGP1sKpf0M/qSBCW60MR8yVazqkw+MVdChOQtasduMkwOSrboG1eYfWDrD3Sjn6tFrdGhkeTSTei/s8PpwUnbS+GAh04e1FJ6i+l2OmMMpn8Bb/Oyn48eb0zDSr+mibWwZufWPr+EHhIxzwU2cANyh5hbvo8Iljg2mBGsyzaa7hI+HZfPmBPjYxRuJBsfn3XiH95IZl7zUUa4Smvi4e1aW9MO12Uz+zIt/NwXsVsAX89+4/4dqy1Xryu9RKcQ0lSw7oMtRwiL6lW3VDaq03smTPQxQLfkfgkPTB//oiHcgeJHugRB5BOZaY5SP7208moJNf5wnx047aesmu0eeyegBUxiP4kNP213uF6XxKGpk6mUGpZqLA+vMyguOIMiSXzUE+/XKAwI9H7iiPKs6O+yfGk7+TzoayVKI1StXf6fOnW/pmhvXF7MmsP2ZwOQgGYdIn8nJ3YnkhoFddN+I5794MyLQ9E7T2lauRG77ucfmimH/rtZ/CxaaRc/eDWLj9bMT9yeHzqd7LZhUi4nlpo9HJtkUW/dDhQimUtg7/I5MeabphYtighCcAEaLCK3Pm5SvcKlNAwmha9tddgakPL+MRBSWJ7UB8o3C23pu90OZmxAiCUnsGt4OaJ2k7WU7P0WpkjA8CT07P3nZd/zvTOuU5Rg9WektVBHOliCbU+FCPcpMnZBwRwEG9WgaD7i0TQwTrvP/PVxMtjuD9K7WwFgWUR6+fpjqbeoVxJlPIABa11u3UMr7TYA4Lheai+lzVy4PexadpSbKNWu190MmKKYpaTnrk2CJ17j/SfceWPD7t+ben4HVa94XHNRgJL2OEg7nPYLCLXLlUVGOwNq5wl76fjR9az2z681FSewl8QENwLFdGqH9Yp7fGrwFg8UGbKOxRcRNBwslqRFl0F43lHShohCGBt3loMQr5zdvfFB2MD/m86cEM71sCDj7YiJSGVJvLmNuYu0O4Qo5e4n85IYxektOBkyHCKIbPra1Od8+aIhomBOriv1/81dGvkshGx8/shQlg6s58pz4OgaUZ+WbgLLzk1zw+L1B5VIQ+vKuthw5CZLGdQ9XWy7++q8YvgMpGh04wPkv+kmNqQld7Z3lmZDN46EtbP6htVM4JFeJR73tAYM6Nug80opKZo6X5tL3+I1/wwUjyRoZCbSzPCLMW8Go2BamzfFJSu/vwS2IHhhsBEW8+7YRybjdsFmPnnUdXvLJpNl0GOjOlirh2C2MyVOL8pVIywsOdtJPzhG5zvca6Td23s6vznkqi2y8kNcw2RqZJqOqywnpws9nLLxrFL8BPq+fnIcO0BFMFN7xEjB9K/GYCvNTCEhExS7F3KRYUa6dEPx5k15MqL9ESxgT2XZYVu8+aV2Vmyw7rgaUb4iNcbO4MII0H8tAMTuZ34RH2t4aFZlFEgf6sJE2oxjpClW84R6qtExC9tedc681GHQpQ/HbLnwerovhzbrqw6+u28V62ZtNKYQXFcQSkYkoqp96uBR9be+ENGD0SQl8I4uqAO45gURzWvR4NOixgCoNUOsJP6w93TDfftNmPj8Ksa159Bn5W+Asb+3Ek1/akJ5Lom9t+PE9bfgjJdiob0X22HatOKvvziHVwejUZdhjJfEgoRxrjdj1NFP2rjtSrv4d/hNaf0H/rzWSaGXCBrBePo7gL+8+HcBRx5YxS8/bSouBpj7u7M3mcl/lIIAuV8LBy/Pq+XId7Af/rU+yjlwjZF1TRXCVrqAlFPPgAHhb1CXWe9U4HLjFQa1MLcsERcTiVv9IWVLX2i2wl87UqwH3YkykEb/uC8AUUV4WIqWgSQEuFhwXH91gVm0C3sst6TaZS+mKcGN9COxswwDrkWtpFZK/mDX6eryfNojq0bMEsvIxBRQjStkehF4zsEE0UYzCQuCEbGrv+ZuBmvAgSNiRdtfgK3zfM3UkO8cqYPOb+T2Uvm/HFEI1e5NMXewJfC9NQb35K2TEbHNJpif2n4oIvGfhjKcSTFMqMnLse7o8L/STEDJQHbdRh1VtxH5MqqmNinD2YofAXOehf1VEauAEvkbrV4Aetf1H0G7uyB55BI0yyLcrebq0be5dvjE2XhI/85fO9BQJ7zymTH5k9bbdimGQmY169anNXeM8AoSfEOuEXbEdpykXM1e2kYqW0IOGJJDXd+0YMaQHA6jnCThtOeRhHqnM7JNIQ4MmEi9PYCB685BZet//m3oIiXzyvBcWih9dfUpav9h/Ffym9kJssGEUvVpK4Q25i1R0O8GsVKbIG/y+bEvz09Zs3q/p7vUc30Quo/rON2ROXtCQnZhOv9C16AL8SvnB//RtRVC69F//lrSZYyoWowxdtbBJ70NFLtxde+dKvLxlZ3I5Wilyk6otzasXtUEwNYB19In70fNP1cuAXpLaAS0YF7V6+untEn9Lf/EDq9AXwRGodbG47XFwe9wBH+7IpH/ssoyAAAA",
        "w": 59,
        "h": 104,
        "cssH": 52
      }
    };
      const PIG_POSES = {
      "idle": {
        "src": "data:image/webp;base64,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",
        "w": 91,
        "h": 92,
        "cssH": 46
      },
      "wave": {
        "src": "data:image/webp;base64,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",
        "w": 78,
        "h": 92,
        "cssH": 46
      },
      "look": {
        "src": "data:image/webp;base64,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",
        "w": 90,
        "h": 92,
        "cssH": 46
      },
      "typing": {
        "src": "data:image/webp;base64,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",
        "w": 92,
        "h": 82,
        "cssH": 41
      },
      "thinking": {
        "src": "data:image/webp;base64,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",
        "w": 81,
        "h": 92,
        "cssH": 46
      },
      "conducting": {
        "src": "data:image/webp;base64,UklGRoAPAABXRUJQVlA4WAoAAAAQAAAAWwAAWwAAQUxQSDgEAAABoEVtmyFJ+iOzOktte2zbnrla27Zt27Zt2xrbtq0yMiP+i86siMw/z9nbiJgA+D/Y8H08vfTeZuZLgT+x7aGXh9SU6swbWofTL7nkkkvOP2lca219Y63uRmvKBtGMbV/6z01NzL36T1IC2worF09lY59EXBjEHez3H8MKiXbs269/vyH9+nYt15yaF6MsP9eFrqYExofbBXoc/cKKFLfPbv35jlGVDADCP6P8cy6U7ZbB6QYARE+dmhEoybe9OyKoPczlsuNd0L6TyveC4JnrOSrNL/ksi9LWPZoLcLaQwRd7/MnRwy8HwM2BcjyHXj7UCK4OkPP4FsOdIcQOVrtzKTGrv1PdRKbgcfSJsn/3Vsmxt4kdrnc4Q4jzFbxCbFoAAIyWzqM2Ii7sUqJJwI20+HkAYLydsjgiYnrH1PMl+uZJ/RoEADgmgY7WrRJF/xLKvF8BbdmxSbvUHYYENGwlc3CwDvbsQxt+HgPpzgs5kZ2V4BhaZmMNA4XhcxbTENc4jTdt8AumAKCfRQK3lzu8a85+0vx8iViqqWD3Chr8FIeJo426TTUl936pqyjfjkSn6nYA0Gl3KUAAVJ4jqKS7FjDoUCmo1X9Hsm8VMOKwqoYknVmBAvYUK7pE0DlU6nT8jqiiX5CuOcTprnVhNaFVhPBmp+eXGmq6Zyi95VD008IiNSch5e+1NsaUv6yZupqnSK0pAmB9/rIQlwSVaL+R2lsCoVtiiIj8u5OZgtBWUgdrm37haL8zoiBygBT/cxc6zwv4TcHiGvCx5aU+dngg+NgLzMfESaA0vNcfzOFqjBX+kG2vpkvCB8SCZKZaSfVy9MHvSr8+VKGi+C/0wZml7MvtJQqCnwgfWNUK7Ju1YTn9CY70d/QAgHv/YVLsShPpHxwGABCpA1l2Ug7p509ibRSOS6APbjJAbftt6AsBNdGp6Iu7y5SwZ4U/xJuUDEuiP2Y7qjD+RZ/MdVZxpOkXmQ4qdqBfHq5XwQuwiG0NqTj68ld4m+zdV3Fa6wMqACr2IIr1R2g1MVpfa2qqdllrbi0DiBygdTOoZZ37hAAAwvtJiWGKnPX/SKU6ugT3kpoTcOsIQekNcLspTsic5Jo+jdCKoGtwiSAjHgX3q3aT2VzuAbhVEBHXgheLFxNZGPUEDI6TSI0Gb7Kz0wT4jcwjoN2S995XBnhWuy7rtWnl4GHt2J3e+rUavN3xO9NDP0fB64EztnjGGgUEm5d7JVFDAc7zynKDREtMlXlg6R/rC/mBkWA/FWJ+9ODbn3/51Y/v3Xvlhf2rdNY34yQuAZpTrALmGwCMMQaOkQNO+e5EwusK+AxkjRVOqyNE4DbhdIUUvOn0FFAt2+bAJ8ud4pAfRgauFnZzwnIdE4ixPYhTi+hEp2Pu/p8EPwPktXfyy/o3fz9/JBBu+OkWrfTrLwwFEBpRAqAb4DJWUDggIgsAAJAxAJ0BKlwAXAA+KQ6GQiGF4tO8BgChLEAZxgFA+vhPNPrP9a8g/XL0t5u3MP499THqA8wD9X+lB5if2v9VH/O/tJ7uv7v6iv+R6iz0C/Ld9lT+2f9n0wM0Q/kXaR/W/x6/ZLzIfLP2P8c/3G5x7zP2z+9f2H9oPVXvj9/H9p6gX43/I/8P+WP5ge27tHQAfkX9B/0v5d8y3iAfzT+Zf4n8qfVe8DDxf2AP43/Q/9Z/X/yS+lT+b/4n+L/J72s/mH95/5P+a/dX6Bf5H/OP8v/c/8P/1/8J///qy9n37K+xt+qn3/lH5G9YWJSUS3j7Pldm3ZYUbSOjLaPh6uP46Kra7xfJJouLtEva28uMg70GD//5nrZmQTAWnfDkSzMfuz+BVPc2AOn2wWLerOY2Q42lP989+N0DvlSI/qE37g3IaD9fQDuYJozvlqwvS88Wptt3CJh383S7aUk+yysURPR+WxISwO09iq4XbsJHGuH3pAf2ijch7/pBdbJAZzmCNo73iQcRB5oy4u8gJJ8f14q4+tGIAAD+/610MT6EAigzfX+PhSYM/h8JY+YBDf5pInn/9LDzph0szo6XWZh/Zm0VF8l76xbFBDnhrPOxuSummwahABN6KdMp/cpUfxCiRIWDikbVW/deOAVZlUiZcoUttn9DAbiufEynLU+c/6JX1knsPan0hQZrwOq0/opIgPI62WJ/+0ENaN/BHOhra6SPw60G7R+P1Ycz8pVZt5kutT1rd3iEPDUBe1d5YyVEXeBj6zX885w5cfiSSm+v1wtA3UIB30tYDS+wHhbTi+wuZ77etDl4WPFi72HNfy4Q/eCffqFev6iiKPSSwzfPcCrZ8/F02JkkSQlEA/AL4wwZCb/VVDiRlkbR62lpdSljvwQ7qqQGfil/avhxe4COe9rv/iwGK3DsipVQa+BQwiPdQsJ0ShivCNUfOoaL5nZAtuyd61JOVIolAWnhMgHpIjbh7FGvL6z4hTlBHGGh/FUGhLSYT5FIql25wXddql/T4H1QW5yIs3tMZs/iqwF2zhcoX+l1f/GoCuR39LEafq4CyG7YTLlrrPvceYADCnnMMAL6gufQ9EBz44jJJ+VnlLft74SZ91SK8QP9jkpUKKmlhceyGnmkZ9G2iu2EuRnKCCbAH1I13/o6hTPKWqKGvrQ996IFiic1sTVF9jnctFPgXkubtxf8LNf+99AhhgpoBDm5s43A7xmLzk5yukTTpBkH008tU2i2/0zLrRMP8KXxjSc6obvjTy97t0XE5pc0UPNqH69AHlSTI1SjrGcbZEwKfcYFOHaItPmGgFZZtp52mKDuHXuhfOEsetPtuFOcORu5UWiqEce0d4LOzSepUxMS8RDxxm/zY42N+EmL2EEjdgYkToSJmMyxhqGHAFyTt32JCvCSO78HwTzzjbNDirseIzcuEciaYx2kH3WByVtzDqHhA8YEXOm62LEcYw+40QfvP9dkLG4ayeegPU4TZwuXMch9ia7FxzASvpqop0fpoDt8DCIQyX3rf7Ta/ilH+Tl0eRjlRSUHcLjHVDyQEcllNrrMeWjwKOHD5w/0YqMXukNcHdKiDUmhgz5Is6fX9J81lwOvuS+pGeR2kn+WP/P+cUXDm8z/L0ChOMT7bEi9mqcRbrP3XMdVG9JGLm0Df5AXWpJmn05cAbzGRV1blzPPClMfVC2L17EAeitMpnSNwboKBUep/wuixF2KhNjxLBJtnNYu282r1A5PDu05af0Xvtf0S+PvAwxGN/h46YlreGKFLZeW85TALSvKq73hPY8pnaUd6ZrgEElRjc17BaSb4Wr2wRKJkjqReuIRx07xA98a7RTSmkCK4q3DuYNQB2xrvpt5BkUnF2Gg7FulHlDHdzgkjdE/2KUgKOT9VEXkH8p8hQS92Zbt6aeuMJvd0wKcPTBOKr/boHwduI4wbpU6SFQVqlxjVZM//xZnMZqfNTOIAOQYtIUOKHveU14gNYACnnEzOmvyasHRIgQh9mX4sn/BpBNxki2FYchyFdLZqcIA9AN9EgD0FR9L/iAz1Kr2XbOLheR1Cj5Mv9//nJGu8e9rZbo1j6GvKapThzk0zbxo06qXE8ttilfGM/wjC0E5mC4/kGS3YopuuX9+fGXEvQ61vUHR5VwG/0SalO4DpPf1fswPzNCS5RHgQMn66sjpwe7ebuvTV0Y8yHHUqkF0rMI2GAUaeMI8RVqbMQFq2QkuCx4Oz/NhzhV/7fVEyJMAwYcZNJmS9JnPN0DPUyX5fAvC89kyqwG2iO+61caaHSzBA64AwMgvj0m1A48BMZFJFOSktRUrKmn6PdWI6vZN8rQDpqjs/9759kjF8oKbadHC5CB5T8lj0WY27j59/K48YdZvbOqLXm1LVkBM1Lf/cdHa16n0FD7rlp9M/aD64Y2W6aWfbx8YCPLasvf/5++UiNXBgFhElnxma4KiH/GWNcc4pYVZXgRBbdLs3zj4/W82Yv5usA7ily0P/6/kpf2OwZQMp13/jNQ51RC5jX3s6iBQfxPwY+OU6mS+wwbsEJKafHHCMxrqfEBa7D0pITe9TqXE4X79zl6tLNsvWOfdwca8Cxvu3gAL/QgXjgUsXZ7XV3s6I27wtHLMSX41FIZqFTVwb6NueoBcTmCePiN6uPMGVR5zT3PFz52JguWfKdswfjXuCIxkpFNLeIS3tW4HRWV9d5w8CfCdU8Ns5A+cehTmgZs25r+HaelxiTQxLjkVfDyk3qH3+5NWzI67QK1V9errDVq78dfOUf9CJXP9tNmCtVBhdvHtOG/4r/BnAti4Sf/46vOgwYFOp//7K5f8kyGQF9Y5TxaOnyR6ZpZ+VFI7XISO/QFkjjkggAAAAXg+pN8RGm3w3PoX+ZNKRxHBqgTcdBDPlH6fExKE3iMrJ7SJIfspeLGMHH26TKTf6nb8a9ecbeuFAGHXPHGP8PJCSfgdT7C4/yTz8hM13D9/iV+AbPriS8Ug5MI7Ol1JQBiUGYalg+OTl8ZTg9zHmGD0HQ+DnP6EzkkYfrW4i+8lSeEHDhArdFka+FJM7WsDWAO/GRGOBEzxMWovW/kBO6eK9HDsezLNNCBS/vAjsj4F030YmtMUg8w1PVZz1oCSSgX67zYpxCF9VMf1TRwFM3ren4DcNMZ2yCu45dGMAvsV1ld9iaMxB9IXMJuzZk8sk2+wJxJltsdjcxgg7EqrbYmmmu8pvzHz0Do7qpvJLs6k7r6MEAwDsgpDuajKFLOLmL86KFNYxQDEd37PUORgijkJU/wFm+cc5vNJGmoQj7BxadYjk0bHVuswbu4yo8VZAp5ZxeF/BMQsau6uLfBwoAEX80RugiEtiatwGf7z91ZqegGKrUUMv85+7sIuZp67shRT3rUbgiG5+4Vexf6ZnWJIrtDwW4A//ISR+jZ0UW0L4f988dDOWLY914b1vhNYCw52+ISIgy8K6J+gp/+9RxU0nTG1saxJDFr1qnmP7yuV0Ph/lIQ24Rdvusq5BXmBQIWaWUG+y0fMpcdvtrXKx9o064Wi5MPxv05Xruh6aIJWJMrJ204vVcz8YzZh2f20nejQh6zjk2JE0LDLDyyEz/Wte3FWBY7McXiuSye79t5Z0WOtZopZc6Z3uV4ilR0CaeX3zrvz3LU9CgQ5wb9A1z0khD1DGkSeIGdkSwx5d/uXI6ENdQmrrRB3xWTAi8CQeCWF1z4szoEFoHKOJ+77stWKcqweIhyc6xCvLxQAQYloYZKdRq3x194VEJVwcFiRXkYLh4fJgTXi0aHxRRwlJcZs0dJeZEEPklnxC4pIAAAAAA==",
        "w": 92,
        "h": 92,
        "cssH": 46
      },
      "happy": {
        "src": "data:image/webp;base64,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",
        "w": 83,
        "h": 92,
        "cssH": 46
      },
      "sleeping": {
        "src": "data:image/webp;base64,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",
        "w": 99,
        "h": 62,
        "cssH": 31
      },
      "error": {
        "src": "data:image/webp;base64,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",
        "w": 88,
        "h": 92,
        "cssH": 46
      }
    };
      const TURTLE_POSES = {
      "idle": {
        "src": "data:image/webp;base64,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",
        "w": 81,
        "h": 88,
        "cssH": 44
      },
      "wave": {
        "src": "data:image/webp;base64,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",
        "w": 80,
        "h": 88,
        "cssH": 44
      },
      "look": {
        "src": "data:image/webp;base64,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",
        "w": 66,
        "h": 88,
        "cssH": 44
      },
      "typing": {
        "src": "data:image/webp;base64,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",
        "w": 84,
        "h": 78,
        "cssH": 39
      },
      "thinking": {
        "src": "data:image/webp;base64,UklGRvoLAABXRUJQVlA4WAoAAAAQAAAAQQAAVwAAQUxQSM8CAAABoERrkyHBimyNbdu2bdu2sbRt27ZtG88a2/Z0V2UssroqM2LOW0fEBMD/T3+qCj3b504AEEhbbfTxu2/w1b3ro3MkFIRSj39hoQz/2qH1zvc2RpXf/x6VXlDJ+6tE3c+XTBw5sFBsc6n/RMPff6/lNyRmS1OI30aGzKR+iQTDA4WRMhYFfJ/NSAOkOcRIXSJXQibyh2k8imuitkUknoFE15Dml6L6/NMlEVzp01b3K1J9nVpXyr+QrN1Ukxhp08E9fj2JbiLhF0n0FA1Tssro6YCk2+qZQ6uvnom0huhpSGuj0JL3B6mbQS3xHpN6GkMLjCT1a1BPzo+U3pQSWsQCSvixt18HpL9DCSOTYuoQE0mhvTuJhri7aKE8mtBT/E0WMZS74nqIs0UieTnR58o/xUaGX8q5qvEdWf4Sz0XM88hTDhXR6lpM8EW6KKGryHaUcCryg8+LNE5TkK/dwekfRngx6PCQ0+fM/HCQwwlWxwNKC5vT6+RKyrecIiWVFO84yQ5KfZsTjlcmI+u1yhFevyu3ed1TXvF6oXzm9UaxfgI2r7s/gaPKB15zlYes7KbKPlZfsykDJad78ZUCYU5rhJLgGaNwRVDFSkZ/xHKAot/Z2J3AOXiWzd+JokBzm4nVAqLH+5fJxdguoGWYxZfS4DY4OsJhj98VBId/ovetCngUeW+Q2xDwApDxJrF/0oPGibRuFgCdNW1Cke3pQGvK91Rk+GzdGKA3+DeRL/1LxgTdYgaR32OCwfKWl6/3/rt18+F3T8uEiTh3vQyKGQgG4q70NAKMDpEeuoDaRXqQ9cxk/eihmUNV28PXrGZ8y9xFSjjktzz8FTIDKe+5+pTSIekbD+PBdPm3bnb7HAIH3D3LZAzKXLec7H+KgHOpd27eNhPmIF7VeZfvPHpwpkcSiCoq3ZROn/YWFkDTH4gdyw+uU3RbffnKyQm9sgVAKwBWUDggBAkAAHApAJ0BKkIAWAA+KRCGQiGhCeUnvAwBQllAM9cR85kmiyNw0M9C88wDnV+YDzafyA93vlAdbd6CnSyYCh/Xe0P+1/j51q3fL2M/cLdbvIt9j/s35U+aB4G++z+F9QL8T/j/+C/Jn+icLblnmBewH0L/H/lp/Y/2j6Rvq9/lPxg+FX8s/t35r+rB4N/FX3AP5R/OP9T+Tn+3+lT+C/2397/LT2v/mP91/2v+B/cT6Bf5D/NP8b/bf3X/wn///+f3Y+xz9wPZJ/VdETwLQtaaCgznAStkptaDf0M0pI6f26w8P4Po882a10k65YgYxPM+gbsyM7Cd6C6AVS8u9d4FnoRzK2t4PWugcquUP6oNfhUzrXcOxiwYMoyiKWRZCld2wDsUvVcP4PKuw3z+q5qRXWdC0x1UdioOB2g9NIY+x6PSU5npvjpD0xaaLLJIM9I9dHgwAYAA/v/WufmtqYTp/huHy9/+punObWYpVpmwcFVMZaMey8d16PY5//UT+cuWQ/F2B9XXmkHP/wSl/OzvIKc2Rx4u3vspy428dkkBynAJV/nflZPp/dsvYSWCnCNna/spYBpquqMz6XS8d6Gdu3ojaZPPH7bK8uBBU/wVb81j8/p+35Uc53AKmP95RPp6RaeROGHycC2zH6MXMf/DS8MsLIZlXzGHJZsBz/xhcPr08+1pb0xdpFy81ztPrrtVtq9LSN/PdLf5CWWz5nMPJb7YtJkJMBNkVsE9RFhxSqtfqdTSBXLeSsHYwPBN0z56JJP6GHuQHlTd5DfVknGxW5T6vscVeh4iyHzbaREGx8pMMVFZ/ivQcg1VVdI9zoMjxrK/SvCSZZIUlqH3wxhiuLrCn5IaDT7jo/Ef49/AScibfO+iYNZ8gPmL2oA1o9llP0qbWhWbGNTf/stjWg5CR7P4x5cQLd9JgnTFVecXhoXPKnoPPMtVYesklmNaQtJGft2tCk2PNvc6b/CZ5NmUNbZLrCqfSyy/UdG5aKVmNvcgUOqoQtFIZ1Qt5THEotXRU6t4du2QWmIjWgPk9+RsHg32r9HyyhizzPJ0qF9DAnxRCLsG1IpGYsTgtxXOE9aiwms2p0t0Q4ir029cASAWV846Jk8hNs9h3vAZR3538r2K5NmGklAOKIUdqPPVuXjs+mROaLb1XEjkxpjaHNmSb1clr6fPrXI1l1LvXh1HJEaEFiSGINDAOXX6Y/0CQW4tRgoh9Mv/MOGfCa9VHcwciG0PkMWgUw02xfzaqTxfewTSAZ1572XX6F3lufK5MiTGwNVFf6v2KSrh0ckGJesIklYIrAJflD8iW789bfbGIpevdGAa6TToj8oqbeATTVgJdj/OpTH13xby3OM4PyNlvTb/0cpVnbyayqs3pYlGHI2cGonTD14neMCillFho+TnMWbqu6s5McnquA0nhQ8joltUonLNoe86/mwBifJXZRqd/eceBoBSrqoNzo/9M6lghIuqIGpWeYU8HtdxwlpbZuQ226IkiaRk4705rCNOoBxV7MzHD0LLD81BmDWkjmo+OSg/QLDeRnBUpexHNY7hUpnokroIzRzhbE+wYWIL+xfuTj8itpVAL8f/dcuuP5Nf9oKId+76dEq9QZTcRRrNg9LoCg/OMSkC0VPSZnBAnj/Xoi8Tqso+3PbMnJNwnncdKVMPMM32i205XkLex9KoYrY1SR8p0+VG+zLdh48k7dAIbN2P/w9nw1lWB0gfTXXPH/xt/5D1B3qb07eFUQkF6qTDbAxG8tRbHRRM6vYy8kBOyRM9iVg0rtCQpsq4KptNDw3J18DxwM8MwwOeY6MhxDo52LYDFm/5V9crRAtkx2cyGULze8WtaNRyBmD4Y8vkyiCUVyAoA7sdzZrUXJ3uPjsOHrJrkVZaSiBZBAt0fN6XB2HX6u/xqKsjWTy6Trm7RJJoc+JVB8l1dCIoodUO/8ckrJn64ND7bSY+Dlr7njtJmyKx+bJDCozsrukXRprDEEDp7QehgYLUb66P7Q+j5x+o/Ay+FA9/QEIwfXJN9cZlT6f+rsuEKxkPbjtLkciSeG/4+0Ar60fakIuyJYwFo+Kpgjv5p6BT42FzUEpDWecwg99WyVvYOyFApYeZUCsPbxx9Hb/fxApJhI39s5xbznwOGSxQP5RzDWT91Nc8STxAy2BI+sFo6rzHJNRfOmqGrhsPGM+JMtid/fHqFskJUVWRZTazqeAtFM1Yl+shBKlhdsjBiBAcfM3OMK/E8ZGFy59c+OaRsoTIcIoCydjZulUdFhLjiENyQt7jiiH6pj1wQ6c5kifEEA5darfoT58n+YxPs8frBAz0PWZp+yhb9ftsIIx8/WY308qAYUyITAzZhSQ2oxlJwEZPkv0WX/cpmim3mNSLxEayXOeI+16sTn2KdxfnUMD+r0rl6v2n/1el5IHx6wTUud54uMjkgu//+pWrfMA1HUfzTDDEoCLyDLSfBBd7NQiJBfsOWevBD/fNRFnyA5+Hh5F4LJcjG6ziZES4HcnsuIxgjYrlYUuJ7tOO6KQwd55Yk1hiWv0eMDCTogaO3p8dxDcpJan/I+zLAbezoL/7nZxXOT2UJRk7/pzav2GNYE4WQJPFWtnNRM7SJGfB100tLLGWV4D/L9l5Xobe6BpoZZVrgq+GdBUVemzNzTJoJglLQu3LWa/ZdXFjY45N+BWX3ZDdMbpeml3MyS6aEqpJnKg/bbCC6XxbWoH5OrWMamarPAeDDVj3wKvlpYAy5zcs92Id/lczqiFnd27/znLjfdelcwssndRffZAjrOU5fy0MtBee+4lhmXLD6AmnCKLYuGVD6bnI2G1nGStbdTPW2NXeeUBGXR+qiAR0oUEtBM7gV1NVTKcqQUoLBLTJGq++nmDLMHRQ1dxrWXvyYAexVxjszzIt2dVs/O//bcjANYFVfxYh5LUFG2sMaZRrWk9Eg2N069U8OEnTR7+DVGIK8Rz9FCujHMPVCqYeJCtpbneFXU8PIQtjy+MV0JoILHVKZwx3yEkBJiUjeZBAOMLq7hRcPfPauDe0RdyHtRgh1gIb2av/VySVYEF9QTQgbjCjLsGOblP0zCHfdEQAAAA=",
        "w": 66,
        "h": 88,
        "cssH": 44
      },
      "conducting": {
        "src": "data:image/webp;base64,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",
        "w": 81,
        "h": 88,
        "cssH": 44
      },
      "happy": {
        "src": "data:image/webp;base64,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",
        "w": 80,
        "h": 88,
        "cssH": 44
      },
      "sleeping": {
        "src": "data:image/webp;base64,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",
        "w": 75,
        "h": 76,
        "cssH": 38
      },
      "error": {
        "src": "data:image/webp;base64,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",
        "w": 82,
        "h": 88,
        "cssH": 44
      }
    };
      const COMPANIONS = [
        { id: 'girl',   POSES: GIRL_POSES,   ACTION_META, EXTRAS, extraOffsetMs: 9000,  slotRight: 68,  slotWidth: 52 },
        { id: 'bunny',  POSES: BUNNY_POSES,  ACTION_META, EXTRAS, extraOffsetMs: 15000, slotRight: 120, slotWidth: 54 },
        { id: 'pig',    POSES: PIG_POSES,    ACTION_META, EXTRAS, extraOffsetMs: 21000, slotRight: 174, slotWidth: 52 },
        { id: 'turtle', POSES: TURTLE_POSES, ACTION_META, EXTRAS, extraOffsetMs: 27000, slotRight: 226, slotWidth: 48 },
      ];
    return { ACTION_META, COMPANIONS, EXTRAS };
  }
}
