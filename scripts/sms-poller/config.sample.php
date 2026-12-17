<?php
// Copy to config.php on the host and fill in the values. config.php must NOT be committed and must not
// be inside a web-accessible folder.
return [
    'supabase_url'  => 'https://vyqubahucjzinpwgptxi.supabase.co',
    'supabase_key'  => '<publishable key from src/lib/supabase-config.js>',
    'poll_secret'   => '<value of private.booking_settings.sms_poll_secret>',
    'mp_token'      => '<Melipayamak console token: the hex string in https://console.melipayamak.com/api/send/simple/...>',
    'mp_from'       => '<Melipayamak sender line>',
    'contact_phone' => '09365240686',
];
