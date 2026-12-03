<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clearance_submissions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('clearance_id')->constrained()->cascadeOnDelete();
            $table->string('component', 24);
            $table->string('request_key', 64);
            $table->string('status', 16)->default('submitted');
            $table->json('payload')->nullable();
            $table->text('review_reason')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();

            $table->unique(['clearance_id', 'component', 'request_key'], 'clearance_submissions_request_unique');
            $table->index(['clearance_id', 'component', 'id'], 'clearance_submissions_current_index');
        });

        Schema::create('clearance_images', function (Blueprint $table): void {
            $table->foreignId('clearance_submission_id')->primary()->constrained()->cascadeOnDelete();
            $table->string('content_type', 24);
            $table->binary('content');
        });

        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE clearance_submissions ENABLE ROW LEVEL SECURITY');
            DB::statement('ALTER TABLE clearance_images ENABLE ROW LEVEL SECURITY');
        }
    }

    public function down(): void
    {
        if (DB::table('clearance_submissions')->exists()) {
            throw new RuntimeException('The clearance submissions migration cannot be rolled back while submissions exist.');
        }

        Schema::dropIfExists('clearance_images');
        Schema::dropIfExists('clearance_submissions');
    }
};
