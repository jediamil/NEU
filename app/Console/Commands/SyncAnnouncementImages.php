<?php

namespace App\Console\Commands;

use App\Actions\ManageAnnouncementImage;
use App\Models\Announcement;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\File\File;
use Throwable;

#[Signature('announcements:sync-images')]
#[Description('Move local announcement images to Cloudinary without changing announcement content')]
class SyncAnnouncementImages extends Command
{
    public function handle(ManageAnnouncementImage $images): int
    {
        if (! $images->isConfigured()) {
            $this->error('Configure Cloudinary before syncing announcement images.');

            return self::FAILURE;
        }

        $failed = false;
        $disk = Storage::disk('local');

        foreach (Announcement::query()->whereNotNull('image_path')->whereNull('image_public_id')->lazyById() as $announcement) {
            $path = $announcement->image_path;
            if ($path === null || ! $disk->exists($path)) {
                $this->warn('Local image missing for announcement '.$announcement->id.'.');
                $failed = true;

                continue;
            }

            try {
                $image = $images->upload(new File($disk->path($path)));
            } catch (ValidationException) {
                $this->error('Cloudinary upload failed for announcement '.$announcement->id.'. The local image was kept.');
                $failed = true;

                continue;
            }

            try {
                $saved = DB::transaction(function () use ($announcement, $path, $image): bool {
                    $current = Announcement::query()->lockForUpdate()->find($announcement->id);
                    if ($current === null || $current->image_path !== $path || $current->image_public_id !== null) {
                        return false;
                    }

                    return $current->update($image);
                });
            } catch (Throwable $exception) {
                $images->delete($image['image_public_id']);

                throw $exception;
            }

            if (! $saved) {
                $images->delete($image['image_public_id']);

                continue;
            }

            $images->delete(null, $path);
            $this->info('Synced image for announcement '.$announcement->id.'.');
        }

        return $failed ? self::FAILURE : self::SUCCESS;
    }
}
