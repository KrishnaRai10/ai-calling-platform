<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('campaign_contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained('campaigns')->cascadeOnDelete();
            $table->foreignId('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('phone_number', 32);
            $table->string('name')->nullable();
            $table->text('context')->nullable();
            $table->json('custom_columns')->nullable();
            $table->string('status', 24)->default('pending')->index();
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->unsignedInteger('duration_seconds')->default(0);
            $table->string('last_error')->nullable();
            $table->timestamp('dialed_at')->nullable();
            $table->timestamp('ended_at')->nullable();
            $table->timestamps();

            $table->unique(['campaign_id', 'phone_number'], 'campaign_contact_unique_phone');
            $table->index(['campaign_id', 'status']);
            $table->index(['organization_id', 'phone_number', 'status'], 'org_phone_status_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('campaign_contacts');
    }
};
