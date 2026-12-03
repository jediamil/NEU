<?php

namespace App\Http\Controllers;

use App\Http\Requests\ClearanceReviewRequest;
use App\Models\Clearance;
use App\Models\ClearanceSubmission;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ClearanceSubmissionController extends Controller
{
    public function update(ClearanceReviewRequest $request, Clearance $clearance, ClearanceSubmission $submission): RedirectResponse
    {
        DB::transaction(function () use ($request, $clearance, $submission): void {
            $record = Clearance::query()->lockForUpdate()->findOrFail($clearance->id);
            $current = $record->submissions()->where('component', $submission->component)->latest('id')->firstOrFail();

            if ($record->status === 'cleared' || $current->id !== $submission->id || $current->status !== 'submitted') {
                throw ValidationException::withMessages(['decision' => 'This submission has changed. Refresh the record and review the current version.']);
            }

            $decision = $request->string('decision')->toString();
            $current->update([
                'status' => $decision,
                'review_reason' => $decision === 'returned' ? $request->validated('reason') : null,
                'reviewed_by' => $request->user()?->id,
                'reviewed_at' => now(),
            ]);

            Clearance::query()->whereKey($record->id)->update([
                'updated_at' => now(),
                'status' => $decision === 'returned' ? 'incomplete' : $record->status,
            ]);
        }, attempts: 3);

        return to_route('clearances.show', ['student' => $clearance->student_id, 'school_year' => $clearance->school_year])
            ->with('success', $request->validated('decision') === 'approved' ? 'Submission approved.' : 'Submission returned for correction.');
    }

    public function image(Clearance $clearance, ClearanceSubmission $submission): Response
    {
        abort_unless($submission->component === 'xray' && $submission->clearance_id === $clearance->id, 404);

        $image = DB::table('clearance_images')->where('clearance_submission_id', $submission->id)->first(['content_type', 'content']);
        abort_unless($image && in_array($image->content_type, ['image/jpeg', 'image/png'], true), 404);

        $content = is_resource($image->content) ? stream_get_contents($image->content) : $image->content;
        abort_unless(is_string($content), 404);
        $extension = $image->content_type === 'image/jpeg' ? 'jpg' : 'png';

        return response($content, 200, [
            'Content-Type' => $image->content_type,
            'Content-Disposition' => 'inline; filename="x-ray.'.$extension.'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
