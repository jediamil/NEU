<?php

use App\Models\Clearance;
use App\Models\ClearanceSubmission;
use App\Models\User;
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
        ->where('requirements.0.status', 'submitted')
        ->where('requirements.0.submission.payload.conditions', ['None reported'])
        ->where('requirements.1.status', 'previously_verified')
        ->where('requirements.2.status', 'submitted'));

    $this->patch(route('clearances.submissions.update', [$record, $history]), ['decision' => 'approved'])
        ->assertRedirect($page.'?school_year='.$record->school_year);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $history->id, 'status' => 'approved', 'reviewed_by' => $staff->id]);
    $this->assertDatabaseHas('clearance_submissions', ['id' => $image->id, 'status' => 'submitted']);

    $reviewRoute = route('clearances.submissions.update', [$record, $image]);
    $this->patch($reviewRoute, ['decision' => 'returned'])->assertSessionHasErrors('reason');
    $this->patch($reviewRoute, ['decision' => 'returned', 'reason' => 'Please upload a sharper image.'])->assertSessionHasNoErrors();
    $this->get($page)->assertInertia(fn (Assert $props) => $props
        ->where('record.status', 'incomplete')
        ->where('requirements.2.status', 'returned')
        ->where('requirements.2.submission.review_reason', 'Please upload a sharper image.'));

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
