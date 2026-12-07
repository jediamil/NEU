<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Database\Factories\ClearanceFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Query\JoinClause;

/**
 * @property int $id
 * @property int $student_id
 * @property string $status
 * @property string $school_year
 * @property array{name: string, student_number: string, program: string, year_level: int}|null $student_snapshot
 * @property array<string, mixed>|null $exam_data
 * @property array<string, string|null>|null $requirement_instructions
 * @property int|null $reviewed_by
 * @property bool $physical_exam
 * @property bool $documents_received
 * @property bool $xray_verified
 * @property string|null $notes
 * @property bool $student_submission_open
 * @property string|null $student_follow_up
 * @property string|null $student_follow_up_note
 * @property CarbonImmutable|null $reviewed_at
 * @property-read Student $student
 */
#[Fillable(['student_id', 'school_year', 'student_snapshot', 'exam_data', 'status', 'physical_exam', 'documents_received', 'xray_verified', 'notes', 'reviewed_by', 'reviewed_at', 'student_submission_open', 'student_follow_up', 'student_follow_up_note', 'requirement_instructions'])]
class Clearance extends Model
{
    /** @use HasFactory<ClearanceFactory> */
    use HasFactory;

    public const array REQUIREMENTS = [
        'physical_exam' => 'physical_exam',
        'xray' => 'xray_verified',
        'medical_history' => 'documents_received',
    ];

    /** @return HasMany<ClearanceSubmission, $this> */
    public function submissions(): HasMany
    {
        return $this->hasMany(ClearanceSubmission::class);
    }

    /** @return Collection<string, ClearanceSubmission> */
    public function currentSubmissions(): Collection
    {
        $latestIds = $this->submissions()->getQuery()->selectRaw('MAX(id)')->groupBy('component');

        return $this->submissions()->whereIn('id', $latestIds)->with(['reviewer:id,name', 'editor:id,name'])->get()->keyBy('component');
    }

    public function requirementStatus(string $component, ?ClearanceSubmission $submission): string
    {
        return $submission->status ?? ($this->getAttribute(self::REQUIREMENTS[$component]) ? 'previously_verified' : 'not_submitted');
    }

    /** @return array{all: int, pending: int, cleared: int, incomplete: int} */
    public static function statusCountsForYear(string $schoolYear): array
    {
        $counts = Student::query()->leftJoin('clearances', function (JoinClause $join) use ($schoolYear): void {
            $join->on('clearances.student_id', '=', 'students.id')->where('clearances.school_year', $schoolYear);
        })->toBase()->selectRaw("COUNT(*) AS total,
            COUNT(CASE WHEN clearances.status = 'cleared' THEN 1 END) AS cleared,
            COUNT(CASE WHEN clearances.status = 'incomplete' THEN 1 END) AS incomplete,
            COUNT(CASE WHEN clearances.id IS NULL OR clearances.status = 'pending' THEN 1 END) AS pending")->first();

        return ['all' => (int) $counts->total, 'pending' => (int) $counts->pending,
            'cleared' => (int) $counts->cleared, 'incomplete' => (int) $counts->incomplete];
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['physical_exam' => 'boolean', 'documents_received' => 'boolean', 'xray_verified' => 'boolean', 'student_submission_open' => 'boolean', 'reviewed_at' => 'immutable_datetime', 'student_snapshot' => 'array', 'exam_data' => 'array', 'requirement_instructions' => 'array'];
    }

    /** @return BelongsTo<Student, $this> */
    public function student(): BelongsTo
    {
        return $this->belongsTo(Student::class)->withTrashed();
    }

    /** @return BelongsTo<User, $this> */
    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }
}
