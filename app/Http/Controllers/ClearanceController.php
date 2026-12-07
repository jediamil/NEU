<?php

namespace App\Http\Controllers;

use App\Http\Requests\ClearanceFollowUpRequest;
use App\Http\Requests\ClearanceRequest;
use App\Http\Requests\ClearanceRequirementRequest;
use App\Http\Requests\OpenSchoolYearRequest;
use App\Models\Clearance;
use App\Models\Student;
use App\Rules\SchoolYear;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as HttpResponse;

class ClearanceController extends Controller
{
    public function index(Request $request): Response|RedirectResponse
    {
        $filters = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'status' => ['nullable', 'in:pending,incomplete,cleared'], 'school_year' => ['nullable', new SchoolYear]]);
        $filters['school_year'] = $filters['school_year'] ?? config('clinic.active_school_year');
        if ($request->user()?->role === 'clinic') {
            return to_route('students.index', $filters);
        }

        $year = $filters['school_year'];
        $students = Student::query()->select(['id', 'student_number', 'name', 'program', 'year_level', 'avatar_url'])
            ->with(['clearances' => fn ($query) => $query->where('school_year', $year)->select(['id', 'student_id', 'school_year', 'status', 'reviewed_at'])])
            ->when($filters['search'] ?? null, fn ($query, $search) => $query->where(fn ($query) => $query->where('name', 'like', '%'.$search.'%')->orWhere('student_number', 'like', '%'.$search.'%')))
            ->when($filters['status'] ?? null, function ($query, $status) use ($year): void {
                if ($status === 'pending') {
                    $query->whereDoesntHave('clearances', fn ($query) => $query->where('school_year', $year)->where('status', '!=', 'pending'));
                } else {
                    $query->whereHas('clearances', fn ($query) => $query->where('school_year', $year)->where('status', $status));
                }
            })->orderBy('name')->paginate(12)->withQueryString()
            ->through(function (Student $student): Student {
                $student->setRelation('clearance', $student->clearances->first());

                return $student->unsetRelation('clearances');
            });

        return Inertia::render('clearances/index', [
            'students' => $students, 'filters' => $filters,
            'counts' => Clearance::statusCountsForYear($year),
        ]);
    }

    public function show(Request $request, Student $student): HttpResponse
    {
        $filters = $request->validate(['school_year' => ['nullable', new SchoolYear]]);
        $year = $filters['school_year'] ?? config('clinic.active_school_year');
        $record = $student->clearances()->with('reviewer:id,name')->where('school_year', $year)->first();
        $submissions = $record?->currentSubmissions();

        Inertia::encryptHistory();

        $response = Inertia::render('clearances/show', [
            'student' => $student,
            'record' => $record,
            'requirements' => array_map(function (string $component) use ($record, $submissions): array {
                $submission = $submissions?->get($component);

                return [
                    'component' => $component,
                    'status' => $record?->requirementStatus($component, $submission) ?? 'not_submitted',
                    'instructions' => $record?->requirement_instructions[$component] ?? null,
                    'submission' => $submission ? [
                        'id' => $submission->id,
                        'payload' => $submission->payload,
                        'submitted_at' => $submission->created_at,
                        'reviewed_at' => $submission->reviewed_at,
                        'reviewer' => $submission->reviewer?->name,
                        'editor' => $submission->editor?->name,
                        'review_reason' => $submission->review_reason,
                    ] : null,
                ];
            }, array_keys(Clearance::REQUIREMENTS)),
            'school_year' => $year,
        ])->toResponse($request);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    public function openSchoolYear(OpenSchoolYearRequest $request, Student $student): RedirectResponse
    {
        $year = $request->string('school_year')->toString();
        $pastYear = $year < config('clinic.active_school_year');

        DB::transaction(function () use ($student, $year, $pastYear): void {
            $record = $student->clearances()->lockForUpdate()->firstOrCreate(['school_year' => $year], [
                'status' => 'pending',
                'student_submission_open' => $pastYear,
            ]);

            if ($pastYear && $record->status !== 'cleared' && ! $record->student_submission_open) {
                $record->update(['student_submission_open' => true]);
            }
        }, attempts: 3);

        return to_route('clearances.show', ['student' => $student, 'school_year' => $year]);
    }

    public function updateRequirement(ClearanceRequirementRequest $request, Student $student, string $component): RedirectResponse
    {
        $year = $request->string('school_year')->toString();

        DB::transaction(function () use ($request, $student, $year, $component): void {
            $record = $student->clearances()->lockForUpdate()->firstOrCreate(['school_year' => $year], [
                'status' => 'pending',
                'student_snapshot' => $student->clearanceSnapshot(),
            ]);
            $instructions = $record->requirement_instructions ?? [];
            $instructions[$component] = $request->validated('instructions');
            $record->update(['requirement_instructions' => $instructions]);
        }, attempts: 3);

        return to_route('clearances.show', ['student' => $student, 'school_year' => $year])
            ->with('success', 'Student requirement instructions saved.');
    }

    public function updateFollowUp(ClearanceFollowUpRequest $request, Student $student): RedirectResponse
    {
        $year = $request->string('school_year')->toString();
        $followUp = $request->validated('student_follow_up');

        DB::transaction(function () use ($request, $student, $year, $followUp): void {
            $record = $student->clearances()->where('school_year', $year)->lockForUpdate()->firstOrFail();
            $confirmed = $record->status === 'cleared';
            if ($confirmed !== $request->boolean('editing_confirmation')) {
                throw ValidationException::withMessages(['student_follow_up' => 'The confirmation status changed. Review the current record and try again.']);
            }
            if ($confirmed) {
                if ($followUp === null) {
                    throw ValidationException::withMessages(['student_follow_up' => 'Choose a follow-up assessment to change this confirmed clearance.']);
                }

                $record->fill([
                    'status' => 'incomplete',
                    'notes' => null,
                    'reviewed_by' => null,
                    'reviewed_at' => null,
                ]);
            }

            $record->update([
                'student_follow_up' => $followUp,
                'student_follow_up_note' => $followUp ? $request->validated('student_follow_up_note') : null,
            ]);
        }, attempts: 3);

        return to_route('clearances.show', ['student' => $student, 'school_year' => $year])
            ->with('success', $followUp ? 'Medical assessment saved.' : 'Medical assessment cleared.');
    }

    public function update(ClearanceRequest $request, Student $student): RedirectResponse
    {
        $year = $request->string('school_year')->toString();

        DB::transaction(function () use ($request, $student, $year): void {
            $record = $student->clearances()->where('school_year', $year)->lockForUpdate()->first();
            if (! $record) {
                throw ValidationException::withMessages(['status' => 'Verify all three items before confirming clearance.']);
            }
            $confirmed = $record->status === 'cleared';
            $editingConfirmation = $request->validated('editing_confirmation');
            if ($editingConfirmation !== null && $confirmed !== $request->boolean('editing_confirmation')) {
                throw ValidationException::withMessages(['status' => 'The confirmation status changed. Review the current record and try again.']);
            }
            if ($confirmed && $editingConfirmation === null) {
                return;
            }

            $submissions = $record->currentSubmissions();
            foreach (array_keys(Clearance::REQUIREMENTS) as $component) {
                if (! in_array($record->requirementStatus($component, $submissions->get($component)), ['approved', 'previously_verified'], true)) {
                    throw ValidationException::withMessages(['status' => 'Verify all three items before confirming clearance.']);
                }
            }

            $record->fill($request->safe()->only('notes'));
            if ($confirmed && ! $record->isDirty('notes')) {
                return;
            }

            $record->fill([
                'status' => 'cleared',
                'student_snapshot' => $record->student_snapshot ?? $student->clearanceSnapshot(),
                'student_follow_up' => null,
                'student_follow_up_note' => null,
                'reviewed_by' => $request->user()?->id,
                'reviewed_at' => now(),
            ])->save();
        }, attempts: 3);

        return to_route('clearances.show', ['student' => $student, 'school_year' => $year])
            ->with('success', $student->name.'’s clearance for '.$year.' has been confirmed.');
    }
}
