<?php

namespace App\Enums;

enum AdminRole: string
{
    case SUPER_ADMIN = 'super_admin';
    case FINANCE = 'finance';
    case SUPPORT = 'support';

    public function label(): string
    {
        return match ($this) {
            self::SUPER_ADMIN => 'Super Admin',
            self::FINANCE => 'Finance',
            self::SUPPORT => 'Support',
        };
    }

    /**
     * @return list<Permission>
     */
    public function permissions(): array
    {
        return match ($this) {
            self::SUPER_ADMIN => Permission::cases(),
            self::FINANCE => [
                Permission::DASHBOARD_VIEW,
                Permission::ORGANIZATIONS_VIEW,
                Permission::AGENTS_VIEW,
                Permission::PACKAGES_VIEW,
                Permission::PACKAGES_MANAGE,
                Permission::PAYMENTS_CHECKOUT,
                Permission::PAYMENTS_GATEWAYS_VIEW,
                Permission::FINANCE_VIEW,
                Permission::FINANCE_REPORT_SEND,
                Permission::CAMPAIGNS_VIEW,
                Permission::AUDIT_LOGS_VIEW,
            ],
            self::SUPPORT => [
                Permission::DASHBOARD_VIEW,
                Permission::ORGANIZATIONS_VIEW,
                Permission::ORGANIZATIONS_MANAGE,
                Permission::AGENTS_VIEW,
                Permission::AGENTS_MANAGE,
                Permission::PACKAGES_VIEW,
                Permission::PAYMENTS_CHECKOUT,
                Permission::CAMPAIGNS_VIEW,
                Permission::CAMPAIGNS_MANAGE,
            ],
        };
    }

    public function hasPermission(Permission $permission): bool
    {
        return in_array($permission, $this->permissions(), true);
    }
}
