<?php

namespace App\Console\Commands;

use App\Jobs\SendMonthlyFinanceReportJob;
use Illuminate\Console\Command;

class SendMonthlyFinanceReportCommand extends Command
{
    protected $signature = 'finance:send-monthly-report {--month= : Target YYYY-MM month (defaults to previous month)}';

    protected $description = 'Queue the monthly finance summary email for Super Admin and Finance staff.';

    public function handle(): int
    {
        $month = $this->option('month');
        SendMonthlyFinanceReportJob::dispatch(is_string($month) && $month !== '' ? $month : null);

        $this->info('Monthly finance report job queued successfully.');

        return self::SUCCESS;
    }
}
