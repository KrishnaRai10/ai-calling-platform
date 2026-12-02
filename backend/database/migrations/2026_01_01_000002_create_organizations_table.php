<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('organizations', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->string('email')->index();
            $table->string('phone', 32)->nullable();
            $table->string('status', 24)->default('active')->index();
            $table->decimal('wallet_balance', 14, 2)->default(0);
            $table->unsignedSmallInteger('concurrency_limit')->default(5);
            $table->boolean('feature_sms')->default(false)->index();
            $table->boolean('feature_call_transfer')->default(false)->index();
            $table->boolean('feature_caller_memory')->default(false)->index();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['status', 'created_at']);
            $table->index(['feature_sms', 'feature_call_transfer', 'feature_caller_memory'], 'orgs_features_idx');
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('organizations');
    }
};
