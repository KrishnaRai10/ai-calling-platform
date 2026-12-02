<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class MonthlyFinanceReportMail extends Mailable
{
    use Queueable, SerializesModels;

    /**
     * @param  array<string, mixed>  $summary
     */
    public function __construct(
        public readonly array $summary,
    ) {}

    public function envelope(): Envelope
    {
        $period = $this->summary['period'] ?? 'Monthly';

        return new Envelope(
            subject: "Call Force AI - {$period} Finance Summary Report",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.monthly-finance-report',
            with: [
                'summary' => $this->summary,
            ],
        );
    }
}
