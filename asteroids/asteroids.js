(function () {
  var canvas = document.getElementById('screen');
  var ctx = canvas.getContext('2d');
  var controls = document.querySelector('.game-controls');
  var GREEN = '#00ff33';
  var DIM = '#046e27';

  var keys = Object.create(null);
  var alias = { a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown', Space: ' ' };
  var state = 'title';
  var score = 0;
  var lives = 0;
  var level = 1;
  var ship = null;
  var rocks = [];
  var bullets = [];
  var particles = [];
  var invuln = 0;
  var fireWas = false;
  var fireQueued = false;
  var audioCtx = null;
  var last = 0;
  var sizedWidth = 0;

  function view() {
    var w = canvas.clientWidth || 640;
    var h = parseFloat(canvas.style.height);
    if (!h) h = Math.round(w * 0.62);
    return { w: w, h: h };
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth;
    if (!w) return;
    var h = Math.round(w * 0.62);
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sizedWidth = w;
  }

  function wrap(p, v) {
    if (p.x < 0) p.x += v.w;
    else if (p.x >= v.w) p.x -= v.w;
    if (p.y < 0) p.y += v.h;
    else if (p.y >= v.h) p.y -= v.h;
  }

  function dist2(ax, ay, bx, by, v) {
    var dx = Math.abs(ax - bx);
    var dy = Math.abs(ay - by);
    if (dx > v.w / 2) dx = v.w - dx;
    if (dy > v.h / 2) dy = v.h - dy;
    return dx * dx + dy * dy;
  }

  function scaleOf(v) {
    return Math.max(0.6, Math.min(1, v.w / 700));
  }

  function makeRock(x, y, size, v) {
    var scale = scaleOf(v);
    var base = (size === 3 ? 34 : size === 2 ? 18 : 9) * scale;
    var verts = [];
    var i, a, r, sp;
    for (i = 0; i < 10; i++) {
      a = (Math.PI * 2 * i) / 10;
      r = base * (0.7 + Math.random() * 0.3);
      verts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    a = Math.random() * Math.PI * 2;
    sp = (60 + Math.random() * 50) * (size === 3 ? 0.65 : size === 2 ? 1.15 : 1.75);
    return {
      x: x, y: y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 1.4,
      size: size,
      verts: verts,
      r: base
    };
  }

  function spawnLevel(n) {
    var v = view();
    var i, a;
    rocks = [];
    for (i = 0; i < n; i++) {
      a = Math.random() * Math.PI * 2;
      rocks.push(makeRock(
        v.w / 2 + Math.cos(a) * v.w * 0.46,
        v.h / 2 + Math.sin(a) * v.h * 0.46,
        3,
        v
      ));
    }
  }

  function makeShip() {
    var v = view();
    return {
      x: v.w / 2,
      y: v.h / 2,
      vx: 0,
      vy: 0,
      a: -Math.PI / 2,
      cool: 0.3,
      thrusting: false
    };
  }

  function burst(x, y, n) {
    var i, a, sp;
    for (i = 0; i < n; i++) {
      a = Math.random() * Math.PI * 2;
      sp = 30 + Math.random() * 90;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.3 + Math.random() * 0.35
      });
    }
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

  function startGame() {
    score = 0;
    lives = 3;
    level = 1;
    bullets = [];
    particles = [];
    ship = makeShip();
    invuln = 2;
    spawnLevel(3 + level);
    state = 'play';
  }

  function killShip() {
    burst(ship.x, ship.y, 16);
    tone(90, 0.18);
    lives -= 1;
    bullets = [];
    if (lives <= 0) {
      ship = null;
      state = 'over';
    } else {
      ship.wait = 1.1;
      ship.thrusting = false;
    }
  }

  function splitRock(rock) {
    var v = view();
    score += rock.size === 3 ? 20 : rock.size === 2 ? 50 : 100;
    burst(rock.x, rock.y, 8);
    tone(180 + rock.size * 40, 0.08);
    if (rock.size > 1) {
      rocks.push(makeRock(rock.x, rock.y, rock.size - 1, v));
      rocks.push(makeRock(rock.x, rock.y, rock.size - 1, v));
    }
  }

  function fireDown() {
    var down = !!keys[' '] || fireQueued;
    fireQueued = false;
    return down;
  }

  function update(dt) {
    var v = view();
    var firing = fireDown();
    var i, b, rock, accel, speed, gone;

    for (i = 0; i < rocks.length; i++) {
      rocks[i].x += rocks[i].vx * dt;
      rocks[i].y += rocks[i].vy * dt;
      rocks[i].rot += rocks[i].vr * dt;
      wrap(rocks[i], v);
    }

    for (i = particles.length - 1; i >= 0; i--) {
      particles[i].x += particles[i].vx * dt;
      particles[i].y += particles[i].vy * dt;
      particles[i].life -= dt;
      if (particles[i].life <= 0) particles.splice(i, 1);
    }

    if (state !== 'play') {
      if (firing && !fireWas) startGame();
      fireWas = firing;
      return;
    }
    fireWas = firing;

    invuln = Math.max(0, invuln - dt);

    if (ship && ship.wait) {
      ship.wait -= dt;
      if (ship.wait <= 0) {
        ship = makeShip();
        invuln = 2;
      }
    } else if (ship) {
      if (keys.ArrowLeft) ship.a -= 3.4 * dt;
      if (keys.ArrowRight) ship.a += 3.4 * dt;

      accel = 0;
      if (keys.ArrowUp) accel = 210;
      if (keys.ArrowDown) accel = -120;
      ship.thrusting = accel > 0;
      if (accel) {
        ship.vx += Math.cos(ship.a) * accel * dt;
        ship.vy += Math.sin(ship.a) * accel * dt;
      }

      speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 320) {
        ship.vx *= 320 / speed;
        ship.vy *= 320 / speed;
      }
      ship.vx *= Math.exp(-0.15 * dt);
      ship.vy *= Math.exp(-0.15 * dt);
      ship.x += ship.vx * dt;
      ship.y += ship.vy * dt;
      wrap(ship, v);

      if (ship.thrusting) {
        particles.push({
          x: ship.x - Math.cos(ship.a) * 16,
          y: ship.y - Math.sin(ship.a) * 16,
          vx: -Math.cos(ship.a) * (70 + Math.random() * 40) + (Math.random() - 0.5) * 24,
          vy: -Math.sin(ship.a) * (70 + Math.random() * 40) + (Math.random() - 0.5) * 24,
          life: 0.18 + Math.random() * 0.2
        });
      }

      ship.cool = Math.max(0, ship.cool - dt);
      if (firing && ship.cool <= 0 && bullets.length < 4) {
        bullets.push({
          x: ship.x + Math.cos(ship.a) * 16,
          y: ship.y + Math.sin(ship.a) * 16,
          vx: ship.vx + Math.cos(ship.a) * 400,
          vy: ship.vy + Math.sin(ship.a) * 400,
          life: 0.72
        });
        ship.cool = 0.22;
        tone(740, 0.04);
      }

      if (invuln <= 0) {
        for (i = 0; i < rocks.length; i++) {
          if (dist2(ship.x, ship.y, rocks[i].x, rocks[i].y, v) < (rocks[i].r * 0.85 + 8) * (rocks[i].r * 0.85 + 8)) {
            killShip();
            break;
          }
        }
      }
    }

    for (b = bullets.length - 1; b >= 0; b--) {
      bullets[b].x += bullets[b].vx * dt;
      bullets[b].y += bullets[b].vy * dt;
      bullets[b].life -= dt;
      wrap(bullets[b], v);
      gone = bullets[b].life <= 0;
      if (!gone) {
        for (i = rocks.length - 1; i >= 0; i--) {
          rock = rocks[i];
          if (dist2(bullets[b].x, bullets[b].y, rock.x, rock.y, v) < rock.r * rock.r) {
            rocks.splice(i, 1);
            splitRock(rock);
            gone = true;
            break;
          }
        }
      }
      if (gone) bullets.splice(b, 1);
    }

    if (ship && !ship.wait && rocks.length === 0) {
      level += 1;
      spawnLevel(3 + level);
      invuln = 1.5;
    }
  }

  function traceShip() {
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, 7);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-10, -7);
    ctx.closePath();
    ctx.stroke();
  }

  function drawWrapped(x, y, r, draw) {
    var v = view();
    var xs = [0];
    var ys = [0];
    var i, j;
    if (x < r) xs.push(v.w);
    if (x > v.w - r) xs.push(-v.w);
    if (y < r) ys.push(v.h);
    if (y > v.h - r) ys.push(-v.h);
    for (i = 0; i < xs.length; i++) {
      for (j = 0; j < ys.length; j++) {
        ctx.save();
        ctx.translate(xs[i], ys[j]);
        draw();
        ctx.restore();
      }
    }
  }

  function drawRock(rock) {
    drawWrapped(rock.x, rock.y, rock.r, function () {
      var k;
      ctx.save();
      ctx.translate(rock.x, rock.y);
      ctx.rotate(rock.rot);
      ctx.beginPath();
      ctx.moveTo(rock.verts[0], rock.verts[1]);
      for (k = 2; k < rock.verts.length; k += 2) ctx.lineTo(rock.verts[k], rock.verts[k + 1]);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    });
  }

  function pad(n) {
    var s = String(n);
    while (s.length < 4) s = '0' + s;
    return s;
  }

  function draw() {
    var v = view();
    var i;
    ctx.clearRect(0, 0, v.w, v.h);
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = GREEN;
    ctx.fillStyle = GREEN;

    for (i = 0; i < rocks.length; i++) drawRock(rocks[i]);

    ctx.fillStyle = DIM;
    for (i = 0; i < particles.length; i++) {
      ctx.fillRect(particles[i].x - 1.5, particles[i].y - 1.5, 3, 3);
    }

    ctx.fillStyle = GREEN;
    for (i = 0; i < bullets.length; i++) {
      ctx.fillRect(bullets[i].x - 1.5, bullets[i].y - 1.5, 3, 3);
    }

    if (state === 'play' && ship && !ship.wait && !(invuln > 0 && Math.floor(performance.now() / 90) % 2 === 0)) {
      drawWrapped(ship.x, ship.y, 16, function () {
        ctx.save();
        ctx.translate(ship.x, ship.y);
        ctx.rotate(ship.a);
        ctx.strokeStyle = GREEN;
        traceShip();
        ctx.restore();
      });
    }

    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = GREEN;
    if (state !== 'title') {
      ctx.textAlign = 'left';
      ctx.fillText(pad(score), 12, 10);
    }

    if (state === 'play') {
      for (i = 0; i < lives; i++) {
        ctx.save();
        ctx.translate(v.w - 22 - i * 18, 20);
        ctx.rotate(-Math.PI / 2);
        ctx.scale(0.7, 0.7);
        ctx.strokeStyle = GREEN;
        traceShip();
        ctx.restore();
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (state === 'title') {
      ctx.fillStyle = GREEN;
      ctx.fillText('ASTEROIDS', v.w / 2, v.h / 2 - 14);
      ctx.fillStyle = DIM;
      ctx.fillText('FIRE TO START', v.w / 2, v.h / 2 + 14);
    } else if (state === 'over') {
      ctx.fillStyle = GREEN;
      ctx.fillText('GAME OVER', v.w / 2, v.h / 2 - 14);
      ctx.fillStyle = DIM;
      ctx.fillText('FIRE TO RESTART', v.w / 2, v.h / 2 + 14);
    }
  }

  function frame(now) {
    var dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016;
    last = now;
    if (canvas.clientWidth && canvas.clientWidth !== sizedWidth) resize();
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function setKey(name, down) {
    var mapped = alias[name] || name;
    if (mapped === ' ' && down) fireQueued = true;
    keys[mapped] = down;
  }

  window.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ' || alias[e.key]) {
      e.preventDefault();
      setKey(e.key === ' ' ? 'Space' : e.key, true);
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === ' ' || alias[e.key]) {
      setKey(e.key === ' ' ? 'Space' : e.key, false);
    }
  });

  window.addEventListener('blur', function () {
    var k;
    for (k in keys) keys[k] = false;
    fireWas = false;
    fireQueued = false;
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
  resize();
  ship = makeShip();
  spawnLevel(4);
  requestAnimationFrame(frame);
})();
