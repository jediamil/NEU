<?php

use App\Models\Appointment;
use App\Models\AppointmentSlot;
use App\Models\ClinicSchedule;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

test('a confirmed arrival leaves the active list when marked done and remains in completed history', function () {
    $this->travelTo(now()->setTime(10, 0));
    $schedule = ClinicSchedule::factory()->create(['date' => now()->toDateString()]);
    $slot = AppointmentSlot::factory()->for($schedule, 'schedule')->create();
    $appointment = Appointment::factory()->for($slot, 'slot')->create();
    $activeUrl = route('appointments.index');

    $this->actingAs(User::factory()->create())->from($activeUrl)
        ->patch(route('appointments.status', $appointment), ['status' => 'checked_in'])->assertSessionHasNoErrors();

    $this->get($activeUrl)->assertInertia(fn (Assert $page) => $page
        ->has('appointments.data', 1)
        ->where('appointments.data.0.status', 'checked_in'));

    $this->from($activeUrl)->patch(route('appointments.status', $appointment), ['status' => 'completed'])
        ->assertRedirect($activeUrl)->assertSessionHas('success');

    $this->get($activeUrl)->assertInertia(fn (Assert $page) => $page->has('appointments.data', 0));
    $this->get(route('appointments.index', ['status' => 'completed']))->assertInertia(fn (Assert $page) => $page
        ->has('appointments.data', 1)
        ->where('appointments.data.0.id', $appointment->id)
        ->where('appointments.data.0.status', 'completed'));
    $this->get(route('appointments.index', ['status' => 'all', 'search' => $appointment->reference]))
        ->assertInertia(fn (Assert $page) => $page->where('appointments.data.0.id', $appointment->id));
    expect($appointment->fresh()->completed_at)->not->toBeNull();
});

test('the active list returns to an available page when its last visit is completed', function () {
    $slot = AppointmentSlot::factory()->create();
    $appointment = Appointment::factory()->for($slot, 'slot')->create(['status' => 'checked_in']);
    Appointment::factory()->count(10)->for($slot, 'slot')->create();
    $pageTwo = route('appointments.index', ['page' => 2, 'service' => 'physical_exam']);

    $this->actingAs(User::factory()->create())->get($pageTwo)->assertInertia(fn (Assert $page) => $page
        ->has('appointments.data', 1)
        ->where('appointments.data.0.id', $appointment->id));

    $this->from($pageTwo)->patch(route('appointments.status', $appointment), ['status' => 'completed'])
        ->assertRedirect($pageTwo);

    $this->get($pageTwo)->assertRedirect(route('appointments.index', ['service' => 'physical_exam', 'page' => 1]));
});
