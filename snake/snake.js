(function () {
  var canvas = document.getElementById('screen');
  var ctx = canvas.getContext('2d');
  var controls = document.querySelector('.game-controls');
  var help = document.querySelector('.game-help');
  var GREEN = '#00ff33';
  var DIM = '#046e27';
  var COLS = 20;
  var ROWS = 20;
  var STEP = 0.125;

  var DIRS = {
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 }
  };

  var keys = Object.create(null);
  var alias = { a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown' };
  var queue = [];
  var state = 'title';
  var score = 0;
  var snake = [];
  var dir = { x: 1, y: 0 };
  var queued = null;
  var food = null;
  var step = 0;
  var audioCtx = null;
  var last = 0;
  var sizedWidth = 0;
  var sizedHeight = 0;

  function pageTop(el) {
    var y = 0;
    while (el) {
      y += el.offsetTop;
      el = el.offsetParent;
    }
    return y;
  }

  function fittedSize(w) {
    var below = (controls ? controls.offsetHeight : 0) + (help ? help.offsetHeight : 0) + 48;
    var avail = window.innerHeight - pageTop(canvas) - below;
    return Math.round(Math.max(200, Math.min(w, avail)));
  }

  function view() {
    var w = canvas.clientWidth || 640;
    var h = parseFloat(canvas.style.height);
    if (!h) h = fittedSize(w);
    return { w: w, h: h };
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth;
    var h;
    if (!w) return;
    h = fittedSize(w);
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sizedWidth = w;
    sizedHeight = h;
  }

  function tone(freq, dur) {
    var o, g;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      o = audioCtx.createOscillator();
      g = audioCtx.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.value = 0.035;
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
      o.stop(audioCtx.currentTime + dur);
    } catch (err) {}
  }

  function resetBoard(facing) {
    var mid = Math.floor(ROWS / 2);
    var hx = 8;
    var hy = mid;
    if (!facing) facing = { x: 1, y: 0 };
    snake = [
      { x: hx, y: hy },
      { x: hx - facing.x, y: hy - facing.y },
      { x: hx - facing.x * 2, y: hy - facing.y * 2 }
    ];
    dir = { x: facing.x, y: facing.y };
    queued = null;
    score = 0;
    step = 0;
    placeFood();
  }

  function placeFood() {
    var open = [];
    var x, y, i, taken;
    for (y = 0; y < ROWS; y++) {
      for (x = 0; x < COLS; x++) {
        taken = false;
        for (i = 0; i < snake.length; i++) {
          if (snake[i].x === x && snake[i].y === y) {
            taken = true;
            break;
          }
        }
        if (!taken) open.push({ x: x, y: y });
      }
    }
    food = open.length ? open[Math.floor(Math.random() * open.length)] : null;
  }

  function startGame(facing) {
    resetBoard(facing);
    state = 'play';
  }

  function queueDir(key) {
    var next = DIRS[key];
    if (!next) return;
    if (next.x === -dir.x && next.y === -dir.y) return;
    queued = { x: next.x, y: next.y };
  }

  function hits(x, y, ignoreTail) {
    var i, last = snake.length - (ignoreTail ? 1 : 0);
    for (i = 0; i < last; i++) {
      if (snake[i].x === x && snake[i].y === y) return true;
    }
    return false;
  }

  function die() {
    state = 'over';
    tone(110, 0.2);
  }

  function advance() {
    var head, nx, ny, eating;
    if (queued) {
      dir = queued;
      queued = null;
    }
    head = snake[0];
    nx = head.x + dir.x;
    ny = head.y + dir.y;
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) {
      die();
      return;
    }
    eating = food && food.x === nx && food.y === ny;
    if (hits(nx, ny, !eating)) {
      die();
      return;
    }
    snake.unshift({ x: nx, y: ny });
    if (eating) {
      score += 1;
      tone(640, 0.06);
      placeFood();
    } else {
      snake.pop();
    }
  }

  function update(dt) {
    var i;
    if (state !== 'play') {
      for (i = 0; i < queue.length; i++) {
        if (DIRS[queue[i]]) {
          startGame(DIRS[queue[i]]);
          break;
        }
      }
      queue = [];
      return;
    }

    for (i = 0; i < queue.length; i++) queueDir(queue[i]);
    queue = [];
    step += dt;
    if (step < STEP) return;
    step = 0;
    advance();
  }

  function layout(v) {
    var pad = 10;
    var gap = 12;
    var panelW = 88;
    var availW = v.w - pad * 2 - gap - panelW;
    var availH = v.h - pad * 2;
    var cell = Math.floor(Math.min(availW / COLS, availH / ROWS));
    var wellW, wellH, groupW, x;
    if (cell < 6) cell = 6;
    wellW = cell * COLS;
    wellH = cell * ROWS;
    groupW = wellW + gap + panelW;
    x = Math.max(pad, Math.floor((v.w - groupW) / 2));
    return {
      cell: cell,
      x: x,
      y: Math.max(pad, Math.floor((v.h - wellH) / 2)),
      wellW: wellW,
      wellH: wellH,
      panelX: x + wellW + gap,
      panelW: panelW
    };
  }

  function drawBlock(px, py, cell, color) {
    var inset = Math.max(1, Math.floor(cell * 0.12));
    ctx.fillStyle = color;
    ctx.fillRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2);
  }

  function pad(n, len) {
    var s = String(n);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function stat(L, y, font, label, value) {
    ctx.fillStyle = DIM;
    ctx.fillText(label, L.panelX, y);
    ctx.fillStyle = GREEN;
    ctx.fillText(value, L.panelX, y + font + 4);
  }

  function drawHud(L) {
    var font = L.panelW < 96 ? 13 : 16;
    ctx.font = '600 ' + font + 'px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    stat(L, L.y, font, 'SCORE', pad(score, 6));
  }

  function drawBanner(L, top, bottom) {
    var size = 16;
    var maxW = Math.max(40, L.wellW - 24);
    var width, cx, cy;
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.x + 2, L.y + 2, L.wellW - 4, L.wellH - 4);
    ctx.clip();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + size + 'px "JetBrains Mono", monospace';
    while (size > 11 && ctx.measureText(bottom).width > maxW) {
      size -= 1;
      ctx.font = '600 ' + size + 'px "JetBrains Mono", monospace';
    }
    width = Math.min(maxW, Math.max(ctx.measureText(top).width, ctx.measureText(bottom).width) + 16);
    cx = L.x + L.wellW / 2;
    cy = L.y + Math.min(L.wellH * 0.42, L.wellH - size * 2);
    ctx.fillStyle = '#000';
    ctx.fillRect(cx - width / 2, cy - size - 6, width, size * 2 + 16);
    ctx.fillStyle = GREEN;
    ctx.fillText(top, cx, cy - size * 0.55);
    ctx.fillStyle = DIM;
    ctx.fillText(bottom, cx, cy + size * 0.7);
    ctx.restore();
  }

  function drawFood(L) {
    var px = L.x + food.x * L.cell;
    var py = L.y + food.y * L.cell;
    var inset = Math.max(2, Math.floor(L.cell * 0.28));
    ctx.fillStyle = GREEN;
    ctx.fillRect(px + inset, py + inset, L.cell - inset * 2, L.cell - inset * 2);
  }

  function draw() {
    var v = view();
    var L = layout(v);
    var i, seg;
    ctx.clearRect(0, 0, v.w, v.h);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2;
    ctx.strokeRect(L.x - 1, L.y - 1, L.wellW + 2, L.wellH + 2);

    for (i = 0; i < snake.length; i++) {
      seg = snake[i];
      drawBlock(L.x + seg.x * L.cell, L.y + seg.y * L.cell, L.cell, GREEN);
    }
    if (food) drawFood(L);

    drawHud(L);

    if (state === 'title') drawBanner(L, 'SNAKE', 'MOVE TO START');
    else if (state === 'over') drawBanner(L, 'GAME OVER', 'MOVE TO RESTART');
  }

  function frame(now) {
    var dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016;
    last = now;
    if (canvas.clientWidth && (canvas.clientWidth !== sizedWidth || fittedSize(canvas.clientWidth) !== sizedHeight)) resize();
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function setKey(name, down) {
    var mapped = alias[name] || name;
    if (down && !keys[mapped]) queue.push(mapped);
    keys[mapped] = !!down;
  }

  window.addEventListener('keydown', function (e) {
    var name = e.key === ' ' ? 'Space' : e.key;
    if (name === 'ArrowUp' || name === 'ArrowDown' || name === 'ArrowLeft' || name === 'ArrowRight' || alias[e.key]) {
      e.preventDefault();
      if (e.repeat) return;
      setKey(name, true);
    }
  });

  window.addEventListener('keyup', function (e) {
    var name = e.key === ' ' ? 'Space' : e.key;
    if (name === 'ArrowUp' || name === 'ArrowDown' || name === 'ArrowLeft' || name === 'ArrowRight' || alias[e.key]) {
      setKey(name, false);
    }
  });

  window.addEventListener('blur', function () {
    var k, buttons, i;
    for (k in keys) keys[k] = false;
    queue = [];
    buttons = controls.querySelectorAll('button');
    for (i = 0; i < buttons.length; i++) buttons[i].classList.remove('is-down');
  });

  function buttonFrom(e) {
    return e.target.closest ? e.target.closest('button') : null;
  }

  controls.addEventListener('pointerdown', function (e) {
    var btn = buttonFrom(e);
    if (!btn) return;
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    setKey(btn.dataset.key, true);
    btn.classList.add('is-down');
  });

  function release(e) {
    var btn = buttonFrom(e);
    if (!btn) return;
    setKey(btn.dataset.key, false);
    btn.classList.remove('is-down');
  }

  controls.addEventListener('pointerup', release);
  controls.addEventListener('pointercancel', release);

  window.addEventListener('resize', resize);
  resetBoard();
  resize();
  requestAnimationFrame(frame);
})();
