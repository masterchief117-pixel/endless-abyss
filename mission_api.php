<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/db.php';

const MISSION_AU_IN_KM = 149597870.7;
const MISSION_LY_IN_KM = 9.46073047258e12;
const MISSION_AU_PER_LY = 63241.077084266;

function missionRespond(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function missionPositiveId(mixed $value, string $field): int
{
    $id = filter_var($value, FILTER_VALIDATE_INT);
    if ($id === false || $id < 1) {
        missionRespond(400, ['error' => $field . ' must be a positive integer.']);
    }

    return $id;
}

function missionReadJsonBody(): array
{
    $body = file_get_contents('php://input');
    $data = json_decode($body === false ? '' : $body, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($data)) {
        missionRespond(400, ['error' => 'Request body must be a valid JSON object.']);
    }

    return $data;
}

function missionGetEntity(PDO $pdo, string $type, int $id): array
{
    if ($type === 'planet') {
        $statement = $pdo->prepare(
            'SELECT p.id, p.name, p.system_id, p.distance_au, s.name AS system_name,
                    s.galaxy_id, g.name AS galaxy_name
             FROM planets p
             INNER JOIN star_systems s ON s.id = p.system_id
             INNER JOIN galaxies g ON g.id = s.galaxy_id
             WHERE p.id = :id'
        );
    } elseif ($type === 'system') {
        $statement = $pdo->prepare(
            'SELECT s.id, s.name, s.galaxy_id, s.x, s.y, s.z, g.name AS galaxy_name,
                    g.diameter_kly
             FROM star_systems s
             INNER JOIN galaxies g ON g.id = s.galaxy_id
             WHERE s.id = :id'
        );
    } else {
        $statement = $pdo->prepare(
            'SELECT id, name, coord_x, coord_y, coord_z
             FROM galaxies
             WHERE id = :id'
        );
    }

    $statement->execute([':id' => $id]);
    $entity = $statement->fetch();
    if ($entity === false) {
        missionRespond(404, ['error' => 'A selected mission endpoint was not found in the catalog.']);
    }

    return $entity;
}

function missionEntityLabel(array $entity): string
{
    return $entity['name'];
}

function missionDistanceLy(string $type, array $origin, array $destination): float
{
    if ($type === 'planet') {
        if ((int) $origin['system_id'] !== (int) $destination['system_id']) {
            missionRespond(400, ['error' => 'Planet-to-planet routes must stay within one star system.']);
        }

        return abs((float) $origin['distance_au'] - (float) $destination['distance_au']) /
            MISSION_AU_PER_LY;
    }

    if ($type === 'system') {
        if ((int) $origin['galaxy_id'] !== (int) $destination['galaxy_id']) {
            missionRespond(400, ['error' => 'Star-to-star routes must stay within one galaxy.']);
        }

        return sqrt(
            ((float) $origin['x'] - (float) $destination['x']) ** 2 +
            ((float) $origin['y'] - (float) $destination['y']) ** 2 +
            ((float) $origin['z'] - (float) $destination['z']) ** 2
        );
    }

    return sqrt(
        ((float) $origin['coord_x'] - (float) $destination['coord_x']) ** 2 +
        ((float) $origin['coord_y'] - (float) $destination['coord_y']) ** 2 +
        ((float) $origin['coord_z'] - (float) $destination['coord_z']) ** 2
    ) * 1000000;
}

function missionFormatDuration(float $years): string
{
    if ($years >= 1) {
        return number_format($years, 2) . ' years';
    }

    $days = $years * 365.25;
    if ($days >= 1) {
        return number_format($days, 1) . ' days';
    }

    $hours = $days * 24;
    if ($hours >= 1) {
        return number_format($hours, 1) . ' hours';
    }

    return number_format($hours * 60, 1) . ' minutes';
}

function missionTravelTime(float $distanceLy, string $mode, float $warpFactor): string
{
    if ($mode === 'chemical') {
        $distanceKm = $distanceLy * MISSION_LY_IN_KM;
        $hours = $distanceKm / 61000;
        $years = $hours / (24 * 365.25);
        return missionFormatDuration($years) . ' · Voyager-class at 61,000 km/h';
    }

    if ($mode === 'fusion') {
        return missionFormatDuration($distanceLy / 0.05) . ' · 0.05c';
    }

    if ($mode === 'lightsail') {
        $observerYears = $distanceLy / 0.99;
        $gamma = 1 / sqrt(1 - (0.99 ** 2));
        $crewYears = $observerYears / $gamma;
        return 'Earth observer: ' . missionFormatDuration($observerYears) .
            ' · Crew: ' . missionFormatDuration($crewYears) .
            ' · γ = ' . number_format($gamma, 2);
    }

    if ($mode === 'alcubierre') {
        return missionFormatDuration($distanceLy / $warpFactor) .
            ' · warp factor ' . number_format($warpFactor, 0) . 'c';
    }

    missionRespond(400, ['error' => 'Select a supported propulsion mode.']);
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

try {
    if ($method === 'GET') {
        if (($_GET['action'] ?? '') !== 'options') {
            missionRespond(400, ['error' => 'Unknown action.']);
        }

        $galaxies = $pdo->query(
            'SELECT id, name, coord_x, coord_y, coord_z
             FROM galaxies
             ORDER BY distance_mly, name'
        )->fetchAll();
        $systems = $pdo->query(
            'SELECT s.id, s.galaxy_id, s.name, s.x, s.y, s.z,
                    g.name AS galaxy_name, g.diameter_kly
             FROM star_systems s
             INNER JOIN galaxies g ON g.id = s.galaxy_id
             ORDER BY s.galaxy_id, s.distance_ly, s.name'
        )->fetchAll();
        $planets = $pdo->query(
            'SELECT p.id, p.system_id, p.name, p.distance_au,
                    s.name AS system_name, s.galaxy_id, g.name AS galaxy_name
             FROM planets p
             INNER JOIN star_systems s ON s.id = p.system_id
             INNER JOIN galaxies g ON g.id = s.galaxy_id
             ORDER BY p.system_id, p.distance_au, p.name'
        )->fetchAll();

        missionRespond(200, [
            'galaxies' => $galaxies,
            'systems' => $systems,
            'planets' => $planets,
        ]);
    }

    if ($method !== 'POST') {
        header('Allow: GET, POST');
        missionRespond(405, ['error' => 'Method not allowed.']);
    }

    $data = missionReadJsonBody();
    if (($data['action'] ?? '') !== 'save_mission') {
        missionRespond(400, ['error' => 'Unknown action.']);
    }

    $type = $data['entity_type'] ?? '';
    if (!in_array($type, ['planet', 'system', 'galaxy'], true)) {
        missionRespond(400, ['error' => 'Select a valid route type.']);
    }
    $originId = missionPositiveId($data['origin_id'] ?? null, 'origin_id');
    $destinationId = missionPositiveId($data['destination_id'] ?? null, 'destination_id');
    if ($originId === $destinationId) {
        missionRespond(400, ['error' => 'Origin and destination must be different objects.']);
    }

    $origin = missionGetEntity($pdo, $type, $originId);
    $destination = missionGetEntity($pdo, $type, $destinationId);
    $originName = missionEntityLabel($origin);
    $destinationName = missionEntityLabel($destination);
    $missionName = trim(is_string($data['mission_name'] ?? null) ? $data['mission_name'] : '');
    if ($missionName === '') {
        $missionName = $originName . ' to ' . $destinationName;
    }
    if (mb_strlen($missionName, 'UTF-8') > 160) {
        missionRespond(400, ['error' => 'Mission name must be no more than 160 characters.']);
    }

    $mode = $data['propulsion_mode'] ?? '';
    if (!is_string($mode) || !in_array($mode, ['chemical', 'fusion', 'lightsail', 'alcubierre'], true)) {
        missionRespond(400, ['error' => 'Select a supported propulsion mode.']);
    }
    $warpFactor = 10.0;
    if ($mode === 'alcubierre') {
        $rawWarpFactor = $data['warp_factor'] ?? null;
        if (!is_numeric($rawWarpFactor) || !is_finite((float) $rawWarpFactor) ||
            (float) $rawWarpFactor < 10 || (float) $rawWarpFactor > 10000000) {
            missionRespond(400, ['error' => 'Warp factor must be between 10c and 10,000,000c.']);
        }
        $warpFactor = (float) $rawWarpFactor;
    }

    $distanceLy = missionDistanceLy($type, $origin, $destination);
    $distanceAu = $distanceLy * MISSION_AU_PER_LY;
    $distanceKm = $distanceLy * MISSION_LY_IN_KM;
    $travelTimeDisplay = missionTravelTime($distanceLy, $mode, $warpFactor);

    $statement = $pdo->prepare(
        'INSERT INTO planned_missions
            (mission_name, origin_name, destination_name, distance_ly, propulsion_mode, travel_time_display)
         VALUES
            (:mission_name, :origin_name, :destination_name, :distance_ly, :propulsion_mode, :travel_time_display)'
    );
    $statement->execute([
        ':mission_name' => $missionName,
        ':origin_name' => $originName,
        ':destination_name' => $destinationName,
        ':distance_ly' => $distanceLy,
        ':propulsion_mode' => $mode,
        ':travel_time_display' => $travelTimeDisplay,
    ]);

    missionRespond(201, [
        'success' => true,
        'mission' => [
            'id' => (int) $pdo->lastInsertId(),
            'mission_name' => $missionName,
            'origin_name' => $originName,
            'destination_name' => $destinationName,
            'distance_ly' => $distanceLy,
            'distance_au' => $distanceAu,
            'distance_km' => $distanceKm,
            'propulsion_mode' => $mode,
            'travel_time_display' => $travelTimeDisplay,
        ],
    ]);
} catch (PDOException $exception) {
    error_log('Mission planner database error: ' . $exception->getMessage());
    missionRespond(500, ['error' => 'The mission planner database request failed. Apply the planned_missions table in universe_schema.sql.']);
} catch (Throwable $exception) {
    error_log('Mission planner request failed: ' . $exception->getMessage());
    missionRespond(500, ['error' => 'The mission planner request could not be completed.']);
}
