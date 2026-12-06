<?php

namespace App\Http\Controllers;

use App\Actions\ManageAnnouncementImage;
use App\Http\Requests\AnnouncementRequest;
use App\Models\Announcement;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class AnnouncementController extends Controller
{
    public function __construct(private ManageAnnouncementImage $images) {}

    public function index(Request $request): Response
    {
        $search = mb_substr($request->string('search')->toString(), 0, 100);
        $announcements = Announcement::query()->when($search, fn ($query) => $query->where(fn ($query) => $query->where('title', 'like', '%'.$search.'%')->orWhere('body', 'like', '%'.$search.'%')))->latest()->paginate(9)->withQueryString()->through(fn (Announcement $announcement) => [
            ...$announcement->toArray(),
            'image_url' => $announcement->image_url ?? ($announcement->image_path ? route('announcements.image', ['announcement' => $announcement, 'v' => hash('sha256', $announcement->image_path)], absolute: false) : null),
        ]);
        $counts = Announcement::query()->toBase()->selectRaw('COUNT(*) AS total, COUNT(published_at) AS published')->first();

        return Inertia::render('announcements/index', [
            'announcements' => $announcements, 'filters' => ['search' => $search],
            'counts' => ['all' => (int) $counts->total, 'published' => (int) $counts->published, 'draft' => (int) $counts->total - (int) $counts->published],
        ]);
    }

    public function store(AnnouncementRequest $request): RedirectResponse
    {
        $image = $this->storeImage($request);
        try {
            Announcement::query()->create([
                ...$request->safe()->only(['title', 'body', 'audience']),
                'author_id' => $request->user()?->id,
                'published_at' => $request->boolean('published') ? now() : null,
                ...($image ?? []),
            ]);
        } catch (Throwable $exception) {
            $this->images->delete($image['image_public_id'] ?? null);

            throw $exception;
        }

        return back()->with('success', $request->boolean('published') ? 'Clinic announcement has been published.' : 'Announcement draft has been saved.');
    }

    public function update(AnnouncementRequest $request, Announcement $announcement): RedirectResponse
    {
        $image = $this->storeImage($request);
        try {
            $oldImage = DB::transaction(function () use ($request, $announcement, $image): array {
                $current = Announcement::query()->lockForUpdate()->findOrFail($announcement->id);
                $oldImage = ['public_id' => $current->image_public_id, 'path' => $current->image_path];
                $current->update([
                    ...$request->safe()->only(['title', 'body', 'audience']),
                    'published_at' => $request->boolean('published') ? ($current->published_at ?? now()) : null,
                    ...($image ?? []),
                ]);

                return $oldImage;
            });
        } catch (Throwable $exception) {
            $this->images->delete($image['image_public_id'] ?? null);

            throw $exception;
        }

        if ($image !== null) {
            $this->images->delete($oldImage['public_id'], $oldImage['path']);
        }

        return back()->with('success', 'Announcement has been updated.');
    }

    public function image(Announcement $announcement): RedirectResponse|StreamedResponse
    {
        if ($announcement->image_url !== null) {
            return redirect()->away($announcement->image_url);
        }

        $disk = Storage::disk('local');
        abort_unless($announcement->image_path && $disk->exists($announcement->image_path), 404);

        return $disk->response($announcement->image_path, headers: [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function destroy(Announcement $announcement): RedirectResponse
    {
        $image = DB::transaction(function () use ($announcement): array {
            $current = Announcement::query()->lockForUpdate()->findOrFail($announcement->id);
            $current->delete();

            return ['public_id' => $current->image_public_id, 'path' => $current->image_path];
        });
        $this->images->delete($image['public_id'], $image['path']);

        return back()->with('success', 'Announcement has been deleted.');
    }

    /** @return array{image_path: null, image_url: string, image_public_id: string}|null */
    private function storeImage(AnnouncementRequest $request): ?array
    {
        $image = $request->file('image');
        if ($image === null) {
            return null;
        }

        return $this->images->upload($image);
    }
}
