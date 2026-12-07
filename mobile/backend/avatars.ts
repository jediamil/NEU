import { createHash, randomUUID } from 'node:crypto';
import { HTTPException } from 'hono/http-exception';
import { avatarImageMessage, maxAvatarBytes } from '../src/avatar.ts';
import { validateXray } from './clearance.ts';
import { pool } from './db.ts';

const uploadError =
    'Your profile photo could not be uploaded. Please try again.';

async function cloudinaryRequest(
    action: 'upload' | 'destroy',
    parameters: Record<string, string>,
    file?: { content: Buffer; type: string },
) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME ?? '';
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!/^[a-zA-Z0-9_-]+$/.test(cloudName) || !apiKey || !apiSecret) {
        throw new HTTPException(503, {
            message: 'Profile photo uploads are temporarily unavailable.',
        });
    }
    const signed = {
        ...parameters,
        timestamp: String(Math.floor(Date.now() / 1000)),
    };
    const signature = createHash('sha256')
        .update(
            Object.entries(signed)
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([key, value]) => `${key}=${value}`)
                .join('&') + apiSecret,
        )
        .digest('hex');
    const form = new FormData();
    for (const [key, value] of Object.entries(signed)) form.set(key, value);
    form.set('api_key', apiKey);
    form.set('signature', signature);
    if (file) {
        form.set(
            'file',
            new Blob([new Uint8Array(file.content)], { type: file.type }),
            'avatar.' + (file.type === 'image/png' ? 'png' : 'jpg'),
        );
    }
    try {
        const response = await fetch(
            `https://api.cloudinary.com/v1_1/${cloudName}/image/${action}`,
            {
                method: 'POST',
                body: form,
                signal: AbortSignal.timeout(15000),
                redirect: 'error',
            },
        );
        if (!response.ok) throw new Error('Cloudinary upload failed');
        return (await response.json()) as Record<string, unknown>;
    } catch {
        throw new HTTPException(502, { message: uploadError });
    }
}

async function deleteAvatar(publicId: string | null) {
    if (!publicId) return;
    try {
        const result = await cloudinaryRequest('destroy', {
            public_id: publicId,
            invalidate: 'true',
        });
        if (result.result === 'ok' || result.result === 'not found') return;
    } catch {
        // A completed profile change must not fail when CDN cleanup is unavailable.
    }
    console.warn('Cloudinary avatar cleanup needs to be retried', { publicId });
}

export async function uploadStudentAvatar(studentId: string, image: unknown) {
    let file: ReturnType<typeof validateXray>;
    try {
        if (
            typeof image !== 'string' ||
            image.length > 4 * Math.ceil(maxAvatarBytes / 3)
        )
            throw new Error('Image too large');
        file = validateXray(image);
        if (file.content.length > maxAvatarBytes)
            throw new Error('Image too large');
    } catch {
        throw new HTTPException(422, { message: avatarImageMessage });
    }
    const publicId = 'neu-health/avatars/' + randomUUID();
    const uploaded = await cloudinaryRequest(
        'upload',
        {
            public_id: publicId,
            overwrite: 'false',
            allowed_formats: 'jpg,png',
            transformation: 'c_fill,g_center,h_512,w_512,f_jpg,q_auto',
        },
        file,
    );
    const url = uploaded.secure_url;
    if (
        uploaded.public_id !== publicId ||
        typeof url !== 'string' ||
        !url.startsWith(
            `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/`,
        )
    ) {
        await deleteAvatar(publicId);
        throw new HTTPException(502, { message: uploadError });
    }

    let previousId: string | null = null;
    try {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const current = await client.query<{
                avatar_public_id: string | null;
            }>(
                'SELECT avatar_public_id FROM public.students WHERE id=$1 FOR UPDATE',
                [studentId],
            );
            if (!current.rows[0])
                throw new HTTPException(404, {
                    message: 'Student profile not found.',
                });
            previousId = current.rows[0].avatar_public_id;
            await client.query(
                `UPDATE public.students SET avatar_url=$2,avatar_public_id=$3,updated_at=(now() AT TIME ZONE 'Asia/Manila') WHERE id=$1`,
                [studentId, url, publicId],
            );
            await client.query('COMMIT');
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    } catch (error) {
        await deleteAvatar(publicId);
        throw error;
    }
    await deleteAvatar(previousId);
    return { avatarUrl: url };
}
