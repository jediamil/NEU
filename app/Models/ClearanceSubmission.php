<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Database\Factories\ClearanceSubmissionFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $clearance_id
 * @property string $component
 * @property string $status
 * @property array<string, mixed>|null $payload
 * @property string|null $review_reason
 * @property CarbonImmutable|null $reviewed_at
 * @property-read User|null $reviewer
 * @property-read User|null $editor
 */
#[Fillable(['clearance_id', 'component', 'request_key', 'status', 'payload', 'review_reason', 'reviewed_by', 'reviewed_at', 'revised_by'])]
class ClearanceSubmission extends Model
{
    /** @use HasFactory<ClearanceSubmissionFactory> */
    use HasFactory;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['payload' => 'array', 'reviewed_at' => 'immutable_datetime'];
    }

    /** @return BelongsTo<Clearance, $this> */
    public function clearance(): BelongsTo
    {
        return $this->belongsTo(Clearance::class);
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    /** @return BelongsTo<User, $this> */
    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'revised_by');
    }
}
