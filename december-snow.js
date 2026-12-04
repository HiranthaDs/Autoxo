// December follows the showroom's Sri Lanka calendar (UTC+05:30, year-round).
(() => {
    const offset = 330 * 60000;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let canvas, context, flakes, sprites, frame, timer, previous;
    let width, height;

    function sprite(radius, soft) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 32;
        const ctx = tile.getContext('2d');
        const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, radius);
        glow.addColorStop(0, 'rgba(255,255,255,1)');
        glow.addColorStop(soft ? 0.23 : 0.58, 'rgba(242,249,255,.88)');
        glow.addColorStop(1, 'rgba(205,229,249,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 32, 32);
        return tile;
    }

    function resize() {
        width = innerWidth;
        height = innerHeight;
        const scale = Math.min(devicePixelRatio || 1, 1.5);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        context.setTransform(scale, 0, 0, scale, 0, 0);
        const count = Math.max(24, Math.min(100, Math.round(width * height / 11000)));
        flakes = Array.from({length: count}, () => {
            const depth = Math.random();
            return {
                x: Math.random() * width, y: Math.random() * height,
                size: 2 + 8 * depth ** 2, speed: 15 + 43 * depth,
                phase: Math.random() * Math.PI * 2, depth,
                tile: sprites[depth > .82 ? 2 : depth > .35 ? 1 : 0]
            };
        });
    }

    function draw(now) {
        frame = requestAnimationFrame(draw);
        const elapsed = now - previous;
        if (elapsed < 1000 / 30) return;
        const dt = Math.min(elapsed / 1000, .08);
        previous = now;
        context.clearRect(0, 0, width, height);
        const wind = 9 + Math.sin(now / 6400) * 11;
        for (const flake of flakes) {
            flake.y += flake.speed * dt;
            flake.x += (wind + Math.sin(now / 1700 + flake.phase) * 13) * dt * (.45 + flake.depth);
            if (flake.y > height + 8) { flake.y = -8; flake.x = Math.random() * width; }
            if (flake.x > width + 8) flake.x = -8;
            if (flake.x < -8) flake.x = width + 8;
            context.globalAlpha = .42 + .53 * flake.depth;
            context.drawImage(flake.tile, flake.x, flake.y, flake.size, flake.size);
        }
    }

    function stop() {
        cancelAnimationFrame(frame);
        window.removeEventListener('resize', resize);
        canvas?.remove();
        canvas = context = flakes = sprites = null;
    }

    function sync() {
        clearTimeout(timer);
        const local = new Date(Date.now() + offset);
        const december = local.getUTCMonth() === 11;
        const next = Date.UTC(local.getUTCFullYear() + (december ? 1 : 0), december ? 0 : 11, 1) - offset;
        timer = setTimeout(sync, Math.min(2147483647, Math.max(1, next - Date.now())));
        if (!december || document.hidden || motion.matches) return stop();
        if (canvas) return;
        canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        canvas.id = 'december-snow';
        canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:45';
        context = canvas.getContext('2d', {alpha: true});
        if (!context) return stop();
        sprites = [sprite(11, true), sprite(13, false), sprite(15, true)];
        document.body.append(canvas);
        resize();
        window.addEventListener('resize', resize, {passive: true});
        previous = performance.now();
        frame = requestAnimationFrame(draw);
    }
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    window.addEventListener('pageshow', sync);
    window.addEventListener('pagehide', () => { clearTimeout(timer); stop(); });
    sync();
})();
