
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ODYSSEY // Orbital Entry to Abyssal Trench</title>
  <style>
    :root {
      --hud-bg: rgba(5, 9, 17, 0.78);
      --hud-bg-strong: rgba(4, 8, 15, 0.92);
      --hud-border: rgba(135, 198, 255, 0.22);
      --hud-border-hi: rgba(114, 224, 255, 0.62);
      --cyan: #6ce5ff;
      --amber: #f6b94c;
      --green: #4ef29c;
      --crimson: #ff4d6d;
      --text-main: #eef5ff;
      --text-dim: #8da8c8;
      --mono: ui-monospace, 'Cascadia Mono', 'SFMono-Regular', Menlo, Consolas, monospace;
      --sans: 'Segoe UI', system-ui, -apple-system, sans-serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }

    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #020307;
      color: var(--text-main);
      font-family: var(--sans);
      user-select: none;
      -webkit-font-smoothing: antialiased;
    }

    #threeCanvas {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      z-index: 1;
      cursor: grab;
    }
    #threeCanvas:active { cursor: grabbing; }

    .letterbox {
      position: fixed;
      left: 0;
      right: 0;
      height: 3.2vh;
      max-height: 32px;
      background: #020307;
      z-index: 3;
      pointer-events: none;
      transition: transform 0.35s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.3s ease;
    }
    #cinemaLetterboxTop { top: 0; border-bottom: 1px solid rgba(130, 190, 255, 0.08); }
    #cinemaLetterboxBottom { bottom: 0; border-top: 1px solid rgba(130, 190, 255, 0.08); }
    body.cinema-off #cinemaLetterboxTop { transform: translateY(-100%); opacity: 0; }
    body.cinema-off #cinemaLetterboxBottom { transform: translateY(100%); opacity: 0; }

    #satMapLayer {
      position: fixed;
      inset: 0;
      z-index: 4;
      pointer-events: none;
      opacity: 0;
      display: none;
    }
    #satCanvas {
      width: 100%;
      height: 100%;
      display: block;
    }
    .sat-scanlines {
      position: absolute;
      inset: 0;
      background: repeating-linear-gradient(
        to bottom,
        rgba(255, 255, 255, 0) 0px,
        rgba(255, 255, 255, 0) 2px,
        rgba(0, 18, 34, 0.16) 3px
      );
      pointer-events: none;
    }
    .sat-hud {
      position: absolute;
      inset: 24px;
      border: 1px solid rgba(108, 229, 255, 0.26);
      box-shadow: inset 0 0 85px rgba(0, 8, 20, 0.8);
      pointer-events: none;
    }
    .sat-hud::before,
    .sat-hud::after {
      content: "";
      position: absolute;
      width: 24px;
      height: 24px;
      border-color: var(--cyan);
      border-style: solid;
    }
    .sat-hud::before { top: -1px; left: -1px; border-width: 2px 0 0 2px; }
    .sat-hud::after { bottom: -1px; right: -1px; border-width: 0 2px 2px 0; }

    .sat-badge {
      position: absolute;
      top: 16px;
      left: 18px;
      background: rgba(4, 10, 20, 0.86);
      border: 1px solid rgba(108, 229, 255, 0.42);
      border-left: 3px solid var(--cyan);
      padding: 8px 14px;
      border-radius: 3px;
      font-family: var(--mono);
      font-size: 11.5px;
      letter-spacing: 0.09em;
      color: #96efff;
      font-variant-numeric: tabular-nums;
    }
    .sat-mode {
      position: absolute;
      top: 16px;
      right: 18px;
      background: rgba(4, 10, 20, 0.86);
      border: 1px solid rgba(246, 185, 76, 0.45);
      padding: 7px 12px;
      border-radius: 3px;
      font-family: var(--mono);
      font-size: 11px;
      letter-spacing: 0.12em;
      color: var(--amber);
    }
    .sat-scale {
      position: absolute;
      bottom: 102px;
      right: 22px;
      background: rgba(4, 10, 20, 0.86);
      border-bottom: 2px solid var(--cyan);
      border-left: 2px solid var(--cyan);
      border-right: 2px solid var(--cyan);
      padding: 4px 12px;
      font-family: var(--mono);
      font-size: 11px;
      letter-spacing: 0.08em;
      color: #d6f3ff;
      font-variant-numeric: tabular-nums;
    }

    #titleSlam {
      position: fixed;
      inset: 0;
      z-index: 6;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      opacity: 0;
      transform: scale(1.22);
      transition: opacity 0.2s ease-out, transform 0.34s cubic-bezier(0.16, 1, 0.3, 1);
    }
    #titleSlam.visible {
      opacity: 1;
      transform: scale(1);
    }
    .slam-kicker {
      font-family: var(--mono);
      font-size: clamp(11px, 1.25vw, 15px);
      letter-spacing: 0.46em;
      color: var(--crimson);
      text-transform: uppercase;
      margin-bottom: 10px;
      text-shadow: 0 0 18px rgba(255, 77, 109, 0.75);
    }
    .slam-main {
      font-size: clamp(38px, 6.8vw, 96px);
      font-weight: 900;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #ffd57a;
      text-shadow:
        0 4px 0 #702410,
        0 14px 36px rgba(0, 0, 0, 0.92),
        0 0 42px rgba(255, 178, 56, 0.45);
      line-height: 0.94;
      text-align: center;
    }
    .slam-flare {
      width: min(76vw, 820px);
      height: 2px;
      margin-top: 14px;
      background: linear-gradient(90deg, transparent, #4cc9f0, #ffffff, #ffd166, transparent);
      box-shadow: 0 0 22px rgba(76, 201, 240, 0.85);
    }
    .slam-sub {
      margin-top: 12px;
      font-family: var(--mono);
      font-size: clamp(10.5px, 1.05vw, 13px);
      letter-spacing: 0.28em;
      color: #d8ecff;
      background: rgba(5, 10, 22, 0.82);
      padding: 6px 16px;
      border-radius: 3px;
      border: 1px solid rgba(255, 209, 102, 0.34);
    }

    .telemetry {
      position: fixed;
      top: max(16px, 4vh);
      left: 20px;
      right: 20px;
      z-index: 10;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      pointer-events: none;
      gap: 12px;
      flex-wrap: wrap;
    }
    .hud-card {
      background: var(--hud-bg);
      border: 1px solid var(--hud-border);
      border-left: 3px solid var(--cyan);
      border-radius: 6px;
      padding: 11px 16px;
      pointer-events: auto;
      min-width: 288px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    }
    .hud-top-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .phase-tag {
      font-family: var(--mono);
      font-size: 10.5px;
      letter-spacing: 0.16em;
      color: var(--cyan);
      font-weight: 700;
      text-transform: uppercase;
    }
    .fps-badge {
      font-family: var(--mono);
      font-size: 10px;
      font-weight: 700;
      color: var(--green);
      background: rgba(14, 34, 28, 0.85);
      border: 1px solid rgba(78, 242, 156, 0.35);
      border-radius: 3px;
      padding: 2px 6px;
      font-variant-numeric: tabular-nums;
    }
    .alt-readout {
      font-family: var(--mono);
      font-size: 25px;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #ffffff;
      margin: 2px 0;
      font-variant-numeric: tabular-nums;
    }
    .vel-readout {
      font-family: var(--mono);
      font-size: 11px;
      color: var(--text-dim);
      font-variant-numeric: tabular-nums;
    }
    .sub-telemetry {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      margin-top: 7px;
      padding-top: 6px;
      border-top: 1px solid rgba(135, 198, 255, 0.14);
      font-family: var(--mono);
      font-size: 10px;
      letter-spacing: 0.08em;
      color: #7ea3c9;
      font-variant-numeric: tabular-nums;
    }
    #tempValue { color: var(--amber); }

    .top-actions {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
      pointer-events: auto;
      max-width: 680px;
    }

    button {
      background: rgba(10, 17, 31, 0.86);
      color: #dcebff;
      border: 1px solid rgba(118, 188, 255, 0.28);
      border-radius: 5px;
      padding: 7px 11px;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      cursor: pointer;
      transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
    }
    button:hover {
      background: rgba(26, 48, 84, 0.94);
      border-color: var(--hud-border-hi);
      color: #ffffff;
    }
    button.active {
      background: rgba(18, 96, 142, 0.92);
      border-color: var(--cyan);
      color: #ffffff;
      box-shadow: 0 0 14px rgba(76, 201, 240, 0.3);
    }
    button.accent-warn {
      border-color: rgba(246, 185, 76, 0.45);
      color: #ffe2a8;
    }
    button.accent-warn:hover {
      background: rgba(120, 74, 18, 0.88);
      border-color: var(--amber);
      color: #ffffff;
    }
    button.accent-fps {
      border-color: rgba(78, 242, 156, 0.42);
      color: #a8ffd0;
    }

    #inspectorPanel {
      position: fixed;
      top: calc(max(16px, 4vh) + 52px);
      right: 20px;
      z-index: 12;
      width: 256px;
      background: var(--hud-bg-strong);
      border: 1px solid var(--hud-border);
      border-top: 2px solid var(--amber);
      border-radius: 6px;
      padding: 14px;
      display: none;
      flex-direction: column;
      gap: 7px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.6);
    }
    #inspectorPanel.open { display: flex; }
    #inspectorPanel h4 {
      font-family: var(--mono);
      font-size: 10.5px;
      letter-spacing: 0.16em;
      color: var(--amber);
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    #inspectorPanel button { width: 100%; text-align: left; }

    #infoCard {
      position: fixed;
      bottom: calc(max(14px, 3.8vh) + 88px);
      left: 20px;
      z-index: 11;
      max-width: 320px;
      display: none;
      background: var(--hud-bg-strong);
      border: 1px solid rgba(246, 185, 76, 0.45);
      border-left: 3px solid var(--amber);
      border-radius: 6px;
      padding: 13px 16px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.6);
    }
    #infoTitle {
      font-size: 14.5px;
      font-weight: 700;
      color: var(--amber);
      letter-spacing: 0.03em;
    }
    #infoMeta {
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--cyan);
      margin: 4px 0 7px;
      letter-spacing: 0.06em;
    }
    #infoDesc {
      font-size: 12.5px;
      line-height: 1.48;
      color: #d3e4fa;
    }

    .hud-bottom {
      position: fixed;
      bottom: max(12px, 3.6vh);
      left: 20px;
      right: 20px;
      z-index: 10;
      background: var(--hud-bg);
      border: 1px solid var(--hud-border);
      border-radius: 8px;
      padding: 10px 15px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    }
    .phase-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
    }
    .phase-btns {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .phase-btn {
      padding: 5px 10px;
      font-size: 10.5px;
    }
    .controls-hint {
      font-family: var(--mono);
      font-size: 10.5px;
      color: var(--text-dim);
      letter-spacing: 0.04em;
    }

    #progressSlider {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 4px;
      border-radius: 99px;
      background: rgba(135, 198, 255, 0.22);
      outline: none;
      cursor: pointer;
    }
    #progressSlider::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--cyan);
      border: 2px solid #040812;
      box-shadow: 0 0 12px rgba(108, 229, 255, 0.9);
      cursor: pointer;
    }
    #progressSlider::-moz-range-thumb {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--cyan);
      border: 2px solid #040812;
      box-shadow: 0 0 12px rgba(108, 229, 255, 0.9);
      cursor: pointer;
    }

    @media (max-width: 780px) {
      .hud-card { min-width: 0; padding: 9px 12px; }
      .alt-readout { font-size: 20px; }
      .controls-hint { display: none; }
    }
  </style>

  <script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/"
    }
  }
  </script>
</head>
<body>
  <canvas id="threeCanvas"></canvas>

  <div id="cinemaLetterboxTop" class="letterbox"></div>
  <div id="cinemaLetterboxBottom" class="letterbox"></div>

  <div id="satMapLayer">
    <canvas id="satCanvas"></canvas>
    <div class="sat-scanlines"></div>
    <div class="sat-hud">
      <div class="sat-badge" id="satCoords">SAT-LINK // 04°02'38.4"S 39°40'05.1"E • LOCKING LZ-09</div>
      <div class="sat-mode" id="satMode">OPTICS: EO/IR THERMAL LOCK</div>
      <div class="sat-scale" id="satScale">ALT 42.0 KM • ZOOM 6.4x</div>
    </div>
  </div>

  <div id="titleSlam">
    <div class="slam-kicker">ATMOSPHERIC BREACH CONFIRMED • SECTOR 09</div>
    <div class="slam-main">NEW MOMBASA</div>
    <div class="slam-flare"></div>
    <div class="slam-sub">FICTIONAL COASTAL MEGACITY • POP. 14.2M</div>
  </div>

  <div class="telemetry">
    <div class="hud-card">
      <div class="hud-top-row">
        <div class="phase-tag" id="phaseLabel">ACT 01 // ORBITAL APPROACH</div>
        <div class="fps-badge" id="fpsValue">60 FPS</div>
      </div>
      <div class="alt-readout" id="altValue">+185.0 KM</div>
      <div class="vel-readout" id="velValue">7.80 KM/S • VANGUARD-IX DROPSHIP</div>
      <div class="sub-telemetry">
        <span id="tempValue">SHIELD 180°C</span>
        <span id="lensValue">LENS 50MM ANAMORPHIC</span>
      </div>
    </div>

    <div class="top-actions">
      <button id="btnAuto" class="active">Auto Flow: ON</button>
      <button id="btnAudio">Sound FX: OFF</button>
      <button id="btnFlares" class="accent-warn">Flares [F]</button>
      <button id="btnInspect">Inspect Ship</button>
      <button id="btnTime">Sky: Golden Sunset</button>
      <button id="btnQuality" class="accent-fps">GFX: HIGH</button>
      <button id="btnCinema" class="active">Cinema FX: ON</button>
    </div>
  </div>

  <div id="inspectorPanel">
    <h4>Vanguard-IX Systems</h4>
    <button id="togVtol">VTOL Nacelles: Cruise</button>
    <button id="togGear">Landing Gear: Stowed</button>
    <button id="togRamp">Boarding Ramp: Sealed</button>
    <button id="togLights">Searchlights: OFF</button>
    <button id="togBurner">Thruster Plumes: ON</button>
    <button id="togShield">Re-Entry Heat Glow: OFF</button>
    <button id="btnInspectFlares" class="accent-warn">Fire Magnesium Flares [F]</button>
  </div>

  <div id="infoCard">
    <div id="infoTitle"></div>
    <div id="infoMeta"></div>
    <div id="infoDesc"></div>
  </div>

  <div class="hud-bottom">
    <div class="phase-row">
      <div class="phase-btns">
        <button class="phase-btn active" data-p="0">01 Orbit</button>
        <button class="phase-btn" data-p="230">02 Satellite Dive</button>
        <button class="phase-btn" data-p="430">03 City Approach</button>
        <button class="phase-btn" data-p="600">04 VTOL Landing</button>
        <button class="phase-btn" data-p="740">05 Pier Transfer</button>
        <button class="phase-btn" data-p="880">06 Abyss Trench</button>
      </div>
      <span class="controls-hint">Drag: Orbit • Scroll: Scrub • [F]: Flares • [Space]: Play</span>
    </div>
    <input id="progressSlider" type="range" min="0" max="1000" value="0" />
  </div>

  <script type="module" src="./abyss_3d.js"></script>
</body>
</html>
