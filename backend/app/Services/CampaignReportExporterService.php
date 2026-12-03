<?php

namespace App\Services;

use App\Models\Campaign;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\CSV\Writer as CsvWriter;
use OpenSpout\Writer\XLSX\Writer as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CampaignReportExporterService
{
    public function streamReport(Campaign $campaign, string $format = 'csv'): StreamedResponse
    {
        $format = strtolower($format) === 'xlsx' ? 'xlsx' : 'csv';
        $filename = "campaign-{$campaign->id}-report.{$format}";

        $customKeys = $this->collectCustomColumnKeys($campaign);
        $headers = array_merge(
            ['ID', 'Phone Number', 'Name', 'Context', 'Status', 'Attempts', 'Duration (s)', 'Last Error', 'Dialed At', 'Ended At'],
            $customKeys
        );

        if ($format === 'xlsx') {
            return $this->streamXlsx($campaign, $filename, $headers, $customKeys);
        }

        return $this->streamCsv($campaign, $filename, $headers, $customKeys);
    }

    /**
     * @return list<string>
     */
    private function collectCustomColumnKeys(Campaign $campaign): array
    {
        $keys = [];
        $campaign->contacts()
            ->select(['id', 'custom_columns'])
            ->chunkById(500, function ($contacts) use (&$keys): void {
                foreach ($contacts as $contact) {
                    if (is_array($contact->custom_columns)) {
                        foreach (array_keys($contact->custom_columns) as $key) {
                            $keys[(string) $key] = true;
                        }
                    }
                }
            });

        return array_keys($keys);
    }

    /**
     * @param  list<string>  $headers
     * @param  list<string>  $customKeys
     */
    private function streamCsv(Campaign $campaign, string $filename, array $headers, array $customKeys): StreamedResponse
    {
        return response()->streamDownload(function () use ($campaign, $headers, $customKeys): void {
            $writer = new CsvWriter();
            $writer->openToFile('php://output');
            $writer->addRow(Row::fromValues($headers));

            $campaign->contacts()
                ->orderBy('id')
                ->chunkById(500, function ($contacts) use ($writer, $customKeys): void {
                    foreach ($contacts as $contact) {
                        $writer->addRow(Row::fromValues($this->formatRow($contact, $customKeys)));
                    }
                });

            $writer->close();
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    /**
     * @param  list<string>  $headers
     * @param  list<string>  $customKeys
     */
    private function streamXlsx(Campaign $campaign, string $filename, array $headers, array $customKeys): StreamedResponse
    {
        $tempPath = tempnam(sys_get_temp_dir(), 'cf_campaign_').'.xlsx';

        $writer = new XlsxWriter();
        $writer->openToFile($tempPath);
        $writer->addRow(Row::fromValues($headers));

        $campaign->contacts()
            ->orderBy('id')
            ->chunkById(500, function ($contacts) use ($writer, $customKeys): void {
                foreach ($contacts as $contact) {
                    $writer->addRow(Row::fromValues($this->formatRow($contact, $customKeys)));
                }
            });

        $writer->close();

        return response()->streamDownload(function () use ($tempPath): void {
            readfile($tempPath);
            @unlink($tempPath);
        }, $filename, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    /**
     * @param  list<string>  $customKeys
     * @return list<string|int>
     */
    private function formatRow(mixed $contact, array $customKeys): array
    {
        $custom = is_array($contact->custom_columns) ? $contact->custom_columns : [];
        $base = [
            $contact->id,
            $contact->phone_number,
            $contact->name ?? '',
            $contact->context ?? '',
            $contact->status->value,
            $contact->attempts,
            $contact->duration_seconds,
            $contact->last_error ?? '',
            $contact->dialed_at?->toIso8601String() ?? '',
            $contact->ended_at?->toIso8601String() ?? '',
        ];

        foreach ($customKeys as $key) {
        $base[] = $this->stringifyCell($custom[$key] ?? '');
    }

        return $base;
    }
    private function stringifyCell(mixed $value): string
{
    if ($value === null) {
        return '';
    }

    if (is_array($value) || is_object($value)) {
        return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '';
    }

    return (string) $value;
}
}
