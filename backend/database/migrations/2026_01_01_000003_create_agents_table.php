<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('agents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('name');
            $table->string('status', 24)->default('active')->index();
            $table->string('direction', 24)->default('outbound')->index();
            $table->string('call_type', 16)->default('sip')->index();
            $table->string('phone_number', 32)->nullable()->index();
            $table->string('voice', 100);
            $table->json('languages');
            $table->boolean('call_transfer_enabled')->default(false);
            $table->string('call_transfer_number', 32)->nullable();
            $table->json('call_transfer_conditions')->nullable();
            $table->text('system_prompt')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
            $table->index(['direction', 'call_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('agents');
    }
};
