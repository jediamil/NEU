<?php

use App\Models\Announcement;
use App\Models\User;
use Illuminate\Http\Client\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    config([
        'inertia.ssr.enabled' => false,
        'services.cloudinary.cloud_name' => 'announcement-tests',
        'services.cloudinary.api_key' => 'test-key',
        'services.cloudinary.api_secret' => 'test-secret',
    ]);
    Http::preventStrayRequests();
});

function fakeAnnouncementCloudinary(): void
{
    Http::fake([
        'https://api.cloudinary.com/v1_1/announcement-tests/image/upload' => fn (Request $request) => Http::response([
            'public_id' => announcementCloudinaryData($request)['public_id'],
            'secure_url' => 'https://res.cloudinary.com/announcement-tests/image/upload/v1/'.announcementCloudinaryData($request)['public_id'].'.png',
        ]),
        'https://api.cloudinary.com/v1_1/announcement-tests/image/destroy' => Http::response(['result' => 'ok']),
    ]);
}

/** @return array<string, mixed> */
function announcementCloudinaryData(Request $request): array
{
    return $request->isMultipart() ? array_column($request->data(), 'contents', 'name') : $request->data();
}

function announcementImage(string $name): UploadedFile
{
    return UploadedFile::fake()->createWithContent($name, (string) base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+c+e8AAAAASUVORK5CYII=', true));
}

test('staff can upload replace and delete an announcement image', function () {
    $disk = Storage::fake('local');
    fakeAnnouncementCloudinary();
    $payload = ['title' => 'Clinic notice', 'body' => 'Bring your requirements.', 'audience' => 'staff', 'published' => false];

    $this->actingAs(User::factory()->create())->post(route('announcements.store'), [
        ...$payload, 'image' => announcementImage('notice.png'),
    ])->assertRedirect()->assertSessionHasNoErrors();
    $announcement = Announcement::query()->sole();
    $firstImage = $announcement->image_public_id;
    expect($firstImage)->not->toBeNull();
    expect($announcement->image_path)->toBeNull();
    $firstUrl = $announcement->image_url;
    expect($firstUrl)->toStartWith('https://res.cloudinary.com/announcement-tests/image/upload/');
    $disk->assertDirectoryEmpty('announcements');

    $this->get(route('announcements.index'))->assertOk()->assertInertia(fn (Assert $page) => $page
        ->where('announcements.data.0.image_url', $firstUrl)
        ->missing('announcements.data.0.image_path')
        ->missing('announcements.data.0.image_public_id'));
    $this->get(route('announcements.image', $announcement))->assertRedirect($firstUrl);

    $this->patch(route('announcements.update', $announcement), [...$payload, 'title' => 'Updated notice'])
        ->assertSessionHasNoErrors();
    expect($announcement->refresh()->image_public_id)->toBe($firstImage);
    expect($announcement->image_url)->toBe($firstUrl);

    $this->post(route('announcements.update', $announcement), [
        ...$payload, '_method' => 'PATCH', 'image' => announcementImage('replacement.png'),
    ])->assertSessionHasNoErrors();
    $replacement = $announcement->refresh()->image_public_id;
    expect($replacement)->not->toBe($firstImage);

    $this->delete(route('announcements.destroy', $announcement))->assertRedirect();
    $this->assertModelMissing($announcement);
    Http::assertSentInOrder([
        fn (Request $request): bool => str_ends_with($request->url(), '/upload')
            && announcementCloudinaryData($request)['api_key'] === 'test-key' && ! isset(announcementCloudinaryData($request)['api_secret'])
            && announcementCloudinaryData($request)['public_id'] === $firstImage && filled(announcementCloudinaryData($request)['signature'])
            && $request->hasFile('file'),
        fn (Request $request): bool => str_ends_with($request->url(), '/upload') && announcementCloudinaryData($request)['public_id'] === $replacement,
        fn (Request $request): bool => str_ends_with($request->url(), '/destroy') && $request['public_id'] === $firstImage && $request['invalidate'] === 'true',
        fn (Request $request): bool => str_ends_with($request->url(), '/destroy') && $request['public_id'] === $replacement && $request['invalidate'] === 'true',
    ]);
});

test('announcement uploads reject unsupported content', function () {
    Storage::fake('local');
    $this->actingAs(User::factory()->create())->post(route('announcements.store'), [
        'title' => 'Clinic notice', 'body' => 'Test', 'audience' => 'students', 'published' => false,
        'image' => UploadedFile::fake()->createWithContent('notice.png', 'not an image'),
    ])->assertSessionHasErrors('image');

    $this->assertDatabaseCount('announcements', 0);
    Http::assertNothingSent();
});

test('existing local announcement images remain readable and are removed after replacement', function () {
    $disk = Storage::fake('local');
    $disk->put('announcements/legacy.png', announcementImage('legacy.png')->getContent());
    $announcement = Announcement::factory()->create(['image_path' => 'announcements/legacy.png']);
    fakeAnnouncementCloudinary();

    $this->actingAs(User::factory()->create())->get(route('announcements.image', $announcement))
        ->assertOk()->assertHeader('Content-Type', 'image/png');
    $this->get(route('announcements.index'))->assertInertia(fn (Assert $page) => $page
        ->where('announcements.data.0.image_url', fn (string $url) => str_starts_with($url, route('announcements.image', $announcement, absolute: false).'?v=')));
    $this->post(route('announcements.update', $announcement), [
        '_method' => 'PATCH', 'title' => $announcement->title, 'body' => $announcement->body,
        'audience' => 'students', 'published' => false, 'image' => announcementImage('replacement.png'),
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect($announcement->refresh()->image_url)->toStartWith('https://res.cloudinary.com/');
    expect($announcement->image_path)->toBeNull();
    $disk->assertMissing('announcements/legacy.png');
    Http::assertSentCount(1);
});

test('failed Cloudinary uploads preserve the announcement and its existing image', function (string $failure) {
    $oldUrl = 'https://res.cloudinary.com/announcement-tests/image/upload/v1/original.png';
    $announcement = Announcement::factory()->create(['image_public_id' => 'original', 'image_url' => $oldUrl]);
    Http::fake([
        'https://api.cloudinary.com/v1_1/announcement-tests/image/upload' => $failure === 'connection'
            ? Http::failedConnection() : Http::response(['error' => ['message' => 'Provider failure']], 503),
    ]);

    $this->actingAs(User::factory()->create())->post(route('announcements.update', $announcement), [
        '_method' => 'PATCH', 'title' => 'Changed title', 'body' => 'Changed body',
        'audience' => 'everyone', 'published' => true, 'image' => announcementImage('notice.png'),
    ])->assertSessionHasErrors(['image' => 'The image could not be uploaded to Cloudinary. Please try again.']);

    $this->assertDatabaseHas('announcements', [
        'id' => $announcement->id, 'title' => $announcement->title,
        'image_public_id' => 'original', 'image_url' => $oldUrl, 'published_at' => null,
    ]);
    Http::assertSentCount(1);
})->with(['provider error' => 'provider', 'connection failure' => 'connection']);

test('missing Cloudinary configuration reports an image error without creating an announcement', function () {
    config(['services.cloudinary.api_secret' => '']);

    $this->actingAs(User::factory()->create())->post(route('announcements.store'), [
        'title' => 'Clinic notice', 'body' => 'Test', 'audience' => 'students', 'published' => false,
        'image' => announcementImage('notice.png'),
    ])->assertSessionHasErrors(['image' => 'Announcement image uploads are unavailable until Cloudinary is configured.']);

    $this->assertDatabaseCount('announcements', 0);
    Http::assertNothingSent();
});

test('CDN cleanup failure does not undo a completed announcement deletion', function () {
    $announcement = Announcement::factory()->create(['image_public_id' => 'original', 'image_url' => 'https://res.cloudinary.com/announcement-tests/image/upload/v1/original.png']);
    Http::fake(['https://api.cloudinary.com/v1_1/announcement-tests/image/destroy' => Http::failedConnection()]);

    $this->actingAs(User::factory()->create())->delete(route('announcements.destroy', $announcement))
        ->assertRedirect()->assertSessionHas('success');

    $this->assertModelMissing($announcement);
    Http::assertSent(fn (Request $request): bool => $request['public_id'] === 'original' && $request['invalidate'] === 'true');
});

test('existing images can be synced to Cloudinary and syncing is repeatable', function () {
    $disk = Storage::fake('local');
    $disk->put('announcements/legacy.png', announcementImage('legacy.png')->getContent());
    $announcement = Announcement::factory()->create(['image_path' => 'announcements/legacy.png']);
    fakeAnnouncementCloudinary();

    $this->artisan('announcements:sync-images')->assertSuccessful();
    $this->artisan('announcements:sync-images')->assertSuccessful();

    expect($announcement->refresh()->image_url)->toStartWith('https://res.cloudinary.com/announcement-tests/');
    expect($announcement->image_path)->toBeNull();
    $disk->assertMissing('announcements/legacy.png');
    Http::assertSentCount(1);
});

test('sync failures keep local announcement images available for a later retry', function () {
    $disk = Storage::fake('local');
    $disk->put('announcements/legacy.png', announcementImage('legacy.png')->getContent());
    $announcement = Announcement::factory()->create(['image_path' => 'announcements/legacy.png']);
    Http::fake(['https://api.cloudinary.com/v1_1/announcement-tests/image/upload' => Http::response([], 503)]);

    $this->artisan('announcements:sync-images')->assertFailed();

    $this->assertDatabaseHas('announcements', ['id' => $announcement->id, 'image_path' => 'announcements/legacy.png', 'image_url' => null]);
    $disk->assertExists('announcements/legacy.png');
    Http::assertSentCount(1);
});

test('registrars cannot view private announcement images or delete announcements', function () {
    $announcement = Announcement::factory()->create();

    $this->actingAs(User::factory()->create(['role' => 'registrar']))
        ->get(route('announcements.image', $announcement))->assertForbidden();
    $this->delete(route('announcements.destroy', $announcement))->assertForbidden();

    $this->assertModelExists($announcement);
});
