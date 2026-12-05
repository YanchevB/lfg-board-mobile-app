# LFG Board Mobile

A "looking for group" app for gamers: host a gaming session, see who's looking for players right now and join their group in a tap.

## Download APK

**[Download the Android APK](https://expo.dev/accounts/yanchevb/projects/lfg-board-mobile-app/builds/a49c503b-b48b-4ecb-86c3-b7dedf2508a3)** · also attached to the [latest GitHub release](https://github.com/YanchevB/lfg-board-mobile-app/releases/latest)

Built with **Expo SDK 58 (React Native)**, **React Navigation 7** and **Supabase** (Postgres database, Auth and Storage). It is the mobile version of the [LFG Board web app](https://looking-for-group-board.vercel.app/) and uses the same database, so accounts and sessions are shared between the phone and the website.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 20.19+ and npm
- One of these to run the app:
  - the **Expo Go** app on an Android or iOS phone (every native module the app uses is included in Expo Go), or
  - an Android emulator from [Android Studio](https://developer.android.com/studio) / the iOS Simulator from Xcode

### Installation

```bash
git clone https://github.com/YanchevB/lfg-board-mobile-app.git
cd lfg-board-mobile-app
npm install
```

### Environment variables

Create a file called `.env.local` in the project root (it is gitignored):

```env
# Supabase project URL (Project Settings → API), not the /rest/v1/ endpoint
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co

# Publishable key only, never the secret / service_role key
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Every `EXPO_PUBLIC_` variable is built into the app, so only the **publishable** key belongs here. It is safe to ship because Row Level Security protects the data.

### Run the project

```bash
npx expo start            # start the dev server, then scan the QR code with Expo Go
npx expo start --android  # open it in a running Android emulator
npx expo lint             # run ESLint
```

### Build the APK

The APK is built in the cloud with **EAS Build**, so Android Studio is not needed:

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
```

The `preview` profile in `eas.json` builds an installable `.apk` (not a Play Store `.aab`). The cloud build can't read the gitignored `.env.local`, so the two Supabase values are also set in that profile's `env`. When the build finishes, the CLI prints a download link and offers to install it on a running emulator.

### Testing everything

To try every feature you need **two accounts** (register both from the app):

- **Account A** hosts a session → can edit, close / reopen and delete it.
- **Account B** opens the same session → can join and leave it, and doesn't see the Edit button.

For registration to log the user in straight away, the Supabase project needs **Authentication → Sign In / Providers → Email → "Confirm email"** turned off.

### Backend setup

The app uses the same Supabase project as the web app. The tables, Row Level Security policies and signup trigger are in the [web app's README](https://github.com/YanchevB/looking-for-group-board#database-setup). The mobile app adds:

- a nullable `profiles.avatar_url` column, with an UPDATE policy that lets users change only their own row and a column grant that allows only `avatar_url` to be updated,
- a public `avatars` Storage bucket. Anyone can read it; users can only upload to and delete from their own `<user id>/` folder.

---

## Project Structure

```
src/
├── index.js            # registerRootComponent(App)
├── App.js              # AuthProvider → SafeAreaProvider → NavigationContainer → AuthStack or MainTabs
├── theme.js            # colors, fonts, navigation theme
├── lib/supabase.js     # the single Supabase client (session stored in expo-secure-store)
├── api/                # every Supabase call: sessions.js, profiles.js
├── contexts/           # AuthContext + AuthProvider
├── hooks/              # useAuth, useFetch, useForm
├── navigation/         # AuthStack, MainTabs, CatalogStack, MySessionsStack, ProfileStack
├── screens/            # one file per screen
├── components/         # shared UI: SessionForm, SessionCard, Avatar, AvatarSheet, FormField, states, ...
└── utils/              # validators, sessionStatus, time, extractInitial
```

---

# Functional Guide

## 1. Project Overview

**Application Name:** LFG Board Mobile

**Application Category / Topic:** Gaming / social: a "Looking For Group" board where players find people to play with.

**Main Purpose:**
Finding people to play a game with right now usually means posting in many Discord servers and waiting. LFG Board Mobile gives players one list of open sessions: a host posts the game, platform, number of open slots and whether a mic is needed, and other players join with one tap. The host can see who joined, edit the session, and close it once the group is full and starts playing.

## 2. User Access & Permissions

### Guest (Not Authenticated)

- **Available screens:** only **Login** and **Register**.
- A guest can't see any sessions or profiles. The app's screens only exist after logging in (see [Root Navigation Logic](#root-navigation-logic)).

### Authenticated User

- **Main sections / tabs:** **Catalog** (all open sessions), **My Sessions** (sessions you host and sessions you joined) and **Profile** (your avatar, stats and logout).
- **Details screens:** **Session Details**, **Edit Session** and **Player Profile**, each opened with an `id` in the route params.
- **Create / Edit / Delete actions:**
  - **Create:** anyone logged in can host a session from the **Host** button on the Catalog or from My Sessions. The host is added as the first player.
  - **Edit, Close / Reopen and Delete:** only the session's host sees these. A non-host who reaches the Edit screen is sent back to Details, and Supabase Row Level Security rejects the write on the server as well.
  - **Join / Leave:** every other player can join an open session or leave one they joined.
  - **Profile picture:** each user can take, choose or remove their own photo.

## 3. Authentication & Session Handling

### Authentication Flow

1. **When the app starts:** the splash screen stays up. `AuthProvider` subscribes to `supabase.auth.onAuthStateChange`, and the fonts load at the same time.
2. **How authentication status is checked:** Supabase reads the stored session and emits an `INITIAL_SESSION` event with it (or `null`). `AuthProvider` saves `session.user`, derives `isAuthenticated`, and sets `isAuthReady` to `true`. Only then is the splash screen hidden, so a logged-in user never sees the Login screen flash.
3. **On successful login or registration:**
   - **Login:** `supabase.auth.signInWithPassword`.
   - **Register:** the username is first checked against `profiles`, then `supabase.auth.signUp` creates the user with the username in its metadata, and a database trigger creates the `profiles` row.
   - In both cases Supabase emits `SIGNED_IN`, `AuthProvider` updates the user, and `App.js` swaps `AuthStack` for `MainTabs`. The screens never call `navigate` after login.
4. **On logout:** the **Log out** button on Profile calls `supabase.auth.signOut()` (it shows "Logging out…" while it runs). Supabase emits `SIGNED_OUT`, the user becomes `null`, and `App.js` shows `AuthStack` again.

### Session Persistence

- **How is the user session stored?** The Supabase client stores the access and refresh tokens with **`expo-secure-store`**, which encrypts them with the Android Keystore / iOS Keychain (not AsyncStorage). The current user is shared through React Context (`AuthContext`) and read with `useAuth()`.
- **How is automatic login handled after app restart?** On start, the Supabase client reads the stored session and emits `INITIAL_SESSION` with it, so the user goes straight to the Catalog. The client refreshes the token automatically while the app is in the foreground (an `AppState` listener starts and stops the refresh).

## 4. Navigation Structure

### Root Navigation Logic

`App.js` renders one of two navigators inside the `NavigationContainer`:

- **`AuthStack`** (Login, Register) when there is no user,
- **`MainTabs`** when a user is logged in.

Because the logged-in screens are not part of the tree for a guest, there is no way to navigate to them without a session, and after logout they are removed.

### Main Navigation

`MainTabs` is a **bottom tab navigator** with **3 tabs**: **Catalog**, **My Sessions** and **Profile**. The tab bar is hidden on the Create and Edit forms.

### Nested Navigation

- **Yes:** every tab is its own **native stack navigator** inside the tab navigator.
  - `CatalogStack`: Catalog → Session Details → Edit Session / Player Profile, plus Create Session (opened as a modal).
  - `MySessionsStack`: My Sessions → Session Details → Edit Session / Player Profile, plus Create Session.
  - `ProfileStack`: Profile.
- **Screens in total:** 9. Login, Register, Catalog, My Sessions, Profile and Create Session are static. **Session Details, Edit Session and Player Profile are dynamic** and load their data from the `id` in `route.params`.

## 5. List → Details Flow

### List / Overview Screen

- **What data is displayed?** The **Catalog** shows every open session as a card, newest first: game, platform, status (Open / Full), players / slots, mic requirement, description and host (name and avatar). The host and players come in the same request as the sessions.
- **How does the user interact with the list?** Tap a card to open its details. **Pull down** to reload the list from the server. Tap **Host** to create a session. With no open sessions, an empty message invites the user to host one. The list also reloads when the user comes back to the tab, so edited or deleted sessions are up to date.

**My Sessions** shows two lists in the same way: **Hosting** and **Joined**, each with its own empty state and a button (Host a session / Browse sessions).

### Details Screen

- **How is navigation triggered?** Tapping a card calls `navigation.navigate('SessionDetails', { id: session.id })`.
- **What data is received via route parameters?** Only the session **`id`**. The screen fetches the session with that id, together with its host and the player list. An id that doesn't exist, including a malformed one, shows "This session doesn't exist anymore." instead of a blank screen. Tapping a player opens **Player Profile** with `{ id: player.id }` in the same way.

## 6. Data Source & Backend

### Backend Type

- **Real backend:** **Supabase**, a hosted Postgres database with Auth and Storage (the "Firebase or equivalent" option). Nothing is hardcoded: every screen loads its data over the network.
- All requests go through the `@supabase/supabase-js` SDK, collected in `src/api/sessions.js` and `src/api/profiles.js`. Screens load data through the custom `useFetch` hook, which returns `data`, `isLoading`, `error`, `isRefreshing` and `refresh`.
- **Tables:** `profiles`, `sessions`, `session_players` (who joined which session; the host has a row too) and `comments` (used only by the web app). All foreign keys use `ON DELETE CASCADE`.
- **Storage:** the `avatars` bucket holds one profile picture per user.
- **Security:** Row Level Security on every table. Everyone logged in can read; only the host can change or delete a session; users can only add or remove their own player rows and their own avatar.

## 7. Data Operations (CRUD)

The CRUD collection is **sessions**.

### Read (GET)

- **Catalog:** all open sessions with host and players.
- **Session Details:** one session with host and players.
- **My Sessions:** sessions you host, and sessions you joined but don't host.
- **Profile:** your profile (avatar) and how many sessions you host and joined.
- **Player Profile:** another player's profile and the sessions they host.
- **Edit Session:** the session, to prefill the form and to know how many players already joined.

### Create (POST)

The user taps **Host**, fills in the form (game, platform, open slots, mic required, description) and taps **Host session**. The app inserts the session, then inserts the host's own `session_players` row so the session starts at 1 / N players. The form is then replaced by the new session's Details screen. Joining a session is also a create (a `session_players` insert).

### Update / Delete (Mutation)

- **Update (PATCH):**
  - **Edit:** the host taps **Edit** in the Details header. The form opens prefilled; on save the session is updated and the app returns to Details, which reloads and shows the changes straight away.
  - **Close / Reopen:** the host taps **Close session** (or **Reopen session**). `is_closed` is updated and Details reloads, so the status badge and buttons change.
- **Delete:** the host taps the trash button and confirms in a native `Alert`. The session is deleted (its player rows go with it through the cascade) and the app goes back to the list.
- **Leave** works the same way: the player's row is deleted and Details reloads.
- **How is the UI updated after the change?** After every action the screen reloads the data from the server. While an action runs, all action buttons are disabled and show progress text ("Saving…", "Closing…", "Joining…"). Catalog and My Sessions reload when their tab comes back into focus, so they never show a deleted or outdated session.

## 8. Forms & Validation

### Forms Used

1. **Login:** email, password
2. **Register:** username, email, password, confirm password
3. **Create Session:** game (text), platform (**custom chip picker**), open slots (**custom − / + stepper**), mic required (**`Switch`**), description (multiline text)
4. **Edit Session:** the same `SessionForm` component as Create, prefilled

All forms use the custom `useForm` hook (form values, field errors, submit error, `isSubmitting`) with plain validation functions in `src/utils/`. An invalid field gets a red border and its message underneath; the submit button is disabled while submitting.

**Keyboard and safe area:** every form is inside a `KeyboardAvoidingView` + `ScrollView`, so the keyboard never covers the active input. All screens respect the safe area (`react-native-safe-area-context`), and the status bar is set with `expo-status-bar`.

### Validation Rules

- **Game:** required; at most 50 characters.
- **Open slots** (multiple rules): must be a whole number between 2 and 8; on Edit it also can't be lower than the number of players who already joined.
- **Platform:** required, one of PC, PS5, Xbox, Switch, Cross-platform.
- **Username** (multiple rules): required; at least 3 characters; must not already be taken.
- **Password** (multiple rules): required; at least 6 characters.
- **Confirm password:** must match the password.
- **Email:** required; on Register, an email that is already registered shows a message under the field.
- **Login:** email and password are required; wrong credentials show "Incorrect email or password".

## 9. Native Device Features

### Used Native Feature(s)

**Camera / Image Picker** (`expo-image-picker`): upload or take a profile picture.

### Usage Description

- **Where is it used?** On the **Profile** tab: tap the camera button on the avatar (or **Change profile picture**) and choose **Take photo**, **Choose from library** or **Remove photo**.
- **What functionality does it provide?**
  - **Take photo** asks for camera permission, then opens the camera. If permission is denied, an alert explains how to allow it in the phone settings.
  - **Choose from library** opens the photo library.
  - In both cases the user crops the photo to a square, and the app uploads it to the Supabase Storage `avatars` bucket and saves its URL in the user's profile.
  - The picture then appears on the user's profile, on their session cards, in every session's player list and on their Player Profile, for every user, on the phone and on the website. Without a picture, the first letter of the username is shown instead.

## 10. Typical User Flow

1. The user opens the app and **registers** with a username, email and password. They're logged in and land on the **Catalog**.
2. On the **Profile** tab they **take a profile picture** with the camera.
3. They browse the Catalog, **pull down to refresh**, and open a session's **Details**. They tap **Join session** and appear in the player list with a "You" tag.
4. They go back and tap **Host**, fill in the form (e.g. Valorant, PC, 5 slots, mic required) and tap **Host session**. The new session's Details opens with 1 / 5 players.
5. When another player joins, the host taps that player in the list to see their **Player Profile**.
6. In **My Sessions** they open the hosted session, **edit** its description, and **close** it once the group starts playing. Later they **delete** it.
7. They tap **Log out** on the Profile tab and are back on the Login screen. If they had closed the app instead, reopening it would have logged them in automatically.

## 11. Error & Edge Case Handling

- **Authentication errors:**
  - Empty or invalid fields are highlighted with a message under each one.
  - Wrong credentials show "Incorrect email or password"; a taken username or an already registered email shows a message under that field; any other Supabase error is shown above the submit button.
  - A non-host who reaches the Edit screen is sent back to Details.
- **Network or data errors:**
  - If loading fails, the screen shows an error message with **Try again** (pulling down also retries) instead of a blank screen.
  - A failed action (join, leave, close, reopen, delete, saving a picture, logout) shows a native `Alert` with the error, and the buttons are enabled again.
  - A failed create or edit shows the error above the submit button, and the form keeps the values.
  - While a request runs, buttons are disabled and show progress text, so a double tap never sends the same request twice.
- **Empty or missing data states:**
  - **Loading:** skeleton cards on the Catalog, a spinner on other screens.
  - **No open sessions:** a message inviting the user to host one.
  - **My Sessions:** separate messages for "not hosting" and "haven't joined", with buttons to host a session or browse the Catalog.
  - **A deleted or unknown session or player:** "This session doesn't exist anymore." / "This player doesn't exist anymore."
  - **Full or closed sessions:** a disabled button with a note explaining why the user can't join.
  - **No profile picture:** the username's initial is shown instead.
