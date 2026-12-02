<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Outbound Campaign Settings
    |--------------------------------------------------------------------------
    */
    'campaign_max_contacts' => (int) env('CALLFORCE_CAMPAIGN_MAX_CONTACTS', 1000),
    'default_org_concurrency_limit' => (int) env('CALLFORCE_DEFAULT_CONCURRENCY_LIMIT', 5),

    /*
    |--------------------------------------------------------------------------
    | Call Pricing & Fake Dialer Defaults (USD per minute)
    |--------------------------------------------------------------------------
    */
    'default_cost_per_minute' => (float) env('CALLFORCE_COST_PER_MINUTE', 0.045),
    'default_revenue_per_minute' => (float) env('CALLFORCE_REVENUE_PER_MINUTE', 0.120),
    'credits_per_dollar' => (float) env('CALLFORCE_CREDITS_PER_DOLLAR', 100.0),

    /*
    |--------------------------------------------------------------------------
    | Frontend Redirect Defaults for Stripe Checkout
    |--------------------------------------------------------------------------
    */
    'checkout_success_url' => env('CALLFORCE_CHECKOUT_SUCCESS_URL', 'http://localhost:3000/billing/success?session_id={CHECKOUT_SESSION_ID}'),
    'checkout_cancel_url' => env('CALLFORCE_CHECKOUT_CANCEL_URL', 'http://localhost:3000/billing/cancel'),
];
