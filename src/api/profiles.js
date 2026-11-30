import { decode } from 'base64-arraybuffer';

import supabase from '../lib/supabase';

// Postgres error for a malformed uuid: treat it the same as "not found"
const INVALID_ID = '22P02';

export async function getProfile(id) {
    const { data, error } = await supabase
        .from('profiles')
        .select('id, username, created_at, avatar_url')
        .eq('id', id)
        .maybeSingle();

    if (error?.code === INVALID_ID) return null;
    if (error) throw error;

    return data;
}

// One file per user, so a new photo replaces the old one (Storage policies only allow writes in your own folder)
function avatarPath(userId) {
    return `${userId}/avatar.jpg`;
}

async function setAvatarUrl(userId, avatarUrl) {
    const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', userId);

    if (error) throw error;
}

// base64 comes from ImagePicker, which always returns JPEG data
export async function uploadAvatar(userId, base64) {
    const { error } = await supabase.storage
        .from('avatars')
        .upload(avatarPath(userId), decode(base64), { contentType: 'image/jpeg', upsert: true });

    if (error) throw error;

    const { data } = supabase.storage.from('avatars').getPublicUrl(avatarPath(userId));

    // The path never changes, so ?v= makes phones load the new photo instead of the cached one
    await setAvatarUrl(userId, `${data.publicUrl}?v=${Date.now()}`);
}

export async function removeAvatar(userId) {
    const { error } = await supabase.storage.from('avatars').remove([avatarPath(userId)]);

    if (error) throw error;

    await setAvatarUrl(userId, null);
}
