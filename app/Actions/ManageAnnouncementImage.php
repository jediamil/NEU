<?php

namespace App\Actions;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\File\File;

class ManageAnnouncementImage
{
    private const string UPLOAD_ERROR = 'The image could not be uploaded to Cloudinary. Please try again.';

    public function isConfigured(): bool
    {
        return preg_match('/\A[a-zA-Z0-9_-]+\z/', Config::string('services.cloudinary.cloud_name')) === 1
            && filled(Config::string('services.cloudinary.api_key'))
            && filled(Config::string('services.cloudinary.api_secret'));
    }

    /** @return array{image_path: null, image_url: string, image_public_id: string} */
    public function upload(File $image): array
    {
        if (! $this->isConfigured()) {
            throw ValidationException::withMessages(['image' => 'Announcement image uploads are unavailable until Cloudinary is configured.']);
        }

        $publicId = 'neu-health/announcements/'.Str::uuid();

        try {
            $response = $this->client()
                ->attach('file', $image->getContent(), 'announcement.'.$image->guessExtension())
                ->post('upload', $this->signedParameters(['public_id' => $publicId, 'overwrite' => 'false']));
        } catch (ConnectionException) {
            throw ValidationException::withMessages(['image' => self::UPLOAD_ERROR]);
        }

        $url = $response->json('secure_url');
        $prefix = 'https://res.cloudinary.com/'.Config::string('services.cloudinary.cloud_name').'/image/upload/';

        if (! $response->successful() || $response->json('public_id') !== $publicId || ! is_string($url) || ! str_starts_with($url, $prefix)) {
            Log::warning('Cloudinary did not confirm an announcement image upload.', ['status' => $response->status()]);

            throw ValidationException::withMessages(['image' => self::UPLOAD_ERROR]);
        }

        return ['image_path' => null, 'image_url' => $url, 'image_public_id' => $publicId];
    }

    public function delete(?string $publicId, ?string $legacyPath = null): void
    {
        if ($legacyPath !== null) {
            Storage::disk('local')->delete($legacyPath);
        }

        if ($publicId === null) {
            return;
        }

        if ($this->isConfigured()) {
            try {
                $response = $this->client()->asForm()->post('destroy', $this->signedParameters([
                    'public_id' => $publicId, 'invalidate' => 'true',
                ]));

                if ($response->successful() && in_array($response->json('result'), ['ok', 'not found'], true)) {
                    return;
                }
            } catch (ConnectionException) {
                // Preserve the committed announcement change when CDN cleanup is unavailable.
            }
        }

        Log::warning('Cloudinary announcement image cleanup needs to be retried.', ['public_id' => $publicId]);
    }

    private function client(): PendingRequest
    {
        return Http::baseUrl('https://api.cloudinary.com/v1_1/'.Config::string('services.cloudinary.cloud_name').'/image/')
            ->acceptJson()->withoutRedirecting()->connectTimeout(5)->timeout(30)
            ->withOptions(['verify' => Config::get('services.cloudinary.ca_bundle') ?: true]);
    }

    /**
     * @param  array<string, string>  $parameters
     * @return array<string, string>
     */
    private function signedParameters(array $parameters): array
    {
        $parameters['timestamp'] = (string) now()->timestamp;
        ksort($parameters);
        $signature = hash('sha256', implode('&', array_map(
            fn (string $key, string $value): string => $key.'='.$value,
            array_keys($parameters), $parameters,
        )).Config::string('services.cloudinary.api_secret'));

        return [...$parameters, 'api_key' => Config::string('services.cloudinary.api_key'), 'signature' => $signature];
    }
}
