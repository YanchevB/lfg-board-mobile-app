import supabase from '../lib/supabase';

// Every session comes with its host and its players, so all screens get the same shape
const SESSION_SELECT = '*, host:profiles!owner_id(id, username, avatar_url), session_players(joined_at, player:profiles!user_id(id, username, avatar_url))';

// Postgres error for a malformed uuid: treat it the same as "not found"
const INVALID_ID = '22P02';

function toSession(row) {
    const { session_players, ...session } = row;

    return { ...session, players: session_players.map((entry) => entry.player) };
}

function sessionsQuery(select = SESSION_SELECT) {
    return supabase
        .from('sessions')
        .select(select)
        .order('created_at', { ascending: false })
        .order('joined_at', { referencedTable: 'session_players' });
}

async function unwrapList(query) {
    const { data, error } = await query;

    if (error) throw error;

    return data.map(toSession);
}

export function getOpenSessions() {
    return unwrapList(sessionsQuery().eq('is_closed', false));
}

export function getHostedSessions(userId) {
    return unwrapList(sessionsQuery().eq('owner_id', userId));
}

export function getJoinedSessions(userId) {
    return unwrapList(
        sessionsQuery(`${SESSION_SELECT}, me:session_players!inner(user_id)`)
            .eq('me.user_id', userId)
            .neq('owner_id', userId),
    );
}

export async function getSession(id) {
    const { data, error } = await sessionsQuery().eq('id', id).maybeSingle();

    if (error?.code === INVALID_ID) return null;
    if (error) throw error;

    return data && toSession(data);
}

// owner_id and session_players.user_id default to auth.uid() in the database
export async function createSession(values) {
    const { data: session, error } = await supabase
        .from('sessions')
        .insert({
            game: values.game.trim(),
            platform: values.platform,
            slots: values.slots,
            mic_required: values.mic_required,
            description: values.description.trim() || null,
        })
        .select('id')
        .single();

    if (error) throw error;

    const { error: playerError } = await supabase.from('session_players').insert({ session_id: session.id });

    if (playerError) {
        // Without the host's row the session would show 0 players, so undo it and let the user retry
        await supabase.from('sessions').delete().eq('id', session.id);
        throw playerError;
    }

    return session.id;
}

export async function updateSession(id, values) {
    const { error } = await supabase
        .from('sessions')
        .update({
            game: values.game.trim(),
            platform: values.platform,
            slots: values.slots,
            mic_required: values.mic_required,
            description: values.description.trim() || null,
        })
        .eq('id', id);

    if (error) throw error;
}

// session_players and comments go with it (ON DELETE CASCADE)
export async function deleteSession(id) {
    const { error } = await supabase.from('sessions').delete().eq('id', id);

    if (error) throw error;
}

export async function setSessionClosed(id, isClosed) {
    const { error } = await supabase.from('sessions').update({ is_closed: isClosed }).eq('id', id);

    if (error) throw error;
}

// user_id defaults to auth.uid() in the database
export async function joinSession(id) {
    const { error } = await supabase.from('session_players').insert({ session_id: id });

    if (error) throw error;
}

export async function leaveSession(id, userId) {
    const { error } = await supabase.from('session_players').delete().eq('session_id', id).eq('user_id', userId);

    if (error) throw error;
}
