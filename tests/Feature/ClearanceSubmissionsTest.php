<?php

use App\Models\Clearance;
use App\Models\ClearanceSubmission;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

test('clinic reviews are independent and stale decisions cannot approve a returned item', function () {
    $record = Clearance::factory()->create(['physical_exam' => true]);
    $history = ClearanceSubmission::factory()->for($record)->create();
    $image = ClearanceSubmission::factory()->for($record)->create(['component' => 'xray', 'payload' => null]);
    $staff = User::factory()->create();
    $this->actingAs($staff);

    $page = route('clearances.show', $record->student);
    $this->get($page)->assertOk()->assertInertia(fn (Assert $props) => $props
        ->where('requirements.0.status', 'previously_verified')
        ->where('requirements.1.status', 'submitted')
        ->where('requirements.2.status', 'submitted')
        ->where('requirements.2.submission.payload.conditions', ['None reported']));

    $this->patch(route('clearances.submissions.update', [$record, $history]), ['decision' => 'approved'])
        ->assertRedirect($page.'?school_year='.$record->school_year);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $history->id, 'status' => 'approved', 'reviewed_by' => $staff->id]);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $image->id, 'status' => 'submitted']);

    $reviewRoute = route('clearances.submissions.update', [$record, $image]);
    $this->patch($reviewRoute, ['decision' => 'returned'])->assertSessionHasErrors('reason');
    $this->patch($reviewRoute, ['decision' => 'returned', 'reason' => 'Please upload a sharper image.'])->assertSessionHasNoErrors();
    $this->get($page)->assertInertia(fn (Assert $props) => $props
        ->where('record.status', 'incomplete')
        ->where('requirements.1.status', 'returned')
        ->where('requirements.1.submission.review_reason', 'Please upload a sharper image.'));

    $signOff = route('clearances.update', $record->student);
    $decision = ['school_year' => $record->school_year, 'status' => 'cleared', 'xray_verified' => true];
    $this->patch($signOff, $decision)->assertSessionHasErrors('status');
    $this->assertDatabaseHas('clearances', ['id' => $record->id, 'status' => 'incomplete', 'xray_verified' => false]);

    $replacement = ClearanceSubmission::factory()->for($record)->create(['component' => 'xray', 'payload' => null]);
    $this->patch($reviewRoute, ['decision' => 'approved'])->assertSessionHasErrors('decision');
    $this->assertDatabaseHas('clearance_submissions', ['id' => $image->id, 'status' => 'returned']);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $replacement->id, 'status' => 'submitted']);
});

test('sign-off accepts the latest approvals and prior verifications without replacing old checks', function () {
    $record = Clearance::factory()->create(['physical_exam' => true]);
    ClearanceSubmission::factory()->for($record)->create(['status' => 'approved']);
    ClearanceSubmission::factory()->for($record)->create(['component' => 'xray', 'status' => 'approved', 'payload' => null]);
    $staff = User::factory()->create();
    $this->actingAs($staff)->patch(route('clearances.update', $record->student), [
        'school_year' => $record->school_year, 'status' => 'cleared',
    ])->assertSessionHasNoErrors();

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'cleared', 'physical_exam' => true,
        'documents_received' => false, 'xray_verified' => false, 'reviewed_by' => $staff->id,
    ]);
});

test('only clinic staff can access the private X-ray on its own clearance record', function () {
    $submission = ClearanceSubmission::factory()->create(['component' => 'xray', 'payload' => null]);
    $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZkAAAAASUVORK5CYII=', true);
    DB::table('clearance_images')->insert([
        'clearance_submission_id' => $submission->id, 'content_type' => 'image/png', 'content' => $png,
    ]);
    $url = route('clearances.submissions.image', [$submission->clearance_id, $submission]);
    $review = route('clearances.submissions.update', [$submission->clearance_id, $submission]);

    $this->get($url)->assertRedirect(route('login'));
    $this->actingAs(User::factory()->create(['role' => 'registrar']))->get($url)->assertForbidden();
    $this->patch($review, ['decision' => 'approved'])->assertForbidden();

    $other = Clearance::factory()->create();
    $this->actingAs(User::factory()->create())->get(route('clearances.submissions.image', [$other, $submission]))->assertNotFound();
    $this->patch(route('clearances.submissions.update', [$other, $submission]), ['decision' => 'approved'])->assertNotFound();
    $response = $this->get($url)->assertOk()->assertHeader('Content-Type', 'image/png')
        ->assertHeader('X-Content-Type-Options', 'nosniff')->assertContent($png);
    expect($response->headers->hasCacheControlDirective('no-store'))->toBeTrue();
});

test('clinic correction creates a medical history version and sends it back to review', function () {
    $record = Clearance::factory()->create(['school_year' => '2024-2025']);
    $original = ClearanceSubmission::factory()->for($record)->create(['status' => 'approved']);
    $staff = User::factory()->create();
    $action = route('clearances.submissions.revise', [$record, $original]);
    $page = route('clearances.show', ['student' => $record->student, 'school_year' => $record->school_year]);
    $payload = [
        'conditions' => ['Asthma'],
        'answers' => ['allergies' => 'Latex', 'family_history' => 'History to report', 'obgyn' => 'Not applicable'],
        'family' => ['Diabetes' => ['Mother']],
        'medications' => [['name' => 'Example medication', 'start_date' => '2024-07-01']],
        'supplements' => [['name' => 'Example supplement', 'reason' => 'Updated note']],
    ];

    $this->actingAs($staff)->post($action, ['payload' => $payload])
        ->assertRedirect($page)->assertSessionHasNoErrors();

    $version = $record->currentSubmissions()->get('medical_history');
    expect($version->payload)->toBe($payload);
    $this->assertDatabaseHas('clearance_submissions', [
        'id' => $version->id, 'status' => 'submitted', 'revised_by' => $staff->id,
    ]);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $original->id, 'status' => 'approved']);
    $this->get($page)->assertOk()->assertInertia(fn (Assert $props) => $props
        ->where('requirements.2.submission.payload.answers.allergies', 'Latex')
        ->where('requirements.2.submission.editor', $staff->name));

    $this->post($action, ['payload' => $payload])->assertSessionHasErrors('payload');
    $this->assertDatabaseCount('clearance_submissions', 2);
});

test('clinic correction validates examination results before recording a new version', function () {
    $record = Clearance::factory()->create();
    $original = ClearanceSubmission::factory()->for($record)->create(['component' => 'physical_exam']);
    $action = route('clearances.submissions.revise', [$record, $original]);
    $exam = [
        'height_cm' => '171', 'weight_kg' => '63', 'bmi' => '21.55',
        'bp_systolic' => '120', 'bp_diastolic' => '80', 'temperature_c' => '36.5',
        'pulse_rate' => '72', 'oxygen_saturation' => '98', 'ishihara' => '14/14',
        'eye_left' => '20/20', 'eye_right' => '20/25',
    ];

    $this->actingAs(User::factory()->create())->post($action, ['payload' => [...$exam, 'oxygen_saturation' => '101']])
        ->assertSessionHasErrors('payload.oxygen_saturation');
    $this->assertDatabaseCount('clearance_submissions', 1);

    $this->post($action, ['payload' => $exam])->assertSessionHasNoErrors();
    expect($record->currentSubmissions()->get('physical_exam')->payload)->toBe($exam);
});

test('replacement X-rays retain the previous version and are served from the updated record', function () {
    $record = Clearance::factory()->create();
    $original = ClearanceSubmission::factory()->for($record)->create(['component' => 'xray', 'payload' => null]);
    $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVZkAAAAASUVORK5CYII=', true);
    $this->actingAs(User::factory()->create())
        ->post(route('clearances.submissions.revise', [$record, $original]), [
            'image' => UploadedFile::fake()->createWithContent('replacement.png', $png),
        ])->assertSessionHasNoErrors();
    $revision = $record->currentSubmissions()->get('xray');
    $this->assertDatabaseCount('clearance_submissions', 2);
    $this->get(route('clearances.submissions.image', [$record, $revision]))
        ->assertOk()->assertHeader('Content-Type', 'image/png')->assertContent($png);
});

test('only clinic staff can revise a submission on its own unconfirmed year', function () {
    $record = Clearance::factory()->create(['status' => 'cleared']);
    $submission = ClearanceSubmission::factory()->for($record)->create();
    $payload = ['payload' => $submission->payload];
    $action = route('clearances.submissions.revise', [$record, $submission]);

    $this->actingAs(User::factory()->create(['role' => 'registrar']))
        ->post($action, $payload)->assertForbidden();
    $this->actingAs(User::factory()->create())
        ->post(route('clearances.submissions.revise', [Clearance::factory()->create(), $submission]), $payload)->assertNotFound();
    $this->post($action, $payload)->assertSessionHasErrors('payload');
    $this->assertDatabaseCount('clearance_submissions', 1);
});

test('clinic staff can publish an assessment for the selected year without confirming clearance', function (string $assessment) {
    $record = Clearance::factory()->create(['school_year' => '2024-2025']);
    $this->actingAs(User::factory()->create())->patch(route('clearances.follow-up.update', $record->student), [
        'school_year' => $record->school_year,
        'student_follow_up' => $assessment,
        'student_follow_up_note' => 'Check in with the clinic.',
    ])->assertSessionHasNoErrors();

    $this->assertDatabaseHas('clearances', [
        'id' => $record->id, 'status' => 'pending', 'reviewed_at' => null,
        'student_follow_up' => $assessment, 'student_follow_up_note' => 'Check in with the clinic.',
    ]);
})->with(['medical_treatment', 'medication', 'pre_enrollment_requirements', 'further_evaluation']);
