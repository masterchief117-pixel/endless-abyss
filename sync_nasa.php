<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/db.php';

function nasaRespond(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function nasaPositiveNumber(mixed $value, string $field): float
{
    if (!is_numeric($value) || !is_finite((float) $value) || (float) $value <= 0) {
        throw new RuntimeException('NASA returned an invalid ' . $field . ' value.');
    }

    return (float) $value;
}

function nasaSpectralClass(?string $spectralType, float $temperature): string
{
    if (is_string($spectralType) &&
        preg_match('/^\s*([OBAFGKM])/i', $spectralType, $matches) === 1) {
        return strtoupper($matches[1]);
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

function nasaPlanetType(float $radiusEarth, float $temperatureKelvin): string
{
    if ($radiusEarth < 2 && $temperatureKelvin >= 1000) {
        return 'Lava World';
    }
    if ($radiusEarth >= 6) {
        return 'Gas Giant';
    }
    if ($radiusEarth >= 2.5) {
        return 'Ice Giant';
    }
    if ($radiusEarth > 1.25) {
        return 'Super-Earth';
    }

    return 'Terrestrial';
}

function nasaEarthSimilarityIndex(float $radiusEarth, float $temperatureKelvin): float
{
    $radiusSimilarity = 1 - abs($radiusEarth - 1) / ($radiusEarth + 1);
    $temperatureSimilarity = 1 - abs($temperatureKelvin - 288) / ($temperatureKelvin + 288);
    $radiusWeight = 0.57;
    $temperatureWeight = 5.58;

    return round(
        100 * (
            ($radiusSimilarity ** $radiusWeight) *
            ($temperatureSimilarity ** $temperatureWeight)
        ) ** (1 / ($radiusWeight + $temperatureWeight)),
        2
    );
}

function nasaFetchPlanets(): array
{
    $query = <<<'ADQL'
SELECT TOP 100
    pl_name, hostname, pl_rade, pl_bmasse, pl_orbper, pl_orbsmax, pl_eqt,
    sy_dist, ra, dec, st_teff, st_spectype
FROM pscomppars
WHERE pl_rade IS NOT NULL
  AND pl_bmasse IS NOT NULL
  AND pl_orbper IS NOT NULL
  AND pl_orbsmax IS NOT NULL
  AND pl_eqt IS NOT NULL
  AND sy_dist IS NOT NULL
  AND sy_dist > 0
  AND ra IS NOT NULL
  AND dec IS NOT NULL
ORDER BY sy_dist ASC, pl_name ASC
ADQL;

    $url = 'https://exoplanetarchive.ipac.caltech.edu/TAP/sync?' . http_build_query([
        'query' => $query,
        'format' => 'json',
    ]);
    $curl = curl_init($url);
    if ($curl === false) {
        throw new RuntimeException('Could not initialize the NASA TAP request.');
    }

    curl_setopt_array($curl, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 90,
        CURLOPT_HTTPHEADER => ['Accept: application/json'],
        CURLOPT_USERAGENT => 'EndlessAbyssNASAExoplanetSync/1.0',
    ]);
    $body = curl_exec($curl);
    $curlError = curl_error($curl);
    $statusCode = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
    curl_close($curl);

    if ($body === false) {
        throw new RuntimeException('NASA TAP request failed: ' . $curlError);
    }
    if ($statusCode < 200 || $statusCode >= 300) {
        throw new RuntimeException('NASA TAP returned HTTP ' . $statusCode . '.');
    }

    $rows = json_decode($body, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($rows)) {
        throw new RuntimeException('NASA TAP returned invalid JSON: ' . json_last_error_msg());
    }

    return $rows;
}

if (strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    header('Allow: POST');
    nasaRespond(405, ['error' => 'Method not allowed. Use POST to start a catalog sync.']);
}

try {
    $milkyWay = $pdo->prepare("SELECT id FROM galaxies WHERE name = 'Milky Way' LIMIT 1");
    $milkyWay->execute();
    $milkyWayId = $milkyWay->fetchColumn();
    if ($milkyWayId === false) {
        nasaRespond(409, ['error' => 'The Milky Way galaxy is missing from the catalog.']);
    }

    $rows = nasaFetchPlanets();
    if (!$rows) {
        nasaRespond(502, ['error' => 'NASA TAP returned no qualifying confirmed exoplanets.']);
    }

    $upsertSystem = $pdo->prepare(
        'INSERT INTO star_systems
            (galaxy_id, name, spectral_class, distance_ly, temp_kelvin, x, y, z)
         VALUES
            (:galaxy_id, :name, :spectral_class, :distance_ly, :temp_kelvin, :x, :y, :z)
         ON DUPLICATE KEY UPDATE
            spectral_class = VALUES(spectral_class),
            distance_ly = VALUES(distance_ly),
            temp_kelvin = VALUES(temp_kelvin),
            x = VALUES(x), y = VALUES(y), z = VALUES(z)'
    );
    $lookupSystemId = $pdo->prepare(
        'SELECT id FROM star_systems WHERE galaxy_id = :galaxy_id AND name = :name LIMIT 1'
    );
    $planetExists = $pdo->prepare(
        'SELECT id FROM planets WHERE system_id = :system_id AND name = :name LIMIT 1'
    );
    $upsertPlanet = $pdo->prepare(
        'INSERT INTO planets
            (system_id, name, planet_type, radius_earth, mass_earth, orbital_period_days,
             distance_au, temp_kelvin, atmosphere_json, habitability_score, has_rings,
             texture_seed, lore)
         VALUES
            (:system_id, :name, :planet_type, :radius_earth, :mass_earth, :orbital_period_days,
             :distance_au, :temp_kelvin, :atmosphere_json, :habitability_score, 0,
             :texture_seed, :lore)
         ON DUPLICATE KEY UPDATE
            planet_type = VALUES(planet_type),
            radius_earth = VALUES(radius_earth),
            mass_earth = VALUES(mass_earth),
            orbital_period_days = VALUES(orbital_period_days),
            distance_au = VALUES(distance_au),
            temp_kelvin = VALUES(temp_kelvin),
            atmosphere_json = VALUES(atmosphere_json),
            habitability_score = VALUES(habitability_score),
            texture_seed = VALUES(texture_seed),
            lore = VALUES(lore)'
    );

    $newPlanets = 0;
    $updatedPlanets = 0;
    $pdo->beginTransaction();
    foreach ($rows as $row) {
        if (!is_array($row) || !is_string($row['pl_name'] ?? null) || trim($row['pl_name']) === '' ||
            !is_string($row['hostname'] ?? null) || trim($row['hostname']) === '') {
            throw new RuntimeException('NASA returned a row without a planet or host name.');
        }

        $planetName = trim($row['pl_name']);
        $hostName = trim($row['hostname']);
        if (strlen($planetName) > 128 || strlen($hostName) > 128) {
            throw new RuntimeException('NASA returned a planet or host name that exceeds the catalog limit.');
        }

        $radiusEarth = nasaPositiveNumber($row['pl_rade'] ?? null, 'planet radius');
        $massEarth = nasaPositiveNumber($row['pl_bmasse'] ?? null, 'planet mass');
        $orbitalPeriod = nasaPositiveNumber($row['pl_orbper'] ?? null, 'orbital period');
        $semiMajorAxis = nasaPositiveNumber($row['pl_orbsmax'] ?? null, 'semi-major axis');
        $temperature = nasaPositiveNumber($row['pl_eqt'] ?? null, 'equilibrium temperature');
        $distanceParsecs = nasaPositiveNumber($row['sy_dist'] ?? null, 'stellar distance');
        $rightAscension = is_numeric($row['ra'] ?? null) ? (float) $row['ra'] : NAN;
        $declination = is_numeric($row['dec'] ?? null) ? (float) $row['dec'] : NAN;
        if (!is_finite($rightAscension) || !is_finite($declination) ||
            $rightAscension < 0 || $rightAscension > 360 ||
            $declination < -90 || $declination > 90) {
            throw new RuntimeException('NASA returned invalid right ascension or declination coordinates.');
        }

        $distanceLightYears = $distanceParsecs * 3.261563777;
        $rightAscensionRadians = deg2rad($rightAscension);
        $declinationRadians = deg2rad($declination);
        $horizontalDistance = $distanceLightYears * cos($declinationRadians);
        $coordinates = [
            'x' => round($horizontalDistance * cos($rightAscensionRadians), 3),
            'y' => round($horizontalDistance * sin($rightAscensionRadians), 3),
            'z' => round($distanceLightYears * sin($declinationRadians), 3),
        ];
        $stellarTemperature = is_numeric($row['st_teff'] ?? null) && (float) $row['st_teff'] > 0
            ? (float) $row['st_teff']
            : 5772.0;
        $spectralClass = nasaSpectralClass(
            is_string($row['st_spectype'] ?? null) ? $row['st_spectype'] : null,
            $stellarTemperature
        );

        $upsertSystem->execute([
            ':galaxy_id' => $milkyWayId,
            ':name' => $hostName,
            ':spectral_class' => $spectralClass,
            ':distance_ly' => round($distanceLightYears, 3),
            ':temp_kelvin' => round($stellarTemperature, 2),
            ':x' => $coordinates['x'],
            ':y' => $coordinates['y'],
            ':z' => $coordinates['z'],
        ]);
        $lookupSystemId->execute([':galaxy_id' => $milkyWayId, ':name' => $hostName]);
        $systemId = $lookupSystemId->fetchColumn();
        if ($systemId === false) {
            throw new RuntimeException('Could not resolve the NASA host star in the catalog.');
        }

        $planetExists->execute([':system_id' => $systemId, ':name' => $planetName]);
        $isUpdate = $planetExists->fetchColumn() !== false;
        $planetType = nasaPlanetType($radiusEarth, $temperature);
        $esi = nasaEarthSimilarityIndex($radiusEarth, $temperature);
        $atmosphere = json_encode([
            'status' => 'not_observed',
            'source' => 'NASA Exoplanet Archive pscomppars',
            'note' => 'Atmospheric composition is not included in this catalog sync.',
        ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($atmosphere === false) {
            throw new RuntimeException('Could not encode NASA catalog provenance.');
        }
        $textureSeed = max(1, crc32($planetName));

        $upsertPlanet->execute([
            ':system_id' => $systemId,
            ':name' => $planetName,
            ':planet_type' => $planetType,
            ':radius_earth' => round($radiusEarth, 4),
            ':mass_earth' => round($massEarth, 5),
            ':orbital_period_days' => round($orbitalPeriod, 7),
            ':distance_au' => round($semiMajorAxis, 9),
            ':temp_kelvin' => round($temperature, 2),
            ':atmosphere_json' => $atmosphere,
            ':habitability_score' => $esi,
            ':texture_seed' => $textureSeed,
            ':lore' => 'Confirmed exoplanet catalog record from NASA Exoplanet Archive pscomppars. ' .
                'Host: ' . $hostName . '; mass: ' . $massEarth . ' Earth masses; equilibrium temperature: ' .
                $temperature . ' K. Earth Similarity Index: ' . $esi . '/100.',
        ]);

        if ($isUpdate) {
            $updatedPlanets++;
        } else {
            $newPlanets++;
        }
    }
    $pdo->commit();

    nasaRespond(200, [
        'success' => true,
        'fetched' => count($rows),
        'imported' => $newPlanets,
        'updated' => $updatedPlanets,
        'message' => 'Imported ' . $newPlanets . ' new confirmed NASA exoplanets.',
    ]);
} catch (PDOException $exception) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('NASA exoplanet sync database error: ' . $exception->getMessage());
    nasaRespond(500, ['error' => 'NASA catalog sync failed due to a database error.']);
} catch (RuntimeException $exception) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('NASA exoplanet sync failed: ' . $exception->getMessage());
    nasaRespond(502, ['error' => $exception->getMessage()]);
} catch (Throwable $exception) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('NASA exoplanet sync database error: ' . $exception->getMessage());
    nasaRespond(500, ['error' => 'NASA catalog sync failed due to a database error.']);
}
