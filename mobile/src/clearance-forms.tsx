import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, View } from 'react-native';
import {
    clearanceComponents,
    clearanceItemLabels,
    emptyMedicalHistory,
    examFields,
    maxXrayBytes,
} from './clearance';
import type { Answers, ClearanceComponent, MedicalHistory } from './clearance';
import { Fields } from './clearance-fields';
import { medicalRequirementChecklist } from './domain';
import type { Clearance } from './domain';
import { MedicalHistoryForm } from './medical-history-form';
import { useStudent } from './student-provider';
import { Badge, Button, Card, Icon, Sheet, T, row, useTheme } from './ui';

export function ClearanceItems({
    record,
    allowSubmission,
    onOpen,
}: {
    record: Clearance;
    allowSubmission: boolean;
    onOpen?: (component: ClearanceComponent) => void;
}) {
    const c = useTheme();
    const checklist = medicalRequirementChecklist(record);
    const missingCount = checklist.filter((item) => !item.completed).length;
    return (
        <View style={{ gap: 12 }}>
            <View
                accessibilityLiveRegion="polite"
                style={{
                    gap: 6,
                    padding: 14,
                    borderRadius: 14,
                    backgroundColor: missingCount ? c.amberSoft : c.greenSoft,
                }}
            >
                <View style={row}>
                    <Icon
                        name={
                            missingCount
                                ? 'list-outline'
                                : 'checkmark-circle-outline'
                        }
                        color={missingCount ? c.amber : c.green}
                    />
                    <T weight="600" size={14} style={{ flex: 1 }}>
                        {missingCount
                            ? `${missingCount} ${missingCount === 1 ? 'requirement' : 'requirements'} missing`
                            : 'All requirements completed'}
                    </T>
                </View>
                <T size={12} color={c.muted}>
                    {missingCount
                        ? 'Requirements stay Missing until verified by clinic staff.'
                        : record.status === 'cleared'
                          ? 'Clinic staff have verified all your requirements.'
                          : 'Clinic staff have verified all your requirements. Final clearance confirmation is pending.'}
                </T>
            </View>
            {checklist.map(
                ({ key, title, status, completed, instructions, reason }) => {
                    const editable =
                        allowSubmission &&
                        record.status !== 'cleared' &&
                        (status === 'not_submitted' || status === 'returned');
                    const viewable =
                        key !== 'xray' &&
                        (status === 'submitted' || status === 'approved');
                    const label =
                        status === 'returned'
                            ? 'Edit and resubmit'
                            : editable
                              ? key === 'xray'
                                  ? 'Upload X-ray'
                                  : 'Fill out form'
                              : 'View submitted form';
                    return (
                        <View
                            key={key}
                            style={{
                                gap: 8,
                                padding: 14,
                                borderRadius: 14,
                                borderWidth: 1,
                                borderColor: completed ? c.border : c.amber,
                            }}
                        >
                            <View
                                style={[
                                    row,
                                    {
                                        justifyContent: 'space-between',
                                        flexWrap: 'wrap',
                                    },
                                ]}
                            >
                                <T weight="600" size={14} style={{ flex: 1 }}>
                                    {title}
                                </T>
                                <Badge tone={completed ? 'green' : 'amber'}>
                                    {completed ? 'Completed' : 'Missing'}
                                </Badge>
                            </View>
                            {status !== 'not_submitted' && (
                                <T
                                    size={12}
                                    color={
                                        status === 'submitted'
                                            ? c.blue
                                            : c.muted
                                    }
                                >
                                    {clearanceItemLabels[status]}
                                    {status === 'submitted'
                                        ? ' · Awaiting clinic verification'
                                        : ''}
                                </T>
                            )}
                            {!completed && (
                                <View style={{ gap: 3 }}>
                                    <T weight="600" size={12}>
                                        Submission instructions
                                    </T>
                                    <T size={13} color={c.muted}>
                                        {instructions}
                                    </T>
                                </View>
                            )}
                            {!!reason && (
                                <T size={13} color={c.muted}>
                                    {reason}
                                </T>
                            )}
                            {key === 'physical_exam' && record.exam && (
                                <ClinicExamination exam={record.exam} />
                            )}
                            {key === 'medical_history' &&
                                record.status !== 'cleared' &&
                                record.followUp &&
                                record.followUpNote && (
                                    <T size={13} color={c.muted}>
                                        {record.followUpNote}
                                    </T>
                                )}
                            {key === 'medical_history' && !!record.notes && (
                                <T size={13} color={c.muted}>
                                    {record.notes}
                                </T>
                            )}
                            {onOpen && (editable || viewable) && (
                                <Button secondary onPress={() => onOpen(key)}>
                                    {label}
                                </Button>
                            )}
                        </View>
                    );
                },
            )}
        </View>
    );
}

function ClinicExamination({ exam }: { exam: NonNullable<Clearance['exam']> }) {
    const c = useTheme();
    const measurements = [
        ['Height', exam.height == null ? '' : exam.height + ' cm'],
        ['Weight', exam.weight == null ? '' : exam.weight + ' kg'],
        ['Blood pressure', exam.bp ? exam.bp + ' mmHg' : ''],
        [
            'Temperature',
            exam.temperature == null ? '' : exam.temperature + ' °C',
        ],
        ['Left eye', exam.leftEye],
        ['Right eye', exam.rightEye],
    ].filter(([, value]) => Boolean(value));

    return (
        <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {measurements.map(([label, value]) => (
                    <View
                        key={label}
                        style={{ flexBasis: '46%', paddingBottom: 8 }}
                    >
                        <T size={11} color={c.muted}>
                            {label}
                        </T>
                        <T size={14} weight="600">
                            {value}
                        </T>
                    </View>
                ))}
            </View>
            {!!exam.physicianNotes && <T size={13}>{exam.physicianNotes}</T>}
        </>
    );
}

export function ClearanceForm({
    record,
    component,
    allowSubmission,
    onClose,
    onSubmitted,
}: {
    record: Clearance;
    component: ClearanceComponent;
    allowSubmission: boolean;
    onClose: () => void;
    onSubmitted: () => void;
}) {
    const c = useTheme();
    const { readClearance, submitClearance } = useStudent();
    const [recordAtOpen] = useState(record);
    const item = recordAtOpen.items?.[component];
    const id = item?.id ?? null;
    const readonly =
        !allowSubmission ||
        recordAtOpen.status === 'cleared' ||
        (item != null && item.status !== 'returned');
    const [history, setHistory] = useState(emptyMedicalHistory);
    const [exam, setExam] = useState<Answers>({});
    const [image, setImage] = useState<{ base64: string; uri: string } | null>(
        null,
    );
    const [loading, setLoading] = useState(Boolean(id && component !== 'xray'));
    const [loadError, setLoadError] = useState<string | null>(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const mounted = useRef(false);
    const submitting = useRef(false);
    const attempt = useRef<{
        value: MedicalHistory | Answers | string;
        key: string;
    } | null>(null);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        if (!id || component === 'xray') return;
        let active = true;
        void readClearance(component, recordAtOpen.schoolYear)
            .then((submission) => {
                if (!active) return;
                if (submission.id !== id || !submission.payload) {
                    setLoadError(
                        'This submission has changed. Reopen it from Records to see the latest version.',
                    );
                    return;
                }
                if (component === 'medical_history')
                    setHistory(submission.payload as MedicalHistory);
                else setExam(submission.payload as Answers);
            })
            .catch((caught: unknown) => {
                if (active)
                    setLoadError(
                        caught instanceof Error
                            ? caught.message
                            : 'The form could not be loaded.',
                    );
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [id, component, readClearance, loadAttempt, recordAtOpen.schoolYear]);

    async function pickImage() {
        setError(null);
        try {
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                base64: true,
                quality: 1,
            });
            if (result.canceled) return;
            const { base64, uri } = result.assets[0];
            if (!base64 || base64.length > 4 * Math.ceil(maxXrayBytes / 3)) {
                setError('Choose a JPEG or PNG image up to 4 MB.');
                return;
            }
            setImage({ base64, uri });
        } catch {
            setError('Could not open the image picker. Please try again.');
        }
    }

    async function send(historyDraft?: MedicalHistory) {
        if (readonly || submitting.current) return;
        const value =
            component === 'xray'
                ? image?.base64
                : component === 'medical_history'
                  ? historyDraft
                  : exam;
        if (value == null) return;
        if (attempt.current?.value !== value) {
            attempt.current = {
                value,
                key:
                    Date.now().toString(36) +
                    '-' +
                    Math.random().toString(36).slice(2) +
                    Math.random().toString(36).slice(2),
            };
        }
        submitting.current = true;
        setSaving(true);
        setError(null);
        try {
            await submitClearance(component, {
                schoolYear: recordAtOpen.schoolYear,
                requestKey: attempt.current.key,
                previousId: id,
                ...(typeof value === 'string'
                    ? { image: value }
                    : { payload: value }),
            });
            if (mounted.current) onSubmitted();
        } catch (caught) {
            if (mounted.current)
                setError(
                    caught instanceof Error
                        ? caught.message
                        : 'The submission could not be sent.',
                );
        } finally {
            submitting.current = false;
            if (mounted.current) setSaving(false);
        }
    }

    const title =
        clearanceComponents.find((entry) => entry.key === component)?.title ??
        'Medical clearance';
    const submitLabel =
        item?.status === 'returned'
            ? 'Resubmit for review'
            : 'Submit for review';

    if (component === 'medical_history' && !loading && !loadError)
        return (
            <MedicalHistoryForm
                initialHistory={history}
                schoolYear={recordAtOpen.schoolYear}
                readOnly={readonly}
                reason={item?.reason}
                saving={saving}
                error={error}
                submitLabel={submitLabel}
                onClose={onClose}
                onSubmit={(historyDraft) => void send(historyDraft)}
            />
        );

    return (
        <Sheet
            title={title + ' · ' + recordAtOpen.schoolYear}
            onClose={onClose}
            disabled={saving}
        >
            {loading ? (
                <ActivityIndicator
                    color={c.green}
                    accessibilityLabel="Loading form"
                />
            ) : loadError ? (
                <View style={{ gap: 10 }}>
                    <View accessibilityRole="alert">
                        <T color={c.muted}>{loadError}</T>
                    </View>
                    <Button
                        secondary
                        onPress={() => {
                            setLoadError(null);
                            setLoading(true);
                            setLoadAttempt((count) => count + 1);
                        }}
                    >
                        Retry
                    </Button>
                </View>
            ) : (
                <View style={{ gap: 12 }}>
                    {item?.reason && (
                        <Card>
                            <T size={13}>{item.reason}</T>
                        </Card>
                    )}
                    {!readonly && component !== 'xray' && (
                        <T size={12} color={c.muted}>
                            Fields marked * are required.
                        </T>
                    )}
                    {component === 'physical_exam' && (
                        <Card>
                            <Fields
                                fields={examFields}
                                values={exam}
                                onChange={setExam}
                                disabled={readonly || saving}
                            />
                        </Card>
                    )}
                    {component === 'xray' && (
                        <Card style={{ gap: 12 }}>
                            <T size={13} color={c.muted}>
                                Choose a clear JPEG or PNG image up to 4 MB.
                            </T>
                            {image && (
                                <Image
                                    source={{ uri: image.uri }}
                                    style={{
                                        height: 215,
                                        borderRadius: 12,
                                        backgroundColor: c.input,
                                    }}
                                    resizeMode="contain"
                                    accessibilityLabel="Selected X-ray preview"
                                />
                            )}
                            <Button
                                secondary
                                icon="image-outline"
                                disabled={saving}
                                onPress={() => void pickImage()}
                            >
                                {image
                                    ? 'Choose a different image'
                                    : 'Choose image'}
                            </Button>
                        </Card>
                    )}
                    {error && (
                        <View accessibilityRole="alert">
                            <T size={13} color={c.amber}>
                                {error}
                            </T>
                        </View>
                    )}
                    {!readonly && (
                        <Button
                            onPress={() => void send()}
                            loading={saving}
                            disabled={component === 'xray' && !image}
                        >
                            {saving ? 'Submitting…' : submitLabel}
                        </Button>
                    )}
                </View>
            )}
        </Sheet>
    );
}
