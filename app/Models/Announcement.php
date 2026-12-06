<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Database\Factories\AnnouncementFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * @property int $id
 * @property string $title
 * @property string $body
 * @property string $audience
 * @property string|null $image_path
 * @property string|null $image_url
 * @property string|null $image_public_id
 * @property CarbonImmutable|null $published_at
 * @property CarbonImmutable $created_at
 */
#[Fillable(['title', 'body', 'audience', 'author_id', 'published_at', 'image_path', 'image_url', 'image_public_id'])]
#[Hidden(['image_path', 'image_public_id'])]
class Announcement extends Model
{
    /** @use HasFactory<AnnouncementFactory> */
    use HasFactory;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['published_at' => 'immutable_datetime'];
    }
}
