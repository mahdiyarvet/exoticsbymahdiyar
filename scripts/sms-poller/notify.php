<?php
// Runs on an Iranian host (cron, every minute): php notify.php
// Fetches new confirmed bookings from Supabase and sends each patient an SMS through Melipayamak
// (Melipayamak blocks non-Iranian IPs, so Supabase itself cannot send it).
// Secrets live in config.php next to this file (see config.sample.php); never commit that file.

$cfg = require __DIR__ . '/config.php';
$logFile = __DIR__ . '/sms.log';

function logline($file, $msg) {
    file_put_contents($file, '[' . date('Y-m-d H:i:s') . '] ' . $msg . "\n", FILE_APPEND);
    // keep the log small
    if (@filesize($file) > 200000) { file_put_contents($file, implode("\n", array_slice(file($file, FILE_IGNORE_NEW_LINES), -300)) . "\n"); }
}

function http_json($url, $headers, $body, $timeout = 20) {
    $json = json_encode($body, JSON_UNESCAPED_UNICODE);
    if ($json === false) { return [0, '', 'json_encode failed: ' . json_last_error_msg()]; }
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $json,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $out = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    return [$code, $out, $err];
}

function fa_digits($s) { return strtr($s, ['0'=>'۰','1'=>'۱','2'=>'۲','3'=>'۳','4'=>'۴','5'=>'۵','6'=>'۶','7'=>'۷','8'=>'۸','9'=>'۹']); }

// only one run at a time
$lock = fopen(__DIR__ . '/.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) { exit(0); }

$sb = rtrim($cfg['supabase_url'], '/') . '/rest/v1/rpc/';
$sbHeaders = ['apikey: ' . $cfg['supabase_key'], 'Authorization: Bearer ' . $cfg['supabase_key']];

[$code, $out, $err] = http_json($sb . 'booking_sms_pending', $sbHeaders, ['p_secret' => $cfg['poll_secret']]);
if ($code !== 200) { logline($logFile, "pending failed: http $code $err " . substr((string)$out, 0, 120)); exit(1); }
$rows = json_decode($out, true);
if (!is_array($rows) || !$rows) { exit(0); }

foreach ($rows as $r) {
    $phone = preg_replace('/\D/', '', (string)$r['phone']);
    if (!preg_match('/^09\d{9}$/', $phone)) {
        logline($logFile, "skip id {$r['id']}: bad phone");
        http_json($sb . 'booking_sms_mark', $sbHeaders, ['p_secret' => $cfg['poll_secret'], 'p_id' => (int)$r['id']]);
        continue;
    }
    $text = implode("\n", [
        'نوبت شما ثبت شد',
        $r['clinic_name'],
        $r['clinic_address'],
        fa_digits($r['appt_jalali']) . '، ساعت ' . fa_digits($r['appt_time']),
        'برای هماهنگی: ' . $cfg['contact_phone'],
        'دکتر مهدیار رمزگویان',
    ]);

    [$c, $o, $e] = http_json('https://console.melipayamak.com/api/send/simple/' . $cfg['mp_token'], [],
        ['from' => $cfg['mp_from'], 'to' => $phone, 'text' => $text]);
    $j = json_decode((string)$o, true);
    if ($c === 200 && is_array($j) && isset($j['recId']) && $j['recId'] > 0) {
        http_json($sb . 'booking_sms_mark', $sbHeaders, ['p_secret' => $cfg['poll_secret'], 'p_id' => (int)$r['id']]);
        logline($logFile, "sent id {$r['id']} to " . substr($phone, 0, 4) . '***' . substr($phone, -2) . " rec {$j['recId']}");
    } else {
        // not marked: will be retried on the next run (pending list only keeps bookings from the last 2 days)
        logline($logFile, "send failed id {$r['id']}: http $c $e " . substr((string)$o, 0, 700));
    }
}
