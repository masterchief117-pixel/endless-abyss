<?php
$pageTitle = 'Cosmic Observatory — Endless Abyss';
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#050811">
    <meta name="description" content="A logarithmic 3D journey from a planet to the observable universe.">
    <title><?php echo htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8'); ?></title>
    <link rel="preconnect" href="https://cdn.jsdelivr.net">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        :root {
            color-scheme: dark;
            --ink: #edf4ff;
            --muted: #8e9bb0;
            --line: rgba(165, 190, 228, 0.15);
            --glass: rgba(9, 15, 29, 0.76);
            --cyan: #94d8d0;
            --violet: #9c8bff;
            --mono: "JetBrains Mono", Consolas, monospace;
            --display: "Space Grotesk", sans-serif;
        }

        * {
            box-sizing: border-box;
        }

        html,
        body {
            width: 100%;
            height: 100%;
            margin: 0;
            overflow: hidden;
            background: #050811;
            color: var(--ink);
            font-family: var(--display);
        }

        body {
            position: relative;
        }

        button,
        input,
        select,
        textarea {
            font: inherit;
        }

        button {
            color: inherit;
        }

        #universe-canvas {
            position: fixed;
            z-index: 0;
            inset: 0;
            display: block;
            width: 100%;
            height: 100%;
            touch-action: none;
        }

        .vignette {
            position: fixed;
            z-index: 1;
            inset: 0;
            background:
                radial-gradient(ellipse at center, transparent 35%, rgba(3, 5, 12, 0.2) 75%, rgba(3, 5, 12, 0.72)),
                linear-gradient(180deg, rgba(3, 5, 12, 0.34), transparent 25%, transparent 76%, rgba(3, 5, 12, 0.42));
            pointer-events: none;
        }

        .atlas-header,
        .atlas-panel,
        .scale-dock,
        .selection-hud,
        .renderer-badge {
            position: fixed;
            z-index: 3;
            border: 1px solid var(--line);
            background: var(--glass);
            box-shadow: 0 18px 65px rgba(0, 0, 0, 0.22);
            backdrop-filter: blur(18px);
        }

        .atlas-header {
            top: 20px;
            left: 22px;
            display: flex;
            align-items: center;
            gap: 15px;
            padding: 11px 15px 11px 12px;
            border-radius: 4px;
        }

        .back-link {
            display: grid;
            width: 32px;
            height: 32px;
            place-items: center;
            border: 1px solid var(--line);
            border-radius: 3px;
            color: #c5d5e8;
            text-decoration: none;
            transition: border-color 160ms ease, color 160ms ease;
        }

        .back-link:hover {
            border-color: rgba(148, 216, 208, 0.7);
            color: var(--cyan);
        }

        .atlas-title {
            margin: 0;
            font-size: 15px;
            font-weight: 600;
            letter-spacing: -0.035em;
        }

        .atlas-kicker {
            display: block;
            margin-bottom: 3px;
            color: var(--cyan);
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.18em;
        }

        .renderer-badge {
            top: 24px;
            right: 24px;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 8px 11px;
            border-radius: 3px;
            color: #c7d2e3;
            font-family: var(--mono);
            font-size: 9px;
            letter-spacing: 0.06em;
        }

        .renderer-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #8792a6;
        }

        .renderer-badge.is-ready .renderer-dot {
            background: var(--cyan);
            box-shadow: 0 0 10px var(--cyan);
        }

        .renderer-badge.is-error .renderer-dot {
            background: #ff8f91;
            box-shadow: 0 0 10px #ff8f91;
        }

        .atlas-panel {
            top: 91px;
            bottom: 112px;
            left: 22px;
            display: flex;
            width: 310px;
            flex-direction: column;
            overflow: hidden;
            border-radius: 4px;
        }

        .panel-section {
            padding: 17px;
            border-bottom: 1px solid var(--line);
        }

        .panel-section:last-child {
            border-bottom: 0;
        }

        .section-heading {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            margin: 0 0 12px;
            color: #b7c5d8;
            font-family: var(--mono);
            font-size: 9px;
            font-weight: 400;
            letter-spacing: 0.13em;
            text-transform: uppercase;
        }

        .section-count {
            color: #728198;
            font-size: 8px;
        }

        .galaxy-list {
            display: grid;
            max-height: 184px;
            gap: 4px;
            overflow-y: auto;
        }

        .galaxy-option {
            display: grid;
            grid-template-columns: 9px minmax(0, 1fr) auto;
            align-items: center;
            gap: 9px;
            width: 100%;
            padding: 8px 8px;
            border: 1px solid transparent;
            border-radius: 3px;
            color: #b9c5d6;
            background: transparent;
            cursor: pointer;
            font-size: 10px;
            text-align: left;
            transition: border-color 150ms ease, background 150ms ease;
        }

        .galaxy-option:hover,
        .galaxy-option.is-selected {
            border-color: rgba(148, 216, 208, 0.2);
            background: rgba(148, 216, 208, 0.07);
        }

        .galaxy-swatch {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            box-shadow: 0 0 9px currentColor;
        }

        .galaxy-distance {
            color: #74839b;
            font-family: var(--mono);
            font-size: 8px;
        }

        .field-status {
            min-height: 16px;
            margin: 9px 0 0;
            color: var(--muted);
            font-size: 9px;
            line-height: 1.5;
        }

        .field-status.is-error {
            color: #ffb1b1;
        }

        .select-label,
        .log-label {
            display: block;
            margin: 10px 0 6px;
            color: #8695a9;
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.11em;
            text-transform: uppercase;
        }

        .field-select,
        .log-input,
        .log-textarea {
            width: 100%;
            border: 1px solid rgba(165, 190, 228, 0.17);
            border-radius: 3px;
            outline: none;
            color: #e3ecf7;
            background: rgba(255, 255, 255, 0.035);
            font-size: 10px;
        }

        .field-select {
            height: 35px;
            padding: 0 9px;
        }

        .log-input,
        .log-textarea {
            padding: 9px;
        }

        .log-textarea {
            min-height: 72px;
            resize: vertical;
        }

        .field-select:focus,
        .log-input:focus,
        .log-textarea:focus {
            border-color: rgba(148, 216, 208, 0.66);
        }

        .atlas-button {
            display: inline-flex;
            min-height: 34px;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 0 11px;
            border: 1px solid rgba(148, 216, 208, 0.35);
            border-radius: 3px;
            color: #d7eee9;
            background: rgba(148, 216, 208, 0.08);
            cursor: pointer;
            font-size: 9px;
            letter-spacing: 0.07em;
            transition: background 150ms ease, border-color 150ms ease;
        }

        .atlas-button:hover,
        .atlas-button:focus-visible {
            border-color: rgba(148, 216, 208, 0.75);
            background: rgba(148, 216, 208, 0.16);
        }

        .atlas-button:disabled {
            cursor: wait;
            opacity: 0.5;
        }

        .atlas-button-secondary {
            width: 100%;
            margin-top: 10px;
            border-color: rgba(156, 139, 255, 0.34);
            color: #d9d3ff;
            background: rgba(156, 139, 255, 0.08);
        }

        .atlas-button-secondary:hover {
            border-color: rgba(156, 139, 255, 0.74);
            background: rgba(156, 139, 255, 0.16);
        }

        .system-meta {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
            margin-top: 12px;
        }

        .meta-cell {
            padding: 9px;
            border: 1px solid rgba(165, 190, 228, 0.1);
            border-radius: 3px;
            background: rgba(255, 255, 255, 0.02);
        }

        .meta-label {
            display: block;
            margin-bottom: 5px;
            color: #75839a;
            font-family: var(--mono);
            font-size: 7px;
            letter-spacing: 0.11em;
            text-transform: uppercase;
        }

        .meta-value {
            color: #dce8f6;
            font-family: var(--mono);
            font-size: 10px;
        }

        .selection-hud {
            top: 91px;
            bottom: 112px;
            right: 24px;
            width: min(350px, calc(100vw - 48px));
            padding: 17px;
            overflow-y: auto;
            border-radius: 4px;
        }

        .selection-overline {
            color: var(--cyan);
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.14em;
            text-transform: uppercase;
        }

        .selection-title {
            margin: 7px 0 5px;
            font-size: 19px;
            font-weight: 500;
            letter-spacing: -0.04em;
        }

        .selection-subtitle {
            margin: 0;
            color: #97a5b8;
            font-size: 9px;
            line-height: 1.55;
        }

        .telemetry-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
            margin-top: 14px;
        }

        .telemetry-item {
            padding-top: 8px;
            border-top: 1px solid rgba(165, 190, 228, 0.12);
        }

        .telemetry-item span {
            display: block;
            margin-bottom: 5px;
            color: #75839a;
            font-family: var(--mono);
            font-size: 7px;
            letter-spacing: 0.1em;
            text-transform: uppercase;
        }

        .telemetry-item strong {
            color: #dbe8f6;
            font-family: var(--mono);
            font-size: 10px;
            font-weight: 400;
        }

        .atmosphere-data {
            display: grid;
            gap: 8px;
            margin-top: 10px;
        }

        .telemetry-section-heading {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            margin: 16px 0 8px;
            color: #9baac0;
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.13em;
            text-transform: uppercase;
        }

        .esi-heading {
            margin-top: 14px;
        }

        .esi-value {
            color: var(--cyan);
            font-family: var(--mono);
            font-size: 9px;
        }

        .esi-track,
        .atmosphere-track {
            height: 5px;
            overflow: hidden;
            border-radius: 6px;
            background: rgba(165, 190, 228, 0.13);
        }

        .esi-fill,
        .atmosphere-fill {
            display: block;
            width: 0;
            height: 100%;
            border-radius: inherit;
            background: linear-gradient(90deg, #6b86e8, #70d7cf);
            transition: width 420ms ease;
        }

        .atmosphere-row {
            display: grid;
            grid-template-columns: 58px minmax(0, 1fr) 40px;
            align-items: center;
            gap: 8px;
            color: #aab8ca;
            font-family: var(--mono);
            font-size: 8px;
        }

        .atmosphere-row .atmosphere-track {
            height: 4px;
        }

        .atmosphere-row strong {
            color: #dce7f3;
            font-weight: 400;
            text-align: right;
        }

        .telemetry-footnote {
            margin: 7px 0 0;
            color: #74839b;
            font-size: 8px;
            line-height: 1.5;
        }

        .overlay-toggle {
            width: 100%;
            margin-top: 12px;
        }

        .overlay-toggle[hidden] {
            display: none;
        }

        .overlay-toggle[aria-pressed="true"] {
            border-color: rgba(156, 139, 255, 0.72);
            color: #e3dcff;
            background: rgba(156, 139, 255, 0.17);
        }

        .log-section {
            margin-top: 16px;
            padding-top: 13px;
            border-top: 1px solid var(--line);
        }

        .log-section[hidden] {
            display: none;
        }

        .log-form {
            margin-top: 10px;
        }

        .observatory-logs {
            display: grid;
            max-height: 135px;
            gap: 6px;
            margin: 10px 0 0;
            padding: 0;
            overflow-y: auto;
            list-style: none;
        }

        .observatory-logs li {
            padding: 7px 8px;
            border-left: 2px solid rgba(148, 216, 208, 0.45);
            color: #aab8ca;
            background: rgba(255, 255, 255, 0.025);
            font-size: 8px;
            line-height: 1.5;
            overflow-wrap: anywhere;
        }

        .observatory-logs strong {
            color: #dce7f3;
            font-weight: 500;
        }

        .scale-dock {
            right: 50%;
            bottom: 20px;
            width: min(760px, calc(100vw - 48px));
            padding: 13px 18px 12px;
            border-radius: 4px;
            transform: translateX(50%);
        }

        .scale-heading {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 13px;
        }

        .scale-heading span:first-child {
            color: #9baac0;
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.15em;
            text-transform: uppercase;
        }

        #scale-value {
            color: #e4f6f1;
            font-family: var(--mono);
            font-size: 11px;
            text-align: right;
        }

        .scale-track {
            position: relative;
            padding: 0 4px;
        }

        #scale-slider {
            display: block;
            width: 100%;
            height: 14px;
            margin: 0;
            appearance: none;
            background: transparent;
            cursor: ew-resize;
        }

        #scale-slider::-webkit-slider-runnable-track {
            height: 2px;
            border-radius: 2px;
            background: linear-gradient(90deg, #70d7cf, #8ca2ff 42%, #d2a7ff 72%, rgba(202, 217, 255, 0.48));
        }

        #scale-slider::-moz-range-track {
            height: 2px;
            border-radius: 2px;
            background: linear-gradient(90deg, #70d7cf, #8ca2ff 42%, #d2a7ff 72%, rgba(202, 217, 255, 0.48));
        }

        #scale-slider::-webkit-slider-thumb {
            width: 12px;
            height: 12px;
            margin-top: -5px;
            appearance: none;
            border: 2px solid #d5fff4;
            border-radius: 50%;
            background: #52bdb5;
            box-shadow: 0 0 14px rgba(112, 225, 214, 0.78);
        }

        #scale-slider::-moz-range-thumb {
            width: 9px;
            height: 9px;
            border: 2px solid #d5fff4;
            border-radius: 50%;
            background: #52bdb5;
            box-shadow: 0 0 14px rgba(112, 225, 214, 0.78);
        }

        .scale-marks {
            position: relative;
            height: 30px;
            margin: 5px 0 0;
        }

        .scale-mark {
            position: absolute;
            top: 0;
            display: grid;
            gap: 4px;
            justify-items: center;
            padding: 0;
            border: 0;
            color: #77869b;
            background: transparent;
            cursor: pointer;
            font-family: var(--mono);
            font-size: 7px;
            white-space: nowrap;
            transform: translateX(-50%);
        }

        .scale-mark::before {
            width: 1px;
            height: 5px;
            background: rgba(180, 203, 234, 0.5);
            content: "";
        }

        .scale-mark:hover,
        .scale-mark.is-active {
            color: #d8e9f5;
        }

        .scale-mark:first-child {
            transform: none;
        }

        .scale-mark:last-child {
            transform: translateX(-100%);
        }

        .gesture-hint {
            position: fixed;
            z-index: 2;
            bottom: 108px;
            left: 50%;
            color: rgba(192, 207, 229, 0.62);
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.08em;
            pointer-events: none;
            text-align: center;
            transform: translateX(-50%);
        }

        .load-error {
            position: fixed;
            z-index: 8;
            inset: 0;
            display: none;
            place-items: center;
            padding: 24px;
            background: rgba(3, 5, 12, 0.84);
            text-align: center;
        }

        .load-error.is-visible {
            display: grid;
        }

        .load-error-card {
            max-width: 470px;
            padding: 24px;
            border: 1px solid rgba(255, 143, 145, 0.32);
            border-radius: 4px;
            background: #0c1220;
        }

        .load-error h2 {
            margin: 0 0 9px;
            font-size: 18px;
        }

        .load-error p {
            margin: 0;
            color: #b0bdcf;
            font-size: 11px;
            line-height: 1.7;
        }

        @media (max-width: 760px) {
            .atlas-header {
                top: 10px;
                left: 10px;
                padding: 8px 10px;
            }

            .atlas-title {
                font-size: 13px;
            }

            .renderer-badge {
                top: 14px;
                right: 10px;
                padding: 7px 8px;
                font-size: 7px;
            }

            .atlas-panel {
                top: 67px;
                bottom: auto;
                left: 10px;
                width: min(240px, 38vw);
                max-height: min(42vh, 360px);
                overflow-y: auto;
            }

            .panel-section {
                padding: 11px;
            }

            .galaxy-list {
                max-height: 105px;
            }

            .selection-hud {
                top: auto;
                right: 10px;
                bottom: 104px;
                width: min(270px, 38vw);
                max-height: 45vh;
                padding: 11px;
            }

            .selection-title {
                font-size: 15px;
            }

            .scale-dock {
                bottom: 10px;
                width: calc(100vw - 20px);
                padding: 10px 11px 8px;
            }

            .scale-mark {
                font-size: 6px;
            }

            .gesture-hint {
                bottom: 98px;
                width: calc(100vw - 20px);
                font-size: 7px;
            }
        }

        @media (prefers-reduced-motion: reduce) {
            *,
            *::before,
            *::after {
                scroll-behavior: auto !important;
                transition-duration: 0.01ms !important;
            }
        }
    </style>
    <style>
        .glass {
            border: 1px solid rgba(165, 190, 228, 0.18);
            background: rgba(9, 15, 29, 0.78);
            box-shadow: 0 18px 65px rgba(0, 0, 0, 0.25);
            backdrop-filter: blur(18px);
        }

        .top-hud {
            position: fixed;
            z-index: 4;
            top: 16px;
            right: 18px;
            left: 18px;
            display: flex;
            min-height: 64px;
            align-items: center;
            justify-content: space-between;
            gap: 20px;
            padding: 10px 15px;
            border-radius: 6px;
        }

        .brand,
        .hud-controls,
        .telemetry-readout,
        .breadcrumbs {
            display: flex;
            align-items: center;
        }

        .brand {
            min-width: 220px;
            gap: 11px;
        }

        .pulse-dot,
        .status-dot {
            width: 7px;
            height: 7px;
            flex: 0 0 auto;
            border-radius: 50%;
            background: var(--cyan);
            box-shadow: 0 0 12px rgba(148, 216, 208, 0.9);
        }

        .brand h1 {
            margin: 0;
            color: #e5f1ff;
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.13em;
        }

        .breadcrumbs {
            min-height: 15px;
            gap: 6px;
            margin-top: 5px;
            color: #8d9bb1;
            font-family: var(--mono);
            font-size: 8px;
        }

        .breadcrumb-button {
            padding: 0;
            border: 0;
            color: #a7b6ca;
            background: transparent;
            cursor: pointer;
            font: inherit;
        }

        .breadcrumb-button:hover {
            color: var(--cyan);
        }

        .telemetry-readout {
            gap: 24px;
        }

        .telemetry-readout > div {
            display: grid;
            gap: 4px;
        }

        .lbl,
        .rail-label {
            color: #75839a;
            font-family: var(--mono);
            font-size: 7px;
            letter-spacing: 0.12em;
            text-transform: uppercase;
        }

        .telemetry-readout strong {
            color: #dce8f6;
            font-family: var(--mono);
            font-size: 10px;
            font-weight: 400;
        }

        .hud-controls {
            justify-content: flex-end;
            gap: 9px;
        }

        .hud-controls button,
        .nav-pill,
        .filter-btn,
        .icon-btn,
        .log-form button {
            min-height: 32px;
            padding: 0 11px;
            border: 1px solid rgba(165, 190, 228, 0.2);
            border-radius: 4px;
            color: #cbd7e8;
            background: rgba(255, 255, 255, 0.035);
            cursor: pointer;
            font-size: 9px;
            text-decoration: none;
            transition: border-color 150ms ease, background 150ms ease, color 150ms ease;
        }

        .hud-controls button:hover,
        .nav-pill:hover,
        .filter-btn:hover,
        .icon-btn:hover,
        .log-form button:hover {
            border-color: rgba(148, 216, 208, 0.65);
            color: var(--cyan);
        }

        .hud-controls button:disabled {
            cursor: wait;
            opacity: 0.6;
        }

        .catalog-actions {
            position: fixed;
            z-index: 11;
            top: 132px;
            left: 74px;
            display: grid;
            width: 154px;
            gap: 6px;
        }

        .catalog-actions button,
        .catalog-generate {
            min-height: 32px;
            padding: 0 10px;
            border: 1px solid rgba(165, 190, 228, 0.22);
            border-radius: 4px;
            color: #cbd7e8;
            background: rgba(9, 15, 29, 0.82);
            cursor: pointer;
            font-size: 9px;
            text-align: left;
        }

        .catalog-actions button:hover,
        .catalog-generate:hover {
            border-color: rgba(148, 216, 208, 0.65);
            color: var(--cyan);
        }

        .catalog-picker {
            z-index: 12;
            top: 132px;
            bottom: auto;
            right: 18px;
            left: auto;
            display: grid;
            width: min(320px, calc(100vw - 90px));
            max-height: calc(100vh - 112px);
            gap: 8px;
            padding: 14px;
            overflow-y: auto;
        }

        .catalog-picker[hidden] {
            display: none !important;
        }

        .catalog-picker-heading {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            margin-bottom: 4px;
        }

        .catalog-picker-heading h2 {
            margin: 4px 0 0;
            font-size: 14px;
            font-weight: 500;
        }

        .catalog-picker-kicker {
            color: var(--cyan);
            font-family: var(--mono);
            font-size: 7px;
            letter-spacing: 0.12em;
        }

        .catalog-picker-field {
            color: #aab8ca;
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.08em;
            text-transform: uppercase;
        }

        .catalog-picker select {
            width: 100%;
            min-height: 34px;
            padding: 6px 8px;
            border: 1px solid rgba(165, 190, 228, 0.18);
            border-radius: 4px;
            color: #e3ecf7;
            background: #101a2b;
            font-size: 10px;
        }

        .catalog-galaxy-list {
            padding: 7px 8px;
            border: 1px solid rgba(165, 190, 228, 0.1);
            border-radius: 4px;
        }

        .catalog-galaxy-list summary {
            color: #aab8ca;
            cursor: pointer;
            font-size: 9px;
        }

        .catalog-system-meta {
            display: flex;
            justify-content: space-between;
            color: #8290a6;
            font-family: var(--mono);
            font-size: 8px;
        }

        .catalog-generate {
            text-align: center;
        }

        .sync-toast {
            position: fixed;
            z-index: 20;
            right: 20px;
            bottom: 86px;
            display: flex;
            width: min(390px, calc(100vw - 32px));
            align-items: flex-start;
            gap: 12px;
            padding: 14px 16px;
            border: 1px solid rgba(148, 216, 208, 0.32);
            border-radius: 6px;
            color: #e5f1ff;
            background: rgba(9, 15, 29, 0.9);
            box-shadow: 0 16px 55px rgba(0, 0, 0, 0.38);
            backdrop-filter: blur(20px);
            animation: sync-toast-in 220ms ease-out both;
        }

        .sync-toast[hidden] {
            display: none;
        }

        .sync-toast.is-hiding {
            animation: sync-toast-out 260ms ease-in both;
        }

        .sync-toast-indicator {
            width: 10px;
            height: 10px;
            flex: 0 0 auto;
            margin-top: 3px;
            border: 2px solid rgba(148, 216, 208, 0.35);
            border-top-color: var(--cyan);
            border-radius: 50%;
            animation: sync-spin 800ms linear infinite;
        }

        .sync-toast:not(.is-loading) .sync-toast-indicator {
            border: 0;
            background: var(--cyan);
            animation: none;
            box-shadow: 0 0 10px rgba(148, 216, 208, 0.65);
        }

        .sync-toast.is-error {
            border-color: rgba(255, 143, 145, 0.48);
        }

        .sync-toast.is-error .sync-toast-indicator {
            background: #ff8f91;
            box-shadow: 0 0 10px rgba(255, 143, 145, 0.55);
        }

        .mission-backdrop {
            position: fixed;
            z-index: 28;
            inset: 0;
            background: rgba(3, 5, 12, 0.58);
            backdrop-filter: blur(3px);
        }

        .mission-backdrop[hidden],
        .mission-drawer[hidden] {
            display: none;
        }

        .mission-drawer {
            position: fixed;
            z-index: 29;
            top: 0;
            right: 0;
            bottom: 0;
            display: flex;
            width: min(440px, 100vw);
            flex-direction: column;
            gap: 16px;
            padding: 22px;
            overflow-y: auto;
            border-left: 1px solid rgba(148, 216, 208, 0.24);
            background: rgba(7, 13, 27, 0.96);
            box-shadow: -24px 0 80px rgba(0, 0, 0, 0.42);
            animation: mission-drawer-in 220ms ease-out both;
        }

        @keyframes mission-drawer-in {
            from { opacity: 0; transform: translateX(24px); }
            to { opacity: 1; transform: translateX(0); }
        }

        .mission-header,
        .mission-header > div,
        .mission-form,
        .mission-distances,
        .mission-time {
            display: grid;
            gap: 10px;
        }

        .mission-header {
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: start;
            gap: 16px;
            padding-bottom: 14px;
            border-bottom: 1px solid var(--line);
        }

        .mission-kicker {
            color: var(--cyan);
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.15em;
        }

        .mission-title {
            margin: 0;
            font-size: 19px;
            font-weight: 500;
            letter-spacing: -0.035em;
        }

        .mission-intro,
        .mission-assumption,
        .mission-save-status {
            margin: 0;
            color: #94a3b8;
            font-size: 9px;
            line-height: 1.55;
        }

        .mission-close {
            width: 32px;
            min-height: 32px;
            border: 1px solid var(--line);
            border-radius: 4px;
            color: #cad7e8;
            background: rgba(255, 255, 255, 0.04);
            cursor: pointer;
            font-size: 18px;
        }

        .mission-form {
            gap: 12px;
        }

        .mission-field {
            display: grid;
            min-width: 0;
            gap: 6px;
        }

        .mission-field > span {
            color: #8493a8;
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.1em;
            text-transform: uppercase;
        }

        .mission-field select,
        .mission-field input {
            width: 100%;
            min-height: 36px;
            padding: 0 10px;
            border: 1px solid rgba(165, 190, 228, 0.18);
            border-radius: 4px;
            outline: none;
            color: #e3ecf7;
            background: #10182a;
            font-size: 10px;
        }

        .mission-field select:focus,
        .mission-field input:focus {
            border-color: rgba(148, 216, 208, 0.66);
        }

        .mission-endpoints,
        .mission-distances {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 9px;
        }

        .mission-distances {
            grid-template-columns: repeat(3, minmax(0, 1fr));
        }

        .mission-distance-card {
            min-width: 0;
            padding: 10px 8px;
            border: 1px solid rgba(165, 190, 228, 0.12);
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.025);
        }

        .mission-distance-card span,
        .mission-distance-card strong {
            display: block;
        }

        .mission-distance-card span {
            margin-bottom: 6px;
            color: #75839a;
            font-family: var(--mono);
            font-size: 7px;
            letter-spacing: 0.1em;
            text-transform: uppercase;
        }

        .mission-distance-card strong {
            overflow-wrap: anywhere;
            color: #dce8f6;
            font-family: var(--mono);
            font-size: 9px;
            font-weight: 400;
        }

        .mission-time {
            min-height: 88px;
            align-content: center;
            padding: 14px;
            border: 1px solid rgba(148, 216, 208, 0.22);
            border-radius: 5px;
            background: linear-gradient(135deg, rgba(112, 215, 207, 0.08), rgba(156, 139, 255, 0.07));
        }

        .mission-time-label {
            color: #91a1b7;
            font-family: var(--mono);
            font-size: 8px;
            letter-spacing: 0.12em;
            text-transform: uppercase;
        }

        #mission-time-readout {
            color: #e8f8f6;
            font-size: 14px;
            font-weight: 500;
            line-height: 1.4;
        }

        #mission-time-detail {
            color: #a0aec0;
            font-size: 9px;
            line-height: 1.5;
        }

        .mission-warp {
            display: grid;
            gap: 8px;
            padding: 10px;
            border: 1px solid rgba(156, 139, 255, 0.22);
            border-radius: 4px;
            background: rgba(156, 139, 255, 0.05);
        }

        .mission-warp[hidden],
        .mission-scope[hidden] {
            display: none;
        }

        .mission-warp-heading {
            display: flex;
            justify-content: space-between;
            color: #b7abd9;
            font-family: var(--mono);
            font-size: 8px;
        }

        #mission-warp-factor {
            width: 100%;
            accent-color: #a99aff;
        }

        .mission-actions {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
        }

        .mission-action {
            min-height: 38px;
            padding: 0 10px;
            border: 1px solid rgba(148, 216, 208, 0.32);
            border-radius: 4px;
            color: #d7eee9;
            background: rgba(148, 216, 208, 0.08);
            cursor: pointer;
            font-size: 9px;
            transition: background 150ms ease, border-color 150ms ease;
        }

        .mission-action:hover,
        .mission-action:focus-visible {
            border-color: rgba(148, 216, 208, 0.72);
            background: rgba(148, 216, 208, 0.16);
        }

        .mission-action:disabled {
            cursor: wait;
            opacity: 0.55;
        }

        .mission-action-primary {
            border-color: rgba(156, 139, 255, 0.42);
            color: #e1dcff;
            background: rgba(156, 139, 255, 0.1);
        }

        .mission-save-status.is-error {
            color: #ffb1b1;
        }

        .sync-toast strong {
            display: block;
            margin-bottom: 4px;
            font-size: 11px;
            font-weight: 500;
        }

        .sync-toast p {
            margin: 0;
            color: #9eacc0;
            font-size: 9px;
            line-height: 1.5;
        }

        @keyframes sync-spin {
            to { transform: rotate(360deg); }
        }

        @keyframes sync-toast-in {
            from { opacity: 0; transform: translateY(10px); }
            to { opacity: 1; transform: translateY(0); }
        }

        @keyframes sync-toast-out {
            to { opacity: 0; transform: translateY(8px); }
        }

        .renderer-badge {
            position: static;
            padding: 5px 7px;
            box-shadow: none;
            font-size: 7px;
        }

        .survey-status {
            position: fixed;
            z-index: 3;
            top: 91px;
            left: 50%;
            max-width: min(460px, calc(100vw - 32px));
            padding: 7px 11px;
            border: 1px solid var(--line);
            border-radius: 4px;
            color: #aab8ca;
            background: rgba(9, 15, 29, 0.62);
            font-size: 9px;
            text-align: center;
            transform: translateX(-50%);
        }

        .survey-status.is-error {
            color: #ffb1b1;
        }

        .star-hover-tooltip {
            position: fixed;
            z-index: 20;
            max-width: 250px;
            padding: 8px 10px;
            border: 1px solid rgba(133, 188, 255, 0.3);
            border-radius: 6px;
            color: #e8f2ff;
            background: rgba(8, 15, 30, 0.88);
            box-shadow: 0 8px 28px rgba(0, 0, 0, 0.32);
            font-size: 10px;
            pointer-events: none;
            backdrop-filter: blur(12px);
        }

        .star-hover-tooltip[hidden] {
            display: none;
        }

        .scale-rail {
            position: fixed;
            z-index: 3;
            top: 50%;
            left: 18px;
            display: flex;
            width: 46px;
            height: min(360px, 52vh);
            flex-direction: column;
            align-items: center;
            justify-content: space-between;
            padding: 12px 8px;
            border-radius: 6px;
            transform: translateY(-50%);
        }

        .rail-label {
            font-size: 6px;
            text-align: center;
            writing-mode: vertical-rl;
            transform: rotate(180deg);
        }

        #cosmic-slider {
            width: 180px;
            height: 18px;
            margin: 0;
            appearance: none;
            background: transparent;
            cursor: ns-resize;
            direction: rtl;
            transform: rotate(-90deg);
        }

        #cosmic-slider::-webkit-slider-runnable-track {
            height: 2px;
            background: linear-gradient(90deg, #70d7cf, #8ca2ff 42%, #d2a7ff 72%, rgba(202, 217, 255, 0.48));
        }

        #cosmic-slider::-moz-range-track {
            height: 2px;
            background: linear-gradient(90deg, #70d7cf, #8ca2ff 42%, #d2a7ff 72%, rgba(202, 217, 255, 0.48));
        }

        #cosmic-slider::-webkit-slider-thumb {
            width: 12px;
            height: 12px;
            margin-top: -5px;
            appearance: none;
            border: 2px solid #d5fff4;
            border-radius: 50%;
            background: #52bdb5;
            box-shadow: 0 0 14px rgba(112, 225, 214, 0.78);
        }

        #cosmic-slider::-moz-range-thumb {
            width: 9px;
            height: 9px;
            border: 2px solid #d5fff4;
            border-radius: 50%;
            background: #52bdb5;
            box-shadow: 0 0 14px rgba(112, 225, 214, 0.78);
        }

        .selection-hud.inspector {
            z-index: 4;
            top: 96px;
            right: 18px;
            bottom: 86px;
            width: min(350px, calc(100vw - 36px));
            padding: 17px;
            overflow-y: auto;
            border-radius: 6px;
        }

        .selection-hud.inspector[hidden],
        .atlas-panel[hidden],
        .scale-dock[hidden] {
            display: none !important;
        }

        .inspector-header {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
        }

        .inspector-header .selection-title {
            margin-top: 8px;
        }

        .badge {
            display: inline-block;
            padding: 4px 6px;
            border: 1px solid rgba(148, 216, 208, 0.28);
            border-radius: 3px;
            color: var(--cyan);
            font-family: var(--mono);
            font-size: 7px;
            letter-spacing: 0.1em;
        }

        .icon-btn {
            width: 30px;
            min-height: 30px;
            padding: 0;
            font-size: 12px;
        }

        .lore {
            margin: 9px 0 0;
            color: #97a5b8;
            font-size: 9px;
            line-height: 1.6;
        }

        .logs-section {
            margin-top: 16px;
            padding-top: 13px;
            border-top: 1px solid var(--line);
        }

        .logs-section h3,
        .atmo-section h3 {
            margin: 0;
            color: #b7c5d8;
            font-family: var(--mono);
            font-size: 8px;
            font-weight: 400;
            letter-spacing: 0.12em;
            text-transform: uppercase;
        }

        .logs-list {
            display: grid;
            max-height: 145px;
            gap: 6px;
            margin: 10px 0 0;
            padding: 0;
            overflow-y: auto;
            list-style: none;
        }

        .logs-list li {
            padding: 7px 8px;
            border-left: 2px solid rgba(148, 216, 208, 0.45);
            color: #aab8ca;
            background: rgba(255, 255, 255, 0.025);
            font-size: 8px;
            line-height: 1.5;
            overflow-wrap: anywhere;
        }

        .logs-list strong {
            color: #dce7f3;
            font-weight: 500;
        }

        .log-form {
            display: grid;
            gap: 7px;
            margin-top: 10px;
        }

        .log-form input,
        .log-form textarea,
        #search-input {
            width: 100%;
            min-height: 34px;
            padding: 8px 9px;
            border: 1px solid rgba(165, 190, 228, 0.17);
            border-radius: 4px;
            outline: none;
            color: #e3ecf7;
            background: rgba(255, 255, 255, 0.035);
            font: inherit;
            font-size: 9px;
        }

        .log-form input:focus,
        .log-form textarea:focus,
        #search-input:focus {
            border-color: rgba(148, 216, 208, 0.66);
        }

        .log-form button {
            justify-self: start;
        }

        .bottom-dock {
            position: fixed;
            z-index: 4;
            right: 50%;
            bottom: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            max-width: calc(100vw - 110px);
            padding: 8px;
            border-radius: 6px;
            transform: translateX(50%);
        }

        .filter-btn {
            min-height: 30px;
            padding: 0 9px;
            font-size: 8px;
            white-space: nowrap;
        }

        .filter-btn.active {
            border-color: rgba(148, 216, 208, 0.55);
            color: #d7eee9;
            background: rgba(148, 216, 208, 0.12);
        }

        .modal {
            position: fixed;
            z-index: 10;
            inset: 0;
            display: grid;
            align-items: start;
            justify-items: center;
            padding: 18vh 16px 16px;
            background: rgba(3, 5, 12, 0.58);
        }

        .modal.hidden {
            display: none;
        }

        .modal-box {
            width: min(620px, 100%);
            max-height: 62vh;
            padding: 12px;
            overflow: auto;
            border-radius: 6px;
        }

        #search-results {
            display: grid;
            gap: 4px;
            margin: 9px 0 0;
            padding: 0;
            list-style: none;
        }

        .search-result {
            width: 100%;
            padding: 9px;
            border: 1px solid transparent;
            border-radius: 4px;
            color: #cbd7e8;
            background: transparent;
            cursor: pointer;
            font-size: 10px;
            text-align: left;
        }

        .search-result:hover,
        .search-result:focus-visible {
            border-color: rgba(148, 216, 208, 0.35);
            background: rgba(148, 216, 208, 0.08);
        }

        .gesture-hint {
            bottom: 68px;
            left: 50%;
            z-index: 3;
        }

        @media (max-width: 760px) {
            .top-hud {
                top: 8px;
                right: 8px;
                left: 8px;
                flex-wrap: wrap;
                gap: 7px;
                min-height: 54px;
                padding: 7px 9px;
            }

            .catalog-actions {
                top: 168px;
                left: 48px;
                width: min(154px, calc(100vw - 58px));
            }

            .catalog-actions button {
                min-height: 30px;
                padding: 0 8px;
                font-size: 8px;
            }

            .catalog-picker {
                top: 168px;
                right: 8px;
                left: auto;
                width: min(310px, calc(100vw - 58px));
                max-height: calc(100vh - 145px);
                padding: 11px;
            }

            .brand {
                min-width: 0;
                flex: 1 1 45%;
            }

            .brand h1 {
                font-size: 9px;
            }

            .telemetry-readout {
                gap: 10px;
            }

            .hud-controls {
                flex: 1 1 100%;
                flex-wrap: wrap;
                justify-content: flex-start;
            }

            .renderer-badge {
                display: none;
            }

            .survey-status {
                top: 101px;
                font-size: 8px;
            }

            .scale-rail {
                top: 52%;
                left: 7px;
                width: 36px;
                height: 230px;
                padding: 8px 5px;
            }

            #cosmic-slider {
                width: 130px;
            }

            .selection-hud.inspector {
                top: auto;
                right: 8px;
                bottom: 87px;
                width: min(300px, calc(100vw - 58px));
                max-height: 50vh;
                padding: 11px;
            }

            .bottom-dock {
                right: 8px;
                bottom: 8px;
                left: 52px;
                justify-content: flex-start;
                gap: 4px;
                max-width: none;
                overflow-x: auto;
                padding: 6px;
                transform: none;
            }

            .filter-btn {
                padding: 0 7px;
                font-size: 7px;
            }

            .gesture-hint {
                bottom: 58px;
                width: calc(100vw - 54px);
                font-size: 7px;
            }
        }
    </style>
    <link rel="stylesheet" href="universe.css">
    <script type="importmap">
        {
            "imports": {
                "three/webgpu": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js",
                "three/tsl": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.tsl.js"
            }
        }
    </script>
    <script type="module" src="universe_engine.js?v=<?php echo time(); ?>"></script>
    <script type="module" src="mission_planner.js?v=<?php echo time(); ?>"></script>
</head>
<body>
    <canvas id="universe-canvas" aria-label="Interactive logarithmic 3D universe explorer"></canvas>
    <div class="vignette" aria-hidden="true"></div>

    <header class="top-hud glass">
        <div class="brand">
            <span class="pulse-dot" aria-hidden="true"></span>
            <div>
                <h1>COSMIC OBSERVATORY</h1>
                <nav id="breadcrumbs" class="breadcrumbs" aria-label="Current location"></nav>
            </div>
        </div>
        <div class="telemetry-readout" aria-live="polite">
            <div><span class="lbl">SCALE</span><strong id="scale-readout">—</strong></div>
            <div><span class="lbl">TIER</span><strong id="tier-readout">—</strong></div>
            <div><span class="lbl">CATALOG</span><strong id="catalog-count" hidden>—</strong></div>
        </div>
        <div class="hud-controls">
            <button id="btn-search" type="button" title="Shortcut: Ctrl + K">Search Cosmos (Ctrl+K)</button>
            <button id="btn-sync-nasa" type="button">Sync Live NASA Catalog</button>
            <button id="btn-mission-planner" type="button">Mission Planner</button>
            <button id="btn-reset-universe" type="button" title="Return to the Solar System">Reset to Solar System</button>
            <a href="index.php" class="nav-pill">↓ Return to Earth</a>
            <div class="renderer-badge" id="renderer-badge" role="status">
                <span class="renderer-dot" aria-hidden="true"></span>
                <span id="renderer-label">INITIALIZING RENDERER</span>
            </div>
        </div>
    </header>
    <nav class="catalog-actions" aria-label="Catalog navigation shortcuts">
        <button id="btn-change-galaxy" type="button" aria-controls="catalog-picker" aria-expanded="false">Change galaxy</button>
        <button id="btn-select-system" type="button" aria-controls="catalog-picker" aria-expanded="false">Select star system</button>
    </nav>
    <p class="survey-status" id="catalog-status" role="status" aria-live="polite"></p>
    <div class="star-hover-tooltip" id="star-hover-tooltip" role="tooltip" hidden></div>
    <div id="mission-backdrop" class="mission-backdrop" hidden></div>
    <aside id="mission-drawer" class="mission-drawer glass" role="dialog" aria-modal="true" aria-labelledby="mission-title" hidden>
        <header class="mission-header">
            <div>
                <span class="mission-kicker">INTERSTELLAR FLIGHT CONTROL</span>
                <h2 class="mission-title" id="mission-title">Space Mission Planner</h2>
            </div>
            <button id="mission-close" class="mission-close" type="button" aria-label="Close mission planner">×</button>
        </header>
        <p class="mission-intro">Plot a route and compare propulsion times. Planet distances use the minimum separation between catalogued circular orbits; stellar and galactic routes use catalog coordinates.</p>
        <form id="mission-form" class="mission-form">
            <label class="mission-field" for="mission-route-type">
                <span>Route scale</span>
                <select id="mission-route-type">
                    <option value="planet">Planet to planet · one system</option>
                    <option value="system">Star to star · one galaxy</option>
                    <option value="galaxy">Galaxy to galaxy</option>
                </select>
            </label>
            <label id="mission-system-scope" class="mission-field mission-scope" for="mission-system">
                <span>Star system</span>
                <select id="mission-system"></select>
            </label>
            <label id="mission-galaxy-scope" class="mission-field mission-scope" for="mission-galaxy" hidden>
                <span>Galaxy</span>
                <select id="mission-galaxy"></select>
            </label>
            <div class="mission-endpoints">
                <label class="mission-field" for="mission-origin">
                    <span>Origin</span>
                    <select id="mission-origin" required></select>
                </label>
                <label class="mission-field" for="mission-destination">
                    <span>Destination</span>
                    <select id="mission-destination" required></select>
                </label>
            </div>
            <label class="mission-field" for="mission-name">
                <span>Mission name · optional</span>
                <input id="mission-name" type="text" maxlength="160" placeholder="Auto-name from route">
            </label>
            <label class="mission-field" for="mission-propulsion">
                <span>Propulsion system</span>
                <select id="mission-propulsion">
                    <option value="chemical">Chemical rocket · Voyager-class · 61,000 km/h</option>
                    <option value="fusion">Ion / nuclear fusion · 0.05c</option>
                    <option value="lightsail">Relativistic light-sail · 0.99c</option>
                    <option value="alcubierre">Alcubierre warp drive · 10c–10,000,000c</option>
                </select>
            </label>
            <div id="mission-warp-control" class="mission-warp" hidden>
                <div class="mission-warp-heading">
                    <span>Warp factor</span>
                    <strong id="mission-warp-value">1,000c</strong>
                </div>
                <input id="mission-warp-factor" type="range" min="0" max="1000" step="1" value="333" aria-label="Warp factor from 10c to 10,000,000c">
                <div class="mission-warp-heading"><span>10c</span><span>10,000,000c</span></div>
            </div>
        </form>
        <div class="mission-distances" aria-live="polite">
            <div class="mission-distance-card"><span>Distance · AU</span><strong id="mission-distance-au">—</strong></div>
            <div class="mission-distance-card"><span>Distance · LY</span><strong id="mission-distance-ly">—</strong></div>
            <div class="mission-distance-card"><span>Distance · KM</span><strong id="mission-distance-km">—</strong></div>
        </div>
        <p class="mission-assumption" id="mission-distance-note">Select two catalog objects to calculate the route.</p>
        <section class="mission-time" aria-live="polite">
            <span class="mission-time-label">Estimated transit</span>
            <strong id="mission-time-readout">—</strong>
            <span id="mission-time-detail">Choose a propulsion system.</span>
        </section>
        <div class="mission-actions">
            <button id="mission-plot" class="mission-action" type="button">Plot 3D trajectory</button>
            <button id="mission-save" class="mission-action mission-action-primary" type="button">Save flight plan</button>
        </div>
        <p id="mission-save-status" class="mission-save-status" role="status" aria-live="polite"></p>
    </aside>
    <div id="nasa-sync-toast" class="sync-toast glass" role="status" aria-live="polite" hidden>
        <span class="sync-toast-indicator" aria-hidden="true"></span>
        <div>
            <strong id="nasa-sync-message"></strong>
            <p id="nasa-sync-detail"></p>
        </div>
    </div>

    <aside class="scale-rail glass" aria-label="Cosmic scale">
        <span class="rail-label">EDGE · 46.5 BLY</span>
        <input type="range" id="cosmic-slider" min="0" max="100" step="1" value="52" aria-label="Cosmic scale zoom">
        <span class="rail-label">PLANET · KM</span>
    </aside>

    <aside id="inspector-panel" class="selection-hud inspector glass" aria-live="polite" aria-label="Astro-telemetry inspector" hidden>
        <div class="inspector-header">
            <div>
                <span class="badge" id="selection-kind">PLANET</span>
                <h2 class="selection-title" id="selection-title">Select a world</h2>
            </div>
            <button id="close-inspector" class="icon-btn" type="button" aria-label="Close inspector">×</button>
        </div>
        <p class="lore selection-subtitle" id="selection-subtitle"></p>
        <div class="telemetry-grid">
            <div class="telemetry-item">
                <span>Class · radius</span>
                <strong id="telemetry-radius">—</strong>
            </div>
            <div class="telemetry-item">
                <span>Mass · gravity</span>
                <strong id="telemetry-mass">—</strong>
            </div>
            <div class="telemetry-item">
                <span>Orbital period</span>
                <strong id="telemetry-period">—</strong>
            </div>
            <div class="telemetry-item">
                <span>Surface temperature</span>
                <strong id="telemetry-temperature">—</strong>
            </div>
        </div>
        <div class="telemetry-section-heading esi-heading">
            <span>Habitability Index (ESI)</span>
            <strong class="esi-value" id="telemetry-esi-value">—</strong>
        </div>
        <div class="esi-track" role="progressbar" aria-label="Earth similarity index" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <span class="esi-fill" id="telemetry-esi-fill"></span>
        </div>
        <p class="telemetry-footnote" id="telemetry-esi-note">Calculated from cataloged planetary properties.</p>
        <section class="atmo-section">
            <h3>Atmospheric Composition <span id="telemetry-atmosphere-status"></span></h3>
            <div class="atmosphere-data" id="telemetry-atmosphere"></div>
        </section>
        <p class="telemetry-footnote" id="telemetry-atmosphere-note"></p>
        <button class="atlas-button overlay-toggle" id="overlay-toggle" type="button" aria-pressed="false" hidden>
            Axial tilt &amp; orbit overlay
        </button>
        <section class="logs-section log-section" id="log-section" hidden>
            <h3>Astronomer Field Notes</h3>
            <ul class="logs-list observatory-logs" id="observatory-logs" aria-live="polite"></ul>
            <form class="log-form" id="log-form">
                <input type="text" id="astronomer-name" name="astronomer_name" placeholder="Astronomer name" maxlength="100" required>
                <textarea id="observation-note" name="observation_note" placeholder="Log observation to phpMyAdmin..." maxlength="4000" required></textarea>
                <button type="submit">Transmit Log</button>
            </form>
        </section>
    </aside>

    <aside class="bottom-dock glass" aria-label="Observation filters">
        <button class="filter-btn active" type="button" data-filter="visible" aria-pressed="true">Visible Light</button>
        <button class="filter-btn" type="button" data-filter="infrared" aria-pressed="false">Infrared (JWST)</button>
        <button class="filter-btn" type="button" data-filter="xray" aria-pressed="false">X-Ray High-Energy</button>
        <button id="btn-habitable" class="filter-btn" type="button" aria-pressed="false">Habitable Zone: OFF</button>
    </aside>

    <div id="search-modal" class="modal hidden" role="dialog" aria-modal="true" aria-label="Search Cosmos">
        <div class="modal-box glass">
            <input type="text" id="search-input" placeholder="Warp to a galaxy, star, or planet…" autocomplete="off" aria-label="Search galaxies, stars, and planets">
            <ul id="search-results" aria-live="polite"></ul>
        </div>
    </div>

    <aside id="catalog-picker" class="atlas-panel catalog-picker glass" aria-label="Catalog navigation" aria-hidden="true" hidden>
        <div class="catalog-picker-heading">
            <div>
                <span class="catalog-picker-kicker">CATALOG NAVIGATION</span>
                <h2>Choose a destination</h2>
            </div>
            <button id="close-catalog-picker" class="icon-btn" type="button" aria-label="Close catalog navigation">×</button>
        </div>
        <label class="catalog-picker-field" for="galaxy-select">Galaxy</label>
        <select id="galaxy-select"></select>
        <details class="catalog-galaxy-list">
            <summary>Browse galaxies <span id="galaxy-count" class="section-count"></span></summary>
            <div id="galaxy-list" class="galaxy-list"></div>
        </details>
        <label class="catalog-picker-field" for="system-select">Star system</label>
        <select id="system-select"></select>
        <label class="catalog-picker-field" for="planet-select">Planet</label>
        <select id="planet-select"></select>
        <div class="catalog-system-meta">
            <span id="system-class"></span>
            <span id="system-temperature"></span>
        </div>
        <button id="generate-system" class="catalog-generate" type="button">Generate star system</button>
    </aside>

    <p class="gesture-hint">DRAG TO ORBIT · SCROLL OR USE THE SCALE RAIL TO TRAVERSE COSMIC SCALES</p>

    <div class="load-error" id="load-error" role="alert">
        <div class="load-error-card">
            <h2>3D renderer unavailable</h2>
            <p id="load-error-message">The WebGPU and WebGL 2 renderers could not be initialized.</p>
        </div>
    </div>
</body>
</html>
