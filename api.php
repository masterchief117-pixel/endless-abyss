<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/db.php';

function respond(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function readJsonBody(): array
{
    $rawBody = file_get_contents('php://input');
    $data = json_decode($rawBody === false ? '' : $rawBody, true);

    if (json_last_error() !== JSON_ERROR_NONE || !is_array($data)) {
        respond(400, ['error' => 'Request body must be a valid JSON object.']);
    }

    return $data;
}

function validateText(mixed $value, string $field, int $maxLength): string
{
    if (!is_string($value)) {
        respond(400, ['error' => $field . ' must be a string.']);
    }

    $value = trim($value);
    if ($value === '' || strlen($value) > $maxLength) {
        respond(400, ['error' => $field . ' must contain 1 to ' . $maxLength . ' characters.']);
    }

    return $value;
}

function validateDepth(mixed $value, string $field): string
{
    if (!is_numeric($value)) {
        respond(400, ['error' => $field . ' must be a non-negative number.']);
    }

    $depth = (float) $value;
    if (!is_finite($depth) || $depth < 0 || $depth > 99999999.99) {
        respond(400, ['error' => $field . ' must be between 0 and 99999999.99.']);
    }

    return number_format($depth, 2, '.', '');
}

function validateBeaconColor(mixed $value): string
{
    if (!is_string($value) || preg_match('/\A#[0-9a-fA-F]{6}\z/', $value) !== 1) {
        respond(400, ['error' => 'beacon_color must be a 6-digit hex color such as #94d8d0.']);
    }

    return strtolower($value);
}

function getNotes(PDO $pdo, array $filters): void
{
    $minDepth = null;
    $maxDepth = null;
    $conditions = [];
    $parameters = [];

    $minKey = array_key_exists('min_depth', $filters)
        ? 'min_depth'
        : (array_key_exists('from_depth', $filters) ? 'from_depth' : null);
    $maxKey = array_key_exists('max_depth', $filters)
        ? 'max_depth'
        : (array_key_exists('to_depth', $filters) ? 'to_depth' : null);

    if ($minKey !== null) {
        $minDepth = validateDepth($filters[$minKey], $minKey);
        $conditions[] = 'depth_meters >= :min_depth';
        $parameters[':min_depth'] = $minDepth;
    }

    if ($maxKey !== null) {
        $maxDepth = validateDepth($filters[$maxKey], $maxKey);
        $conditions[] = 'depth_meters <= :max_depth';
        $parameters[':max_depth'] = $maxDepth;
    }

    if ($minDepth !== null && $maxDepth !== null && (float) $minDepth > (float) $maxDepth) {
        respond(400, ['error' => 'min_depth cannot be greater than max_depth.']);
    }

    $sql = 'SELECT id, author, message, depth_meters, beacon_color, echoes, created_at
            FROM depth_notes';
    if ($conditions !== []) {
        $sql .= ' WHERE ' . implode(' AND ', $conditions);
    }
    $sql .= ' ORDER BY depth_meters ASC, created_at DESC';

    $statement = $pdo->prepare($sql);
    $statement->execute($parameters);
    respond(200, ['notes' => $statement->fetchAll()]);
}

function getLeaderboard(PDO $pdo): void
{
    $statement = $pdo->query(
        'SELECT id, explorer_name, max_depth_meters, rank_title, updated_at
         FROM leaderboard
         ORDER BY max_depth_meters DESC, updated_at ASC, explorer_name ASC
         LIMIT 15'
    );
    respond(200, ['leaderboard' => $statement->fetchAll()]);
}

function addNote(PDO $pdo, array $data): void
{
    $author = validateText($data['author'] ?? null, 'author', 100);
    $message = validateText($data['message'] ?? null, 'message', 2000);
    $depth = validateDepth($data['depth_meters'] ?? null, 'depth_meters');
    $beaconColor = validateBeaconColor($data['beacon_color'] ?? '#94d8d0');

    $statement = $pdo->prepare(
        'INSERT INTO depth_notes (author, message, depth_meters, beacon_color)
         VALUES (:author, :message, :depth_meters, :beacon_color)'
    );
    $statement->execute([
        ':author' => $author,
        ':message' => $message,
        ':depth_meters' => $depth,
        ':beacon_color' => $beaconColor,
    ]);

    $id = (int) $pdo->lastInsertId();
    $lookup = $pdo->prepare(
        'SELECT id, author, message, depth_meters, beacon_color, echoes, created_at
         FROM depth_notes WHERE id = :id'
    );
    $lookup->execute([':id' => $id]);

    respond(201, [
        'message' => 'Beacon added.',
        'id' => $id,
        'note' => $lookup->fetch(),
    ]);
}

function echoNote(PDO $pdo, array $data): void
{
    $noteId = $data['note_id'] ?? ($data['id'] ?? null);
    if (filter_var($noteId, FILTER_VALIDATE_INT) === false || (int) $noteId < 1) {
        respond(400, ['error' => 'note_id must be a positive integer.']);
    }

    $statement = $pdo->prepare('UPDATE depth_notes SET echoes = echoes + 1 WHERE id = :id');
    $statement->execute([':id' => (int) $noteId]);
    if ($statement->rowCount() === 0) {
        respond(404, ['error' => 'Beacon not found.']);
    }

    $lookup = $pdo->prepare('SELECT id, echoes FROM depth_notes WHERE id = :id');
    $lookup->execute([':id' => (int) $noteId]);

    respond(200, [
        'message' => 'Beacon echoed.',
        'note' => $lookup->fetch(),
    ]);
}

function rankTitleForDepth(float $depth): string
{
    if ($depth >= 15000) {
        return 'Void Walker';
    }
    if ($depth >= 6000) {
        return 'Core Breaker';
    }
    if ($depth >= 3000) {
        return 'Trench Diver';
    }

    return 'Orbital Drifter';
}

function saveScore(PDO $pdo, array $data): void
{
    $explorerName = validateText($data['explorer_name'] ?? null, 'explorer_name', 100);
    $depth = validateDepth($data['max_depth_meters'] ?? ($data['depth_meters'] ?? null), 'max_depth_meters');
    $rankTitle = rankTitleForDepth((float) $depth);

    $statement = $pdo->prepare(
        'INSERT INTO leaderboard (explorer_name, max_depth_meters, rank_title)
         VALUES (:explorer_name, :max_depth_meters, :rank_title)
         ON DUPLICATE KEY UPDATE
            rank_title = IF(VALUES(max_depth_meters) > max_depth_meters, :updated_rank_title, rank_title),
            updated_at = IF(VALUES(max_depth_meters) > max_depth_meters, CURRENT_TIMESTAMP, updated_at),
            max_depth_meters = GREATEST(max_depth_meters, VALUES(max_depth_meters))'
    );
    $statement->execute([
        ':explorer_name' => $explorerName,
        ':max_depth_meters' => $depth,
        ':rank_title' => $rankTitle,
        ':updated_rank_title' => $rankTitle,
    ]);

    $lookup = $pdo->prepare(
        'SELECT id, explorer_name, max_depth_meters, rank_title, updated_at
         FROM leaderboard
         WHERE explorer_name = :explorer_name'
    );
    $lookup->execute([':explorer_name' => $explorerName]);

    respond(200, [
        'message' => 'Score saved.',
        'explorer' => $lookup->fetch(),
    ]);
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

try {
    if ($method === 'GET') {
        $action = $_GET['action'] ?? '';

        if ($action === 'get_notes' || $action === 'notes') {
            getNotes($pdo, $_GET);
        }
        if ($action === 'get_leaderboard' || $action === 'leaderboard') {
            getLeaderboard($pdo);
        }

        respond(400, ['error' => 'Unknown action. Use get_notes or get_leaderboard.']);
    }

    if ($method === 'POST') {
        $data = readJsonBody();
        $action = $data['action'] ?? '';
        if (!is_string($action)) {
            respond(400, ['error' => 'action must be a string.']);
        }

        switch ($action) {
            case 'get_notes':
                getNotes($pdo, $data);
                break;
            case 'get_leaderboard':
                getLeaderboard($pdo);
                break;
            case 'add_note':
            case 'save_note':
                addNote($pdo, $data);
                break;
            case 'echo_note':
                echoNote($pdo, $data);
                break;
            case 'save_score':
            case 'update_leaderboard':
                saveScore($pdo, $data);
                break;
        }

        respond(400, ['error' => 'Unknown action.']);
    }

    header('Allow: GET, POST');
    respond(405, ['error' => 'Method not allowed.']);
} catch (PDOException $exception) {
    error_log('API database error: ' . $exception->getMessage());
    respond(500, ['error' => 'A database error occurred.']);
}
