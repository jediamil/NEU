<?php

namespace App\Http\Controllers;

use App\Http\Requests\ClearanceRequest;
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
    public function index(Request $request): Response
    {
        $filters = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'status' => ['nullable', 'in:pending,incomplete,cleared'], 'school_year' => ['nullable', new SchoolYear]]);
        $filters['school_year'] = $filters['school_year'] ?? config('clinic.active_school_year');
        $year = $filters['school_year'];
        $students = Student::query()->select(['id', 'student_number', 'name', 'program', 'year_level'])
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
                    'submission' => $submission ? [
                        'id' => $submission->id,
                        'payload' => $submission->payload,
                        'submitted_at' => $submission->created_at,
                        'reviewed_at' => $submission->reviewed_at,
                        'reviewer' => $submission->reviewer?->name,
                        'review_reason' => $submission->review_reason,
                    ] : null,
                ];
            }, array_keys(Clearance::REQUIREMENTS)),
            'school_year' => $year,
            'history' => $student->clearances()->orderByDesc('school_year')->get(['id', 'school_year', 'student_snapshot', 'status', 'reviewed_at']),
        ])->toResponse($request);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }

    public function update(ClearanceRequest $request, Student $student): RedirectResponse
    {
        $year = $request->string('school_year')->toString();

        DB::transaction(function () use ($request, $student, $year): void {
            $record = $student->clearances()->where('school_year', $year)->lockForUpdate()->first();
            if (! $record) {
                throw ValidationException::withMessages(['status' => 'Approve or verify all three items before issuing medical clearance.']);
            }
            if ($record->status === 'cleared') {
                return;
            }

            $submissions = $record->currentSubmissions();
            foreach (array_keys(Clearance::REQUIREMENTS) as $component) {
                if (! in_array($record->requirementStatus($component, $submissions->get($component)), ['approved', 'previously_verified'], true)) {
                    throw ValidationException::withMessages(['status' => 'Approve or verify all three items before issuing medical clearance.']);
                }
            }

            $record->fill($request->safe()->only('notes'))->fill([
                'status' => 'cleared',
                'student_snapshot' => $record->student_snapshot ?? $student->clearanceSnapshot(),
                'reviewed_by' => $request->user()?->id,
                'reviewed_at' => now(),
            ])->save();
        }, attempts: 3);

        return to_route('clearances.show', ['student' => $student, 'school_year' => $year])
            ->with('success', $student->name.'’s '.$year.' medical clearance has been signed off.');
    }
}
