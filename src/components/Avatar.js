import { Image, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '../theme';
import { extractInitial } from '../utils/extractInitial';

// Shows the photo when there is one, otherwise the first letter of the name
export default function Avatar({ name, uri, size = 36, fontSize = 15, highlighted = false, bordered = false }) {
    return (
        <View
            style={[
                styles.circle,
                { width: size, height: size, borderRadius: size / 2 },
                highlighted && styles.highlighted,
                bordered && styles.bordered,
            ]}
        >
            {uri ? (
                <Image source={{ uri }} style={styles.image} accessibilityLabel={`${name}'s profile picture`} />
            ) : (
                <Text style={[styles.initial, { fontSize }, highlighted && styles.initialHighlighted]}>
                    {extractInitial(name)}
                </Text>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    circle: {
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: colors.surfaceRaised,
    },
    highlighted: {
        backgroundColor: colors.accent,
    },
    bordered: {
        borderWidth: 1,
        borderColor: colors.border,
    },
    image: {
        width: '100%',
        height: '100%',
    },
    initial: {
        color: colors.text,
        fontFamily: fonts.extrabold,
    },
    initialHighlighted: {
        color: colors.onAccent,
    },
});
