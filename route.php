<?php
// Route endpoint for hosting the site on a plain Apache + PHP server
// (such as volweb.utk.edu), where server.js cannot run. It does the same
// job as POST /route in server.js: check the request, run the campus_route
// program with one value per line on stdin, and pass its JSON back.

header('Content-Type: application/json');

function reply($status, $data)
{
    http_response_code($status);
    echo is_string($data) ? $data : json_encode($data);
    exit;
}

// A building name is one line of text. A line break would be read by the
// route program as the start of the next input line.
function is_name($value)
{
    return is_string($value) &&
        trim($value) !== '' &&
        strlen($value) <= 200 &&
        !preg_match('/[\r\n]/', $value);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    reply(405, array('error' => 'Send a POST request.'));
}

$body = json_decode(file_get_contents('php://input'), true);
if (!is_array($body)) {
    $body = array();
}

$start = isset($body['start']) ? $body['start'] : null;
$destination = isset($body['destination']) ? $body['destination'] : null;

// Mode and traffic are optional so the older pages keep working.
$mode = isset($body['mode']) ? $body['mode'] : 'walk';
$traffic = isset($body['traffic']) ? $body['traffic'] : 'none';

if (!is_name($start) || !is_name($destination)) {
    reply(400, array('error' => 'Choose a start and a destination building.'));
}
if (!in_array($mode, array('walk', 'drive'), true)) {
    reply(400, array('error' => 'Mode must be walk or drive.'));
}
if (!in_array($traffic, array('none', 'light', 'moderate', 'heavy'), true)) {
    reply(400, array('error' => 'Traffic must be none, light, moderate or heavy.'));
}

if (!function_exists('proc_open')) {
    reply(500, array('error' => 'This server does not allow PHP to run the route program.'));
}

$executable = __DIR__ . '/campus_route';
$map_file = __DIR__ . '/data/map.txt';

// Only fixed paths go on the command line. The user's text goes to stdin.
$command = escapeshellarg($executable) . ' ' . escapeshellarg($map_file);
$pipes = array();
$process = proc_open($command, array(0 => array('pipe', 'r'), 1 => array('pipe', 'w')), $pipes);
if (!is_resource($process)) {
    reply(500, array('error' => 'Could not run the route program.'));
}

// One value per line: start, destination, mode, traffic level.
fwrite($pipes[0], "$start\n$destination\n$mode\n$traffic\n");
fclose($pipes[0]);
$output = stream_get_contents($pipes[1]);
fclose($pipes[1]);
proc_close($process);

// The route program prints one JSON object: a route, or an error with a
// code such as unknown_building or no_route.
$result = json_decode($output, true);
if (!is_array($result)) {
    reply(500, array('error' => 'The route program returned an unreadable answer.'));
}

if (isset($result['error'])) {
    // HTTP status for each error code the route program can report.
    $error_status = array(
        'unknown_building' => 404,
        'same_building' => 400,
        'bad_mode' => 400,
        'bad_traffic' => 400,
        'no_route' => 422
    );
    $code = isset($result['code']) ? $result['code'] : '';
    reply(isset($error_status[$code]) ? $error_status[$code] : 500, $output);
}

reply(200, $output);
