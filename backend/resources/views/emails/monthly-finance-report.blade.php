<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Call Force AI - Monthly Finance Report</title>
</head>
<body style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5;">
    <h2>Call Force AI — Monthly Finance Summary ({{ $summary['period'] }})</h2>
    <p>Here is the automated financial performance summary for the period:</p>
    <ul>
        <li><strong>Total Calls:</strong> {{ number_format($summary['total_calls']) }}</li>
        <li><strong>Total Revenue:</strong> ${{ number_format($summary['total_revenue'], 2) }}</li>
        <li><strong>Total Cost:</strong> ${{ number_format($summary['total_cost'], 2) }}</li>
        <li><strong>Net Profit:</strong> ${{ number_format($summary['total_profit'], 2) }}</li>
        <li><strong>Gross Margin:</strong> {{ number_format($summary['margin_percent'], 2) }}%</li>
    </ul>

    @if(!empty($summary['top_organizations']))
        <h3>Top Organizations by Profit</h3>
        <table cellpadding="6" cellspacing="0" border="1" style="border-collapse: collapse; border-color: #d1d5db;">
            <thead>
                <tr style="background-color: #f3f4f6;">
                    <th>Organization</th>
                    <th>Calls</th>
                    <th>Revenue</th>
                    <th>Cost</th>
                    <th>Profit</th>
                </tr>
            </thead>
            <tbody>
                @foreach($summary['top_organizations'] as $org)
                    <tr>
                        <td>{{ $org->name }}</td>
                        <td>{{ number_format($org->calls_count) }}</td>
                        <td>${{ number_format($org->revenue, 2) }}</td>
                        <td>${{ number_format($org->cost, 2) }}</td>
                        <td>${{ number_format($org->profit, 2) }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endif
</body>
</html>
