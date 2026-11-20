(function () {
  var canvas = document.getElementById('screen');
  var ctx = canvas.getContext('2d');
  var controls = document.querySelector('.game-controls');
  var help = document.querySelector('.game-help');
  var GREEN = '#00ff33';
  var DIM = '#046e27';
  var COLS = 10;
  var ROWS = 20;
  var DAS = 0.17;
  var ARR = 0.05;
  var LINE_SCORE = [0, 100, 300, 500, 800];

  var SHAPES = {
    I: [[0, 1], [1, 1], [2, 1], [3, 1]],
    O: [[1, 0], [2, 0], [1, 1], [2, 1]],
    T: [[1, 0], [0, 1], [1, 1], [2, 1]],
    S: [[1, 0], [2, 0], [0, 1], [1, 1]],
    Z: [[0, 0], [1, 0], [1, 1], [2, 1]],
    J: [[0, 0], [0, 1], [1, 1], [2, 1]],
    L: [[2, 0], [0, 1], [1, 1], [2, 1]]
  };
  var KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
  var ROTS = {};

  var keys = Object.create(null);
  var alias = { a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown', Space: ' ' };
  var queue = [];
  var das = { ArrowLeft: 0, ArrowRight: 0, ArrowDown: 0 };
  var state = 'title';
  var score = 0;
  var lines = 0;
  var level = 1;
  var board = [];
  var piece = null;
  var next = null;
  var bag = [];
  var fall = 0;
  var audioCtx = null;
  var last = 0;
  var sizedWidth = 0;
  var sizedHeight = 0;

  function cloneCells(cells) {
    var i, out = [];
    for (i = 0; i < cells.length; i++) out.push([cells[i][0], cells[i][1]]);
    return out;
  }

  function rotateCells(type, cells) {
    var i, c, out = [];
    if (type === 'O') return cloneCells(cells);
    for (i = 0; i < cells.length; i++) {
      c = cells[i];
      if (type === 'I') out.push([3 - c[1], c[0]]);
      else out.push([2 - c[1], c[0]]);
    }
    return out;
  }

  function buildRots() {
    var names = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
    var n, r, cells;
    for (n = 0; n < names.length; n++) {
      cells = cloneCells(SHAPES[names[n]]);
      ROTS[names[n]] = [];
      for (r = 0; r < 4; r++) {
        ROTS[names[n]].push(cells);
        cells = rotateCells(names[n], cells);
      }
    }
  }

  function pageTop(el) {
    var y = 0;
    while (el) {
      y += el.offsetTop;
      el = el.offsetParent;
    }
    return y;
  }

  function fittedHeight(w) {
    var below = (controls ? controls.offsetHeight : 0) + (help ? help.offsetHeight : 0) + 48;
    var avail = window.innerHeight - pageTop(canvas) - below;
    return Math.round(Math.min(w * 1.25, Math.max(240, avail)));
  }

  function view() {
    var w = canvas.clientWidth || 640;
    var h = parseFloat(canvas.style.height);
    if (!h) h = fittedHeight(w);
    return { w: w, h: h };
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth;
    var h;
    if (!w) return;
    h = fittedHeight(w);
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sizedWidth = w;
    sizedHeight = h;
  }

  function emptyRow() {
    var row = [];
    var x;
    for (x = 0; x < COLS; x++) row.push(0);
    return row;
  }

  function clearBoard() {
    var y;
    board = [];
    for (y = 0; y < ROWS; y++) board.push(emptyRow());
  }

  function nextType() {
    var names, i, j, tmp;
    if (!bag.length) {
      names = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
      for (i = names.length - 1; i > 0; i--) {
        j = Math.floor(Math.random() * (i + 1));
        tmp = names[i];
        names[i] = names[j];
        names[j] = tmp;
      }
      bag = names;
    }
    return bag.pop();
  }

  function cellsAt(type, rot, x, y) {
    var src = ROTS[type][rot];
    var i, out = [];
    for (i = 0; i < src.length; i++) out.push([x + src[i][0], y + src[i][1]]);
    return out;
  }

  function fits(type, rot, x, y) {
    var cells = cellsAt(type, rot, x, y);
    var i, cx, cy;
    for (i = 0; i < cells.length; i++) {
      cx = cells[i][0];
      cy = cells[i][1];
      if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS) return false;
      if (board[cy][cx]) return false;
    }
    return true;
  }

  function spawnX(type) {
    var cells = ROTS[type][0];
    var i, minX = cells[0][0], maxX = cells[0][0], width;
    for (i = 1; i < cells.length; i++) {
      if (cells[i][0] < minX) minX = cells[i][0];
      if (cells[i][0] > maxX) maxX = cells[i][0];
    }
    width = maxX - minX + 1;
    return Math.floor((COLS - width) / 2) - minX;
  }

  function spawnY(type) {
    var cells = ROTS[type][0];
    var i, minY = cells[0][1];
    for (i = 1; i < cells.length; i++) if (cells[i][1] < minY) minY = cells[i][1];
    return -minY;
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

  function gravityInterval() {
    return Math.max(0.05, 0.8 * Math.pow(0.82, level - 1));
  }

  function spawn(type) {
    piece = {
      type: type,
      rot: 0,
      x: spawnX(type),
      y: spawnY(type)
    };
    fall = 0;
    if (!fits(piece.type, piece.rot, piece.x, piece.y)) {
      piece = null;
      state = 'over';
    }
  }

  function startGame() {
    var first;
    clearBoard();
    score = 0;
    lines = 0;
    level = 1;
    bag = [];
    fall = 0;
    das.ArrowLeft = 0;
    das.ArrowRight = 0;
    das.ArrowDown = 0;
    first = nextType();
    next = nextType();
    state = 'play';
    spawn(first);
  }

  function nudge(dx, dy, points) {
    if (!piece) return false;
    if (!fits(piece.type, piece.rot, piece.x + dx, piece.y + dy)) return false;
    piece.x += dx;
    piece.y += dy;
    if (points) {
      score += points;
      fall = 0;
    }
    return true;
  }

  function rotatePiece() {
    var nextRot, i, kick;
    if (!piece) return;
    nextRot = (piece.rot + 1) % 4;
    for (i = 0; i < KICKS.length; i++) {
      kick = KICKS[i];
      if (fits(piece.type, nextRot, piece.x + kick[0], piece.y + kick[1])) {
        piece.x += kick[0];
        piece.y += kick[1];
        piece.rot = nextRot;
        tone(520, 0.04);
        return;
      }
    }
  }

  function lock() {
    var cells, i, y, x, full, cleared;
    if (!piece) return;
    cells = cellsAt(piece.type, piece.rot, piece.x, piece.y);
    for (i = 0; i < cells.length; i++) board[cells[i][1]][cells[i][0]] = 1;
    tone(180, 0.06);
    piece = null;
    cleared = 0;
    for (y = ROWS - 1; y >= 0; y--) {
      full = true;
      for (x = 0; x < COLS; x++) if (!board[y][x]) full = false;
      if (full) {
        board.splice(y, 1);
        board.unshift(emptyRow());
        y += 1;
        cleared += 1;
      }
    }
    if (cleared) {
      score += LINE_SCORE[cleared] * level;
      lines += cleared;
      level = 1 + Math.floor(lines / 10);
      tone(420, 0.12);
    }
    spawn(next);
    next = nextType();
  }

  function hardDrop() {
    var n = 0;
    if (!piece) return;
    while (fits(piece.type, piece.rot, piece.x, piece.y + 1)) {
      piece.y += 1;
      n += 1;
    }
    score += n * 2;
    lock();
  }

  function holdRepeat(dt) {
    var left = keys.ArrowLeft && !keys.ArrowRight;
    var right = keys.ArrowRight && !keys.ArrowLeft;
    tick('ArrowLeft', left, -1, 0, 0, dt);
    tick('ArrowRight', right, 1, 0, 0, dt);
    tick('ArrowDown', !!keys.ArrowDown, 0, 1, 1, dt);
  }

  function tick(name, held, dx, dy, pts, dt) {
    if (!held) {
      das[name] = 0;
      return;
    }
    das[name] -= dt;
    if (das[name] <= 0) {
      if (!nudge(dx, dy, pts) && dy > 0) lock();
      das[name] = ARR;
    }
  }

  function gravity(dt) {
    if (!piece) return;
    fall += dt;
    if (fall < gravityInterval()) return;
    fall = 0;
    if (!nudge(0, 1, 0)) lock();
  }

  function update(dt) {
    var i, key;
    if (state !== 'play') {
      for (i = 0; i < queue.length; i++) {
        if (queue[i] === ' ') {
          startGame();
          break;
        }
      }
      queue = [];
      return;
    }

    for (i = 0; i < queue.length; i++) {
      key = queue[i];
      if (key === 'ArrowLeft') {
        nudge(-1, 0, 0);
        das.ArrowLeft = DAS;
      } else if (key === 'ArrowRight') {
        nudge(1, 0, 0);
        das.ArrowRight = DAS;
      } else if (key === 'ArrowDown') {
        if (!nudge(0, 1, 1)) lock();
        das.ArrowDown = DAS;
      } else if (key === 'ArrowUp') {
        rotatePiece();
      } else if (key === ' ') {
        hardDrop();
      }
      if (state !== 'play') break;
    }
    queue = [];
    if (state !== 'play') return;
    holdRepeat(dt);
    if (state !== 'play' || !piece) return;
    gravity(dt);
  }

  function layout(v) {
    var pad = 10;
    var gap = 12;
    var panelW = Math.max(68, Math.round(v.w * 0.3));
    var availW = v.w - pad * 2 - gap - panelW;
    var availH = v.h - pad * 2;
    var cell = Math.floor(Math.min(availW / COLS, availH / ROWS));
    var wellW, wellH;
    if (cell < 6) cell = 6;
    wellW = cell * COLS;
    wellH = cell * ROWS;
    return {
      cell: cell,
      x: pad,
      y: Math.max(pad, Math.floor((v.h - wellH) / 2)),
      wellW: wellW,
      wellH: wellH,
      panelX: pad + wellW + gap,
      panelW: v.w - (pad + wellW + gap) - pad
    };
  }

  function drawBlock(px, py, cell, color) {
    var inset = Math.max(1, Math.floor(cell * 0.12));
    ctx.fillStyle = color;
    ctx.fillRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2);
  }

  function drawCells(L, cells, color) {
    var i, cx, cy;
    for (i = 0; i < cells.length; i++) {
      cx = cells[i][0];
      cy = cells[i][1];
      if (cy < 0 || cx < 0 || cx >= COLS || cy >= ROWS) continue;
      drawBlock(L.x + cx * L.cell, L.y + cy * L.cell, L.cell, color);
    }
  }

  function ghostY() {
    var y = piece.y;
    while (fits(piece.type, piece.rot, piece.x, y + 1)) y += 1;
    return y;
  }

  function drawNext(L, ox, oy, cell) {
    var cells = ROTS[next][0];
    var i, minX, minY, maxX, maxY, w, h, sx, sy;
    minX = maxX = cells[0][0];
    minY = maxY = cells[0][1];
    for (i = 1; i < cells.length; i++) {
      if (cells[i][0] < minX) minX = cells[i][0];
      if (cells[i][1] < minY) minY = cells[i][1];
      if (cells[i][0] > maxX) maxX = cells[i][0];
      if (cells[i][1] > maxY) maxY = cells[i][1];
    }
    w = (maxX - minX + 1) * cell;
    h = (maxY - minY + 1) * cell;
    sx = ox + (4 * cell - w) / 2 - minX * cell;
    sy = oy + (2 * cell - h) / 2 - minY * cell;
    for (i = 0; i < cells.length; i++) {
      drawBlock(sx + cells[i][0] * cell, sy + cells[i][1] * cell, cell, GREEN);
    }
  }

  function pad(n, len) {
    var s = String(n);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function drawHud(L) {
    var font = L.panelW < 96 ? 13 : 16;
    var cursor = L.y;
    var mini = Math.max(8, Math.min(L.cell, Math.floor(L.panelW / 4)));
    ctx.font = '600 ' + font + 'px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = DIM;
    ctx.fillText('NEXT', L.panelX, cursor);
    cursor += font + 6;
    if (next) {
      drawNext(L, L.panelX, cursor, mini);
      cursor += mini * 2 + 16;
    } else {
      cursor += mini * 2 + 16;
    }
    stat(L, cursor, font, 'SCORE', pad(score, 6));
    stat(L, cursor + (font + 8) * 2, font, 'LEVEL', String(level));
    stat(L, cursor + (font + 8) * 4, font, 'LINES', String(lines));
  }

  function stat(L, y, font, label, value) {
    ctx.fillStyle = DIM;
    ctx.fillText(label, L.panelX, y);
    ctx.fillStyle = GREEN;
    ctx.fillText(value, L.panelX, y + font + 4);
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

  function draw() {
    var v = view();
    var L = layout(v);
    var y, x;
    ctx.clearRect(0, 0, v.w, v.h);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2;
    ctx.strokeRect(L.x - 1, L.y - 1, L.wellW + 2, L.wellH + 2);

    for (y = 0; y < ROWS; y++) {
      for (x = 0; x < COLS; x++) {
        if (board[y][x]) drawBlock(L.x + x * L.cell, L.y + y * L.cell, L.cell, GREEN);
      }
    }

    if (piece) {
      if (ghostY() !== piece.y) {
        drawCells(L, cellsAt(piece.type, piece.rot, piece.x, ghostY()), DIM);
      }
      drawCells(L, cellsAt(piece.type, piece.rot, piece.x, piece.y), GREEN);
    }

    drawHud(L);

    if (state === 'title') drawBanner(L, 'TETRIS', 'DROP TO START');
    else if (state === 'over') drawBanner(L, 'GAME OVER', 'DROP TO RESTART');
  }

  function frame(now) {
    var dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016;
    last = now;
    if (canvas.clientWidth && (canvas.clientWidth !== sizedWidth || fittedHeight(canvas.clientWidth) !== sizedHeight)) resize();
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
    if (name === 'ArrowUp' || name === 'ArrowDown' || name === 'ArrowLeft' || name === 'ArrowRight' || name === 'Space' || alias[e.key]) {
      e.preventDefault();
      if (e.repeat) return;
      setKey(name, true);
    }
  });

  window.addEventListener('keyup', function (e) {
    var name = e.key === ' ' ? 'Space' : e.key;
    if (name === 'ArrowUp' || name === 'ArrowDown' || name === 'ArrowLeft' || name === 'ArrowRight' || name === 'Space' || alias[e.key]) {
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
  buildRots();
  clearBoard();
  resize();
  requestAnimationFrame(frame);
})();
