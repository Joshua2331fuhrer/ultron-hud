import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import {
  auth,
  createGoogleWorkspaceProvider,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from "../lib/firebase";
import type {
  ContextCardData,
  HudMode,
  ThemeId,
  TranscriptEntry,
  UserProfileData,
} from "../types/assistant";

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  workspaceToken: string | null;
  profile: UserProfileData | null;
  cloudCards: ContextCardData[];
  cloudTranscripts: TranscriptEntry[];
  cloudLoaded: boolean;
  signInWithGoogle: () => Promise<void>;
  connectWorkspace: () => Promise<string | null>;
  clearWorkspaceToken: () => void;
  signOutUser: () => Promise<void>;
  updateProfilePrefs: (prefs: {
    preferredTheme?: ThemeId;
    hudMode?: HudMode;
    wakeWordArmed?: boolean;
    briefingTopic?: string;
  }) => Promise<void>;
  saveCardToCloud: (card: ContextCardData) => Promise<void>;
  deleteCardFromCloud: (cardId: string) => Promise<void>;
  saveTranscriptToCloud: (entry: TranscriptEntry) => Promise<void>;
  clearCloudTranscripts: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function stripUndefined<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (val && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return val;
}

function extractCardTitle(card: ContextCardData): string {
  switch (card.type) {
    case "timer":
      return (card.label || "Timer").slice(0, 200);
    case "calculation":
      return (card.expression || "Calculation").slice(0, 200);
    default:
      return (card.title || "HUD Card").slice(0, 200);
  }
}

function serializeCardData(card: ContextCardData): Record<string, unknown> {
  const base = stripUndefined({ ...card }) as Record<string, unknown>;
  delete base.id;
  delete base.type;

  // Enforce bounded string/array sizes so cloud writes always match blueprint rules
  if (typeof base.title === "string") base.title = base.title.slice(0, 200);
  if (typeof base.topic === "string") base.topic = base.topic.slice(0, 200);
  if (typeof base.sourceType === "string") base.sourceType = base.sourceType.slice(0, 32);
  if (typeof base.content === "string") base.content = base.content.slice(0, 12000);
  if (typeof base.summary === "string") base.summary = base.summary.slice(0, 4000);
  if (typeof base.rawText === "string") base.rawText = base.rawText.slice(0, 12000);
  if (typeof base.code === "string") base.code = base.code.slice(0, 16000);
  if (typeof base.imagePreviewUrl === "string" && base.imagePreviewUrl.startsWith("data:")) {
    // Avoid storing massive inline data URLs inside Firestore docs (1MB limit)
    if (base.imagePreviewUrl.length > 60000) {
      delete base.imagePreviewUrl;
    }
  }
  if (Array.isArray(base.items)) base.items = base.items.slice(0, 30);
  if (Array.isArray(base.series)) base.series = base.series.slice(0, 20);
  if (Array.isArray(base.places)) base.places = base.places.slice(0, 10);
  if (Array.isArray(base.sources)) base.sources = base.sources.slice(0, 12);
  if (Array.isArray(base.nodes)) base.nodes = base.nodes.slice(0, 40);
  if (Array.isArray(base.edges)) base.edges = base.edges.slice(0, 60);
  if (Array.isArray(base.strokes)) base.strokes = base.strokes.slice(0, 80);
  if (Array.isArray(base.fields)) base.fields = base.fields.slice(0, 24);
  if (Array.isArray(base.lineItems)) base.lineItems = base.lineItems.slice(0, 40);
  if (Array.isArray(base.actionItems)) base.actionItems = base.actionItems.slice(0, 20);
  if (Array.isArray(base.cards)) base.cards = base.cards.slice(0, 40);

  return base;
}

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [cloudCards, setCloudCards] = useState<ContextCardData[]>([]);
  const [cloudTranscripts, setCloudTranscripts] = useState<TranscriptEntry[]>([]);
  const [cloudLoaded, setCloudLoaded] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setWorkspaceToken(null);
        setProfile(null);
        setCloudCards([]);
        setCloudTranscripts([]);
        setCloudLoaded(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    const uid = sanitizeDocId(user.uid);
    const profilePath = `users/${uid}`;
    const profileRef = doc(db, "users", uid);

    let initializedProfile = false;
    const unsubProfile = onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<UserProfileData>;
          setProfile({
            uid,
            displayName: data.displayName || user.displayName || "Operator",
            email: data.email || user.email || undefined,
            photoUrl: data.photoUrl || user.photoURL || undefined,
            preferredTheme: data.preferredTheme || "cyber-cyan",
            hudMode: data.hudMode || "standard",
            briefingTopic: data.briefingTopic || "",
            wakeWordArmed: Boolean(data.wakeWordArmed),
          });
        } else if (!initializedProfile) {
          initializedProfile = true;
          const initialPayload: Record<string, unknown> = {
            uid,
            displayName: (user.displayName || user.email || "Operator").slice(0, 120),
            preferredTheme: "cyber-cyan",
            hudMode: "standard",
            wakeWordArmed: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (user.email) initialPayload.email = user.email.slice(0, 200);
          if (user.photoURL) initialPayload.photoUrl = user.photoURL.slice(0, 500);

          void setDoc(profileRef, initialPayload).catch((err) => {
            handleFirestoreError(err, OperationType.CREATE, profilePath);
          });
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, profilePath);
      }
    );

    const cardsPath = `users/${uid}/cards`;
    const cardsQuery = query(
      collection(db, "users", uid, "cards"),
      where("ownerId", "==", uid)
    );
    const unsubCards = onSnapshot(
      cardsQuery,
      (snap) => {
        const loadedWithOrder: Array<{ card: ContextCardData; sortMs: number }> = [];
        for (const docSnap of snap.docs) {
          const raw = docSnap.data() as {
            id?: string;
            type?: ContextCardData["type"];
            title?: string;
            data?: Record<string, unknown>;
            updatedAt?: { toMillis?: () => number };
          };
          if (!raw.type || !raw.data) continue;
          const createdMs =
            typeof raw.data.createdAt === "number" ? raw.data.createdAt : Date.now();
          const updatedMs =
            typeof raw.updatedAt?.toMillis === "function"
              ? raw.updatedAt.toMillis()
              : createdMs;
          const reconstructed = {
            ...raw.data,
            id: docSnap.id,
            type: raw.type,
            ...(raw.type !== "timer" && raw.type !== "calculation"
              ? { title: raw.title ?? (raw.data.title as string) ?? "HUD Card" }
              : {}),
            createdAt: createdMs,
          } as ContextCardData;
          loadedWithOrder.push({ card: reconstructed, sortMs: updatedMs });
        }
        loadedWithOrder.sort((a, b) => b.sortMs - a.sortMs);
        setCloudCards(loadedWithOrder.slice(0, 30).map((item) => item.card));
        setCloudLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, cardsPath);
      }
    );

    const transcriptsPath = `users/${uid}/transcripts`;
    const transcriptsQuery = query(
      collection(db, "users", uid, "transcripts"),
      where("ownerId", "==", uid)
    );
    const unsubTranscripts = onSnapshot(
      transcriptsQuery,
      (snap) => {
        const loaded: TranscriptEntry[] = snap.docs
          .map((d) => {
            const data = d.data() as {
              speaker: TranscriptEntry["speaker"];
              text: string;
              timestamp: number;
            };
            return {
              id: d.id,
              speaker: data.speaker,
              text: data.text,
              timestamp: typeof data.timestamp === "number" ? data.timestamp : 0,
              isFinal: true,
            };
          })
          .sort((a, b) => a.timestamp - b.timestamp)
          .slice(-45);
        setCloudTranscripts(loaded);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, transcriptsPath);
      }
    );

    return () => {
      unsubProfile();
      unsubCards();
      unsubTranscripts();
    };
  }, [authReady, user]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setWorkspaceToken(credential.accessToken);
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectWorkspace = useCallback(async (): Promise<string | null> => {
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, createGoogleWorkspaceProvider(true));
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken ?? null;
      setWorkspaceToken(token);
      return token;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const clearWorkspaceToken = useCallback(() => {
    setWorkspaceToken(null);
  }, []);

  const signOutUser = useCallback(async () => {
    setWorkspaceToken(null);
    await signOut(auth);
  }, []);

  const updateProfilePrefs = useCallback(
    async (prefs: {
      preferredTheme?: ThemeId;
      hudMode?: HudMode;
      wakeWordArmed?: boolean;
      briefingTopic?: string;
    }) => {
      if (!user) return;
      const uid = sanitizeDocId(user.uid);
      const profilePath = `users/${uid}`;
      const patch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (prefs.preferredTheme !== undefined) {
        patch.preferredTheme = prefs.preferredTheme;
      }
      if (prefs.hudMode !== undefined) {
        patch.hudMode = prefs.hudMode;
      }
      if (prefs.wakeWordArmed !== undefined) {
        patch.wakeWordArmed = prefs.wakeWordArmed;
      }
      if (prefs.briefingTopic !== undefined) {
        patch.briefingTopic = prefs.briefingTopic.slice(0, 160);
      }
      try {
        await updateDoc(doc(db, "users", uid), patch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, profilePath);
      }
    },
    [user]
  );

  const saveCardToCloud = useCallback(
    async (card: ContextCardData) => {
      if (!user) return;
      const uid = sanitizeDocId(user.uid);
      const cardId = sanitizeDocId(card.id);
      const cardPath = `users/${uid}/cards/${cardId}`;
      const payload = {
        id: cardId,
        ownerId: uid,
        type: card.type,
        title: extractCardTitle(card),
        data: serializeCardData(card),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        // Avoid overwriting immutable createdAt on existing cards by checking local cache first
        const exists = cloudCards.some((c) => sanitizeDocId(c.id) === cardId);
        if (exists) {
          await updateDoc(doc(db, "users", uid, "cards", cardId), {
            title: payload.title,
            data: payload.data,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, "users", uid, "cards", cardId), payload);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, cardPath);
      }
    },
    [cloudCards, user]
  );

  const deleteCardFromCloud = useCallback(
    async (cardIdRaw: string) => {
      if (!user) return;
      const uid = sanitizeDocId(user.uid);
      const cardId = sanitizeDocId(cardIdRaw);
      const cardPath = `users/${uid}/cards/${cardId}`;
      try {
        await deleteDoc(doc(db, "users", uid, "cards", cardId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, cardPath);
      }
    },
    [user]
  );

  const saveTranscriptToCloud = useCallback(
    async (entry: TranscriptEntry) => {
      if (!user || !entry.text.trim()) return;
      const uid = sanitizeDocId(user.uid);
      const entryId = sanitizeDocId(entry.id);
      const entryPath = `users/${uid}/transcripts/${entryId}`;
      try {
        await setDoc(doc(db, "users", uid, "transcripts", entryId), {
          id: entryId,
          ownerId: uid,
          speaker: entry.speaker,
          text: entry.text.slice(0, 8000),
          timestamp: entry.timestamp,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, entryPath);
      }
    },
    [user]
  );

  const clearCloudTranscripts = useCallback(async () => {
    if (!user || cloudTranscripts.length === 0) return;
    const uid = sanitizeDocId(user.uid);
    const batch = writeBatch(db);
    for (const item of cloudTranscripts) {
      batch.delete(doc(db, "users", uid, "transcripts", sanitizeDocId(item.id)));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}/transcripts`);
    }
  }, [cloudTranscripts, user]);

  const value = useMemo<FirebaseContextValue>(
    () => ({
      user,
      authReady,
      signingIn,
      workspaceToken,
      profile,
      cloudCards,
      cloudTranscripts,
      cloudLoaded,
      signInWithGoogle,
      connectWorkspace,
      clearWorkspaceToken,
      signOutUser,
      updateProfilePrefs,
      saveCardToCloud,
      deleteCardFromCloud,
      saveTranscriptToCloud,
      clearCloudTranscripts,
    }),
    [
      authReady,
      clearCloudTranscripts,
      clearWorkspaceToken,
      cloudCards,
      cloudLoaded,
      cloudTranscripts,
      connectWorkspace,
      deleteCardFromCloud,
      profile,
      saveCardToCloud,
      saveTranscriptToCloud,
      signInWithGoogle,
      signOutUser,
      signingIn,
      updateProfilePrefs,
      user,
      workspaceToken,
    ]
  );

  return (
    <FirebaseContext.Provider value={value}>{children}</FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error("useFirebase must be used inside a FirebaseProvider.");
  }
  return ctx;
}
