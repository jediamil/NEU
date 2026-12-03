import { Pressable, View } from 'react-native';
import type { Answers, ClearanceField } from './clearance';
import { visibleField } from './medical-history';
import type { FieldErrors } from './medical-history';
import { Field, Icon, T, row, useTheme } from './ui';

export function Choices({
    options,
    selected,
    onSelect,
    disabled,
    multiple = false,
    stacked = false,
    labels,
}: {
    options: readonly string[];
    selected: readonly string[];
    onSelect: (value: string) => void;
    disabled: boolean;
    multiple?: boolean;
    stacked?: boolean;
    labels?: Record<string, string>;
}) {
    const c = useTheme();

    return (
        <View
            accessibilityRole={multiple ? undefined : 'radiogroup'}
            style={stacked ? { gap: 8 } : [row, { flexWrap: 'wrap', gap: 8 }]}
        >
            {options.map((option) => {
                const checked = selected.includes(option);
                return (
                    <Pressable
                        key={option}
                        accessibilityRole={multiple ? 'checkbox' : 'radio'}
                        accessibilityLabel={labels?.[option] ?? option}
                        accessibilityState={{ checked, disabled }}
                        disabled={disabled}
                        onPress={() => onSelect(option)}
                        style={({ pressed }) => [
                            row,
                            {
                                minHeight: 46,
                                paddingHorizontal: 12,
                                paddingVertical: 9,
                                borderRadius: 12,
                                borderWidth: 1,
                                gap: 8,
                                borderColor: checked ? c.green : c.border,
                                backgroundColor: checked
                                    ? c.greenSoft
                                    : c.surface,
                                opacity: pressed ? 0.75 : 1,
                            },
                        ]}
                    >
                        <Icon
                            name={
                                multiple
                                    ? checked
                                        ? 'checkbox'
                                        : 'square-outline'
                                    : checked
                                      ? 'radio-button-on-outline'
                                      : 'radio-button-off-outline'
                            }
                            size={17}
                            color={checked ? c.green : c.muted}
                        />
                        <T
                            size={14}
                            weight={checked ? '600' : '400'}
                            color={checked ? c.green : c.ink}
                            style={{ flexShrink: 1 }}
                        >
                            {labels?.[option] ?? option}
                        </T>
                    </Pressable>
                );
            })}
        </View>
    );
}

export function Fields({
    fields,
    values,
    onChange,
    disabled,
    errors,
    errorPrefix = '',
}: {
    fields: readonly ClearanceField[];
    values: Answers;
    onChange: (updated: Answers) => void;
    disabled: boolean;
    errors?: FieldErrors;
    errorPrefix?: string;
}) {
    const c = useTheme();

    return (
        <View style={{ gap: 16 }}>
            {fields
                .filter((field) => visibleField(field, values))
                .map((field) => {
                    const label = field.label + (field.required ? ' *' : '');
                    const value = values[field.name] ?? '';
                    const error = errors?.[errorPrefix + field.name];
                    const set = (next: string) =>
                        onChange({ ...values, [field.name]: next });

                    return field.choices ? (
                        <View key={field.name} style={{ gap: 7 }}>
                            <T
                                size={13}
                                weight="600"
                                color={error ? c.danger : undefined}
                            >
                                {label}
                            </T>
                            <Choices
                                options={field.choices}
                                selected={[value]}
                                onSelect={set}
                                disabled={disabled}
                            />
                        </View>
                    ) : (
                        <Field
                            key={field.name}
                            label={label}
                            value={value}
                            onChangeText={set}
                            editable={!disabled}
                            error={error}
                            maxLength={field.maxLength ?? 200}
                            keyboardType={
                                field.input === 'decimal'
                                    ? 'decimal-pad'
                                    : field.input === 'integer'
                                      ? 'number-pad'
                                      : 'default'
                            }
                            placeholder={
                                field.input === 'date'
                                    ? 'YYYY-MM-DD'
                                    : undefined
                            }
                            multiline={field.input === 'multiline'}
                            textAlignVertical={
                                field.input === 'multiline' ? 'top' : undefined
                            }
                            style={
                                field.input === 'multiline'
                                    ? { minHeight: 82 }
                                    : undefined
                            }
                        />
                    );
                })}
        </View>
    );
}
