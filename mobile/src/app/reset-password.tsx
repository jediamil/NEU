import { useEffect, useRef, useState } from 'react';
import { Redirect, router } from 'expo-router';
import {
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    View,
    useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { request } from '../api';
import { useStudent } from '../student-provider';
import {
    Badge,
    Button,
    Card,
    Icon,
    T,
    ThemeContext,
    dark,
    light,
    row,
    Field,
} from '../ui';

export default function ResetPassword() {
    const student = useStudent();
    const c = useColorScheme() === 'dark' ? dark : light;
    const insets = useSafeAreaInsets();
    const [step, setStep] = useState<'email' | 'reset' | 'success'>('email');
    const [email, setEmail] = useState('');
    const [otp, setOtp] = useState('');
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [resendAt, setResendAt] = useState(0);
    const [seconds, setSeconds] = useState(0);
    const working = useRef(false);

    useEffect(() => {
        if (!resendAt) return;
        const update = () =>
            setSeconds(Math.max(0, Math.ceil((resendAt - Date.now()) / 1000)));
        update();
        const timer = setInterval(update, 1000);
        return () => clearInterval(timer);
    }, [resendAt]);

    async function sendCode() {
        if (working.current) return;
        const address = email.trim().toLowerCase();
        setError('');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
            setError('Enter a valid email address.');
            return;
        }
        working.current = true;
        setBusy(true);
        setNotice('');
        try {
            const result = await request<{ ok: boolean; message: string }>(
                '/auth/password-reset/request',
                { method: 'POST', body: { email: address } },
            );
            setEmail(address);
            setOtp('');
            setNotice(result.message);
            setResendAt(Date.now() + 60000);
            setSeconds(60);
            setStep('reset');
        } catch (cause) {
            setError(
                cause instanceof Error ? cause.message : 'Please try again.',
            );
        } finally {
            working.current = false;
            setBusy(false);
        }
    }

    async function resetPassword() {
        if (working.current) return;
        setError('');
        if (!/^\d{6}$/.test(otp)) {
            setError('Enter the 6-digit code from your email.');
            return;
        }
        if (password.length < 8 || password.length > 128) {
            setError('Use a password between 8 and 128 characters.');
            return;
        }
        if (password !== confirmation) {
            setError('The passwords do not match.');
            return;
        }
        working.current = true;
        setBusy(true);
        try {
            await request('/auth/password-reset/confirm', {
                method: 'POST',
                body: {
                    email,
                    otp,
                    password,
                    password_confirmation: confirmation,
                },
            });
            setOtp('');
            setPassword('');
            setConfirmation('');
            setNotice('');
            setResendAt(0);
            setStep('success');
        } catch (cause) {
            setError(
                cause instanceof Error ? cause.message : 'Please try again.',
            );
        } finally {
            working.current = false;
            setBusy(false);
        }
    }

    if (student.signedIn) return <Redirect href="/home" />;

    return (
        <ThemeContext.Provider value={c}>
            <StatusBar style={c === dark ? 'light' : 'dark'} />
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center' }}
            >
                <ScrollView
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{
                        flexGrow: 1,
                        padding: 26,
                        paddingTop: Math.max(insets.top + 25, 45),
                        paddingBottom: Math.max(insets.bottom + 20, 30),
                        gap: 22,
                    }}
                    style={{ width: '100%', maxWidth: 520 }}
                >
                    <View style={row}>
                        <Icon name="heart-outline" size={30} />
                        <T size={19} weight="700">
                            NEU Health
                        </T>
                    </View>
                    <Badge>STUDENT ACCOUNT RECOVERY</Badge>
                    <Card>
                        <View style={{ gap: 16 }}>
                            <Icon
                                name={
                                    step === 'success'
                                        ? 'checkmark-circle-outline'
                                        : 'lock-closed-outline'
                                }
                                size={34}
                            />
                            <T size={26} weight="700">
                                {step === 'success'
                                    ? 'Password reset'
                                    : step === 'reset'
                                      ? 'Check your email'
                                      : 'Forgot your password?'}
                            </T>
                            <T color={c.muted} size={13}>
                                {step === 'success'
                                    ? 'Your password has been updated. Sign in with your new password.'
                                    : step === 'reset'
                                      ? `Enter the code for ${email} and choose a new password. Codes expire; request a new one if needed.`
                                      : 'Enter the email address you use for your student account. We’ll email you a one-time reset code.'}
                            </T>
                            {step === 'email' && (
                                <Field
                                    label="Email address"
                                    value={email}
                                    onChangeText={setEmail}
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    autoComplete="email"
                                    maxLength={254}
                                    editable={!busy}
                                    returnKeyType="send"
                                    onSubmitEditing={() => {
                                        void sendCode();
                                    }}
                                />
                            )}
                            {step === 'reset' && (
                                <>
                                    <Field
                                        label="Email verification code"
                                        value={otp}
                                        onChangeText={(value) =>
                                            setOtp(
                                                value
                                                    .replace(/\D/g, '')
                                                    .slice(0, 6),
                                            )
                                        }
                                        keyboardType="number-pad"
                                        autoComplete="one-time-code"
                                        textContentType="oneTimeCode"
                                        autoCapitalize="none"
                                        maxLength={6}
                                        editable={!busy}
                                    />
                                    <Field
                                        label="New password"
                                        value={password}
                                        onChangeText={setPassword}
                                        secureTextEntry
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        autoComplete="new-password"
                                        maxLength={128}
                                        editable={!busy}
                                    />
                                    <T size={11} color={c.muted}>
                                        Use between 8 and 128 characters.
                                    </T>
                                    <Field
                                        label="Confirm new password"
                                        value={confirmation}
                                        onChangeText={setConfirmation}
                                        secureTextEntry
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        autoComplete="new-password"
                                        maxLength={128}
                                        editable={!busy}
                                        returnKeyType="done"
                                        onSubmitEditing={() => {
                                            void resetPassword();
                                        }}
                                    />
                                </>
                            )}
                            {!!notice && (
                                <View accessibilityLiveRegion="polite">
                                    <T color={c.green} size={12}>
                                        {notice}
                                    </T>
                                </View>
                            )}
                            {!!error && (
                                <View
                                    accessibilityRole="alert"
                                    accessibilityLiveRegion="assertive"
                                >
                                    <T color={c.danger} size={12}>
                                        {error}
                                    </T>
                                </View>
                            )}
                            {step !== 'success' && (
                                <Button
                                    loading={busy}
                                    disabled={
                                        student.loading ||
                                        (step === 'email'
                                            ? !email.trim()
                                            : otp.length !== 6 ||
                                              !password ||
                                              !confirmation)
                                    }
                                    onPress={() => {
                                        void (step === 'email'
                                            ? sendCode()
                                            : resetPassword());
                                    }}
                                >
                                    {step === 'email'
                                        ? 'Send reset code'
                                        : 'Reset password'}
                                </Button>
                            )}
                            {step === 'reset' && (
                                <>
                                    <Button
                                        secondary
                                        disabled={busy || seconds > 0}
                                        onPress={() => {
                                            void sendCode();
                                        }}
                                    >
                                        {seconds > 0
                                            ? `Resend code in ${seconds}s`
                                            : 'Resend code'}
                                    </Button>
                                    <Button
                                        secondary
                                        disabled={busy}
                                        onPress={() => {
                                            setStep('email');
                                            setOtp('');
                                            setPassword('');
                                            setConfirmation('');
                                            setError('');
                                            setNotice('');
                                        }}
                                    >
                                        Use a different email
                                    </Button>
                                </>
                            )}
                            <Button
                                secondary={step !== 'success'}
                                disabled={busy}
                                onPress={() => router.replace('/sign-in')}
                            >
                                Back to sign in
                            </Button>
                        </View>
                    </Card>
                </ScrollView>
            </KeyboardAvoidingView>
        </ThemeContext.Provider>
    );
}
