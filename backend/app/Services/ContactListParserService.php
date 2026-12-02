<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use OpenSpout\Reader\CSV\Reader as CsvReader;
use OpenSpout\Reader\XLSX\Reader as XlsxReader;

class ContactListParserService
{
    public const E164_REGEX = '/^\+[1-9]\d{6,14}$/';

    /**
     * Parse, validate (E.164), deduplicate, and enforce list size cap on an uploaded CSV/XLSX contact list.
     *
     * @return array{
     *   contacts: list<array{phone_number: string, name: ?string, context: ?string, custom_columns: array<string, mixed>}>,
     *   summary: array{total_rows: int, accepted: int, duplicates_removed: int, invalid_rows: list<array{row: int, phone: string, reason: string}>}
     * }
     */
    public function parseUploadedFile(UploadedFile $file, int $maxContacts): array
    {
        $extension = strtolower($file->getClientOriginalExtension() ?: $file->guessExtension() ?: 'csv');
        $path = $file->getRealPath();

        if (! $path) {
            throw ValidationException::withMessages([
                'contacts_file' => ['Unable to read uploaded contact list file.'],
            ]);
        }

        $rawRows = $this->readRows($path, $extension);

        return $this->processRows($rawRows, $maxContacts);
    }

    /**
     * Parse structured contact arrays (useful for JSON API requests).
     *
     * @param  list<array<string, mixed>>  $rows
     * @return array{
     *   contacts: list<array{phone_number: string, name: ?string, context: ?string, custom_columns: array<string, mixed>}>,
     *   summary: array{total_rows: int, accepted: int, duplicates_removed: int, invalid_rows: list<array{row: int, phone: string, reason: string}>}
     * }
     */
    public function parseStructuredArray(array $rows, int $maxContacts): array
    {
        $contacts = [];
        $seenPhones = [];
        $duplicatesRemoved = 0;
        $invalidRows = [];

        foreach ($rows as $index => $row) {
            $rowNumber = $index + 1;
            $rawPhone = (string) ($row['phone'] ?? $row['phone_number'] ?? '');
            $normalizedPhone = $this->normalizePhone($rawPhone);

            if (! preg_match(self::E164_REGEX, $normalizedPhone)) {
                $invalidRows[] = [
                    'row' => $rowNumber,
                    'phone' => $rawPhone,
                    'reason' => 'Phone number must be in valid E.164 format (e.g. +14155552671).',
                ];

                continue;
            }

            if (isset($seenPhones[$normalizedPhone])) {
                $duplicatesRemoved++;

                continue;
            }

            $seenPhones[$normalizedPhone] = true;

            if (count($contacts) >= $maxContacts) {
                throw ValidationException::withMessages([
                    'contacts' => ["Contact list exceeds the maximum allowed size of {$maxContacts} unique contacts."],
                ]);
            }

            $custom = is_array($row['custom_columns'] ?? null) ? $row['custom_columns'] : [];
            foreach ($row as $key => $val) {
                if (! in_array($key, ['phone', 'phone_number', 'name', 'context', 'custom_columns'], true)) {
                    $custom[(string) $key] = $val;
                }
            }

            $contacts[] = [
                'phone_number' => $normalizedPhone,
                'name' => isset($row['name']) && trim((string) $row['name']) !== '' ? trim((string) $row['name']) : null,
                'context' => isset($row['context']) && trim((string) $row['context']) !== '' ? trim((string) $row['context']) : null,
                'custom_columns' => $custom,
            ];
        }

        if ($invalidRows !== []) {
            throw ValidationException::withMessages([
                'contacts' => [
                    'Some contacts failed E.164 phone validation.',
                    json_encode($invalidRows),
                ],
            ]);
        }

        if ($contacts === []) {
            throw ValidationException::withMessages([
                'contacts' => ['At least one valid contact is required.'],
            ]);
        }

        return [
            'contacts' => $contacts,
            'summary' => [
                'total_rows' => count($rows),
                'accepted' => count($contacts),
                'duplicates_removed' => $duplicatesRemoved,
                'invalid_rows' => [],
            ],
        ];
    }

    /**
     * @return list<list<mixed>>
     */
    private function readRows(string $path, string $extension): array
    {
        $reader = match ($extension) {
            'xlsx' => new XlsxReader(),
            'csv', 'txt' => new CsvReader(),
            default => throw ValidationException::withMessages([
                'contacts_file' => ['Unsupported file format. Please upload a .csv or .xlsx file.'],
            ]),
        };

        $reader->open($path);
        $rows = [];

        try {
            foreach ($reader->getSheetIterator() as $sheet) {
                foreach ($sheet->getRowIterator() as $row) {
                    $rows[] = $row->toArray();
                }
                break; // First sheet only
            }
        } finally {
            $reader->close();
        }

        return $rows;
    }

    /**
     * @param  list<list<mixed>>  $rawRows
     * @return array{
     *   contacts: list<array{phone_number: string, name: ?string, context: ?string, custom_columns: array<string, mixed>}>,
     *   summary: array{total_rows: int, accepted: int, duplicates_removed: int, invalid_rows: list<array{row: int, phone: string, reason: string}>}
     * }
     */
    private function processRows(array $rawRows, int $maxContacts): array
    {
        if (count($rawRows) < 2) {
            throw ValidationException::withMessages([
                'contacts_file' => ['The uploaded file must include a header row and at least one contact row.'],
            ]);
        }

        $headers = array_map(
            static fn (mixed $cell): string => strtolower(trim((string) $cell)),
            $rawRows[0]
        );

        $phoneCol = $this->findColumnIndex($headers, ['phone', 'phone_number', 'mobile', 'e164']);
        if ($phoneCol === null) {
            throw ValidationException::withMessages([
                'contacts_file' => ['Missing required phone column (expected "phone" or "phone_number").'],
            ]);
        }

        $nameCol = $this->findColumnIndex($headers, ['name', 'full_name', 'contact_name']);
        $contextCol = $this->findColumnIndex($headers, ['context', 'notes', 'prompt_context']);

        $contacts = [];
        $seenPhones = [];
        $duplicatesRemoved = 0;
        $invalidRows = [];
        $dataRowCount = 0;

        foreach (array_slice($rawRows, 1) as $offset => $row) {
            $rowNumber = $offset + 2;
            $isEmptyRow = count(array_filter($row, static fn (mixed $v): bool => trim((string) $v) !== '')) === 0;
            if ($isEmptyRow) {
                continue;
            }

            $dataRowCount++;
            $rawPhone = (string) ($row[$phoneCol] ?? '');
            $normalizedPhone = $this->normalizePhone($rawPhone);

            if (! preg_match(self::E164_REGEX, $normalizedPhone)) {
                $invalidRows[] = [
                    'row' => $rowNumber,
                    'phone' => $rawPhone,
                    'reason' => 'Phone number must be in valid E.164 format (e.g. +14155552671).',
                ];

                continue;
            }

            if (isset($seenPhones[$normalizedPhone])) {
                $duplicatesRemoved++;

                continue;
            }

            $seenPhones[$normalizedPhone] = true;

            if (count($contacts) >= $maxContacts) {
                throw ValidationException::withMessages([
                    'contacts_file' => ["Contact list exceeds the maximum allowed size of {$maxContacts} unique contacts."],
                ]);
            }

            $customColumns = [];
            foreach ($headers as $colIdx => $headerName) {
                if ($colIdx === $phoneCol || $colIdx === $nameCol || $colIdx === $contextCol || $headerName === '') {
                    continue;
                }
                $val = $row[$colIdx] ?? null;
                if ($val !== null && trim((string) $val) !== '') {
                    $customColumns[$headerName] = is_scalar($val) ? trim((string) $val) : $val;
                }
            }

            $rawName = $nameCol !== null ? trim((string) ($row[$nameCol] ?? '')) : '';
            $rawContext = $contextCol !== null ? trim((string) ($row[$contextCol] ?? '')) : '';

            $contacts[] = [
                'phone_number' => $normalizedPhone,
                'name' => $rawName !== '' ? $rawName : null,
                'context' => $rawContext !== '' ? $rawContext : null,
                'custom_columns' => $customColumns,
            ];
        }

        if ($invalidRows !== []) {
            throw ValidationException::withMessages([
                'contacts_file' => [
                    'Some rows contain invalid E.164 phone numbers: '.json_encode(array_slice($invalidRows, 0, 10)),
                ],
            ]);
        }

        if ($contacts === []) {
            throw ValidationException::withMessages([
                'contacts_file' => ['No valid contacts found in the uploaded file.'],
            ]);
        }

        return [
            'contacts' => $contacts,
            'summary' => [
                'total_rows' => $dataRowCount,
                'accepted' => count($contacts),
                'duplicates_removed' => $duplicatesRemoved,
                'invalid_rows' => [],
            ],
        ];
    }

    /**
     * @param  list<string>  $headers
     * @param  list<string>  $candidates
     */
    private function findColumnIndex(array $headers, array $candidates): ?int
    {
        foreach ($candidates as $candidate) {
            $idx = array_search($candidate, $headers, true);
            if ($idx !== false) {
                return (int) $idx;
            }
        }

        return null;
    }

    private function normalizePhone(string $rawPhone): string
    {
        $trimmed = trim($rawPhone);

        return preg_replace('/[\s\-\(\)]+/', '', $trimmed) ?? $trimmed;
    }
}
