<?php

namespace App\Jobs;

use App\Enums\AdminRole;
use App\Mail\MonthlyFinanceReportMail;
use App\Models\User;
use App\Services\FinanceReportService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Mail;

class SendMonthlyFinanceReportJob implements ShouldQueue
{
    use Queueable;

    /**
     * @param  list<string>|null  $recipientEmails
     */
    public function __construct(
        public readonly ?string $yearMonth = null,
        public readonly ?array $recipientEmails = null,
    ) {}

    public function handle(FinanceReportService $financeService): void
    {
        $month = $this->yearMonth
            ? CarbonImmutable::createFromFormat('Y-m', $this->yearMonth)->startOfMonth()
            : CarbonImmutable::now()->subMonth()->startOfMonth();

        $summary = $financeService->buildMonthlyEmailSummary($month);

        $recipients = $this->recipientEmails;
        if ($recipients === null || $recipients === []) {
            $recipients = User::query()
                ->where('is_active', true)
                ->whereIn('role', [AdminRole::SUPER_ADMIN->value, AdminRole::FINANCE->value])
                ->pluck('email')
                ->all();
        }

        foreach ($recipients as $email) {
            Mail::to($email)->send(new MonthlyFinanceReportMail($summary));
        }
    }
}
