<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('clearances', function (Blueprint $table): void {
            $table->boolean('student_submission_open')->default(false);
            $table->string('student_follow_up', 32)->nullable();
            $table->text('student_follow_up_note')->nullable();
        });
        Schema::table('clearance_submissions', function (Blueprint $table): void {
            $table->foreignId('revised_by')->nullable()->constrained('users')->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('clearance_submissions', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('revised_by');
        });
        Schema::table('clearances', function (Blueprint $table): void {
            $table->dropColumn(['student_submission_open', 'student_follow_up', 'student_follow_up_note']);
        });
    }
};
