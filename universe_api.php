<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/db.php';

function universeRespond(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function universeReadJsonBody(): array
{
    $rawBody = file_get_contents('php://input');
    $data = json_decode($rawBody === false ? '' : $rawBody, true);

    if (json_last_error() !== JSON_ERROR_NONE || !is_array($data)) {
        universeRespond(400, ['error' => 'Request body must be a valid JSON object.']);
    }

    return $data;
}

function universePositiveId(mixed $value, string $field): int
{
    $id = filter_var($value, FILTER_VALIDATE_INT);
    if ($id === false || $id < 1) {
        universeRespond(400, ['error' => $field . ' must be a positive integer.']);
    }

    return $id;
}

function universeText(mixed $value, string $field, int $maxLength): string
{
    if (!is_string($value)) {
        universeRespond(400, ['error' => $field . ' must be a string.']);
    }

    $value = trim($value);
    if ($value === '' || strlen($value) > $maxLength) {
        universeRespond(400, ['error' => $field . ' must contain 1 to ' . $maxLength . ' characters.']);
    }

    return $value;
}

function universeDecodeAtmosphere(array $planet): array
{
    if (is_string($planet['atmosphere_json'] ?? null)) {
        $planet['atmosphere_json'] = json_decode($planet['atmosphere_json'], true);
    }

    return $planet;
}

function universeGetGalaxies(PDO $pdo): void
{
    $statement = $pdo->query(
        'SELECT g.id, g.name, g.`type`, g.distance_mly, g.diameter_kly,
                g.star_count_billions, g.color_hex, g.coord_x, g.coord_y, g.coord_z,
                g.description, COUNT(s.id) AS star_system_count
         FROM galaxies g
         LEFT JOIN star_systems s ON s.galaxy_id = g.id
         GROUP BY g.id
         ORDER BY g.distance_mly ASC, g.name ASC'
    );

    universeRespond(200, ['galaxies' => $statement->fetchAll()]);
}

function universeEnsureGalaxySurveyed(PDO $pdo, int $galaxyId): array
{
    $pdo->beginTransaction();
    $galaxyStatement = $pdo->prepare(
        'SELECT id, name, distance_mly, diameter_kly
         FROM galaxies
         WHERE id = :id
         FOR UPDATE'
    );
    $galaxyStatement->execute([':id' => $galaxyId]);
    $galaxy = $galaxyStatement->fetch();
    if ($galaxy === false) {
        $pdo->rollBack();
        universeRespond(404, ['error' => 'Galaxy not found.']);
    }

    $existingSystem = $pdo->prepare(
        'SELECT id FROM star_systems WHERE galaxy_id = :galaxy_id LIMIT 1 FOR UPDATE'
    );
    $existingSystem->execute([':galaxy_id' => $galaxyId]);
    if ($existingSystem->fetch() === false) {
        for ($index = 0; $index < 3; $index++) {
            universeInsertGeneratedSystem($pdo, $galaxyId, $galaxy);
        }
    }
    $pdo->commit();

    return $galaxy;
}

function universeGetStarSystems(PDO $pdo, mixed $rawGalaxyId): void
{
    $galaxyId = universePositiveId($rawGalaxyId, 'galaxy_id');
    $galaxyRow = universeEnsureGalaxySurveyed($pdo, $galaxyId);

    $statement = $pdo->prepare(
        'SELECT s.id, s.galaxy_id, s.name, s.spectral_class, s.distance_ly,
                s.temp_kelvin, s.temp_kelvin AS star_temp, s.x, s.y, s.z,
                COALESCE(p.planet_count, 0) AS planet_count
         FROM star_systems s
         LEFT JOIN (
             SELECT system_id, COUNT(*) AS planet_count
             FROM planets
             GROUP BY system_id
         ) p ON p.system_id = s.id
         WHERE s.galaxy_id = :galaxy_id
         ORDER BY s.distance_ly ASC, s.name ASC'
    );
    $statement->execute([':galaxy_id' => $galaxyId]);

    universeRespond(200, [
        'galaxy' => $galaxyRow,
        'star_systems' => $statement->fetchAll(),
    ]);
}

function universeGetPlanet(PDO $pdo, mixed $rawPlanetId): void
{
    $planetId = universePositiveId($rawPlanetId, 'planet_id');
    $statement = $pdo->prepare(
        'SELECT p.*,
                s.name AS system_name, s.spectral_class, s.distance_ly AS system_distance_ly,
                s.temp_kelvin AS star_temp_kelvin, s.x AS system_x, s.y AS system_y, s.z AS system_z,
                g.id AS galaxy_id, g.name AS galaxy_name, g.`type` AS galaxy_type,
                g.distance_mly AS galaxy_distance_mly, g.color_hex AS galaxy_color_hex
         FROM planets p
         INNER JOIN star_systems s ON s.id = p.system_id
         INNER JOIN galaxies g ON g.id = s.galaxy_id
         WHERE p.id = :id'
    );
    $statement->execute([':id' => $planetId]);
    $planet = $statement->fetch();

    if ($planet === false) {
        universeRespond(404, ['error' => 'Planet not found.']);
    }

    universeRespond(200, ['planet' => universeDecodeAtmosphere($planet)]);
}

function universeGetPlanetsForSystem(PDO $pdo, mixed $rawSystemId): void
{
    $systemId = universePositiveId($rawSystemId, 'system_id');
    $system = $pdo->prepare(
        'SELECT s.id, s.galaxy_id, s.name, s.spectral_class, s.distance_ly, s.temp_kelvin, s.x, s.y, s.z
         FROM star_systems s
         WHERE s.id = :id'
    );
    $system->execute([':id' => $systemId]);
    $systemRow = $system->fetch();
    if ($systemRow === false) {
        universeRespond(404, ['error' => 'Star system not found.']);
    }

    $statement = $pdo->prepare(
        'SELECT id, system_id, name, planet_type, radius_earth, mass_earth, orbital_period_days,
                distance_au, temp_kelvin, atmosphere_json, habitability_score, has_rings, texture_seed, lore
         FROM planets
         WHERE system_id = :system_id
         ORDER BY distance_au ASC, id ASC'
    );
    $statement->execute([':system_id' => $systemId]);
    $planets = array_map('universeDecodeAtmosphere', $statement->fetchAll());

    universeRespond(200, [
        'star_system' => $systemRow,
        'planets' => $planets,
    ]);
}

function universeGetLogs(PDO $pdo, mixed $rawPlanetId): void
{
    $planetId = universePositiveId($rawPlanetId, 'planet_id');
    $planet = $pdo->prepare('SELECT id FROM planets WHERE id = :id');
    $planet->execute([':id' => $planetId]);
    if ($planet->fetch() === false) {
        universeRespond(404, ['error' => 'Planet not found.']);
    }

    $statement = $pdo->prepare(
        'SELECT id, planet_id, astronomer_name, observation_note, created_at
         FROM observatory_logs
         WHERE planet_id = :planet_id
         ORDER BY created_at DESC, id DESC
         LIMIT 50'
    );
    $statement->execute([':planet_id' => $planetId]);

    universeRespond(200, ['logs' => $statement->fetchAll()]);
}

function universeSearch(PDO $pdo, mixed $rawQuery): void
{
    if (!is_string($rawQuery)) {
        universeRespond(400, ['error' => 'q must be a string.']);
    }

    $query = trim($rawQuery);
    if (strlen($query) > 100) {
        universeRespond(400, ['error' => 'q must contain no more than 100 characters.']);
    }
    if ($query === '') {
        universeRespond(200, ['results' => []]);
    }

    $pattern = '%' . $query . '%';
    $statement = $pdo->prepare(
        'SELECT matches.*
         FROM (
             SELECT g.id, NULL AS galaxy_id, g.name, \'galaxy\' AS kind,
                    NULL AS spectral_class, NULL AS distance_ly, NULL AS temp_kelvin,
                    NULL AS x, NULL AS y, NULL AS z, NULL AS galaxy_name,
                    g.`type` AS type, NULL AS system_id, NULL AS planet_type,
                    NULL AS system_name
             FROM galaxies g
             WHERE g.name LIKE :galaxy_query
             UNION ALL
             SELECT s.id, s.galaxy_id, s.name, \'system\' AS kind,
                    s.spectral_class, s.distance_ly, s.temp_kelvin,
                    s.x, s.y, s.z, g.name AS galaxy_name,
                    NULL AS type, NULL AS system_id, NULL AS planet_type,
                    NULL AS system_name
             FROM star_systems s
             INNER JOIN galaxies g ON g.id = s.galaxy_id
             WHERE s.name LIKE :system_query
             UNION ALL
             SELECT p.id, s.galaxy_id, p.name, \'planet\' AS kind,
                    s.spectral_class, s.distance_ly, s.temp_kelvin,
                    s.x, s.y, s.z, g.name AS galaxy_name,
                    NULL AS type, p.system_id, p.planet_type,
                    s.name AS system_name
             FROM planets p
             INNER JOIN star_systems s ON s.id = p.system_id
             INNER JOIN galaxies g ON g.id = s.galaxy_id
             WHERE p.name LIKE :planet_query
         ) matches
         ORDER BY CASE matches.kind WHEN \'galaxy\' THEN 0 WHEN \'system\' THEN 1 ELSE 2 END,
                  matches.name ASC
         LIMIT 20'
    );
    $statement->execute([
        ':galaxy_query' => $pattern,
        ':system_query' => $pattern,
        ':planet_query' => $pattern,
    ]);

    universeRespond(200, ['results' => $statement->fetchAll()]);
}

function universeSaveLog(PDO $pdo, array $data): void
{
    $planetId = universePositiveId($data['planet_id'] ?? null, 'planet_id');
    $astronomerName = universeText($data['astronomer_name'] ?? null, 'astronomer_name', 100);
    $observationNote = universeText($data['observation_note'] ?? null, 'observation_note', 4000);

    $planet = $pdo->prepare('SELECT id FROM planets WHERE id = :id');
    $planet->execute([':id' => $planetId]);
    if ($planet->fetch() === false) {
        universeRespond(404, ['error' => 'Planet not found.']);
    }

    $statement = $pdo->prepare(
        'INSERT INTO observatory_logs (planet_id, astronomer_name, observation_note)
         VALUES (:planet_id, :astronomer_name, :observation_note)'
    );
    $statement->execute([
        ':planet_id' => $planetId,
        ':astronomer_name' => $astronomerName,
        ':observation_note' => $observationNote,
    ]);

    $lookup = $pdo->prepare(
        'SELECT id, planet_id, astronomer_name, observation_note, created_at
         FROM observatory_logs WHERE id = :id'
    );
    $lookup->execute([':id' => (int) $pdo->lastInsertId()]);

    universeRespond(201, [
        'message' => 'Observatory log saved.',
        'log' => $lookup->fetch(),
    ]);
}

function universeChooseSpectralClass(): string
{
    $classes = ['O', 'B', 'A', 'F', 'G', 'G', 'K', 'K', 'M', 'M', 'M', 'M'];
    return $classes[random_int(0, count($classes) - 1)];
}

function universeGeneratePlanetData(string $systemName, string $spectralClass, int $planetIndex): array
{
    $types = ['Terrestrial', 'Terrestrial', 'Super-Earth', 'Gas Giant', 'Ice Giant', 'Lava World'];
    $type = $types[random_int(0, count($types) - 1)];
    $radiusRanges = [
        'Terrestrial' => [450, 1250],
        'Super-Earth' => [1250, 2400],
        'Gas Giant' => [6500, 14500],
        'Ice Giant' => [2500, 5500],
        'Lava World' => [550, 1500],
    ];
    $radius = random_int($radiusRanges[$type][0], $radiusRanges[$type][1]) / 1000;
    $massRanges = [
        'Gas Giant' => [25, 320],
        'Ice Giant' => [8, 28],
    ];
    if (isset($massRanges[$type])) {
        $mass = (float) random_int($massRanges[$type][0] * 1000, $massRanges[$type][1] * 1000) / 1000;
    } else {
        $densityFactor = $type === 'Super-Earth' ? 0.72 : 0.85;
        $mass = round($radius ** 3 * $densityFactor, 5);
    }

    $stellarMasses = ['O' => 16.0, 'B' => 5.0, 'A' => 2.0, 'F' => 1.3, 'G' => 1.0, 'K' => 0.7, 'M' => 0.2];
    $stellarLuminosities = ['O' => 10000.0, 'B' => 1000.0, 'A' => 25.0, 'F' => 3.0, 'G' => 1.0, 'K' => 0.4, 'M' => 0.04];
    $orbitBases = ['O' => 5.0, 'B' => 2.0, 'A' => 0.8, 'F' => 0.45, 'G' => 0.25, 'K' => 0.12, 'M' => 0.04];
    $distanceAu = $orbitBases[$spectralClass] * (1.7 ** $planetIndex) * random_int(80, 120) / 100;
    $periodDays = 365.256 * sqrt(($distanceAu ** 3) / $stellarMasses[$spectralClass]);
    $temperature = 278 * ($stellarLuminosities[$spectralClass] ** 0.25) / sqrt($distanceAu);
    $temperature = round(min(5000, max(25, $temperature)), 2);

    $gasRanges = [
        'Terrestrial' => [
            'nitrogen' => [65, 80], 'carbon_dioxide' => [1, 18],
            'oxygen' => [0, 22], 'argon' => [0, 3], 'water_vapor' => [0, 5],
        ],
        'Super-Earth' => [
            'nitrogen' => [40, 80], 'carbon_dioxide' => [5, 30],
            'water_vapor' => [1, 15], 'hydrogen' => [0, 20],
        ],
        'Gas Giant' => [
            'hydrogen' => [75, 90], 'helium' => [8, 24],
            'methane' => [0, 2], 'ammonia' => [0, 1],
        ],
        'Ice Giant' => [
            'hydrogen' => [70, 85], 'helium' => [10, 25],
            'methane' => [1, 5], 'water_vapor' => [0, 2],
        ],
        'Lava World' => [
            'carbon_dioxide' => [20, 70], 'sulfur_dioxide' => [10, 50],
            'sodium' => [1, 10], 'silicate_vapor' => [1, 20],
        ],
    ];
    $rawComposition = [];
    foreach ($gasRanges[$type] as $gas => [$minimum, $maximum]) {
        $rawComposition[$gas] = random_int($minimum, $maximum);
    }
    $compositionTotal = array_sum($rawComposition);
    $composition = [];
    foreach ($rawComposition as $gas => $amount) {
        $composition[$gas] = round($amount / $compositionTotal, 4);
    }
    $atmosphere = json_encode([
        'status' => 'simulated',
        'composition' => $composition,
        'note' => 'Simulated composition; not an observed atmosphere.',
    ], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($atmosphere === false) {
        throw new RuntimeException('Could not encode generated atmosphere data.');
    }

    $habitableTypes = $type === 'Terrestrial' || $type === 'Super-Earth';
    $habitability = $habitableTypes
        ? max(0, round(100 - abs($temperature - 288) * 1.25 - max(0, $radius - 1.5) * 15, 2))
        : 0;
    $rings = ($type === 'Gas Giant' || $type === 'Ice Giant') && random_int(1, 100) <= 35;
    $letters = ['b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];

    return [
        'name' => $systemName . ' ' . $letters[$planetIndex],
        'planet_type' => $type,
        'radius_earth' => round($radius, 4),
        'mass_earth' => $mass,
        'orbital_period_days' => round($periodDays, 7),
        'distance_au' => round($distanceAu, 9),
        'temp_kelvin' => $temperature,
        'atmosphere_json' => $atmosphere,
        'habitability_score' => $habitability,
        'has_rings' => $rings ? 1 : 0,
        'texture_seed' => random_int(1, 2147483647),
        'lore' => 'Procedurally generated survey record for ' . $type . ' world ' .
            $systemName . '. Orbital and atmosphere values are simulated, not observed.',
    ];
}

function universeInsertGeneratedPlanets(
    PDO $pdo,
    int $systemId,
    string $systemName,
    string $spectralClass,
    int $planetCount
): void {
    $insertPlanet = $pdo->prepare(
        'INSERT INTO planets
            (system_id, name, planet_type, radius_earth, mass_earth, orbital_period_days, distance_au,
             temp_kelvin, atmosphere_json, habitability_score, has_rings, texture_seed, lore)
         VALUES
            (:system_id, :name, :planet_type, :radius_earth, :mass_earth, :orbital_period_days, :distance_au,
             :temp_kelvin, :atmosphere_json, :habitability_score, :has_rings, :texture_seed, :lore)'
    );
    for ($index = 0; $index < $planetCount; $index++) {
        $planet = universeGeneratePlanetData($systemName, $spectralClass, $index);
        $insertPlanet->execute([
            ':system_id' => $systemId,
            ':name' => $planet['name'],
            ':planet_type' => $planet['planet_type'],
            ':radius_earth' => $planet['radius_earth'],
            ':mass_earth' => $planet['mass_earth'],
            ':orbital_period_days' => $planet['orbital_period_days'],
            ':distance_au' => $planet['distance_au'],
            ':temp_kelvin' => $planet['temp_kelvin'],
            ':atmosphere_json' => $planet['atmosphere_json'],
            ':habitability_score' => $planet['habitability_score'],
            ':has_rings' => $planet['has_rings'],
            ':texture_seed' => $planet['texture_seed'],
            ':lore' => $planet['lore'],
        ]);
    }
}

function universeInsertGeneratedSystem(PDO $pdo, int $galaxyId, array $galaxy): array
{
    $spectralClass = universeChooseSpectralClass();
    $temperatureRanges = [
        'O' => [30000, 50000],
        'B' => [10000, 30000],
        'A' => [7500, 10000],
        'F' => [6000, 7500],
        'G' => [5200, 6000],
        'K' => [3900, 5200],
        'M' => [2400, 3900],
    ];
    $prefixes = ['Astra', 'Vela', 'Nysa', 'Orion', 'Lyra', 'Cygna', 'Kepler'];
    $systemName = $prefixes[random_int(0, count($prefixes) - 1)] . '-' . strtoupper(bin2hex(random_bytes(3)));
    $systemTemperature = random_int($temperatureRanges[$spectralClass][0], $temperatureRanges[$spectralClass][1]);
    $radiusLy = max(1000, (int) round((float) $galaxy['diameter_kly'] * 500));
    $orbitalAngle = deg2rad(random_int(0, 359999) / 1000);
    $verticalDirection = random_int(-1000000, 1000000) / 1000000;
    $radialDistance = random_int(0, $radiusLy);
    $horizontalDistance = $radialDistance * sqrt(1 - ($verticalDirection ** 2));
    $x = round($horizontalDistance * cos($orbitalAngle), 3);
    $y = round($horizontalDistance * sin($orbitalAngle), 3);
    $z = round($radialDistance * $verticalDirection, 3);
    $galaxyDistanceLy = (float) $galaxy['distance_mly'] * 1000000;
    $distanceLy = $galaxyDistanceLy > 0
        ? round($galaxyDistanceLy, 3)
        : round(sqrt(($x ** 2) + ($y ** 2) + ($z ** 2)), 3);
    $planetCount = random_int(2, 8);

    $insertSystem = $pdo->prepare(
        'INSERT INTO star_systems
            (galaxy_id, name, spectral_class, distance_ly, temp_kelvin, x, y, z)
         VALUES
            (:galaxy_id, :name, :spectral_class, :distance_ly, :temp_kelvin, :x, :y, :z)'
    );
    $insertSystem->execute([
        ':galaxy_id' => $galaxyId,
        ':name' => $systemName,
        ':spectral_class' => $spectralClass,
        ':distance_ly' => $distanceLy,
        ':temp_kelvin' => $systemTemperature,
        ':x' => $x,
        ':y' => $y,
        ':z' => $z,
    ]);
    $systemId = (int) $pdo->lastInsertId();

    universeInsertGeneratedPlanets($pdo, $systemId, $systemName, $spectralClass, $planetCount);

    $systemLookup = $pdo->prepare(
        'SELECT id, galaxy_id, name, spectral_class, distance_ly, temp_kelvin, x, y, z
         FROM star_systems WHERE id = :id'
    );
    $systemLookup->execute([':id' => $systemId]);
    $planetsLookup = $pdo->prepare(
        'SELECT id, system_id, name, planet_type, radius_earth, mass_earth, orbital_period_days,
                distance_au, temp_kelvin, atmosphere_json, habitability_score, has_rings, texture_seed, lore
         FROM planets WHERE system_id = :system_id ORDER BY distance_au ASC'
    );
    $planetsLookup->execute([':system_id' => $systemId]);
    $planets = array_map('universeDecodeAtmosphere', $planetsLookup->fetchAll());

    return [
        'star_system' => $systemLookup->fetch(),
        'planets' => $planets,
    ];
}

function universeGenerateSystem(PDO $pdo, array $data): void
{
    $galaxyId = universePositiveId($data['galaxy_id'] ?? null, 'galaxy_id');
    $galaxyStatement = $pdo->prepare(
        'SELECT id, name, distance_mly, diameter_kly FROM galaxies WHERE id = :id'
    );
    $galaxyStatement->execute([':id' => $galaxyId]);
    $galaxy = $galaxyStatement->fetch();
    if ($galaxy === false) {
        universeRespond(404, ['error' => 'Galaxy not found.']);
    }

    $pdo->beginTransaction();
    $generated = universeInsertGeneratedSystem($pdo, $galaxyId, $galaxy);
    $pdo->commit();

    universeRespond(201, [
        'message' => 'Procedural star system generated and saved.',
        'galaxy' => ['id' => $galaxyId, 'name' => $galaxy['name']],
        'star_system' => $generated['star_system'],
        'planets' => $generated['planets'],
    ]);
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

try {
    if ($method === 'GET') {
        $action = $_GET['action'] ?? '';
        switch ($action) {
            case 'galaxies':
            case 'get_galaxies':
                universeGetGalaxies($pdo);
                break;
            case 'systems':
            case 'get_systems':
                universeGetStarSystems($pdo, $_GET['galaxy_id'] ?? null);
                break;
            case 'planet':
            case 'get_planet':
                universeGetPlanet($pdo, $_GET['planet_id'] ?? ($_GET['id'] ?? null));
                break;
            case 'planets':
            case 'get_planets':
                universeGetPlanetsForSystem($pdo, $_GET['system_id'] ?? null);
                break;
            case 'logs':
            case 'get_logs':
                universeGetLogs($pdo, $_GET['planet_id'] ?? null);
                break;
            case 'search':
                universeSearch($pdo, $_GET['q'] ?? '');
                break;
        }

        universeRespond(400, ['error' => 'Unknown action.']);
    }

    if ($method === 'POST') {
        $data = universeReadJsonBody();
        $action = $data['action'] ?? '';
        if (!is_string($action)) {
            universeRespond(400, ['error' => 'action must be a string.']);
        }

        switch ($action) {
            case 'generate_system':
                universeGenerateSystem($pdo, $data);
                break;
            case 'add_log':
            case 'save_log':
                universeSaveLog($pdo, $data);
                break;
        }

        universeRespond(400, ['error' => 'Unknown action.']);
    }

    header('Allow: GET, POST');
    universeRespond(405, ['error' => 'Method not allowed.']);
} catch (PDOException $exception) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('Universe API database error: ' . $exception->getMessage());
    universeRespond(500, ['error' => 'A database error occurred.']);
}
