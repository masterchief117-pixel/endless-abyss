<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit('This importer must be run from the command line.');
}

set_time_limit(300);
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');

function importHtml(string $title, string $message, bool $isError = false): void
{
    $safeTitle = htmlspecialchars($title, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safeMessage = htmlspecialchars($message, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    http_response_code($isError ? 500 : 200);
    echo '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
    echo '<title>' . $safeTitle . '</title><style>';
    echo 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08121d;color:#e8f4f3;font:16px/1.6 system-ui,sans-serif}';
    echo 'main{width:min(640px,calc(100% - 40px));padding:32px;border:1px solid #28434c;border-radius:12px;background:#10212a}';
    echo 'h1{margin-top:0;font-size:24px}p{color:#bfd0d3}.error{color:#ffb6a8}';
    echo '</style><main><h1' . ($isError ? ' class="error"' : '') . '>' . $safeTitle . '</h1><p>' . $safeMessage . '</p>';
}

function importFail(string $message): void
{
    importHtml('NASA Exoplanet Import Failed', $message, true);
    echo '</main></html>';
    exit;
}

function importEnsureColumns(PDO $pdo, string $table, array $columns): void
{
    $check = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name'
    );

    foreach ($columns as $name => $definition) {
        $check->execute([':table_name' => $table, ':column_name' => $name]);
        if ((int) $check->fetchColumn() === 0) {
            $pdo->exec('ALTER TABLE `' . $table . '` ADD COLUMN `' . $name . '` ' . $definition);
        }
    }
}

function importNumber(mixed $value): ?float
{
    if (!is_numeric($value)) {
        return null;
    }

    $number = (float) $value;
    return is_finite($number) ? $number : null;
}

function importSpectralClass(?float $temperature): string
{
    if ($temperature === null || $temperature <= 0) {
        return 'G';
    }
    if ($temperature >= 30000) {
        return 'O';
    }
    if ($temperature >= 10000) {
        return 'B';
    }
    if ($temperature >= 7500) {
        return 'A';
    }
    if ($temperature >= 6000) {
        return 'F';
    }
    if ($temperature >= 5200) {
        return 'G';
    }
    if ($temperature >= 3900) {
        return 'K';
    }

    return 'M';
}

function importPlanetType(?float $radius, ?float $temperature): string
{
    if ($radius !== null && $temperature !== null && $temperature > 1000 && $radius < 2) {
        return 'Lava World';
    }
    if ($radius === null || $radius <= 1.25) {
        return 'Terrestrial';
    }
    if ($radius <= 2) {
        return 'Super-Earth';
    }
    if ($radius <= 6) {
        return 'Ice Giant';
    }

    return 'Gas Giant';
}

function importCoordinates(?float $ra, ?float $dec, float $distanceLy, string $host): array
{
    if ($ra === null || $dec === null || $ra < 0 || $ra > 360 || $dec < -90 || $dec > 90) {
        $seed = (float) sprintf('%u', crc32($host));
        $ra = fmod($seed * 0.0001, 360);
        $dec = (fmod($seed * 0.000013, 120) - 60);
    }

    $raRadians = deg2rad($ra);
    $decRadians = deg2rad($dec);
    $x = $distanceLy * cos($decRadians) * cos($raRadians);
    $y = $distanceLy * cos($decRadians) * sin($raRadians);
    $z = $distanceLy * sin($decRadians);
    $radius = sqrt($x * $x + $y * $y + $z * $z);
    $scale = $radius > 45000 ? 45000 / $radius : 1;

    return [
        'x' => round($x * $scale, 3),
        'y' => round($y * $scale, 3),
        'z' => round($z * $scale, 3),
    ];
}

require_once __DIR__ . '/db.php';

if (!extension_loaded('curl')) {
    importFail('The PHP cURL extension is required. Enable extension=curl in your XAMPP php.ini and retry.');
}

try {
    importEnsureColumns($pdo, 'star_systems', [
        'ra' => 'DECIMAL(12, 8) NULL',
        'dec' => 'DECIMAL(12, 8) NULL',
        'distance_pc' => 'DECIMAL(14, 6) NULL',
        'st_radius_solar' => 'DECIMAL(12, 6) NULL',
    ]);
    importEnsureColumns($pdo, 'planets', [
        'discovery_year' => 'SMALLINT UNSIGNED NULL',
        'discovery_method' => 'VARCHAR(100) NULL',
        'earth_radius' => 'DECIMAL(12, 6) NULL',
        'equilibrium_temp' => 'DECIMAL(10, 3) NULL',
    ]);

    $milkyWayLookup = $pdo->prepare("SELECT id FROM galaxies WHERE name = 'Milky Way' LIMIT 1");
    $milkyWayLookup->execute();
    $milkyWayId = $milkyWayLookup->fetchColumn();
    if ($milkyWayId === false) {
        throw new RuntimeException('The Milky Way galaxy is missing. Import universe_schema.sql before running this importer.');
    }

    $query = 'SELECT pl_name, hostname, discoverymethod, disc_year, pl_orbper, pl_orbsmax, ' .
        'pl_rade, pl_bmasse, pl_eqt, st_teff, st_rad, ra, dec, sy_dist FROM pscomppars';
    $curl = curl_init('https://exoplanetarchive.ipac.caltech.edu/TAP/sync?' . http_build_query([
        'query' => $query,
        'format' => 'json',
    ]));
    if ($curl === false) {
        throw new RuntimeException('Could not initialize the NASA Exoplanet Archive request.');
    }

    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_TIMEOUT => 240,
        CURLOPT_HTTPHEADER => ['Accept: application/json'],
        CURLOPT_USERAGENT => 'EndlessAbyssNASAExoplanetImporter/1.0',
    ]);
    $responseBody = curl_exec($curl);
    $curlError = curl_error($curl);
    $statusCode = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);

    if ($responseBody === false) {
        throw new RuntimeException('NASA TAP request failed: ' . $curlError);
    }
    if ($statusCode < 200 || $statusCode >= 300) {
        throw new RuntimeException('NASA TAP returned HTTP ' . $statusCode . '.');
    }

    $rows = json_decode($responseBody, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($rows)) {
        throw new RuntimeException('NASA TAP returned invalid JSON: ' . json_last_error_msg());
    }
    if ($rows === []) {
        throw new RuntimeException('NASA TAP returned no confirmed planets.');
    }

    $hosts = [];
    $planets = [];
    foreach ($rows as $row) {
        if (!is_array($row)) {
            continue;
        }
        $planetName = trim((string) ($row['pl_name'] ?? ''));
        $hostName = trim((string) ($row['hostname'] ?? ''));
        if ($planetName === '' || $hostName === '') {
            continue;
        }
        if (strcasecmp($hostName, 'Solar System') === 0 || strcasecmp($hostName, 'Sun') === 0) {
            continue;
        }
        if (strlen($planetName) > 128 || strlen($hostName) > 128) {
            continue;
        }

        $distanceParsecs = importNumber($row['sy_dist'] ?? null);
        if ($distanceParsecs !== null && $distanceParsecs <= 0) {
            $distanceParsecs = null;
        }
        $placementParsecs = $distanceParsecs !== null && $distanceParsecs > 0 ? $distanceParsecs : 100;
        $rightAscension = importNumber($row['ra'] ?? null);
        $declination = importNumber($row['dec'] ?? null);
        if ($rightAscension !== null && ($rightAscension < 0 || $rightAscension > 360)) {
            $rightAscension = null;
        }
        if ($declination !== null && ($declination < -90 || $declination > 90)) {
            $declination = null;
        }
        $starTemperature = importNumber($row['st_teff'] ?? null);
        $starRadius = importNumber($row['st_rad'] ?? null);
        if ($starTemperature !== null && $starTemperature <= 0) {
            $starTemperature = null;
        }
        if ($starRadius !== null && $starRadius <= 0) {
            $starRadius = null;
        }
        $hostValues = [
            'ra' => $rightAscension,
            'dec' => $declination,
            'distance_pc' => $distanceParsecs,
            'distance_ly' => $placementParsecs * 3.261563777,
            'temperature' => $starTemperature,
            'radius' => $starRadius,
        ];
        if (!isset($hosts[$hostName])) {
            $hosts[$hostName] = $hostValues;
        } else {
            foreach (['ra', 'dec', 'distance_pc', 'temperature', 'radius'] as $field) {
                if ($hosts[$hostName][$field] === null && $hostValues[$field] !== null) {
                    $hosts[$hostName][$field] = $hostValues[$field];
                }
            }
            if ($hosts[$hostName]['distance_pc'] !== null) {
                $hosts[$hostName]['distance_ly'] = $hosts[$hostName]['distance_pc'] * 3.261563777;
            }
        }
        $planets[] = $row;
    }

    if ($planets === [] || $hosts === []) {
        throw new RuntimeException('NASA TAP returned no rows with valid planet and host names.');
    }

    $upsertHost = $pdo->prepare(
        'INSERT INTO star_systems
            (galaxy_id, name, spectral_class, distance_ly, temp_kelvin, x, y, z, ra, `dec`, distance_pc, st_radius_solar)
         VALUES
            (:galaxy_id, :name, :spectral_class, :distance_ly, :temp_kelvin, :x, :y, :z, :ra, :dec, :distance_pc, :st_radius_solar)
         ON DUPLICATE KEY UPDATE
            spectral_class = VALUES(spectral_class),
            distance_ly = VALUES(distance_ly),
            temp_kelvin = VALUES(temp_kelvin),
            x = VALUES(x), y = VALUES(y), z = VALUES(z),
            ra = VALUES(ra), `dec` = VALUES(`dec`), distance_pc = VALUES(distance_pc),
            st_radius_solar = VALUES(st_radius_solar)'
    );
    $findHost = $pdo->prepare(
        'SELECT id FROM star_systems WHERE galaxy_id = :galaxy_id AND name = :name LIMIT 1'
    );
    $upsertPlanet = $pdo->prepare(
        'INSERT INTO planets
            (system_id, name, planet_type, radius_earth, mass_earth, orbital_period_days, distance_au,
             temp_kelvin, atmosphere_json, habitability_score, has_rings, texture_seed, lore,
             discovery_year, discovery_method, earth_radius, equilibrium_temp)
         VALUES
            (:system_id, :name, :planet_type, :radius_earth, :mass_earth, :orbital_period_days, :distance_au,
             :temp_kelvin, :atmosphere_json, 0, 0, :texture_seed, :lore,
             :discovery_year, :discovery_method, :earth_radius, :equilibrium_temp)
         ON DUPLICATE KEY UPDATE
            planet_type = VALUES(planet_type),
            radius_earth = VALUES(radius_earth),
            mass_earth = VALUES(mass_earth),
            orbital_period_days = VALUES(orbital_period_days),
            distance_au = VALUES(distance_au),
            temp_kelvin = VALUES(temp_kelvin),
            atmosphere_json = VALUES(atmosphere_json),
            texture_seed = VALUES(texture_seed),
            lore = VALUES(lore),
            discovery_year = VALUES(discovery_year),
            discovery_method = VALUES(discovery_method),
            earth_radius = VALUES(earth_radius),
            equilibrium_temp = VALUES(equilibrium_temp)'
    );
    $findPlanet = $pdo->prepare('SELECT id FROM planets WHERE system_id = :system_id AND name = :name LIMIT 1');
    $hostIds = [];
    $createdHosts = 0;
    $updatedHosts = 0;
    $createdPlanets = 0;
    $updatedPlanets = 0;

    $pdo->beginTransaction();
    foreach ($hosts as $hostName => $host) {
        $coordinates = importCoordinates($host['ra'], $host['dec'], $host['distance_ly'], $hostName);
        $temperature = $host['temperature'] !== null && $host['temperature'] > 0
            ? $host['temperature']
            : 5772;

        $findHost->execute([':galaxy_id' => $milkyWayId, ':name' => $hostName]);
        $isExisting = $findHost->fetchColumn() !== false;
        $upsertHost->execute([
            ':galaxy_id' => $milkyWayId,
            ':name' => $hostName,
            ':spectral_class' => importSpectralClass($host['temperature']),
            ':distance_ly' => round($host['distance_ly'], 3),
            ':temp_kelvin' => round($temperature, 2),
            ':x' => $coordinates['x'],
            ':y' => $coordinates['y'],
            ':z' => $coordinates['z'],
            ':ra' => $host['ra'],
            ':dec' => $host['dec'],
            ':distance_pc' => $host['distance_pc'],
            ':st_radius_solar' => $host['radius'],
        ]);
        if ($isExisting) {
            $updatedHosts++;
        } else {
            $createdHosts++;
        }

        $findHost->execute([':galaxy_id' => $milkyWayId, ':name' => $hostName]);
        $hostId = $findHost->fetchColumn();
        if ($hostId === false) {
            throw new RuntimeException('Could not resolve imported host star "' . $hostName . '".');
        }
        $hostIds[$hostName] = (int) $hostId;
    }

    $minimumPositive = 0.0000001;
    foreach ($planets as $row) {
        $planetName = trim((string) $row['pl_name']);
        $hostName = trim((string) $row['hostname']);
        $radius = importNumber($row['pl_rade'] ?? null);
        if ($radius !== null && $radius <= 0) {
            $radius = null;
        }
        $mass = importNumber($row['pl_bmasse'] ?? null);
        if ($mass !== null && $mass <= 0) {
            $mass = null;
        }
        $orbitalPeriod = importNumber($row['pl_orbper'] ?? null);
        $semiMajorAxis = importNumber($row['pl_orbsmax'] ?? null);
        $equilibriumTemperature = importNumber($row['pl_eqt'] ?? null);
        if ($equilibriumTemperature !== null && $equilibriumTemperature <= 0) {
            $equilibriumTemperature = null;
        }
        $discoveryYear = filter_var($row['disc_year'] ?? null, FILTER_VALIDATE_INT);
        $discoveryMethod = is_string($row['discoverymethod'] ?? null)
            ? trim($row['discoverymethod'])
            : null;
        if ($discoveryMethod === '') {
            $discoveryMethod = null;
        }
        if ($discoveryMethod !== null && strlen($discoveryMethod) > 100) {
            $discoveryMethod = substr($discoveryMethod, 0, 100);
        }

        $effectiveRadius = $radius ?? 1;
        $planetType = importPlanetType($radius, $equilibriumTemperature);
        $missingValues = [];
        if ($radius === null) {
            $missingValues[] = 'radius unavailable; the renderer fallback is 1 Earth radius';
        }
        if ($orbitalPeriod === null || $orbitalPeriod <= 0) {
            $missingValues[] = 'orbital period unavailable';
        }
        if ($semiMajorAxis === null || $semiMajorAxis <= 0) {
            $missingValues[] = 'semi-major axis unavailable';
        }
        $atmosphereJson = json_encode([
            'status' => 'not_observed',
            'source' => 'NASA Exoplanet Archive pscomppars',
            'note' => 'Atmospheric composition is not included in this catalog.',
        ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($atmosphereJson === false) {
            throw new RuntimeException('Could not encode NASA catalog provenance.');
        }

        $findPlanet->execute([':system_id' => $hostIds[$hostName], ':name' => $planetName]);
        $isExisting = $findPlanet->fetchColumn() !== false;
        $upsertPlanet->execute([
            ':system_id' => $hostIds[$hostName],
            ':name' => $planetName,
            ':planet_type' => $planetType,
            ':radius_earth' => round($effectiveRadius, 4),
            ':mass_earth' => $mass !== null && $mass > 0 ? round($mass, 5) : null,
            ':orbital_period_days' => round(max($minimumPositive, $orbitalPeriod ?? $minimumPositive), 7),
            ':distance_au' => round(max($minimumPositive, $semiMajorAxis ?? $minimumPositive), 9),
            ':temp_kelvin' => $equilibriumTemperature !== null && $equilibriumTemperature > 0
                ? round($equilibriumTemperature, 2)
                : null,
            ':atmosphere_json' => $atmosphereJson,
            ':texture_seed' => max(1, crc32($planetName)),
            ':lore' => 'Confirmed exoplanet from NASA Exoplanet Archive pscomppars. Host: ' . $hostName .
                ($missingValues === [] ? '' : '. ' . implode('; ', $missingValues) . '.'),
            ':discovery_year' => $discoveryYear !== false && $discoveryYear !== null ? $discoveryYear : null,
            ':discovery_method' => $discoveryMethod,
            ':earth_radius' => $radius,
            ':equilibrium_temp' => $equilibriumTemperature,
        ]);
        if ($isExisting) {
            $updatedPlanets++;
        } else {
            $createdPlanets++;
        }
    }
    $pdo->commit();

    $totalHosts = count($hosts);
    $totalPlanets = count($planets);
    importHtml('NASA Exoplanet Import Complete', 'Imported ' . number_format($totalHosts) .
        ' confirmed host stars into the Milky Way and processed ' . number_format($totalPlanets) .
        ' confirmed planets. ' . number_format($createdHosts) . ' new host stars, ' .
        number_format($updatedHosts) . ' existing host stars updated; ' .
        number_format($createdPlanets) . ' new planets, ' . number_format($updatedPlanets) .
        ' existing planets updated. Re-running this importer safely updates these records.');
    echo '<p>NASA source: <a href="https://exoplanetarchive.ipac.caltech.edu/" rel="noreferrer">NASA Exoplanet Archive</a></p></main></html>';
} catch (Throwable $exception) {
    if (isset($pdo) && $pdo instanceof PDO && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('NASA exoplanet importer failed: ' . $exception->getMessage());
    importFail($exception->getMessage());
}
