<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('call_transactions', function (Blueprint $table) {
            $table->id();
            $table->uuid('call_uuid')->unique();
            $table->foreignId('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('agent_id')->constrained('agents')->restrictOnDelete();
            $table->foreignId('campaign_id')->nullable()->constrained('campaigns')->nullOnDelete();
            $table->string('direction', 24)->default('outbound')->index();
            $table->string('call_type', 16)->default('sip')->index();
            $table->string('from_number', 32)->nullable();
            $table->string('to_number', 32)->nullable();
            $table->unsignedInteger('duration_seconds')->default(0);
            $table->decimal('cost_amount', 12, 4)->default(0);
            $table->decimal('revenue_amount', 12, 4)->default(0);
            $table->decimal('profit_amount', 12, 4)->default(0)->index();
            $table->decimal('credits_used', 12, 4)->default(0);
            $table->string('status', 24)->default('completed')->index();
            $table->timestamp('started_at')->index();
            $table->timestamp('ended_at')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'started_at']);
            $table->index(['agent_id', 'started_at']);
            $table->index(['organization_id', 'profit_amount']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('call_transactions');
    }
};
