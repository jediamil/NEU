import { useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import { T, useTheme } from './ui';

export function AnnouncementImage({
    url,
    title,
    fullSize = false,
}: {
    url: string;
    title: string;
    fullSize?: boolean;
}) {
    const c = useTheme();
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [aspectRatio, setAspectRatio] = useState(16 / 9);

    return (
        <View
            style={{
                width: '100%',
                aspectRatio,
                borderRadius: 16,
                backgroundColor: c.greenSoft,
                overflow: 'hidden',
                marginBottom: 14,
                alignItems: 'center',
                justifyContent: 'center',
            }}
        >
            {!failed && (
                <Image
                    source={{ uri: url }}
                    accessibilityLabel={title + ' announcement image'}
                    resizeMode="contain"
                    style={{ width: '100%', height: '100%' }}
                    onLoad={({ nativeEvent: { source } }) => {
                        if (fullSize && source.width > 0 && source.height > 0) {
                            setAspectRatio(source.width / source.height);
                        }
                        setLoading(false);
                    }}
                    onError={() => {
                        setLoading(false);
                        setFailed(true);
                    }}
                />
            )}
            {loading && (
                <ActivityIndicator
                    accessibilityLabel="Loading announcement image"
                    color={c.green}
                    style={{ position: 'absolute' }}
                />
            )}
            {failed && (
                <T size={12} color={c.muted} style={{ padding: 20 }}>
                    Image unavailable. Check your connection and reopen this
                    update to try again.
                </T>
            )}
        </View>
    );
}
