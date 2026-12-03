<?php

namespace App\Http\Controllers;

use App\Actions\ResetStudentPassword;
use App\Http\Requests\ResetStudentPasswordRequest;
use App\Http\Requests\StudentRequest;
use App\Models\Appointment;
use App\Models\Student;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class StudentController extends Controller
{
    public function index(Request $request): Response
    {
        $search = mb_substr($request->string('search')->toString(), 0, 100);
        $students = Student::query()->with('clearance')
            ->when($search, fn ($query) => $query->where(fn ($query) => $query->where('name', 'like', '%'.$search.'%')->orWhere('student_number', 'like', '%'.$search.'%')->orWhere('program', 'like', '%'.$search.'%')))
            ->orderBy('name')->paginate(12)->withQueryString();

        return Inertia::render('students/index', ['students' => $students, 'filters' => ['search' => $search], 'total' => $search === '' ? $students->total() : Student::query()->count()]);
    }

    public function show(Student $student, ResetStudentPassword $passwordReset): Response
    {
        return Inertia::render('students/show', [
            'student' => $student->load('clearance'),
            'appointments' => $student->appointments()->with(['student', 'slot'])->latest()->get()->map(fn (Appointment $appointment) => $appointment->summary()),
            'clearance_history' => $student->clearances()->orderByDesc('school_year')->get(['id', 'school_year', 'status', 'student_snapshot', 'reviewed_at']),
            'active_school_year' => config('clinic.active_school_year'),
            'mobile_account_linked' => filled($student->neon_auth_id),
            'password_reset_available' => $passwordReset->isConfigured(),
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
        DB::transaction(function () use ($request): void {
            $student = Student::query()->create($request->validated());
            $student->clearances()->create(['school_year' => config('clinic.active_school_year'), 'status' => 'pending', 'student_snapshot' => $student->clearanceSnapshot()]);
        });

        return back()->with('success', 'Student record has been created.');
    }

    public function update(StudentRequest $request, Student $student): RedirectResponse
    {
        $student->update($request->validated());

        return back()->with('success', $student->name.'’s record has been updated.');
    }
}
