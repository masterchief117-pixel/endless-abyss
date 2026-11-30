(function () {
    'use strict';

    var CHUNK_HEIGHT = 2000;
    var METERS_PER_PIXEL = 0.1;
    var APPEND_THRESHOLD = 1400;
    var INITIAL_CHUNKS = 3;
    var track = document.getElementById('descent-track');
    var generatedDepth = document.getElementById('generated-depth');
    var metersDisplay = document.getElementById('depth-meters');
    var pixelsDisplay = document.getElementById('depth-pixels');
    var pressureDisplay = document.getElementById('pressure-atm');
    var temperatureDisplay = document.getElementById('temperature-celsius');
    var zoneDisplay = document.getElementById('zone-name');
    var rulerTicks = document.getElementById('depth-ruler-ticks');
    var progressFill = document.getElementById('scroll-progress-fill');
    var footerDepth = document.getElementById('footer-depth');
    var statusDisplay = document.getElementById('control-status');
    var noteDialog = document.getElementById('note-dialog');
    var explorerDialog = document.getElementById('explorer-dialog');
    var noteForm = document.getElementById('note-form');
    var explorerForm = document.getElementById('explorer-form');
    var jumpForm = document.getElementById('jump-form');
    var soundToggle = document.getElementById('sound-toggle');
    var soundToggleLabel = document.getElementById('sound-toggle-label');
    var leaderboardDrawer = document.getElementById('leaderboard-drawer');
    var leaderboardBackdrop = document.getElementById('leaderboard-backdrop');
    var leaderboardOpenButton = document.getElementById('leaderboard-open-button');
    var leaderboardCloseButton = document.getElementById('leaderboard-close-button');
    var leaderboardList = document.getElementById('leaderboard-list');
    var surfaceChunk = document.getElementById('surface');
    var explorerSprite = document.getElementById('explorer-sprite');
    var explorerTypeLabel = document.getElementById('explorer-type-label');
    var comparisonDisplay = document.getElementById('landmark-comparison');
    var vehicleIcons = document.querySelectorAll('.vehicle-icon');
    var generatedChunks = 0;
    var frameQueued = false;
    var activeNoteDepth = 0;
    var activeSaveDepth = 0;
    var selectedSpeed = 1;
    var autoScrollActive = false;
    var autoScrollFrame = null;
    var previousAutoScrollTime = 0;
    var jumpRequestId = 0;
    var activeWarpFrame = null;
    var activeWarpButton = null;
    var activeWarpScrollBehavior = null;
    var loadedNoteRanges = {};
    var renderedNoteIds = {};
    var loadedBeaconNotes = [];
    var lastObservedDepth = null;
    var lastSonarTimes = {};
    var soundscapeEnabled = false;
    var audioContext = null;
    var audioMasterGain = null;
    var audioFilter = null;
    var audioOscillator = null;
    var audioSubOscillator = null;
    var audioDroneGain = null;
    var audioNoiseBuffer = null;
    var radioNoiseFilter = null;
    var radioNoiseGain = null;
    var windNoiseFilter = null;
    var windNoiseGain = null;
    var underwaterNoiseFilter = null;
    var underwaterNoiseGain = null;
    var lastAudioDepth = null;
    var altitudeSoundState = null;
    var lastAltitudeSoundMix = null;
    var ambientSonarTimer = null;
    var ambientBubbleTimer = null;
    var bannerObserver = typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(function (entries, observer) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.18 })
        : null;
    var zones = [
        { name: 'The Exosphere', depth: 0, color: [17, 13, 53], temperature: -60, title: 'The edge of everything', detail: 'The last breath of atmosphere. Behind you, a pale blue world; ahead, the quiet.', vehicle: 'rocket' },
        { name: 'The Thermosphere', depth: 100, color: [38, 42, 111], temperature: -40, title: 'The aurora fields', detail: 'Charged particles draw ribbons of light through the thin, cold edge of the sky.', vehicle: 'rocket' },
        { name: 'The Stratosphere', depth: 300, color: [44, 104, 183], temperature: -20, title: 'Above the clouds', detail: 'The world curves beneath you, wrapped in a thin band of blue.', vehicle: 'capsule' },
        { name: 'The Troposphere', depth: 800, color: [49, 166, 199], temperature: 15, title: 'Into the weather', detail: 'Cloudbanks gather below. The air thickens, alive with wind and distant rain.', vehicle: 'capsule' },
        { name: 'The Ocean', depth: 1500, color: [0, 133, 145], temperature: 4, title: 'The waterline', detail: 'The surface closes overhead. Sunlight breaks into shifting columns of blue.', vehicle: 'submarine' },
        { name: 'The Abyssal Plain', depth: 3000, color: [3, 29, 65], temperature: 2, title: 'The midnight zone', detail: 'Light disappears. Strange, living sparks drift through the immense dark.', vehicle: 'submarine' },
        { name: 'Earth’s Mantle', depth: 6000, color: [125, 38, 31], temperature: 1200, title: 'The living stone', detail: 'Pressure rises. Slow rivers of molten rock move through the mantle.', vehicle: 'drill' },
        { name: 'Earth’s Core', depth: 10000, color: [205, 68, 23], temperature: 5000, title: 'The inner furnace', detail: 'A sea of iron turns beneath the crust, at the heart of a restless planet.', vehicle: 'drill' },
        { name: 'The Infinite Void', depth: 15000, color: [3, 4, 8], temperature: -270, title: 'Beyond the core', detail: 'The familiar ends here. The abyss keeps opening, without measure or end.', vehicle: 'orb' }
    ];
    var realWorldBenchmarks = [
        {
            name: 'Titanic wreck',
            depth: 3800,
            detail: 'The wreck rests about 3,800 m below sea level.',
            comparison: 'Titanic wreck'
        },
        {
            name: 'Mount Everest',
            depth: 8849,
            detail: 'Its summit rises 8,849 m above sea level; this is the matching descent depth.',
            comparison: 'Everest’s height'
        },
        {
            name: 'Mariana Trench',
            depth: 10935,
            detail: 'The Challenger Deep reaches about 10,935 m below sea level.',
            comparison: 'Mariana Trench'
        }
    ];

    function formatNumber(value) {
        return Math.floor(value).toLocaleString('en-US');
    }

    function getZoneAtDepth(depth) {
        var index = 0;

        while (index < zones.length - 1 && depth >= zones[index + 1].depth) {
            index += 1;
        }

        var current = zones[index];
        var next = zones[Math.min(index + 1, zones.length - 1)];
        var range = next.depth - current.depth;
        var progress = range === 0 ? 0 : Math.min(1, Math.max(0, (depth - current.depth) / range));
        var color = current.color.map(function (channel, channelIndex) {
            return Math.round(channel + (next.color[channelIndex] - channel) * progress);
        });

        return { zone: current, nextZone: next, progress: progress, color: color };
    }

    function setZoneColor(rgb) {
        document.documentElement.style.setProperty('--zone-color', 'rgb(' + rgb.join(', ') + ')');
        var glow = rgb.map(function (channel) {
            return Math.min(255, Math.round(channel * 1.28 + (channel < 12 ? 2 : 12)));
        });
        document.documentElement.style.setProperty('--zone-glow', 'rgb(' + glow.join(', ') + ')');
        document.querySelector('meta[name="theme-color"]').setAttribute('content', 'rgb(' + rgb.join(', ') + ')');
    }

    function currentDepth() {
        return Math.max(0, window.scrollY) * METERS_PER_PIXEL;
    }

    function setStatus(message, isError) {
        statusDisplay.textContent = message;
        statusDisplay.classList.toggle('is-error', Boolean(isError));
    }

    function initializeSoundscape() {
        var AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextConstructor) {
            throw new Error('Web Audio is not supported by this browser.');
        }

        audioContext = new AudioContextConstructor();
        audioMasterGain = audioContext.createGain();
        audioFilter = audioContext.createBiquadFilter();
        audioDroneGain = audioContext.createGain();
        audioOscillator = audioContext.createOscillator();
        audioSubOscillator = audioContext.createOscillator();
        radioNoiseFilter = audioContext.createBiquadFilter();
        radioNoiseGain = audioContext.createGain();
        windNoiseFilter = audioContext.createBiquadFilter();
        windNoiseGain = audioContext.createGain();
        underwaterNoiseFilter = audioContext.createBiquadFilter();
        underwaterNoiseGain = audioContext.createGain();

        audioFilter.type = 'lowpass';
        audioFilter.Q.value = 0.7;
        audioDroneGain.gain.value = 0.085;
        audioMasterGain.gain.value = 0;
        audioOscillator.type = 'triangle';
        audioSubOscillator.type = 'sine';
        audioOscillator.connect(audioFilter);
        audioSubOscillator.connect(audioFilter);
        audioFilter.connect(audioDroneGain);
        audioDroneGain.connect(audioMasterGain);
        radioNoiseFilter.type = 'bandpass';
        radioNoiseFilter.frequency.value = 1250;
        radioNoiseFilter.Q.value = 0.8;
        windNoiseFilter.type = 'lowpass';
        windNoiseFilter.frequency.value = 700;
        underwaterNoiseFilter.type = 'lowpass';
        underwaterNoiseFilter.frequency.value = 260;
        radioNoiseGain.gain.value = 0;
        windNoiseGain.gain.value = 0;
        underwaterNoiseGain.gain.value = 0;
        radioNoiseFilter.connect(radioNoiseGain);
        radioNoiseGain.connect(audioMasterGain);
        windNoiseFilter.connect(windNoiseGain);
        windNoiseGain.connect(audioMasterGain);
        underwaterNoiseFilter.connect(underwaterNoiseGain);
        underwaterNoiseGain.connect(audioMasterGain);
        audioNoiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate * 2, audioContext.sampleRate);
        var noiseData = audioNoiseBuffer.getChannelData(0);
        for (var noiseIndex = 0; noiseIndex < noiseData.length; noiseIndex += 1) {
            noiseData[noiseIndex] = Math.random() * 2 - 1;
        }
        var noiseSource = audioContext.createBufferSource();
        noiseSource.buffer = audioNoiseBuffer;
        noiseSource.loop = true;
        noiseSource.connect(radioNoiseFilter);
        noiseSource.connect(windNoiseFilter);
        noiseSource.connect(underwaterNoiseFilter);
        audioMasterGain.connect(audioContext.destination);
        audioOscillator.start();
        audioSubOscillator.start();
        noiseSource.start();
        if (altitudeSoundState) {
            updateSoundscapeAltitude(altitudeSoundState.sceneAltitude, altitudeSoundState.flightAltitude);
        } else {
            updateSoundscapeDepth(currentDepth());
        }
    }

    function updateSoundscapeDepth(depth) {
        if (!audioContext || !audioFilter || !audioOscillator || !audioSubOscillator ||
            !soundscapeEnabled || (lastAudioDepth !== null && Math.abs(depth - lastAudioDepth) < 1)) {
            return;
        }
        if (altitudeSoundState) {
            updateSoundscapeAltitude(altitudeSoundState.sceneAltitude, altitudeSoundState.flightAltitude);
            return;
        }

        var depthFactor = Math.min(depth / 15000, 1.5);
        var basePitch = 58 * Math.pow(0.72, depthFactor);
        var now = audioContext.currentTime;
        audioOscillator.frequency.setTargetAtTime(basePitch, now, 0.2);
        audioSubOscillator.frequency.setTargetAtTime(basePitch * 1.5, now, 0.2);
        audioFilter.frequency.setTargetAtTime(900 * Math.pow(0.12, depthFactor), now, 0.2);
        audioFilter.Q.setTargetAtTime(0.7 + depthFactor * 4.8, now, 0.2);
        lastAudioDepth = depth;
    }

    function soundSmoothstep(edge0, edge1, value) {
        var progress = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
        return progress * progress * (3 - 2 * progress);
    }

    function updateSoundscapeAltitude(sceneAltitude, flightAltitude) {
        altitudeSoundState = {
            sceneAltitude: sceneAltitude,
            flightAltitude: flightAltitude
        };
        if (!soundscapeEnabled || !audioContext || audioContext.state !== 'running') {
            return;
        }

        var depth = Math.max(0, -sceneAltitude);
        var spaceMix = soundSmoothstep(85000, 135000, flightAltitude);
        var entryMix = soundSmoothstep(1000, 12000, flightAltitude)
            * (1 - soundSmoothstep(82000, 103000, flightAltitude));
        var underwaterMix = soundSmoothstep(0, 22, depth);
        var mix = [spaceMix, entryMix, underwaterMix];
        if (lastAltitudeSoundMix && mix.every(function (value, index) {
            return Math.abs(value - lastAltitudeSoundMix[index]) < 0.015;
        })) {
            return;
        }
        lastAltitudeSoundMix = mix;

        var now = audioContext.currentTime;
        audioOscillator.frequency.setTargetAtTime(30 + entryMix * 22 + underwaterMix * 8, now, 0.22);
        audioSubOscillator.frequency.setTargetAtTime(20 + entryMix * 13 + underwaterMix * 6, now, 0.22);
        audioFilter.frequency.setTargetAtTime(110 + entryMix * 520 + spaceMix * 150, now, 0.24);
        audioFilter.Q.setTargetAtTime(0.8 + underwaterMix * 2.2, now, 0.24);
        audioDroneGain.gain.setTargetAtTime(
            0.025 * spaceMix + 0.11 * entryMix + 0.075 * underwaterMix,
            now,
            0.24
        );
        radioNoiseGain.gain.setTargetAtTime(0.022 * spaceMix, now, 0.3);
        windNoiseGain.gain.setTargetAtTime(0.09 * entryMix, now, 0.24);
        underwaterNoiseGain.gain.setTargetAtTime(0.055 * underwaterMix, now, 0.3);
        scheduleAmbientSonar();
        scheduleAmbientBubbles();
    }

    function playSplashdownSound() {
        if (!soundscapeEnabled || !audioContext || audioContext.state !== 'running' || !audioNoiseBuffer) {
            return;
        }

        var now = audioContext.currentTime;
        var impactSource = audioContext.createBufferSource();
        var impactFilter = audioContext.createBiquadFilter();
        var impactGain = audioContext.createGain();
        var thump = audioContext.createOscillator();
        var thumpGain = audioContext.createGain();
        impactSource.buffer = audioNoiseBuffer;
        impactFilter.type = 'lowpass';
        impactFilter.frequency.setValueAtTime(1100, now);
        impactFilter.frequency.exponentialRampToValueAtTime(180, now + 1.15);
        impactGain.gain.setValueAtTime(0.0001, now);
        impactGain.gain.exponentialRampToValueAtTime(0.65, now + 0.035);
        impactGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);
        impactSource.connect(impactFilter);
        impactFilter.connect(impactGain);
        impactGain.connect(audioMasterGain);
        thump.type = 'sine';
        thump.frequency.setValueAtTime(72, now);
        thump.frequency.exponentialRampToValueAtTime(28, now + 0.8);
        thumpGain.gain.setValueAtTime(0.0001, now);
        thumpGain.gain.exponentialRampToValueAtTime(0.75, now + 0.025);
        thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
        thump.connect(thumpGain);
        thumpGain.connect(audioMasterGain);
        impactSource.start(now);
        impactSource.stop(now + 1.35);
        thump.start(now);
        thump.stop(now + 1.1);
    }

    function scheduleAmbientSonar() {
        if (ambientSonarTimer !== null) {
            window.clearTimeout(ambientSonarTimer);
            ambientSonarTimer = null;
        }
        if (!soundscapeEnabled || !altitudeSoundState
            || -altitudeSoundState.sceneAltitude < 150) {
            return;
        }

        ambientSonarTimer = window.setTimeout(function () {
            ambientSonarTimer = null;
            if (soundscapeEnabled && altitudeSoundState
                && -altitudeSoundState.sceneAltitude >= 150) {
                playSonarPing();
                scheduleAmbientSonar();
            }
        }, 11000 + Math.random() * 12000);
    }

    function playBubbleSound() {
        if (!soundscapeEnabled || !audioContext || audioContext.state !== 'running') {
            return;
        }

        var now = audioContext.currentTime;
        for (var bubbleIndex = 0; bubbleIndex < 3; bubbleIndex += 1) {
            var bubble = audioContext.createOscillator();
            var bubbleGain = audioContext.createGain();
            var start = now + bubbleIndex * (0.12 + Math.random() * 0.09);
            bubble.type = 'sine';
            bubble.frequency.setValueAtTime(150 + Math.random() * 95, start);
            bubble.frequency.exponentialRampToValueAtTime(48 + Math.random() * 22, start + 0.24);
            bubbleGain.gain.setValueAtTime(0.0001, start);
            bubbleGain.gain.exponentialRampToValueAtTime(0.11, start + 0.025);
            bubbleGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
            bubble.connect(bubbleGain);
            bubbleGain.connect(audioMasterGain);
            bubble.start(start);
            bubble.stop(start + 0.32);
        }
    }

    function scheduleAmbientBubbles() {
        if (ambientBubbleTimer !== null) {
            window.clearTimeout(ambientBubbleTimer);
            ambientBubbleTimer = null;
        }
        if (!soundscapeEnabled || !altitudeSoundState
            || -altitudeSoundState.sceneAltitude < 2) {
            return;
        }

        ambientBubbleTimer = window.setTimeout(function () {
            ambientBubbleTimer = null;
            if (soundscapeEnabled && altitudeSoundState
                && -altitudeSoundState.sceneAltitude >= 2) {
                playBubbleSound();
                scheduleAmbientBubbles();
            }
        }, 2200 + Math.random() * 3600);
    }

    window.addEventListener('abyss:altitude', function (event) {
        var detail = event.detail || {};
        updateSoundscapeAltitude(Number(detail.sceneAltitude) || 0, Number(detail.flightAltitude) || 0);
        if (detail.splashdown) {
            playSplashdownSound();
        }
    });

    function playSonarPing() {
        if (!soundscapeEnabled || !audioContext || audioContext.state !== 'running') {
            return;
        }

        var oscillator = audioContext.createOscillator();
        var gain = audioContext.createGain();
        var now = audioContext.currentTime;
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(820, now);
        oscillator.frequency.exponentialRampToValueAtTime(390, now + 0.22);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.2, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
        oscillator.connect(gain);
        gain.connect(audioMasterGain);
        oscillator.start(now);
        oscillator.stop(now + 0.26);
    }

    function setSoundscapeEnabled(enabled) {
        if (enabled && !audioContext) {
            try {
                initializeSoundscape();
            } catch (error) {
                setStatus(error.message, true);
                return;
            }
        }

        soundscapeEnabled = enabled;
        soundToggle.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        soundToggle.setAttribute('aria-label', enabled ? 'Mute ambient soundscape' : 'Unmute ambient soundscape');
        soundToggleLabel.textContent = enabled ? 'ON' : 'OFF';

        if (!audioContext || !audioMasterGain) {
            return;
        }

        var activateSound = function () {
            if (altitudeSoundState) {
                updateSoundscapeAltitude(altitudeSoundState.sceneAltitude, altitudeSoundState.flightAltitude);
            } else if (soundscapeEnabled) {
                updateSoundscapeDepth(currentDepth());
            }
            audioMasterGain.gain.setTargetAtTime(soundscapeEnabled && enabled ? 0.14 : 0, audioContext.currentTime, 0.08);
        };

        if (enabled && audioContext.state !== 'running') {
            audioContext.resume().then(activateSound).catch(function (error) {
                soundscapeEnabled = false;
                soundToggle.setAttribute('aria-pressed', 'false');
                soundToggle.setAttribute('aria-label', 'Unmute ambient soundscape');
                soundToggleLabel.textContent = 'OFF';
                setStatus('Could not start soundscape: ' + error.message, true);
            });
        } else {
            activateSound();
        }
        if (!enabled && ambientSonarTimer !== null) {
            window.clearTimeout(ambientSonarTimer);
            ambientSonarTimer = null;
        }
        if (!enabled && ambientBubbleTimer !== null) {
            window.clearTimeout(ambientBubbleTimer);
            ambientBubbleTimer = null;
        }
    }

    function formatDepth(depth) {
        return Number(depth).toLocaleString('en-US', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        });
    }

    function getNearestBenchmark(depth) {
        return realWorldBenchmarks.reduce(function (nearest, benchmark) {
            return Math.abs(benchmark.depth - depth) < Math.abs(nearest.depth - depth) ? benchmark : nearest;
        }, realWorldBenchmarks[0]);
    }

    function getBenchmarkComparison(depth) {
        var benchmark = getNearestBenchmark(depth);
        var difference = benchmark.depth - depth;

        if (Math.abs(difference) < 0.5) {
            return 'At the depth of ' + benchmark.comparison;
        }

        if (benchmark.name === 'Mount Everest') {
            return difference > 0
                ? formatDepth(difference) + ' m until your descent matches Everest’s height'
                : formatDepth(Math.abs(difference)) + ' m deeper than Everest is tall';
        }

        return difference > 0
            ? formatDepth(difference) + ' m above the ' + benchmark.name
            : formatDepth(Math.abs(difference)) + ' m below the ' + benchmark.name;
    }

    function updateExplorer(depth, zone) {
        var vehicle = zone.vehicle;
        var typeLabel = {
            rocket: 'ROCKET / EXPLORER',
            capsule: 'HEAT-SHIELDED CAPSULE',
            submarine: 'SUBMERSIBLE / EXPLORER',
            drill: 'MANTLE DRILL / EXPLORER',
            orb: 'VOID BEACON / EXPLORER'
        };

        Array.prototype.forEach.call(vehicleIcons, function (icon) {
            icon.classList.toggle('is-active', icon.dataset.vehicle === vehicle);
        });
        explorerSprite.dataset.vehicle = vehicle;
        explorerSprite.setAttribute('aria-label', 'Explorer vehicle: ' + typeLabel[vehicle]);
        explorerTypeLabel.textContent = typeLabel[vehicle];
        comparisonDisplay.textContent = getBenchmarkComparison(depth);
    }

    function addDepthReferences(chunk, startMeters, endMeters) {
        var milestoneDepth = Math.max(500, Math.ceil(startMeters / 500) * 500);

        while (milestoneDepth < endMeters) {
            var milestone = document.createElement('div');
            var markerDepth = document.createElement('span');
            var comparison = document.createElement('span');
            var offset = (milestoneDepth - startMeters) / METERS_PER_PIXEL;

            milestone.className = 'depth-milestone';
            milestone.style.top = offset + 'px';
            if (offset < 20) {
                milestone.classList.add('near-top');
            }
            markerDepth.className = 'milestone-depth';
            markerDepth.textContent = formatNumber(milestoneDepth) + ' m';
            comparison.className = 'milestone-comparison';
            comparison.textContent = getBenchmarkComparison(milestoneDepth);
            milestone.setAttribute(
                'aria-label',
                formatNumber(milestoneDepth) + ' meter milestone. ' + getBenchmarkComparison(milestoneDepth)
            );
            milestone.appendChild(markerDepth);
            milestone.appendChild(comparison);
            chunk.appendChild(milestone);
            milestoneDepth += 500;
        }

        realWorldBenchmarks.forEach(function (benchmark) {
            if (benchmark.depth < startMeters || benchmark.depth >= endMeters) {
                return;
            }

            var marker = document.createElement('div');
            var name = document.createElement('span');
            var detail = document.createElement('span');
            var offset = (benchmark.depth - startMeters) / METERS_PER_PIXEL;

            marker.className = 'depth-landmark-marker';
            marker.style.top = offset + 'px';
            marker.setAttribute('aria-label', benchmark.name + ' benchmark at ' + formatNumber(benchmark.depth) + ' meters. ' + benchmark.detail);
            if (offset < 20) {
                marker.classList.add('near-top');
            }
            name.className = 'landmark-marker-name';
            name.textContent = benchmark.name;
            detail.className = 'landmark-marker-detail';
            detail.textContent = benchmark.detail;
            marker.appendChild(name);
            marker.appendChild(detail);
            chunk.appendChild(marker);
        });

        addBiomeBanners(chunk, startMeters, endMeters);
    }

    function addBiomeBanners(chunk, startMeters, endMeters) {
        zones.forEach(function (zone, index) {
            if (index === 0 || zone.depth < startMeters || zone.depth >= endMeters) {
                return;
            }

            var banner = document.createElement('section');
            var eyebrow = document.createElement('span');
            var title = document.createElement('h2');
            var detail = document.createElement('p');
            banner.className = 'biome-transition-banner';
            banner.style.top = ((zone.depth - startMeters) / METERS_PER_PIXEL) + 'px';
            banner.setAttribute('aria-label', 'Biome transition: ' + zone.name);
            eyebrow.className = 'biome-banner-index';
            eyebrow.textContent = 'BIOME TRANSITION / ' + String(index + 1).padStart(2, '0');
            title.textContent = zone.name;
            detail.textContent = zone.detail;
            banner.appendChild(eyebrow);
            banner.appendChild(title);
            banner.appendChild(detail);
            chunk.appendChild(banner);

            if (bannerObserver) {
                bannerObserver.observe(banner);
            } else {
                banner.classList.add('is-visible');
            }
        });
    }

    function updateDepthRuler(pixels) {
        var currentMeters = pixels * METERS_PER_PIXEL;
        var lastMeters = currentMeters + window.innerHeight * METERS_PER_PIXEL;
        var tickDepth = Math.ceil(currentMeters / 50) * 50;
        rulerTicks.textContent = '';

        while (tickDepth <= lastMeters) {
            var tick = document.createElement('div');
            var mark = document.createElement('i');
            var screenY = tickDepth / METERS_PER_PIXEL - pixels;
            tick.className = 'ruler-tick';
            tick.style.top = screenY + 'px';
            if (tickDepth % 500 === 0) {
                var label = document.createElement('span');
                tick.classList.add('is-major');
                label.textContent = formatNumber(tickDepth) + ' m';
                tick.appendChild(label);
            }
            tick.appendChild(mark);
            rulerTicks.appendChild(tick);
            tickDepth += 50;
        }
    }

    function apiRequest(url, options) {
        return fetch(url, options).then(function (response) {
            return response.json().catch(function () {
                throw new Error('The server returned an unreadable response.');
            }).then(function (payload) {
                if (!response.ok) {
                    throw new Error(payload.error || 'The request could not be completed.');
                }

                return payload;
            });
        });
    }

    function chunkAtDepth(depth) {
        var chunkIndex = Math.floor(depth / (CHUNK_HEIGHT * METERS_PER_PIXEL));
        if (chunkIndex === 0) {
            return surfaceChunk;
        }

        return generatedDepth.children[chunkIndex - 1] || null;
    }

    function checkBeaconCrossing(note, fromDepth, toDepth) {
        if (!note || fromDepth === toDepth || !soundscapeEnabled) {
            return;
        }

        var noteDepth = Number(note.depth_meters);
        var wasCrossed = toDepth > fromDepth
            ? noteDepth > fromDepth && noteDepth <= toDepth
            : noteDepth < fromDepth && noteDepth >= toDepth;
        if (!wasCrossed) {
            return;
        }

        var noteId = String(note.id);
        var now = Date.now();
        if (lastSonarTimes[noteId] && now - lastSonarTimes[noteId] < 300) {
            return;
        }

        lastSonarTimes[noteId] = now;
        playSonarPing();
    }

    function checkBeaconCrossings(fromDepth, toDepth) {
        loadedBeaconNotes.forEach(function (note) {
            checkBeaconCrossing(note, fromDepth, toDepth);
        });
    }

    function renderNote(note) {
        var noteId = String(note.id);
        if (renderedNoteIds[noteId]) {
            return;
        }

        var depth = Number(note.depth_meters);
        var chunkIndex = Math.floor(depth / (CHUNK_HEIGHT * METERS_PER_PIXEL));
        var chunk = chunkAtDepth(depth);
        if (!chunk) {
            return;
        }

        var pin = document.createElement('article');
        var card = document.createElement('div');
        var meta = document.createElement('div');
        var author = document.createElement('span');
        var depthLabel = document.createElement('span');
        var message = document.createElement('p');
        var echoButton = document.createElement('button');
        var echoCount = document.createElement('span');
        var beaconColor = /^#[0-9a-f]{6}$/i.test(note.beacon_color || '') ? note.beacon_color : '#94d8d0';

        pin.className = 'depth-note-pin';
        pin.dataset.noteId = noteId;
        pin.style.setProperty('--beacon-color', beaconColor);
        var localPixelOffset = (depth - chunkIndex * CHUNK_HEIGHT * METERS_PER_PIXEL) / METERS_PER_PIXEL;
        pin.style.top = localPixelOffset + 'px';
        if (localPixelOffset < 20) {
            pin.classList.add('near-top');
        } else if (localPixelOffset > CHUNK_HEIGHT - 30) {
            pin.classList.add('near-bottom');
        }
        card.className = 'depth-note-card';
        meta.className = 'depth-note-meta';
        author.className = 'depth-note-author';
        author.textContent = note.author;
        depthLabel.textContent = formatDepth(depth) + ' m';
        message.className = 'depth-note-message';
        message.textContent = note.message;
        echoButton.className = 'depth-note-echo';
        echoButton.type = 'button';
        echoButton.setAttribute('aria-label', 'Echo beacon from ' + note.author);
        echoButton.appendChild(document.createTextNode('ECHO '));
        echoCount.textContent = String(Number(note.echoes) || 0);
        echoCount.setAttribute('aria-live', 'polite');
        echoButton.appendChild(echoCount);
        echoButton.addEventListener('click', function () {
            echoButton.disabled = true;
            apiRequest('api.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'echo_note',
                    note_id: Number(note.id)
                })
            }).then(function (payload) {
                echoCount.textContent = String(payload.note.echoes);
            }).catch(function (error) {
                setStatus('Could not echo beacon: ' + error.message, true);
            }).then(function () {
                echoButton.disabled = false;
            });
        });

        meta.appendChild(author);
        meta.appendChild(depthLabel);
        card.appendChild(meta);
        card.appendChild(message);
        card.appendChild(echoButton);
        pin.appendChild(card);
        chunk.appendChild(pin);
        renderedNoteIds[noteId] = true;
        loadedBeaconNotes.push(note);
    }

    function loadNotesForChunk(chunkIndex) {
        if (chunkIndex < 0 || loadedNoteRanges[chunkIndex]) {
            return;
        }

        loadedNoteRanges[chunkIndex] = true;
        var requestedAtDepth = currentDepth();
        var chunkMeters = CHUNK_HEIGHT * METERS_PER_PIXEL;
        var minDepth = chunkIndex * chunkMeters;
        var maxDepth = minDepth + chunkMeters - 0.01;
        var query = new URLSearchParams({
            action: 'get_notes',
            min_depth: minDepth.toFixed(2),
            max_depth: maxDepth.toFixed(2)
        });

        apiRequest('api.php?' + query.toString())
            .then(function (payload) {
                (payload.notes || []).forEach(function (note) {
                    renderNote(note);
                    checkBeaconCrossing(note, requestedAtDepth, currentDepth());
                });
            })
            .catch(function (error) {
                setStatus('Could not load notes: ' + error.message, true);
            });
    }

    function loadNotesNearDepth(depth) {
        var chunkMeters = CHUNK_HEIGHT * METERS_PER_PIXEL;
        var firstChunk = Math.floor(depth / chunkMeters);
        var lastChunk = Math.floor((depth + window.innerHeight * METERS_PER_PIXEL) / chunkMeters);

        for (var index = firstChunk; index <= lastChunk; index += 1) {
            loadNotesForChunk(index);
        }
    }

    function addChunk() {
        var startMeters = (generatedChunks + 1) * CHUNK_HEIGHT * METERS_PER_PIXEL;
        var endMeters = startMeters + CHUNK_HEIGHT * METERS_PER_PIXEL;
        var zoneInfo = getZoneAtDepth(startMeters + (endMeters - startMeters) / 2);
        var zone = zoneInfo.zone;
        var chunk = document.createElement('section');
        var ruler = document.createElement('div');
        var landmark = document.createElement('article');

        chunk.className = 'depth-chunk generated-chunk';
        chunk.dataset.chunk = String(generatedChunks + 1);
        chunk.setAttribute('aria-label', 'Descent from ' + formatNumber(startMeters) + ' to ' + formatNumber(endMeters) + ' meters');

        ruler.className = 'depth-ruler';
        ruler.setAttribute('aria-hidden', 'true');
        ruler.innerHTML = '<span>' + formatNumber(startMeters) + ' m</span><span>' +
            formatNumber(startMeters + 100) + ' m</span><span>' +
            formatNumber(startMeters + 150) + ' m</span><span>' +
            formatNumber(endMeters) + ' m</span>';

        landmark.className = 'landmark';
        landmark.innerHTML = '<span class="landmark-index">DEPTH LOG &nbsp; / &nbsp; ' +
            String(generatedChunks + 1).padStart(2, '0') + '</span><h2>' +
            zone.title + '</h2><p>' + zone.detail + '</p><span class="landmark-depth">' +
            formatNumber(startMeters + 100) + ' M BELOW SURFACE</span>';

        chunk.appendChild(ruler);
        chunk.appendChild(landmark);
        addDepthReferences(chunk, startMeters, endMeters);
        generatedDepth.appendChild(chunk);
        generatedChunks += 1;
    }

    function ensureDepthAhead() {
        var scrollBottom = window.scrollY + window.innerHeight;
        while (track.scrollHeight - scrollBottom < APPEND_THRESHOLD) {
            addChunk();
        }
    }

    function updateReadings() {
        var pixels = Math.max(0, window.scrollY);
        var meters = pixels * METERS_PER_PIXEL;
        if (lastObservedDepth !== null) {
            checkBeaconCrossings(lastObservedDepth, meters);
        }
        lastObservedDepth = meters;
        var zoneInfo = getZoneAtDepth(meters);
        var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        var progress = Math.min(100, (pixels / maxScroll) * 100);
        var temperature = zoneInfo.zone.temperature +
            (zoneInfo.nextZone.temperature - zoneInfo.zone.temperature) * zoneInfo.progress;
        var pressure = 1 + meters / 10;

        metersDisplay.textContent = formatNumber(meters);
        pixelsDisplay.textContent = formatNumber(pixels);
        pressureDisplay.textContent = pressure.toLocaleString('en-US', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
        });
        temperatureDisplay.textContent = Math.round(temperature).toLocaleString('en-US');
        zoneDisplay.textContent = zoneInfo.zone.name;
        footerDepth.textContent = formatNumber(meters) + ' M BELOW SURFACE';
        progressFill.style.width = progress + '%';
        setZoneColor(zoneInfo.color);
        updateExplorer(meters, zoneInfo.zone);
        updateSoundscapeDepth(meters);
        updateDepthRuler(pixels);
        loadNotesNearDepth(meters);
    }

    function handleScroll() {
        if (frameQueued) {
            return;
        }

        frameQueued = true;
        window.requestAnimationFrame(function () {
            ensureDepthAhead();
            updateReadings();
            frameQueued = false;
        });
    }

    addDepthReferences(surfaceChunk, 0, CHUNK_HEIGHT * METERS_PER_PIXEL);

    for (var index = 0; index < INITIAL_CHUNKS; index += 1) {
        addChunk();
    }

    document.getElementById('drop-note-button').addEventListener('click', function () {
        activeNoteDepth = currentDepth();
        document.getElementById('note-depth-label').textContent = formatDepth(activeNoteDepth) + ' m';
        noteForm.reset();
        noteDialog.showModal();
        document.getElementById('note-author').focus();
    });

    soundToggle.addEventListener('click', function () {
        var requestedState = !soundscapeEnabled;
        setSoundscapeEnabled(requestedState);
        if (soundscapeEnabled === requestedState) {
            setStatus(requestedState ? 'Ambient soundscape enabled.' : 'Ambient soundscape muted.');
        }
    });

    noteForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var submitButton = noteForm.querySelector('[type="submit"]');
        var formData = new FormData(noteForm);
        submitButton.disabled = true;
        setStatus('Saving note…');

        apiRequest('api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'add_note',
                author: formData.get('author'),
                message: formData.get('message'),
                depth_meters: activeNoteDepth,
                beacon_color: formData.get('beacon_color')
            })
        }).then(function (payload) {
            var note = payload.note;
            var noteChunkIndex = Math.floor(activeNoteDepth / (CHUNK_HEIGHT * METERS_PER_PIXEL));
            while (generatedChunks < noteChunkIndex) {
                addChunk();
            }
            renderNote(note);
            window.dispatchEvent(new CustomEvent('abyss:note-created', { detail: note }));
            noteDialog.close();
            setStatus('Note saved at ' + formatDepth(activeNoteDepth) + ' m.');
        }).catch(function (error) {
            setStatus('Could not save note: ' + error.message, true);
        }).then(function () {
            submitButton.disabled = false;
        });
    });

    document.getElementById('save-depth-button').addEventListener('click', function () {
        activeSaveDepth = currentDepth();
        document.getElementById('save-depth-label').textContent = formatDepth(activeSaveDepth) + ' m';
        explorerForm.reset();
        explorerDialog.showModal();
        document.getElementById('explorer-name').focus();
    });

    explorerForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var submitButton = explorerForm.querySelector('[type="submit"]');
        var formData = new FormData(explorerForm);
        submitButton.disabled = true;
        setStatus('Saving your depth…');

        apiRequest('api.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'save_score',
                explorer_name: formData.get('explorer_name'),
                max_depth_meters: activeSaveDepth
            })
        }).then(function () {
            explorerDialog.close();
            setStatus('Personal best saved at ' + formatDepth(activeSaveDepth) + ' m.');
            return loadLeaderboard();
        }).catch(function (error) {
            setStatus('Could not save depth: ' + error.message, true);
        }).then(function () {
            submitButton.disabled = false;
        });
    });

    function loadLeaderboard() {
        return apiRequest('api.php?action=get_leaderboard')
            .then(function (payload) {
                leaderboardList.textContent = '';
                if (!payload.leaderboard || payload.leaderboard.length === 0) {
                    var empty = document.createElement('li');
                    empty.className = 'leaderboard-empty';
                    empty.textContent = 'No explorers yet.';
                    leaderboardList.appendChild(empty);
                    return;
                }

                payload.leaderboard.forEach(function (entry, index) {
                    var item = document.createElement('li');
                    var nameGroup = document.createElement('div');
                    var name = document.createElement('span');
                    var rank = document.createElement('span');
                    var depth = document.createElement('span');
                    var warpButton = document.createElement('button');
                    item.className = 'leaderboard-entry';
                    name.textContent = (index + 1) + '. ' + entry.explorer_name;
                    name.className = 'leaderboard-entry-name';
                    rank.className = 'leaderboard-rank';
                    rank.textContent = entry.rank_title;
                    nameGroup.className = 'leaderboard-entry-main';
                    depth.className = 'leaderboard-entry-depth';
                    depth.textContent = formatDepth(entry.max_depth_meters) + ' m';
                    nameGroup.appendChild(name);
                    nameGroup.appendChild(rank);
                    warpButton.className = 'leaderboard-warp';
                    warpButton.type = 'button';
                    warpButton.dataset.warpDepth = String(entry.max_depth_meters);
                    warpButton.textContent = 'WARP TO DEPTH';
                    warpButton.setAttribute('aria-label', 'Warp to ' + entry.explorer_name + ' at ' +
                        formatDepth(entry.max_depth_meters) + ' meters');
                    item.appendChild(nameGroup);
                    item.appendChild(depth);
                    item.appendChild(warpButton);
                    leaderboardList.appendChild(item);
                });
            })
            .catch(function (error) {
                leaderboardList.textContent = '';
                var item = document.createElement('li');
                item.className = 'leaderboard-empty';
                item.textContent = 'Standings unavailable.';
                leaderboardList.appendChild(item);
                setStatus('Could not load leaderboard: ' + error.message, true);
            });
    }

    function openLeaderboard() {
        leaderboardDrawer.classList.add('is-open');
        leaderboardBackdrop.classList.add('is-open');
        leaderboardDrawer.setAttribute('aria-hidden', 'false');
        leaderboardOpenButton.setAttribute('aria-expanded', 'true');
        loadLeaderboard();
        leaderboardCloseButton.focus();
    }

    function closeLeaderboard(restoreFocus) {
        leaderboardDrawer.classList.remove('is-open');
        leaderboardBackdrop.classList.remove('is-open');
        leaderboardDrawer.setAttribute('aria-hidden', 'true');
        leaderboardOpenButton.setAttribute('aria-expanded', 'false');
        if (restoreFocus) {
            leaderboardOpenButton.focus();
        }
    }

    leaderboardOpenButton.addEventListener('click', openLeaderboard);
    leaderboardCloseButton.addEventListener('click', function () {
        closeLeaderboard(true);
    });
    leaderboardBackdrop.addEventListener('click', function () {
        closeLeaderboard(true);
    });
    leaderboardList.addEventListener('click', function (event) {
        var warpButton = event.target.closest('[data-warp-depth]');
        if (!warpButton) {
            return;
        }

        var depth = Number(warpButton.dataset.warpDepth);
        closeLeaderboard(true);
        warpToDepth(depth, warpButton);
    });
    document.addEventListener('keydown', function (event) {
        if (!leaderboardDrawer.classList.contains('is-open')) {
            return;
        }

        if (event.key === 'Escape') {
            closeLeaderboard(true);
            return;
        }

        if (event.key !== 'Tab') {
            return;
        }

        var focusable = leaderboardDrawer.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])');
        if (focusable.length === 0) {
            event.preventDefault();
            return;
        }

        var first = focusable[0];
        var last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });

    var speedButtons = document.querySelectorAll('.speed-button');
    Array.prototype.forEach.call(speedButtons, function (button) {
        button.addEventListener('click', function () {
            selectedSpeed = Number(button.dataset.speed);
            Array.prototype.forEach.call(speedButtons, function (speedButton) {
                var isActive = speedButton === button;
                speedButton.classList.toggle('is-active', isActive);
                speedButton.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            });
            if (autoScrollActive) {
                setStatus('Auto-scroll running at ' + selectedSpeed + '×' + (selectedSpeed === 25 ? ' warp' : '') + ' speed.');
            }
        });
    });

    var autoScrollToggle = document.getElementById('auto-scroll-toggle');
    autoScrollToggle.addEventListener('click', function () {
        if (!autoScrollActive) {
            autoScrollActive = true;
            autoScrollToggle.setAttribute('aria-pressed', 'true');
            previousAutoScrollTime = 0;
            setStatus('Auto-scroll running at ' + selectedSpeed + '×' + (selectedSpeed === 25 ? ' warp' : '') + ' speed.');
            autoScrollFrame = window.requestAnimationFrame(runAutoScroll);
        } else {
            stopAutoScroll();
            setStatus('Auto-scroll paused.');
        }
    });

    function stopAutoScroll() {
        autoScrollActive = false;
        autoScrollToggle.setAttribute('aria-pressed', 'false');
        if (autoScrollFrame !== null) {
            window.cancelAnimationFrame(autoScrollFrame);
        }
        autoScrollFrame = null;
        previousAutoScrollTime = 0;
    }

    function runAutoScroll(timestamp) {
        if (!autoScrollActive) {
            return;
        }

        if (previousAutoScrollTime !== 0) {
            var elapsedSeconds = Math.min((timestamp - previousAutoScrollTime) / 1000, 0.1);
            var pixelsPerSecond = 100 * selectedSpeed;
            window.scrollBy(0, pixelsPerSecond * elapsedSeconds);
        }
        previousAutoScrollTime = timestamp;
        autoScrollFrame = window.requestAnimationFrame(runAutoScroll);
    }

    function warpToDepth(targetDepth, sourceButton) {
        if (!Number.isFinite(targetDepth) || targetDepth < 0 || targetDepth > 99999999.99) {
            setStatus('Enter a depth between 0 and 99,999,999.99 meters.', true);
            return;
        }

        if (autoScrollActive) {
            stopAutoScroll();
        }
        if (activeWarpFrame !== null) {
            window.cancelAnimationFrame(activeWarpFrame);
        }
        if (activeWarpButton) {
            activeWarpButton.disabled = false;
        }
        if (activeWarpScrollBehavior !== null) {
            document.documentElement.style.scrollBehavior = activeWarpScrollBehavior;
        }

        var targetChunk = Math.floor(targetDepth / (CHUNK_HEIGHT * METERS_PER_PIXEL));
        var requestId = ++jumpRequestId;
        activeWarpButton = sourceButton || null;
        if (activeWarpButton) {
            activeWarpButton.disabled = true;
        }
        setStatus('Preparing warp to ' + formatDepth(targetDepth) + ' m…');

        function prepareJump() {
            if (requestId !== jumpRequestId) {
                return;
            }

            var chunksAdded = 0;
            while (generatedChunks < targetChunk && chunksAdded < 40) {
                addChunk();
                chunksAdded += 1;
            }

            if (generatedChunks < targetChunk) {
                setStatus('Preparing depth ' + formatDepth(targetDepth) + ' m…');
                window.setTimeout(prepareJump, 0);
                return;
            }

            var targetPixels = targetDepth / METERS_PER_PIXEL;
            var startPixels = window.scrollY;
            var distance = targetPixels - startPixels;
            var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            var duration = reducedMotion
                ? 1
                : Math.min(1800, Math.max(450, 450 + Math.log10(Math.abs(distance) + 1) * 190));
            var startedAt = null;
            activeWarpScrollBehavior = document.documentElement.style.scrollBehavior;
            document.documentElement.style.scrollBehavior = 'auto';

            function finishWarp() {
                activeWarpFrame = null;
                document.documentElement.style.scrollBehavior = activeWarpScrollBehavior;
                activeWarpScrollBehavior = null;
                ensureDepthAhead();
                updateReadings();
                if (activeWarpButton) {
                    activeWarpButton.disabled = false;
                }
                activeWarpButton = null;
                setStatus('Warped to ' + formatDepth(targetDepth) + ' m.');
            }

            function animateWarp(timestamp) {
                if (requestId !== jumpRequestId) {
                    return;
                }

                if (startedAt === null) {
                    startedAt = timestamp;
                }
                var progress = Math.min(1, (timestamp - startedAt) / duration);
                var easedProgress = 1 - Math.pow(1 - progress, 3);
                window.scrollTo(0, startPixels + distance * easedProgress);

                if (progress < 1) {
                    activeWarpFrame = window.requestAnimationFrame(animateWarp);
                } else {
                    finishWarp();
                }
            }

            if (Math.abs(distance) < 1) {
                finishWarp();
                return;
            }
            activeWarpFrame = window.requestAnimationFrame(animateWarp);
        }

        prepareJump();
    }

    jumpForm.addEventListener('submit', function (event) {
        event.preventDefault();
        var targetDepth = Number(document.getElementById('jump-depth').value);
        warpToDepth(targetDepth, jumpForm.querySelector('[type="submit"]'));
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-close-dialog]'), function (button) {
        button.addEventListener('click', function () {
            button.closest('dialog').close();
        });
    });

    [noteDialog, explorerDialog].forEach(function (dialog) {
        dialog.addEventListener('click', function (event) {
            if (event.target === dialog) {
                dialog.close();
            }
        });
    });

    loadLeaderboard();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll);
    updateReadings();
})();
