(function () {
    'use strict';

    var canvas = document.getElementById('abyss-canvas');
    if (!canvas) {
        return;
    }

    var context = canvas.getContext('2d', { alpha: true });
    if (!context) {
        return;
    }

    var width = 0;
    var height = 0;
    var pixelRatio = 1;
    var frameId = null;
    var lastFrameTime = 0;
    var lastDepth = window.scrollY * 0.1;
    var depthVelocity = 0;
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    var layerAnchors = [0, 100, 1500, 6000, 15000];
    var layers = {
        stars: [],
        clouds: [],
        bubbles: [],
        plankton: [],
        embers: [],
        streaks: [],
        warpStreaks: []
    };

    function randomBetween(minimum, maximum) {
        return minimum + Math.random() * (maximum - minimum);
    }

    function createParticle(type) {
        var particle = {
            x: randomBetween(0, width),
            y: randomBetween(0, height),
            phase: randomBetween(0, Math.PI * 2)
        };

        if (type === 'stars') {
            particle.radius = randomBetween(0.5, 1.8);
            particle.twinkle = randomBetween(0.6, 2.4);
            particle.drift = randomBetween(1, 7);
            particle.parallax = randomBetween(0.15, 0.9);
            particle.alpha = randomBetween(0.25, 0.85);
        } else if (type === 'clouds') {
            particle.radiusX = randomBetween(95, Math.max(130, width * 0.23));
            particle.radiusY = randomBetween(30, 95);
            particle.speed = randomBetween(4, 17);
            particle.alpha = randomBetween(0.08, 0.2);
        } else if (type === 'bubbles') {
            particle.radius = randomBetween(1.5, 5);
            particle.speed = randomBetween(8, 28);
            particle.drift = randomBetween(-8, 8);
            particle.alpha = randomBetween(0.2, 0.65);
        } else if (type === 'plankton') {
            particle.radius = randomBetween(1, 3.2);
            particle.speed = randomBetween(2, 12);
            particle.drift = randomBetween(-8, 8);
            particle.twinkle = randomBetween(0.8, 2.5);
            particle.alpha = randomBetween(0.25, 0.9);
        } else if (type === 'embers') {
            particle.radius = randomBetween(1, 3.5);
            particle.speed = randomBetween(9, 36);
            particle.drift = randomBetween(-18, 18);
            particle.alpha = randomBetween(0.25, 0.82);
        } else {
            particle.length = randomBetween(35, 180);
            particle.speed = randomBetween(360, 1050);
            particle.slope = randomBetween(-0.2, 0.2);
            particle.lineWidth = randomBetween(0.5, 1.5);
            particle.alpha = randomBetween(0.12, 0.65);
        }

        return particle;
    }

    function resetParticles() {
        var area = width * height;
        var starCount = Math.max(60, Math.min(210, Math.floor(area / 7200)));
        var waterCount = Math.max(26, Math.min(78, Math.floor(area / 17000)));
        var emberCount = Math.max(30, Math.min(82, Math.floor(area / 15500)));
        var streakCount = Math.max(24, Math.min(64, Math.floor(area / 20000)));
        var cloudCount = Math.max(6, Math.min(15, Math.floor(width / 110)));

        layers.stars = Array.from({ length: starCount }, function () { return createParticle('stars'); });
        layers.clouds = Array.from({ length: cloudCount }, function () { return createParticle('clouds'); });
        layers.bubbles = Array.from({ length: waterCount }, function () { return createParticle('bubbles'); });
        layers.plankton = Array.from({ length: waterCount }, function () { return createParticle('plankton'); });
        layers.embers = Array.from({ length: emberCount }, function () { return createParticle('embers'); });
        layers.streaks = Array.from({ length: streakCount }, function () { return createParticle('streaks'); });
        layers.warpStreaks = Array.from({ length: Math.min(60, Math.max(28, Math.floor(width / 24))) }, function () {
            return createParticle('streaks');
        });
    }

    function resizeCanvas() {
        width = window.innerWidth;
        height = window.innerHeight;
        pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * pixelRatio);
        canvas.height = Math.round(height * pixelRatio);
        context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        resetParticles();

        if (reducedMotion.matches) {
            drawFrame(0, 0);
        }
    }

    function getLayerWeights(depth) {
        var weights = {
            stars: 0,
            clouds: 0,
            bubbles: 0,
            embers: 0,
            streaks: 0
        };
        var names = ['stars', 'clouds', 'bubbles', 'embers', 'streaks'];

        if (depth >= layerAnchors[layerAnchors.length - 1]) {
            weights.streaks = 1;
            return weights;
        }

        for (var index = 0; index < layerAnchors.length - 1; index += 1) {
            if (depth <= layerAnchors[index + 1]) {
                var span = layerAnchors[index + 1] - layerAnchors[index];
                var progress = Math.max(0, (depth - layerAnchors[index]) / span);
                weights[names[index]] = 1 - progress;
                weights[names[index + 1]] = progress;
                return weights;
            }
        }

        return weights;
    }

    function wrapPosition(value, limit) {
        if (value < 0) {
            return value + limit;
        }
        if (value >= limit) {
            return value - limit;
        }
        return value;
    }

    function drawStars(delta, weight, depth) {
        if (weight <= 0) {
            return;
        }

        layers.stars.forEach(function (star) {
            star.x = wrapPosition(star.x - star.drift * delta, width);
            star.y = wrapPosition(star.y - depthVelocity * star.parallax * 0.0015 * delta, height);
            star.phase += star.twinkle * delta;
            context.globalAlpha = weight * star.alpha * (0.45 + (Math.sin(star.phase) + 1) * 0.275);
            context.fillStyle = '#d9e8ff';
            context.beginPath();
            context.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
            context.fill();
        });
    }

    function drawClouds(delta, weight) {
        if (weight <= 0) {
            return;
        }

        layers.clouds.forEach(function (cloud) {
            cloud.x = wrapPosition(cloud.x + (cloud.speed + depthVelocity * 0.015) * delta, width);
            cloud.y = wrapPosition(cloud.y + Math.sin(cloud.phase) * 2 * delta, height);
            cloud.phase += delta * 0.12;
            context.save();
            context.translate(cloud.x, cloud.y);
            context.scale(cloud.radiusX, cloud.radiusY);
            context.globalAlpha = weight * cloud.alpha;
            var mist = context.createRadialGradient(0, 0, 0.05, 0, 0, 1);
            mist.addColorStop(0, 'rgba(190, 219, 255, 0.22)');
            mist.addColorStop(0.52, 'rgba(152, 196, 239, 0.1)');
            mist.addColorStop(1, 'rgba(128, 179, 230, 0)');
            context.fillStyle = mist;
            context.beginPath();
            context.arc(0, 0, 1, 0, Math.PI * 2);
            context.fill();
            context.restore();
        });
    }

    function drawBubbles(delta, weight, depth) {
        if (weight <= 0) {
            return;
        }

        var speedScale = 1 + Math.min(depth / 18000, 1.4);
        layers.bubbles.forEach(function (bubble) {
            bubble.y -= bubble.speed * speedScale * delta;
            bubble.x += bubble.drift * delta + Math.sin(bubble.phase) * 3 * delta;
            bubble.phase += delta;
            if (bubble.y < -bubble.radius * 2) {
                bubble.y = height + bubble.radius;
                bubble.x = randomBetween(0, width);
            }
            bubble.x = wrapPosition(bubble.x, width);

            context.globalAlpha = weight * bubble.alpha;
            context.strokeStyle = 'rgba(154, 238, 255, 0.78)';
            context.lineWidth = 0.8;
            context.beginPath();
            context.arc(bubble.x, bubble.y, bubble.radius, 0, Math.PI * 2);
            context.stroke();
            context.fillStyle = 'rgba(100, 210, 255, 0.08)';
            context.fill();
        });
    }

    function drawPlankton(delta, weight) {
        if (weight <= 0) {
            return;
        }

        layers.plankton.forEach(function (particle) {
            particle.y -= particle.speed * delta;
            particle.x = wrapPosition(particle.x + particle.drift * delta, width);
            particle.phase += particle.twinkle * delta;
            if (particle.y < -5) {
                particle.y = height + 5;
                particle.x = randomBetween(0, width);
            }

            var pulse = (Math.sin(particle.phase) + 1) * 0.5;
            context.globalAlpha = weight * particle.alpha * (0.3 + pulse * 0.7);
            var glow = context.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, particle.radius * 4);
            glow.addColorStop(0, 'rgba(144, 255, 223, 0.95)');
            glow.addColorStop(1, 'rgba(49, 226, 218, 0)');
            context.fillStyle = glow;
            context.beginPath();
            context.arc(particle.x, particle.y, particle.radius * 4, 0, Math.PI * 2);
            context.fill();
        });
    }

    function drawEmbers(delta, weight, depth) {
        if (weight <= 0) {
            return;
        }

        var speedScale = 1 + Math.min(depth / 30000, 1);
        layers.embers.forEach(function (ember) {
            ember.y -= ember.speed * speedScale * delta;
            ember.x += ember.drift * delta;
            if (ember.y < -12) {
                ember.y = height + 8;
                ember.x = randomBetween(0, width);
            }
            ember.x = wrapPosition(ember.x, width);

            context.globalAlpha = weight * ember.alpha;
            context.strokeStyle = 'rgba(255, 121, 51, 0.48)';
            context.lineWidth = ember.radius * 0.7;
            context.beginPath();
            context.moveTo(ember.x, ember.y + ember.radius * 3);
            context.lineTo(ember.x - ember.drift * 0.12, ember.y);
            context.stroke();
            context.fillStyle = '#ffb36b';
            context.beginPath();
            context.arc(ember.x, ember.y, ember.radius, 0, Math.PI * 2);
            context.fill();
        });
    }

    function drawStreaks(delta, weight, depth) {
        if (weight <= 0) {
            return;
        }

        var speedScale = 1 + Math.min(Math.max(depth - 15000, 0) / 12000, 2.5);
        layers.streaks.forEach(function (streak) {
            streak.x -= streak.speed * speedScale * delta;
            streak.y += streak.slope * streak.speed * delta;
            if (streak.x < -streak.length || streak.y < -streak.length || streak.y > height + streak.length) {
                streak.x = width + randomBetween(0, width * 0.5);
                streak.y = randomBetween(0, height);
            }

            context.globalAlpha = weight * streak.alpha;
            context.lineWidth = streak.lineWidth;
            context.strokeStyle = 'rgba(190, 183, 255, 0.84)';
            context.beginPath();
            context.moveTo(streak.x, streak.y);
            context.lineTo(streak.x + streak.length, streak.y - streak.slope * streak.length * 0.45);
            context.stroke();
        });
    }

    function drawWarpStreaks(delta) {
        var velocity = depthVelocity;
        var intensity = Math.min(1, Math.max(0, (Math.abs(velocity) - 25) / 225));
        if (intensity <= 0) {
            return;
        }

        var direction = velocity >= 0 ? 1 : -1;
        var speedScale = 0.6 + intensity * 4.5;
        context.globalCompositeOperation = 'screen';
        layers.warpStreaks.forEach(function (streak) {
            streak.x += direction * streak.speed * speedScale * delta;
            streak.y += streak.slope * streak.speed * delta;
            if (direction > 0 && streak.x > width + streak.length) {
                streak.x = -streak.length;
                streak.y = randomBetween(0, height);
            } else if (direction < 0 && streak.x < -streak.length) {
                streak.x = width + streak.length;
                streak.y = randomBetween(0, height);
            }

            context.globalAlpha = intensity * streak.alpha * 0.48;
            context.lineWidth = streak.lineWidth + intensity * 0.8;
            context.strokeStyle = 'rgba(190, 224, 255, 0.82)';
            context.beginPath();
            context.moveTo(streak.x, streak.y);
            context.lineTo(streak.x - direction * streak.length * (0.2 + intensity * 1.3), streak.y - streak.slope * streak.length);
            context.stroke();
        });
        context.globalCompositeOperation = 'source-over';
    }

    function drawFrame(timestamp, delta) {
        var depth = Math.max(0, window.scrollY) * 0.1;
        if (delta > 0) {
            depthVelocity = Math.max(-500, Math.min(500, (depth - lastDepth) / delta));
        }
        lastDepth = depth;

        context.clearRect(0, 0, width, height);
        var weights = getLayerWeights(depth);
        var depthScale = 0.72 + Math.min(depth / 12000, 1.8);
        drawStars(delta, weights.stars, depth);
        drawClouds(delta, weights.clouds);
        drawBubbles(delta * depthScale, weights.bubbles, depth);
        drawPlankton(delta, weights.bubbles);
        drawEmbers(delta * depthScale, weights.embers, depth);
        drawStreaks(delta, weights.streaks, depth);
        drawWarpStreaks(delta);
        context.globalAlpha = 1;
    }

    function animate(timestamp) {
        frameId = null;
        if (document.hidden || reducedMotion.matches) {
            return;
        }

        if (lastFrameTime && timestamp - lastFrameTime < 16) {
            frameId = window.requestAnimationFrame(animate);
            return;
        }

        var delta = lastFrameTime ? Math.min((timestamp - lastFrameTime) / 1000, 0.05) : 0;
        lastFrameTime = timestamp;
        drawFrame(timestamp, delta);
        frameId = window.requestAnimationFrame(animate);
    }

    function stopAnimation() {
        if (frameId !== null) {
            window.cancelAnimationFrame(frameId);
            frameId = null;
        }
        lastFrameTime = 0;
        depthVelocity = 0;
    }

    function startAnimation() {
        if (!reducedMotion.matches && !document.hidden && frameId === null) {
            frameId = window.requestAnimationFrame(animate);
        }
    }

    function handleMotionPreference() {
        stopAnimation();
        if (reducedMotion.matches) {
            drawFrame(0, 0);
        } else {
            startAnimation();
        }
    }

    window.addEventListener('resize', resizeCanvas);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            stopAnimation();
        } else {
            startAnimation();
        }
    });
    if (typeof reducedMotion.addEventListener === 'function') {
        reducedMotion.addEventListener('change', handleMotionPreference);
    } else if (typeof reducedMotion.addListener === 'function') {
        reducedMotion.addListener(handleMotionPreference);
    }

    resizeCanvas();
    if (reducedMotion.matches) {
        drawFrame(0, 0);
    } else {
        startAnimation();
    }
})();
