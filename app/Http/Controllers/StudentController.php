<?php

namespace App\Http\Controllers;

use App\Actions\ResetStudentPassword;
use App\Http\Requests\DeleteStudentRequest;
use App\Http\Requests\ResetStudentPasswordRequest;
use App\Http\Requests\StudentRequest;
use App\Models\Clearance;
use App\Models\Student;
use App\Rules\SchoolYear;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class StudentController extends Controller
{
    public function index(Request $request): Response
    {
        $filters = $request->validate(['search' => ['nullable', 'string', 'max:100'], 'status' => ['nullable', 'in:pending,incomplete,cleared'], 'school_year' => ['nullable', new SchoolYear], 'records' => ['nullable', 'in:active,deleted']]);
        $filters['school_year'] = $filters['school_year'] ?? config('clinic.active_school_year');
        $filters['records'] = $filters['records'] ?? 'active';
        $year = $filters['school_year'];
        $students = Student::query()
            ->when($filters['records'] === 'deleted', fn ($query) => $query->onlyTrashed())
            ->with(['clearances' => fn ($query) => $query->where('school_year', $year)->select(['id', 'student_id', 'school_year', 'status', 'reviewed_at'])])
            ->when($filters['search'] ?? null, fn ($query, $search) => $query->where(fn ($query) => $query->where('name', 'like', '%'.$search.'%')->orWhere('student_number', 'like', '%'.$search.'%')->orWhere('program', 'like', '%'.$search.'%')))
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

        return Inertia::render('students/index', [
            'students' => $students, 'filters' => $filters,
            'counts' => Clearance::statusCountsForYear($year),
            'directory_counts' => ['active' => Student::query()->count(), 'deleted' => Student::onlyTrashed()->count()],
        ]);
    }

    public function show(Student $student, ResetStudentPassword $passwordReset): Response
    {
        return Inertia::render('students/show', [
            'student' => $student,
            'clearance_history' => $student->clearances()->orderByDesc('school_year')->get(['id', 'school_year', 'status', 'reviewed_at']),
            'active_school_year' => config('clinic.active_school_year'),
            'mobile_account_linked' => filled($student->neon_auth_id),
            'password_reset_available' => ! $student->trashed() && $passwordReset->isConfigured(),
        ]);
    }

    public function resetPassword(ResetStudentPasswordRequest $request, Student $student, ResetStudentPassword $action): RedirectResponse
    {
        $sessionsRevoked = $action->reset($student, $request->string('password')->toString());

        if (! $sessionsRevoked) {
            return to_route('students.show', $student)->with('error', 'The password was reset. The student’s existing sessions could not be signed out.');
        }

        return to_route('students.show', $student)->with('success', 'The student’s password has been reset.');
    }

    public function store(StudentRequest $request): RedirectResponse
    {
        $student = DB::transaction(function () use ($request): Student {
            $student = Student::query()->create($request->validated());
            $student->clearances()->create(['school_year' => config('clinic.active_school_year'), 'status' => 'pending', 'student_snapshot' => $student->clearanceSnapshot()]);

            return $student;
        });

        return to_route('students.show', $student)->with('success', 'Student record has been created.');
    }

    public function update(StudentRequest $request, Student $student): RedirectResponse
    {
        $student->update($request->validated());

        return back()->with('success', $student->name.'’s record has been updated.');
    }

    public function destroy(DeleteStudentRequest $request, Student $student): RedirectResponse
    {
        $student->delete();

        return to_route('students.index')->with('success', 'Student has been deleted. Their records are preserved and can be restored from Deleted students.');
    }

    public function restore(Student $student): RedirectResponse
    {
        abort_unless($student->trashed(), 404);
        $student->restore();

        return to_route('students.show', $student)->with('success', 'Student has been restored.');
    }
}
