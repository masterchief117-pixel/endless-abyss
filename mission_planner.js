const API_URL = 'mission_api.php';
const AU_IN_KM = 149597870.7;
const LY_IN_KM = 9.46073047258e12;
const AU_PER_LY = 63241.077084266;
const $ = (id) => document.getElementById(id);

const plannerButton = $('btn-mission-planner');
const drawer = $('mission-drawer');
const backdrop = $('mission-backdrop');
const closeButton = $('mission-close');
const routeType = $('mission-route-type');
const systemScope = $('mission-system-scope');
const systemSelect = $('mission-system');
const galaxyScope = $('mission-galaxy-scope');
const galaxySelect = $('mission-galaxy');
const originSelect = $('mission-origin');
const destinationSelect = $('mission-destination');
const propulsionSelect = $('mission-propulsion');
const warpControl = $('mission-warp-control');
const warpSlider = $('mission-warp-factor');
const warpValue = $('mission-warp-value');
const distanceAu = $('mission-distance-au');
const distanceLy = $('mission-distance-ly');
const distanceKm = $('mission-distance-km');
const distanceNote = $('mission-distance-note');
const timeReadout = $('mission-time-readout');
const timeDetail = $('mission-time-detail');
const plotButton = $('mission-plot');
const saveButton = $('mission-save');
const saveStatus = $('mission-save-status');
const missionName = $('mission-name');

let catalog = { galaxies: [], systems: [], planets: [] };
let catalogLoaded = false;
let lastRoute = null;
let saving = false;

function formatNumber(value, maximumFractionDigits = 2) {
    if (!Number.isFinite(value)) {
        return '—';
    }
    if (value !== 0 && Math.abs(value) < 0.000001) {
        return value.toExponential(3);
    }
    return value.toLocaleString(undefined, { maximumFractionDigits });
}

function warpFactorFromSlider() {
    return 10 * (1000000 ** (Number(warpSlider.value) / 1000));
}

function formatDuration(years) {
    if (years >= 1) {
        return `${formatNumber(years, 2)} years`;
    }
    const days = years * 365.25;
    if (days >= 1) {
        return `${formatNumber(days, 1)} days`;
    }
    const hours = days * 24;
    if (hours >= 1) {
        return `${formatNumber(hours, 1)} hours`;
    }
    return `${formatNumber(hours * 60, 1)} minutes`;
}

function selectedEntity(type, id) {
    const collection = { planet: 'planets', system: 'systems', galaxy: 'galaxies' }[type];
    const entries = collection ? catalog[collection] || [] : [];
    return entries.find((entry) => String(entry.id) === String(id));
}

function fillSelect(select, entries, labelFor, previousValue, fallbackIndex = 0) {
    select.textContent = '';
    entries.forEach((entry) => {
        const option = document.createElement('option');
        option.value = String(entry.id);
        option.textContent = labelFor(entry);
        select.appendChild(option);
    });

    if (!entries.length) {
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = 'No catalog entries available';
        select.appendChild(empty);
        select.disabled = true;
        return;
    }

    select.disabled = false;
    const previousExists = entries.some((entry) => String(entry.id) === previousValue);
    select.value = previousExists
        ? previousValue
        : String(entries[Math.min(fallbackIndex, entries.length - 1)].id);
}

function currentEntries() {
    const type = routeType.value;
    if (type === 'planet') {
        return catalog.planets.filter((planet) => String(planet.system_id) === systemSelect.value);
    }
    if (type === 'system') {
        return catalog.systems.filter((system) => String(system.galaxy_id) === galaxySelect.value);
    }
    return catalog.galaxies;
}

function updateEndpoints() {
    const type = routeType.value;
    const originBefore = originSelect.value;
    const destinationBefore = destinationSelect.value;
    systemScope.hidden = type !== 'planet';
    galaxyScope.hidden = type !== 'system';

    if (type === 'planet') {
        fillSelect(
            systemSelect,
            catalog.systems,
            (system) => `${system.name} · ${system.galaxy_name}`,
            systemSelect.value
        );
    } else if (type === 'system') {
        fillSelect(
            galaxySelect,
            catalog.galaxies,
            (galaxy) => galaxy.name,
            galaxySelect.value
        );
    }

    const entries = currentEntries();
    fillSelect(
        originSelect,
        entries,
        (entry) => entry.name,
        originBefore,
        0
    );
    const preferredDestination = entries.findIndex((entry) => String(entry.id) === destinationBefore);
    const destinationIndex = preferredDestination >= 0 && String(entries[preferredDestination].id) !== originSelect.value
        ? preferredDestination
        : 1;
    fillSelect(
        destinationSelect,
        entries,
        (entry) => entry.name,
        destinationBefore === originSelect.value ? '' : destinationBefore,
        destinationIndex
    );
    if (destinationSelect.value === originSelect.value && entries.length > 1) {
        destinationSelect.value = String(entries[1].id);
    }
    updateReadout();
}

function distanceBetween(type, origin, destination) {
    if (type === 'planet') {
        if (Number(origin.system_id) !== Number(destination.system_id)) {
            throw new Error('Choose planets from the same star system.');
        }
        const au = Math.abs(Number(origin.distance_au) - Number(destination.distance_au));
        return { au, ly: au / AU_PER_LY, km: au * AU_IN_KM };
    }
    if (type === 'system') {
        if (Number(origin.galaxy_id) !== Number(destination.galaxy_id)) {
            throw new Error('Choose star systems from the same galaxy.');
        }
        const dx = Number(origin.x) - Number(destination.x);
        const dy = Number(origin.y) - Number(destination.y);
        const dz = Number(origin.z) - Number(destination.z);
        const ly = Math.hypot(dx, dy, dz);
        return { au: ly * AU_PER_LY, ly, km: ly * LY_IN_KM };
    }

    const dx = Number(origin.coord_x) - Number(destination.coord_x);
    const dy = Number(origin.coord_y) - Number(destination.coord_y);
    const dz = Number(origin.coord_z) - Number(destination.coord_z);
    const ly = Math.hypot(dx, dy, dz) * 1000000;
    return { au: ly * AU_PER_LY, ly, km: ly * LY_IN_KM };
}

function travelEstimate(distance, mode, warpFactor) {
    if (mode === 'chemical') {
        const years = (distance.km / 61000) / (24 * 365.25);
        return {
            primary: formatDuration(years),
            detail: 'Voyager-class chemical cruise · 61,000 km/h',
            stored: `${formatDuration(years)} · Voyager-class at 61,000 km/h`,
        };
    }
    if (mode === 'fusion') {
        const years = distance.ly / 0.05;
        return {
            primary: formatDuration(years),
            detail: 'Ion / nuclear fusion drive · 0.05c',
            stored: `${formatDuration(years)} · 0.05c`,
        };
    }
    if (mode === 'lightsail') {
        const observerYears = distance.ly / 0.99;
        const gamma = 1 / Math.sqrt(1 - (0.99 ** 2));
        const crewYears = observerYears / gamma;
        return {
            primary: `${formatDuration(observerYears)} Earth time`,
            detail: `${formatDuration(crewYears)} crew time · γ = ${formatNumber(gamma, 2)} at 0.99c`,
            stored: `Earth observer: ${formatDuration(observerYears)} · Crew: ${formatDuration(crewYears)} · γ = ${formatNumber(gamma, 2)}`,
        };
    }

    const years = distance.ly / warpFactor;
    const displayFactor = Math.round(warpFactor).toLocaleString();
    return {
        primary: formatDuration(years),
        detail: `Alcubierre metric estimate · ${displayFactor}c · speculative`,
        stored: `${formatDuration(years)} · warp factor ${displayFactor}c`,
    };
}

function routePosition(type, entity) {
    if (type === 'galaxy') {
        return [
            Number(entity.coord_x) * 6,
            Number(entity.coord_y) * 6,
            Number(entity.coord_z) * 6,
        ];
    }
    if (type === 'system') {
        const galaxy = catalog.galaxies.find((entry) => Number(entry.id) === Number(entity.galaxy_id));
        const galaxyRadiusLy = Math.max(1, Number(galaxy?.diameter_kly) * 500);
        const position = [
            Number(entity.x) / galaxyRadiusLy * 66,
            Number(entity.y) / galaxyRadiusLy * 66,
            Number(entity.z) / galaxyRadiusLy * 66,
        ];
        if (Math.hypot(...position) < 12) {
            const systems = catalog.systems.filter((entry) => Number(entry.galaxy_id) === Number(entity.galaxy_id));
            const index = systems.findIndex((entry) => Number(entry.id) === Number(entity.id));
            const angle = index * 2.399963;
            const radius = 15 + (index / Math.max(1, systems.length - 1)) * 45;
            position.splice(
                0,
                3,
                Math.cos(angle) * radius,
                0.3 + index * 0.12,
                Math.sin(angle) * radius
            );
        }
        return position;
    }

    const planets = catalog.planets
        .filter((entry) => Number(entry.system_id) === Number(entity.system_id))
        .sort((left, right) => Number(left.distance_au) - Number(right.distance_au));
    const index = planets.findIndex((entry) => Number(entry.id) === Number(entity.id));
    const semiMajor = 3.2 + Math.log1p(Number(entity.distance_au)) * 3.25 + index * 1.4;
    const semiMinor = semiMajor * (0.76 + (index % 4) * 0.045);
    const angle = (index / Math.max(1, planets.length)) * Math.PI * 2;
    return [
        Math.cos(angle) * semiMajor,
        Math.sin(angle) * semiMajor * 0.11,
        Math.sin(angle) * semiMinor,
    ];
}

function currentRoute() {
    const type = routeType.value;
    const origin = selectedEntity(type, originSelect.value);
    const destination = selectedEntity(type, destinationSelect.value);
    if (!origin || !destination || Number(origin.id) === Number(destination.id)) {
        return null;
    }

    const distance = distanceBetween(type, origin, destination);
    const mode = propulsionSelect.value;
    const warpFactor = warpFactorFromSlider();
    return {
        type,
        origin,
        destination,
        distance,
        mode,
        warpFactor,
        estimate: travelEstimate(distance, mode, warpFactor),
    };
}

function updateReadout() {
    const warpFactor = warpFactorFromSlider();
    warpValue.textContent = `${Math.round(warpFactor).toLocaleString()}c`;
    warpControl.hidden = propulsionSelect.value !== 'alcubierre';

    try {
        const route = currentRoute();
        if (!route) {
            lastRoute = null;
            distanceAu.textContent = '—';
            distanceLy.textContent = '—';
            distanceKm.textContent = '—';
            timeReadout.textContent = 'Select two different objects';
            timeDetail.textContent = 'A route requires distinct catalog entries.';
            distanceNote.textContent = 'Choose a route scale and two endpoints.';
            plotButton.disabled = true;
            saveButton.disabled = true;
            return;
        }

        lastRoute = route;
        distanceAu.textContent = `${formatNumber(route.distance.au, 4)} AU`;
        distanceLy.textContent = `${formatNumber(route.distance.ly, 6)} ly`;
        distanceKm.textContent = `${formatNumber(route.distance.km, 2)} km`;
        timeReadout.textContent = route.estimate.primary;
        timeDetail.textContent = route.estimate.detail;
        distanceNote.textContent = route.type === 'planet'
            ? 'Minimum semimajor-axis separation; assumes coplanar circular orbits, not instantaneous positions.'
            : route.type === 'system'
                ? '3D Euclidean separation from catalogued star-system coordinates.'
                : '3D Euclidean separation from catalogued galaxy coordinates.';
        plotButton.disabled = false;
        saveButton.disabled = saving;
    } catch (error) {
        lastRoute = null;
        distanceNote.textContent = error.message;
        plotButton.disabled = true;
        saveButton.disabled = true;
    }
}

function plotRoute(route = lastRoute) {
    if (!route) {
        return;
    }
    window.dispatchEvent(new CustomEvent('cosmic:mission-trajectory', {
        detail: {
            routeType: route.type,
            originName: route.origin.name,
            destinationName: route.destination.name,
            fromPosition: routePosition(route.type, route.origin),
            toPosition: routePosition(route.type, route.destination),
        },
    }));
}

async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    let payload;
    try {
        payload = await response.json();
    } catch (error) {
        throw new Error('The mission API returned unreadable JSON.');
    }
    if (!response.ok) {
        throw new Error(payload.error || 'The mission request could not be completed.');
    }
    return payload;
}

async function loadOptions() {
    try {
        catalog = await requestJson(`${API_URL}?action=options`);
        catalogLoaded = true;
        fillSelect(systemSelect, catalog.systems, (system) => `${system.name} · ${system.galaxy_name}`, '');
        fillSelect(galaxySelect, catalog.galaxies, (galaxy) => galaxy.name, '');
        updateEndpoints();
    } catch (error) {
        saveStatus.textContent = `Catalog unavailable: ${error.message}`;
        saveStatus.classList.add('is-error');
        plotButton.disabled = true;
        saveButton.disabled = true;
    }
}

function openPlanner() {
    if (!catalogLoaded) {
        loadOptions();
    }
    $('search-modal').classList.add('hidden');
    backdrop.hidden = false;
    drawer.hidden = false;
    plannerButton.setAttribute('aria-expanded', 'true');
    routeType.focus();
}

function closePlanner() {
    drawer.hidden = true;
    backdrop.hidden = true;
    plannerButton.setAttribute('aria-expanded', 'false');
    plannerButton.focus();
}

async function saveMission() {
    if (!lastRoute || saving) {
        return;
    }
    saving = true;
    saveButton.disabled = true;
    saveStatus.classList.remove('is-error');
    saveStatus.textContent = 'Saving flight plan…';
    plotRoute(lastRoute);

    try {
        const response = await requestJson(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
                action: 'save_mission',
                mission_name: missionName.value.trim(),
                entity_type: lastRoute.type,
                origin_id: Number(lastRoute.origin.id),
                destination_id: Number(lastRoute.destination.id),
                propulsion_mode: lastRoute.mode,
                warp_factor: lastRoute.mode === 'alcubierre' ? lastRoute.warpFactor : null,
            }),
        });
        const mission = response.mission;
        distanceAu.textContent = `${formatNumber(Number(mission.distance_au), 4)} AU`;
        distanceLy.textContent = `${formatNumber(Number(mission.distance_ly), 6)} ly`;
        distanceKm.textContent = `${formatNumber(Number(mission.distance_km), 2)} km`;
        timeReadout.textContent = mission.travel_time_display;
        timeDetail.textContent = `${mission.mission_name} saved to the observatory database.`;
        saveStatus.textContent = `Flight plan #${mission.id} saved to phpMyAdmin.`;
        $('catalog-status').textContent = saveStatus.textContent;
        $('catalog-status').classList.remove('is-error');
        missionName.value = '';
        closePlanner();
    } catch (error) {
        saveStatus.textContent = `Could not save flight plan: ${error.message}`;
        saveStatus.classList.add('is-error');
    } finally {
        saving = false;
        updateReadout();
    }
}

plannerButton.addEventListener('click', openPlanner);
closeButton.addEventListener('click', closePlanner);
backdrop.addEventListener('click', closePlanner);
routeType.addEventListener('change', updateEndpoints);
systemSelect.addEventListener('change', updateEndpoints);
galaxySelect.addEventListener('change', updateEndpoints);
originSelect.addEventListener('change', updateReadout);
destinationSelect.addEventListener('change', updateReadout);
propulsionSelect.addEventListener('change', updateReadout);
warpSlider.addEventListener('input', updateReadout);
plotButton.addEventListener('click', () => {
    plotRoute();
    closePlanner();
});
saveButton.addEventListener('click', saveMission);

window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !drawer.hidden) {
        closePlanner();
    }
});

loadOptions();
