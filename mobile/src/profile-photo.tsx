import { useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Image, View } from 'react-native';
import { avatarImageMessage, maxAvatarBytes } from './avatar';
import { Button, T, useTheme } from './ui';

export function StudentAvatar({
    name,
    url,
    size = 75,
}: {
    name: string;
    url?: string | null;
    size?: number;
}) {
    const c = useTheme();
    const [failedUrl, setFailedUrl] = useState<string | null>(null);
    return (
        <View
            style={{
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: c.greenSoft,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {url && url !== failedUrl ? (
                <Image
                    key={url}
                    source={{ uri: url }}
                    accessibilityLabel={name + ' profile photo'}
                    resizeMode="cover"
                    style={{ width: size, height: size }}
                    onError={() => setFailedUrl(url)}
                />
            ) : (
                <T size={Math.round(size * 0.32)} color={c.green} weight="700">
                    {name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join('')
                        .toUpperCase()}
                </T>
            )}
        </View>
    );
}

export function ProfilePhotoUpload({
    hasPhoto,
    disabled,
    onUpload,
}: {
    hasPhoto: boolean;
    disabled: boolean;
    onUpload: (image: string) => Promise<void>;
}) {
    const c = useTheme();
    const picking = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    async function choosePhoto() {
        if (picking.current || disabled) return;
        picking.current = true;
        setBusy(true);
        setError(null);
        setSaved(false);
        try {
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsEditing: true,
                aspect: [1, 1],
                base64: true,
                quality: 0.8,
            });
            if (result.canceled) return;
            const image = result.assets[0]?.base64;
            if (!image || image.length > 4 * Math.ceil(maxAvatarBytes / 3)) {
                throw new Error(avatarImageMessage);
            }
            await onUpload(image);
            setSaved(true);
        } catch (caught) {
            setError(
                caught instanceof Error
                    ? caught.message
                    : 'Your profile photo could not be saved. Please try again.',
            );
        } finally {
            picking.current = false;
            setBusy(false);
        }
    }
    return (
        <View style={{ width: '100%', gap: 9, marginTop: 8 }}>
            <Button
                secondary
                icon="camera-outline"
                disabled={disabled}
                loading={busy}
                onPress={() => void choosePhoto()}
            >
                {hasPhoto ? 'Change profile photo' : 'Upload profile photo'}
            </Button>
            <T size={11} color={c.muted} style={{ textAlign: 'center' }}>
                JPEG or PNG, up to 2 MB. Your photo is also shown in clinic
                student records.
            </T>
            {error && (
                <T size={12} color={c.danger}>
                    {error}
                </T>
            )}
            {saved && (
                <T size={12} color={c.green}>
                    Profile photo updated.
                </T>
            )}
        </View>
    );
}
