import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getProfile, removeAvatar, uploadAvatar } from '../api/profiles';
import { getHostedSessions, getJoinedSessions } from '../api/sessions';
import AppButton from '../components/AppButton';
import { appRefreshControl } from '../components/appRefreshControl';
import Avatar from '../components/Avatar';
import AvatarSheet from '../components/AvatarSheet';
import ErrorState from '../components/ErrorState';
import Icon from '../components/Icon';
import LargeHeader from '../components/LargeHeader';
import LoadingState from '../components/LoadingState';
import useAuth from '../hooks/useAuth';
import useFetch from '../hooks/useFetch';
import supabase from '../lib/supabase';
import { colors, fonts } from '../theme';
import { memberSince } from '../utils/time';

export default function ProfileScreen({ navigation }) {
    const { user } = useAuth();

    return (
        <View style={styles.screen}>
            <LargeHeader title="Profile" paddingBottom={8} />
            <ProfileContent user={user} navigation={navigation} />
        </View>
    );
}

function ProfileContent({ user, navigation }) {
    const [isSheetOpen, setIsSheetOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const [isSavingAvatar, setIsSavingAvatar] = useState(false);

    const username = user.user_metadata.username;

    // The profile row holds avatar_url, which user_metadata doesn't have
    const fetchProfile = useCallback(async () => {
        const [profile, hosting, joined] = await Promise.all([
            getProfile(user.id),
            getHostedSessions(user.id),
            getJoinedSessions(user.id),
        ]);

        return { profile, counts: { hosting: hosting.length, joined: joined.length } };
    }, [user.id]);
    const { data, error, isLoading, isRefreshing, refresh } = useFetch(fetchProfile);

    if (isLoading) {
        return <LoadingState />;
    }

    if (error) {
        return <ErrorState title="Couldn't load your profile" isRefreshing={isRefreshing} onRetry={refresh} />;
    }

    const { profile, counts } = data;

    function openMySessions() {
        navigation.navigate('MySessionsTab');
    }

    // Picks or takes a square photo, uploads it, then reloads so every avatar on this screen updates
    async function changeAvatar(source) {
        try {
            if (source === 'remove') {
                setIsSheetOpen(false);
                setIsSavingAvatar(true);
                await removeAvatar(user.id);
            } else {
                // The sheet stays open until the picker is done: iOS can't open the picker while a Modal is closing.
                // Opening the library needs no permission, the camera always does
                if (source === 'camera') {
                    const { granted } = await ImagePicker.requestCameraPermissionsAsync();

                    if (!granted) {
                        Alert.alert('Camera access needed', 'Allow camera access in your phone settings to take a photo.');
                        return;
                    }
                }

                const launch = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
                const result = await launch({
                    mediaTypes: ['images'],
                    allowsEditing: true,
                    aspect: [1, 1],
                    quality: 0.5,
                    base64: true,
                });

                setIsSheetOpen(false);

                if (result.canceled) return;

                setIsSavingAvatar(true);
                await uploadAvatar(user.id, result.assets[0].base64);
            }

            await refresh();
        } catch (err) {
            Alert.alert("Couldn't update your picture", err.message);
        } finally {
            setIsSavingAvatar(false);
        }
    }

    // No navigate here: AuthProvider sees the session end and App switches to AuthStack
    async function logout() {
        setIsLoggingOut(true);

        const { error: signOutError } = await supabase.auth.signOut();

        // On success this screen unmounts, so only reset when the session is still there
        if (signOutError) {
            setIsLoggingOut(false);
            Alert.alert("Couldn't log out", signOutError.message);
        }
    }

    return (
        <>
            <ScrollView contentContainerStyle={styles.content} refreshControl={appRefreshControl(isRefreshing, refresh)}>
                <View style={styles.identity}>
                    <View style={styles.avatarWrap}>
                        <Avatar name={username} uri={profile.avatar_url} size={112} fontSize={44} highlighted />
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Change profile picture"
                            onPress={() => setIsSheetOpen(true)}
                            disabled={isSavingAvatar}
                            style={[styles.cameraButton, isSavingAvatar && styles.disabled]}
                        >
                            <Icon name="camera" size={20} color={colors.text} />
                        </Pressable>
                    </View>
                    <View style={styles.names}>
                        <Text style={styles.username}>{username}</Text>
                        <Text style={styles.since}>Member since {memberSince(user.created_at)}</Text>
                    </View>
                </View>

                <View style={styles.stats}>
                    <Stat value={counts.hosting} label="Hosting" onPress={openMySessions} />
                    <Stat value={counts.joined} label="Joined" onPress={openMySessions} />
                </View>

                <View style={styles.list}>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => setIsSheetOpen(true)}
                        disabled={isSavingAvatar}
                        style={[styles.listRow, styles.divider, isSavingAvatar && styles.disabled]}
                    >
                        <Icon name="image" size={20} color={colors.muted} />
                        <Text style={styles.listLabel}>{isSavingAvatar ? 'Saving picture…' : 'Change profile picture'}</Text>
                        <Icon name="chevronRight" size={18} color={colors.muted} />
                    </Pressable>
                    <View style={styles.listRow}>
                        <Icon name="mail" size={20} color={colors.muted} />
                        <Text style={styles.listLabel}>Email</Text>
                        <Text style={styles.listValue} numberOfLines={1}>{user.email}</Text>
                    </View>
                </View>

                <View style={styles.spacer} />

                <AppButton
                    title={isLoggingOut ? 'Logging out…' : 'Log out'}
                    icon="logout"
                    variant="danger"
                    onPress={logout}
                    disabled={isLoggingOut}
                />
            </ScrollView>

            <AvatarSheet
                visible={isSheetOpen}
                hasAvatar={Boolean(profile.avatar_url)}
                onSelect={changeAvatar}
                onClose={() => setIsSheetOpen(false)}
            />
        </>
    );
}

function Stat({ value, label, onPress }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} style={styles.stat}>
            <Text style={styles.statValue}>{value}</Text>
            <Text style={styles.statLabel}>{label}</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
    },
    content: {
        flexGrow: 1,
        gap: 24,
        padding: 16,
    },
    identity: {
        alignItems: 'center',
        gap: 14,
    },
    avatarWrap: {
        width: 112,
        height: 112,
    },
    cameraButton: {
        position: 'absolute',
        right: -2,
        bottom: -2,
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 22,
        borderWidth: 3,
        borderColor: colors.background,
        backgroundColor: colors.surfaceRaised,
    },
    names: {
        alignItems: 'center',
        gap: 4,
    },
    username: {
        fontSize: 22,
        color: colors.text,
        fontFamily: fonts.extrabold,
    },
    since: {
        fontSize: 14,
        color: colors.muted,
        fontFamily: fonts.regular,
    },
    stats: {
        flexDirection: 'row',
        gap: 8,
    },
    stat: {
        flex: 1,
        gap: 4,
        paddingVertical: 14,
        paddingHorizontal: 16,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
    },
    statValue: {
        fontSize: 24,
        color: colors.text,
        fontFamily: fonts.extrabold,
    },
    statLabel: {
        fontSize: 13,
        color: colors.muted,
        fontFamily: fonts.regular,
    },
    list: {
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        overflow: 'hidden',
    },
    listRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingHorizontal: 16,
    },
    divider: {
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    listLabel: {
        flex: 1,
        fontSize: 15,
        color: colors.text,
        fontFamily: fonts.semibold,
    },
    listValue: {
        flexShrink: 1,
        fontSize: 14,
        color: colors.muted,
        fontFamily: fonts.regular,
    },
    spacer: {
        flex: 1,
    },
    disabled: {
        opacity: 0.5,
    },
});
