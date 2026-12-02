<?php

namespace App\Enums;

enum Permission: string
{
    case DASHBOARD_VIEW = 'dashboard.view';

    case ORGANIZATIONS_VIEW = 'organizations.view';
    case ORGANIZATIONS_MANAGE = 'organizations.manage';

    case AGENTS_VIEW = 'agents.view';
    case AGENTS_MANAGE = 'agents.manage';

    case PACKAGES_VIEW = 'packages.view';
    case PACKAGES_MANAGE = 'packages.manage';

    case PAYMENTS_CHECKOUT = 'payments.checkout';
    case PAYMENTS_GATEWAYS_VIEW = 'payments.gateways.view';
    case PAYMENTS_GATEWAYS_MANAGE = 'payments.gateways.manage';

    case FINANCE_VIEW = 'finance.view';
    case FINANCE_REPORT_SEND = 'finance.report.send';

    case CAMPAIGNS_VIEW = 'campaigns.view';
    case CAMPAIGNS_MANAGE = 'campaigns.manage';

    case AUDIT_LOGS_VIEW = 'audit_logs.view';
    case STAFF_MANAGE = 'staff.manage';
}
