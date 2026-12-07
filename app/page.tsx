MyFriendCode(restoredFc);
localStorage.setItem('wap_my_friend_code_v1', restoredFc);
}
if (nextName) {
restoredUserName = String(nextName);
setUserName(restoredUserName);
}
if (typeof nextNick === 'string') {
restoredNickname = nextNick;
setNickname(restoredNickname);
} else if (nextName && !nickname) {
restoredNickname = String(nextName);
setNickname(restoredNickname);
}
if (typeof nextBio === 'string') {
restoredBio = nextBio;
setUserBio(restoredBio);
}
if (typeof nextAvatar === 'string') {
restoredAvatar = nextAvatar;
setUserAvatar(restoredAvatar);
}
if (nextLang) setUserLangCode(String(nextLang));
if (nextCountry && COUNTRIES[String(nextCountry)]) {
setUserCountry(String(nextCountry));
}
if (nextTheme) setMapTheme(nextTheme as MapThemeType);
}

```
  const restoredSpots = Array.isArray(parsed.s) ? parsed.s : parsed.spots;
  if (Array.isArray(restoredSpots) && restoredSpots.length > 0) {
    setSpots(restoredSpots);
    localStorage.setItem('wap_local_spots_v13', JSON.stringify(restoredSpots));
    if (supabase) {
      for (const sp of restoredSpots) {
        try {
          await supabase.from('spots').upsert(spotToSupabaseRow(sp), { onConflict: 'id' });
        } catch {}
      }
    }
  }

  const restoredFriends = Array.isArray(parsed.f) ? parsed.f : parsed.friendsList;
  if (Array.isArray(restoredFriends)) {
    setFriendsList(restoredFriends);
    localStorage.setItem('wap_friends_v13', JSON.stringify(restoredFriends));
  }

  const restoredLikes = Array.isArray(parsed.l) ? parsed.l : parsed.likedSpotIds;
  if (Array.isArray(restoredLikes)) {
    setLikedSpotIds(restoredLikes);
  }

  const restoredBlocks = Array.isArray(parsed.b) ? parsed.b : parsed.blockedUsers;
  if (Array.isArray(restoredBlocks)) {
    setBlockedUsers(restoredBlocks);
  }

  if (restoredUserName.trim()) {
    await registerSelfFriendDirectory(
      restoredUid,
      restoredFc,
      restoredUserName.trim(),
      (restoredNickname || restoredUserName).trim(),
      restoredBio,
      restoredAvatar
    );
  }

  localStorage.setItem('wap_onboarded_v1', 'true');
  setIsOnboarding(false);
  setIsTransferModalOpen(false);
  setRestoreCodeInput('');
  showToast('✅ データを復元しました！機種変更・再インストール後も引き継がれます。');
} catch {
  showWarning('⚠️ 引き継ぎコードを読み込めませんでした。コピーしたコードが途切れていないか確認してください。');
}

```

};

const syncSpotToSupabase = async (spot: Spot): Promise => {
if (!supabase) return false;
try {
const { error } = await supabase
.from('spots')
.upsert(spotToSupabaseRow(spot), { onConflict: 'id' });
if (!error) {
return true;
}
console.log('Supabase spot upsert fallback:', error.message);
} catch (err) {
console.log('Supabase spot sync error:', err);
}
return false;
};

const registerSelfFriendDirectory = async (
uid: string,
fCode: string,
uName: string,
nickNameVal: string,
uBio: string,
uAvatar: string
) => {
const cleanUserName = (uName || '').trim();
const cleanNickname = (nickNameVal || cleanUserName).trim();
if (!supabase || !uid || !fCode || !cleanUserName) return;

```
const payload: Record<string, any> = {
  id: `self_${uid}`,
  owner_user_id: uid,
  owner_user_name: cleanUserName,
  owner_friend_code: fCode,
  friend_user_id: uid,
  friend_name: cleanNickname,
  friend_code: fCode,
  friend_avatar: uAvatar || '',
  friend_bio: uBio || '',
  posts_count: 0,
  status: 'accepted',
};

try {
  const { error } = await supabase.from('friends').upsert(
    { ...payload, friend_user_name: cleanUserName },
    { onConflict: 'id' }
  );
  if (error) {
    await supabase.from('friends').upsert(payload, { onConflict: 'id' });
  }
} catch {}

```

};

const fetchFriendsFromSupabase = async (uid: string, fCode: string) => {
if (!supabase || !uid) return;
const normMyCode = normalizeFriendCode(fCode);

```
try {
  const takenSet = new Set<string>();
  const { data: allRows, error: allErr } = await supabase
    .from('friends')
    .select('*')
    .limit(500);

  if (!allErr && Array.isArray(allRows)) {
    allRows.forEach((row: any) => {
      const isSelfRow =
        row.owner_user_id === uid ||
        row.friend_user_id === uid ||
        (normMyCode &&
          (normalizeFriendCode(row.owner_friend_code || '') === normMyCode ||
            normalizeFriendCode(row.friend_code || '') === normMyCode));
      if (!isSelfRow) {
        if (row.owner_user_name) {
          takenSet.add(String(row.owner_user_name).trim().normalize('NFKC').toLowerCase());
        }
        if (row.friend_user_name) {
          takenSet.add(String(row.friend_user_name).trim().normalize('NFKC').toLowerCase());
        }
        if (row.friend_name) {
          takenSet.add(String(row.friend_name).trim().normalize('NFKC').toLowerCase());
        }
      }
    });
    setRemoteTakenUserNames(takenSet);
  }

  const orFilterParts = [`owner_user_id.eq.${uid}`];
  if (normMyCode) {
    orFilterParts.push(`owner_friend_code.eq.${normMyCode}`);
  }

  const { data, error } = await supabase
    .from('friends')
    .select('*')
    .or(orFilterParts.join(','));

  if (!error && Array.isArray(data)) {
    const mapped: FriendUser[] = data
      .filter((row: any) => {
        if (String(row.id || '').startsWith('self_')) return false;
        const sameUid = row.friend_user_id && row.friend_user_id === uid;
        const sameCode =
          normMyCode && normalizeFriendCode(row.friend_code || '') === normMyCode;
        return !sameUid && !sameCode;
      })
      .map((row: any) => {
        const rawStatus = String(row.status || 'accepted');
        const normalizedStatus: FriendRelationStatus =
          rawStatus === 'pending_sent' || rawStatus === 'pending_received'
            ? rawStatus
            : 'accepted';
        const normCode = normalizeFriendCode(row.friend_code || '');
        return {
          id: row.id || `f_${normCode || row.friend_name || Date.now()}`,
          userId: row.friend_user_id || '',
          friendCode: normCode,
          name: row.friend_name || row.friend_user_name || normCode || 'フレンド',
          userName: row.friend_user_name || '',
          avatar: row.friend_avatar || '',
          bio: row.friend_bio || 'QR・フレンドコードで追加',
          postsCount: Number(row.posts_count || 0),
          status: normalizedStatus,
        };
      });

    setFriendsList((prev) => {
      const byKey = new Map<string, FriendUser>();
      prev.forEach((f) => {
        const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
        byKey.set(key, f);
      });
      mapped.forEach((f) => {
        const key = normalizeFriendCode(f.friendCode) || f.userId || f.name;
        byKey.set(key, f);
      });
      return Array.from(byKey.values());
    });
  }
} catch {}

```

};

const flushPendingSpotsQueue = async () => {
if (!supabase || typeof window === 'undefined') return;
try {
const rawQueue = localStorage.getItem('wap_pending_spots_queue_v1');
if (!rawQueue) return;
const queue = JSON.parse(rawQueue);
if (!Array.isArray(queue) || queue.length === 0) return;

```
  const { error } = await supabase.from('spots').upsert(queue, { onConflict: 'id' });
  if (!error) {
    localStorage.removeItem('wap_pending_spots_queue_v1');
  }
} catch {}

```

};

const flushPendingReportsQueue = async () => {
if (!supabase || typeof window === 'undefined') return;
try {
const rawQueue = localStorage.getItem('wap_pending_reports_queue_v1');
if (!rawQueue) return;
const queue = JSON.parse(rawQueue);
if (!Array.isArray(queue) || queue.length === 0) return;

```
  const { error } = await supabase.from('reports').insert(queue);
  if (!error) {
    localStorage.removeItem('wap_pending_reports_queue_v1');
  }
} catch {}

```

};

useEffect(() => {
setIsClient(true);
let storedDeviceUserId = localStorage.getItem('wap_device_user_id_v1');
if (!storedDeviceUserId) {
storedDeviceUserId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
localStorage.setItem('wap_device_user_id_v1', storedDeviceUserId);
}
setCurrentUserId(storedDeviceUserId);

```
let storedFriendCode = localStorage.getItem('wap_my_friend_code_v1');
if (!storedFriendCode) {
  storedFriendCode = generateFriendCode();
  localStorage.setItem('wap_my_friend_code_v1', storedFriendCode);
}
setMyFriendCode(storedFriendCode);

const hasCompleted = localStorage.getItem('wap_onboarded_v1');
if (hasCompleted) {
  setIsOnboarding(false);
}

try {
  const savedBlocked = localStorage.getItem('wap_blocked_users_v1');
  if (savedBlocked) {
    const parsed = JSON.parse(savedBlocked);
    if (Array.isArray(parsed)) setBlockedUsers(parsed);
  }
  const savedReported = localStorage.getItem('wap_reported_spots_v1');
  if (savedReported) {
    const parsed = JSON.parse(savedReported);
    if (Array.isArray(parsed)) setReportedSpotIds(parsed);
  }
  const savedReportedComments = localStorage.getItem('wap_reported_comments_v1');
  if (savedReportedComments) {
    const parsed = JSON.parse(savedReportedComments);
    if (Array.isArray(parsed)) setReportedCommentIds(parsed);
  }
} catch {}

fetchFriendsFromSupabase(storedDeviceUserId, storedFriendCode);

if (typeof navigator !== 'undefined' && navigator.onLine === false) {
  setIsOffline(true);
  setNetworkErrorNotice('現在オフラインです。電波の良い場所で再試行してください。');
}

const handleOnline = () => {
  setIsOffline(false);
  setNetworkErrorNotice(null);
  flushPendingSpotsQueue();
  flushPendingReportsQueue();
  if (storedDeviceUserId && storedFriendCode) {
    if (userName.trim()) {
      registerSelfFriendDirectory(
        storedDeviceUserId,
        storedFriendCode,
        userName.trim(),
        (nickname || userName).trim(),
        userBio,
        userAvatar
      );
    }
    fetchFriendsFromSupabase(storedDeviceUserId, storedFriendCode);
  }
};

const handleOffline = () => {
  setIsOffline(true);
  setNetworkErrorNotice('現在オフラインです。通信環境を確認して再試行してください。');
};

window.addEventListener('online', handleOnline);
window.addEventListener('offline', handleOffline);
return () => {
  window.removeEventListener('online', handleOnline);
  window.removeEventListener('offline', handleOffline);
};

```

}, []);

useEffect(() => {
if (!isClient) return;
if (currentTab === 'profile') {
if (userName.trim()) {
registerSelfFriendDirectory(
currentUserId,
myFriendCode,
userName.trim(),
(nickname || userName).trim(),
userBio,
userAvatar
);
}
fetchFriendsFromSupabase(currentUserId, myFriendCode);
}
}, [currentTab, isClient]);

useEffect(() => {
if (!isClient) return;
try {
localStorage.setItem('wap_blocked_users_v1', JSON.stringify(blockedUsers));
} catch {}
}, [blockedUsers, isClient]);

useEffect(() => {
if (!isClient) return;
try {
localStorage.setItem('wap_reported_spots_v1', JSON.stringify(reportedSpotIds));
} catch {}
}, [reportedSpotIds, isClient]);

useEffect(() => {
if (!isClient) return;
try {
localStorage.setItem('wap_reported_comments_v1', JSON.stringify(reportedCommentIds));
} catch {}
}, [reportedCommentIds, isClient]);

useEffect(() => {
const conf = COUNTRIES[userCountry];
if (conf) {
setCurrentMapCenter([conf.lat, conf.lon]);
setCurrentMapZoom(conf.zoom);
setTargetCenter([conf.lat, conf.lon]);
setTargetZoom(conf.zoom);
}
}, [userCountry]);

const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
const [activeMediaIndex, setActiveMediaIndex] = useState(0);

const [profileSubTab, setProfileSubTab] = useState<'posts' | 'timeline' | 'saved' | 'badges' | 'friends'>('posts');

const [newCommentText, setNewCommentText] = useState('');
const [warningMessage, setWarningMessage] = useState<string | null>(null);

const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
const [currentUploadIndex, setCurrentUploadIndex] = useState(0);

const [separateCaptionsMode, setSeparateCaptionsMode] = useState(false);

const [postCategory, setPostCategory] = useState('view');
const [selectedScopes, setSelectedScopes] = useState<DisplayScope[]>(['world', 'friends', 'my']);
const [addressSearchQuery, setAddressSearchQuery] = useState('');
const [addressSuggestions, setAddressSuggestions] = useState<PlaceSuggestion[]>([]);
const [manualLat, setManualLat] = useState('');
const [manualLon, setManualLon] = useState('');
const [isSubmitting, setIsSubmitting] = useState(false);

const [previewScale, setPreviewScale] = useState(1);
const [previewOffset, setPreviewOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
const previewBoxRef = useRef(null);
const isDraggingRef = useRef(false);
const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
const initialPinchDistRef = useRef<number | null>(null);
const initialScaleRef = useRef(1);

const [isSettingsOpen, setIsSettingsOpen] = useState(false);
const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
const [isEulaModalOpen, setIsEulaModalOpen] = useState(false);
const [isGuideModalOpen, setIsGuideModalOpen] = useState(false);
const [toastMessage, setToastMessage] = useState<string | null>(null);

const [translatedDescriptions, setTranslatedDescriptions] = useState<Record<string, string>>({});

const exportRef = useRef(null);
const profileAvatarInputRef = useRef(null);
const onboardingAvatarInputRef = useRef(null);
const appendMoreMediaInputRef = useRef(null);

const showToast = (msg: string) => {
if (toastTimerRef.current) {
clearTimeout(toastTimerRef.current);
toastTimerRef.current = null;
}
setToastMessage(msg);
toastTimerRef.current = setTimeout(() => {
setToastMessage(null);
toastTimerRef.current = null;
}, 3000);
};

const showWarning = (msg: string) => {
if (warningTimerRef.current) {
clearTimeout(warningTimerRef.current);
warningTimerRef.current = null;
}
setWarningMessage(msg);
warningTimerRef.current = setTimeout(() => {
setWarningMessage(null);
warningTimerRef.current = null;
}, 3200);
};

useEffect(() => {
return () => {
if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
};
}, []);

const handleSelectLanguageWithNotice = (nextLangCode: string) => {
setUserLangCode(nextLangCode);
const langInfo = LANGUAGES[nextLangCode];
if (langInfo) {
showToast(`🌐 表示言語を「${langInfo.nativeName}」に変更しました`);
}
};

const getSpotDistanceBadgeText = (spot: Spot): string => {
if (!userGpsCoords) return '';
const [refLat, refLon] = userGpsCoords;
const km = calculateDistanceKm(refLat, refLon, spot.lat, spot.lon);
const distStr = formatDistanceLabel(km);
if (!distStr) return '';
return `現在地から約${distStr}`;
};

const handleAddFriendByCode = async (rawInput: string) => {
if (isAddingFriend) return;
const parsedQr = parseFriendQrPayload(rawInput);
const normalizedCode = parsedQr.code;

```
if (!normalizedCode || !/^WAP-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizedCode)) {
  showWarning('⚠️ 有効なQRコードまたはフレンドコード（例: WAP-ABCD-1234）を入力・読み取りしてください。');
  return;
}

if (normalizedCode === myFriendCode) {
  showWarning('⚠️ 自分自身のQRコード・フレンドコードは申請できません。');
  return;
}

const existingRelation = friendsList.find(
  (f) => normalizeFriendCode(f.friendCode) === normalizedCode
);
if (existingRelation) {
  if ((existingRelation.status || 'accepted') === 'accepted') {
    showToast(`ℹ️ ${existingRelation.name}（${normalizedCode}）とは既にフレンドです`);
  } else if (existingRelation.status === 'pending_sent') {
    showToast(`⏳ ${existingRelation.name}（${normalizedCode}）へは既にフレンド申請中です（相手の承認待ち）`);
  } else if (existingRelation.status === 'pending_received') {
    showToast(`📩 ${existingRelation.name}（${normalizedCode}）から申請が届いています。マイページの「承認する」を押してください`);
  }
  setManualFriendCodeInput('');
  setIsScanQrOpen(false);
  return;
}

setIsAddingFriend(true);
try {
  let targetUserId = parsedQr.userId;
  let targetUserName = parsedQr.name || normalizedCode;
  let targetAvatar = '';
  let targetBio = 'フレンド申請中のユーザー';
  let targetPostsCount = 0;

  if (supabase) {
    try {
      const { data } = await supabase
        .from('friends')
        .select('*')
        .or(`owner_friend_code.eq.${normalizedCode},friend_code.eq.${normalizedCode}`)
        .limit(5);

      if (Array.isArray(data) && data.length > 0) {
        const ownerRow = data.find((r: any) => normalizeFriendCode(r.owner_friend_code || '') === normalizedCode) || data[0];
        if (normalizeFriendCode(ownerRow.owner_friend_code || '') === normalizedCode) {
          targetUserId = ownerRow.owner_user_id || targetUserId;
          targetUserName = ownerRow.friend_name || ownerRow.owner_user_name || targetUserName;
          targetAvatar = ownerRow.friend_avatar || '';
          targetBio = ownerRow.friend_bio || targetBio;
          targetPostsCount = Number(ownerRow.posts_count || 0);
        } else {
          targetUserId = ownerRow.friend_user_id || targetUserId;
          targetUserName = ownerRow.friend_name || targetUserName;
          targetAvatar = ownerRow.friend_avatar || '';
          targetBio = ownerRow.friend_bio || targetBio;
          targetPostsCount = Number(ownerRow.posts_count || 0);
        }
      }

      const { error: statusUpsertErr } = await supabase.from('friends').upsert(
        [
          {
            id: `${currentUserId}_${normalizedCode}`,
            owner_user_id: currentUserId,
            owner_user_name: userName || displayName,
            owner_friend_code: myFriendCode,
            friend_user_id: targetUserId,
            friend_name: targetUserName,
            friend_code: normalizedCode,
            friend_avatar: targetAvatar,
            friend_bio: targetBio,
            posts_count: targetPostsCount,
            status: 'pending_sent',
          },
          {
            id: `${targetUserId || normalizedCode}_${myFriendCode}`,
            owner_user_id: targetUserId || normalizedCode,
            owner_user_name: targetUserName,
            owner_friend_code: normalizedCode,
            friend_user_id: currentUserId,
            friend_name: displayName,
            friend_code: myFriendCode,
            friend_avatar: userAvatar || '',
            friend_bio: userBio || '',
            posts_count: mySpots.length,
            status: 'pending_received',
          },
        ],
        { onConflict: 'id' }
      );

      if (statusUpsertErr) {
        await supabase.from('friends').upsert(
          [
            {
              id: `${currentUserId}_${normalizedCode}`,
              owner_user_id: currentUserId,
              owner_user_name: userName || displayName,
              owner_friend_code: myFriendCode,
              friend_user_id: targetUserId,
              friend_name: targetUserName,
              friend_code: normalizedCode,
              friend_avatar: targetAvatar,
              friend_bio: targetBio,
              posts_count: targetPostsCount,
            },
            {
              id: `${targetUserId || normalizedCode}_${myFriendCode}`,
              owner_user_id: targetUserId || normalizedCode,
              owner_user_name: targetUserName,
              owner_friend_code: normalizedCode,
              friend_user_id: currentUserId,
              friend_name: displayName,
              friend_code: myFriendCode,
              friend_avatar: userAvatar || '',
              friend_bio: userBio || '',
              posts_count: mySpots.length,
            },
          ],
          { onConflict: 'id' }
        );
      }
    } catch (err) {
      console.log('Supabase friend request fallback:', err);
    }
  }

  const matchedSpotsCount = spots.filter(
    (s) => (targetUserId && s.userId === targetUserId) || (targetUserName && s.userName === targetUserName)
  ).length;

  setFriendsList((prev) => [
    ...prev,
    {
      id: `${currentUserId}_${normalizedCode}`,
      userId: targetUserId,
      friendCode: normalizedCode,
      name: targetUserName,
      avatar: targetAvatar,
      bio: targetBio,
      postsCount: matchedSpotsCount || targetPostsCount,
      status: 'pending_sent',
    },
  ]);

  setManualFriendCodeInput('');
  setIsScanQrOpen(false);
  showToast(`📨 ${targetUserName}（${normalizedCode}）へフレンド申請を送りました！相手の承認をお待ちください`);
} finally {
  setIsAddingFriend(false);
}

```

};

const handleApproveFriendRequest = async (target: FriendUser) => {
const normalizedCode = normalizeFriendCode(target.friendCode);
setFriendsList((prev) =>
prev.map((f) =>
normalizeFriendCode(f.friendCode) === normalizedCode || f.id === target.id
? { ...f, status: 'accepted' }
: f
)
);

```
if (supabase) {
  try {
    await supabase
      .from('friends')
      .update({ status: 'accepted' })
      .or(
        `id.eq.${target.id},and(owner_friend_code.eq.${myFriendCode},friend_code.eq.${normalizedCode}),and(owner_friend_code.eq.${normalizedCode},friend_code.eq.${myFriendCode})`
      );
  } catch {}
}

showToast(`🎉 ${target.name}さんのフレンド申請を承認しました！🤝`);

```

};

const handleCancelOrDeclineFriendRequest = async (target: FriendUser, isSentByMe: boolean) => {
const confirmMsg = isSentByMe
? `「${target.name}（${target.friendCode}）」へのフレンド申請を取り消しますか？`
: `「${target.name}（${target.friendCode}）」からのフレンド申請を拒否して削除しますか？`;
if (!window.confirm(confirmMsg)) return;

```
const normalizedCode = normalizeFriendCode(target.friendCode);
setFriendsList((prev) =>
  prev.filter(
    (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
  )
);

if (supabase) {
  try {
    await supabase
      .from('friends')
      .delete()
      .or(
        `id.eq.${target.id},and(owner_friend_code.eq.${myFriendCode},friend_code.eq.${normalizedCode}),and(owner_friend_code.eq.${normalizedCode},friend_code.eq.${myFriendCode})`
      );
  } catch {}
}

showToast(isSentByMe ? 'フレンド申請を取り消しました' : 'フレンド申請を拒否しました');

```

};

const handleRemoveFriendWithConfirm = async (target: FriendUser) => {
const confirmed = window.confirm(
`⚠️ 再確認：「${target.name}（${target.friendCode}）」をフレンドから消去しますか？\n\n消去するとお互いのフレンド一覧および「フレンド」マップから外れます。`
);
if (!confirmed) return;

```
const normalizedCode = normalizeFriendCode(target.friendCode);
setFriendsList((prev) =>
  prev.filter(
    (f) => f.id !== target.id && normalizeFriendCode(f.friendCode) !== normalizedCode
  )
);
if (selectedFriend && (selectedFriend.id === target.id || normalizeFriendCode(selectedFriend.friendCode) === normalizedCode)) {
  setSelectedFriend(null);
}

if (supabase) {
  try {
    await supabase
      .from('friends')
      .delete()
      .or(
        `id.eq.${target.id},and(owner_friend_code.eq.${myFriendCode},friend_code.eq.${normalizedCode}),and(owner_friend_code.eq.${normalizedCode},friend_code.eq.${myFriendCode})`
      );
  } catch {}
}

showToast(`🗑️ ${target.name}さんをフレンドから消去しました`);

```

};

const handleSaveProfileWithValidation = (closeModalOnSuccess: boolean): boolean => {
const checkBio = checkSpamAndInappropriateContent(userBio);
if (checkBio.isViolating) {
showWarning(checkBio.reason);
return false;
}

```
const nameValidation = validateUniqueUserName(
  userName,
  spots,
  friendsList,
  myOwnerIds,
  myFriendCode,
  remoteTakenUserNames
);
if (!nameValidation.ok) {
  showWarning(nameValidation.reason);
  return false;
}

const trimmedNick = nickname.trim().normalize('NFKC');
if (!trimmedNick) {
  showWarning('⚠️ ニックネーム（表示名）を入力してください。');
  return false;
}
if (trimmedNick.length > 20) {
  showWarning('⚠️ ニックネームは20文字以内で入力してください。');
  return false;
}
const nickCheck = checkSpamAndInappropriateContent(trimmedNick);
if (nickCheck.isViolating) {
  showWarning(nickCheck.reason);
  return false;
}

setUserName(nameValidation.normalizedName);
setNickname(trimmedNick);
registerSelfFriendDirectory(
  currentUserId,
  myFriendCode,
  nameValidation.normalizedName,
  trimmedNick,
  userBio,
  userAvatar
);
if (closeModalOnSuccess) {
  setIsEditProfileOpen(false);
  showToast('✨ プロフィールを更新しました！');
}
return true;

```

};

const isSpotVisibleForUser = (s: Spot) => {
if (deletedSpotIds.includes(s.id)) return false;
if (deletedUserIds.includes(s.userId)) return false;
if (blockedUsers.includes(s.userId) || blockedUsers.includes(s.userName)) return false;
if (reportedSpotIds.includes(s.id)) return false;
if ((s.reportCount || 0) >= AUTO_HIDE_REPORT_THRESHOLD) return false;
return true;
};

const isCommentVisibleForUser = (c: CommentItem) => {
if (reportedCommentIds.includes(c.id)) return false;
if (c.userId && (blockedUsers.includes(c.userId) || deletedUserIds.includes(c.userId))) return false;
if (c.userName && blockedUsers.includes(c.userName)) return false;
return true;
};

const resetPreviewToSafeCenter = () => {
setPreviewScale(1);
setPreviewOffset({ x: 0, y: 0 });
};

const applySafePreviewMove = (nextScale: number, rawOffset: { x: number; y: number }) => {
const rect = previewBoxRef.current?.getBoundingClientRect();
const w = rect?.width || 360;
const h = rect?.height || 250;
const clamped = clampPreviewTransform(nextScale, rawOffset, w, h);
setPreviewScale(clamped.scale);
setPreviewOffset(clamped.offset);
};

const handleStepCalendarMonth = (delta: number) => {
const targetDate = new Date(calendarYear, calendarMonth - 1 + delta, 1);
setCalendarYear(targetDate.getFullYear());
setCalendarMonth(targetDate.getMonth() + 1);
};

const sortedAndFilteredMultiPosts = useMemo(() => {
const kw = multiPostSearchKeyword.trim().toLowerCase();

```
const baseSorted = [...multiPostsList]
  .filter((s) => isSpotVisibleForUser(s))
  .sort((a, b) => {
    if (multiPostSortType === 'likes') {
      return (b.savedCount || 0) - (a.savedCount || 0);
    }
    if (multiPostSortType === 'views') {
      return (b.viewsCount || 0) - (a.viewsCount || 0);
    }
    return b.id.localeCompare(a.id);
  });

if (!kw) return baseSorted;

const isMatch = (s: Spot) => {
  const titleHit = (s.title || '').toLowerCase().includes(kw);
  const descHit = (s.description || '').toLowerCase().includes(kw);
  const userHit = (s.userName || '').toLowerCase().includes(kw);
  const tagHit = (s.tags || []).some((tag) => tag.toLowerCase().includes(kw.replace(/^#/, '')));
  const seasonalHit = inferSpotSeasonalTags(s).some((st) => st.toLowerCase().includes(kw));
  return titleHit || descHit || userHit || tagHit || seasonalHit;
};

const matched = baseSorted.filter(isMatch);
const unmatched = baseSorted.filter((s) => !isMatch(s));
return [...matched, ...unmatched];

```

}, [multiPostsList, multiPostSearchKeyword, multiPostSortType, blockedUsers, reportedSpotIds, deletedSpotIds, deletedUserIds]);

useEffect(() => {
if (spots.length > 0) {
try {
localStorage.setItem('wap_local_spots_v13', JSON.stringify(spots));
} catch {}
} else if (isClient) {
try {
localStorage.removeItem('wap_local_spots_v13');
} catch {}
}
}, [spots, isClient]);

useEffect(() => {
try {
localStorage.setItem('wap_friends_v13', JSON.stringify(friendsList));
} catch {}
}, [friendsList]);

useEffect(() => {
if (typeof window === 'undefined') return;

```
const preventDefaultTouch = (e: TouchEvent) => {
  if (currentTab !== 'map') {
    const target = e.target as HTMLElement;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.closest('button') || target.closest('nav') || target.closest('form') || target.closest('.scrollable-content'))) {
      return;
    }
    e.preventDefault();
  }
};

const preventGesture = (e: Event) => {
  if (currentTab !== 'map') {
    e.preventDefault();
  }
};

document.addEventListener('touchstart', preventDefaultTouch, { passive: false });
document.addEventListener('touchmove', preventDefaultTouch, { passive: false });
document.addEventListener('gesturestart', preventGesture);
document.addEventListener('gesturechange', preventGesture);

return () => {
  document.removeEventListener('touchstart', preventDefaultTouch);
  document.removeEventListener('touchmove', preventDefaultTouch);
  document.removeEventListener('gesturestart', preventGesture);
  document.removeEventListener('gesturechange', preventGesture);
};

```

}, [currentTab]);

const fetchSpots = async (forceReplaceFromCloud = false): Promise => {
if (!supabase) return false;
if (typeof navigator !== 'undefined' && navigator.onLine === false) {
setIsOffline(true);
setNetworkErrorNotice('現在オフラインです。電波の良い場所で再試行してください。');
return false;
}
try {
await flushPendingSpotsQueue();
await flushPendingReportsQueue();
const fetchPromise = supabase.from('spots').select('*').order('created_at', { ascending: false });
const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 8000));
const res: any = await Promise.race([fetchPromise, timeoutPromise]);

```
  if (res && !res.error && Array.isArray(res.data)) {
    setIsOffline(false);
    setNetworkErrorNotice(null);
    const dbSpots: Spot[] = res.data
      .filter(
        (d: any) =>
          !deletedSpotIds.includes(d.id) &&
          !deletedUserIds.includes(d.user_id) &&
          (d.report_count || 0) < AUTO_HIDE_REPORT_THRESHOLD
      )
      .map((d: any) => ({
        id: d.id,
        userId: d.user_id,
        userName: d.user_name,
        userAvatar: d.user_avatar,
        isOfficial: d.is_official,
        isFeatured: d.is_featured,
        isFirstExplorer: d.is_first_explorer,
        viewsCount: d.views_count || 1,
        savedCount: d.saved_count || 0,
        title: d.title,
        description: d.description || '',
        fileName: d.file_name || 'image.jpg',
        fileUrl: d.file_url,
        thumbUrl: d.thumb_url || d.file_url,
        fileType: d.file_type || 'image',
        mediaList: d.media_list || [{ fileUrl: d.file_url, thumbUrl: d.thumb_url || d.file_url, fileType: d.file_type || 'image', fileName: d.file_name || 'image.jpg', createdAt: d.created_at ? formatZeroPaddedDate(new Date(d.created_at)) : formatZeroPaddedDate(new Date()) }],
        lat: Number(d.lat),
        lon: Number(d.lon),
        countryCode: d.country_code || 'JP',
        cityName: d.city_name || '日本',
        category: d.category || 'view',
        scopes: d.scopes || ['world', 'friends', 'my'],
        hasParking: d.has_parking || false,
        isPetFriendly: d.is_pet_friendly || false,
        tags: d.tags || extractHashtags(d.description || ''),
        seasonalTags: d.seasonal_tags || [],
        season: d.season || undefined,
        comments: d.comments || [],
        reportCount: d.report_count || 0,
        createdAt: d.created_at ? formatZeroPaddedDate(new Date(d.created_at)) : formatZeroPaddedDate(new Date()),
      }));

    setSpots((prev) => {
      if (forceReplaceFromCloud) {
        const localOnlySpots = prev.filter(
          (s) =>
            isMyOwnedSpot(s) &&
            !dbSpots.some((dbItem) => dbItem.id === s.id) &&
            !deletedSpotIds.includes(s.id)
        );
        const merged = [...localOnlySpots, ...dbSpots];
        try {
          localStorage.setItem('wap_local_spots_v13', JSON.stringify(merged));
        } catch {}
        return merged;
      }

      if (dbSpots.length === 0) return prev;
      const map = new Map<string, Spot>();
      prev.forEach((s) => {
        if (!deletedSpotIds.includes(s.id) && !deletedUserIds.includes(s.userId)) {
          map.set(s.id, s);
        }
      });
      dbSpots.forEach((s) => {
        map.set(s.id, s);
      });
      const merged = Array.from(map.values());
      try {
        localStorage.setItem('wap_local_spots_v13', JSON.stringify(merged));
      } catch {}
      return merged;
    });
    return true;
  }
  return false;
} catch (err) {
  console.log('Supabase sync fallback used:', err);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setIsOffline(true);
    setNetworkErrorNotice('現在オフラインです。通信環境を確認して再試行してください。');
  } else {
    setNetworkErrorNotice('通信が不安定です。ローカルデータを表示中ですが、再試行できます。');
  }
  return false;
}

```

};

const handleHeaderLatestReload = async () => {
if (isRefreshingLatest) return;
setIsRefreshingLatest(true);
try {
const synced = await fetchSpots(true);
await fetchFriendsFromSupabase(currentUserId, myFriendCode);
if (synced) {
showToast('🔄 Supabaseから最新情報に更新しました');
} else {
showWarning('⚠️ 最新データの取得に失敗しました。通信状態を確認してください');
}
} finally {
setIsRefreshingLatest(false);
}
};

const handleRetryNetwork = async () => {
setIsRetryingNetwork(true);
const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
setIsOffline(!onlineNow);
await fetchSpots(true);
await fetchFriendsFromSupabase(currentUserId, myFriendCode);
if (mapSearchKeyword.trim() && !mapSearchKeyword.startsWith('#')) {
try {
const data = await searchPlacesByQuery(mapSearchKeyword);
setMapSearchSuggestions(data);
setNetworkErrorNotice(null);
} catch {
setNetworkErrorNotice('検索通信に失敗しました。電波の良い場所で再試行してください。');
}
} else if (onlineNow) {
setNetworkErrorNotice(null);
showToast('✅ 通信状態を確認しました');
} else {
setNetworkErrorNotice('まだオフライン状態です。電波やWi-Fiを確認してください。');
}
setIsRetryingNetwork(false);
};

useEffect(() => {
fetchSpots();
}, [deletedSpotIds, deletedUserIds]);

useEffect(() => {
if (!isScanQrOpen) {
if (html5QrCodeRef.current) {
const currentScanner = html5QrCodeRef.current;
html5QrCodeRef.current = null;
Promise.resolve(currentScanner.stop?.()).catch(() => {}).finally(() => {
try { currentScanner.clear?.(); } catch {}
});
}
return;
}

```
setScannerError('');
let isMounted = true;
const timer = setTimeout(async () => {
  try {
    const { Html5Qrcode } = await import('html5-qrcode');
    if (!isMounted || !scannerRef.current) return;

    const scannerId = `real-qr-reader-${Date.now()}`;
    scannerRef.current.innerHTML = `<div id="${scannerId}" style="width:100%; height:100%;"></div>`;

    const html5QrCode = new Html5Qrcode(scannerId);
    html5QrCodeRef.current = html5QrCode;

    await html5QrCode.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 180, height: 180 } },
      async (decodedText) => {
        if (!isMounted) return;
        try { await html5QrCode.stop(); } catch {}
        try { html5QrCode.clear(); } catch {}
        html5QrCodeRef.current = null;
        await handleAddFriendByCode(decodedText);
      },
      () => {}
    );
  } catch (err) {
    console.error('Camera scan init error:', err);
    if (isMounted) {
      setScannerError('⚠️ カメラのアクセス権が拒否されているか、ブラウザがサポートしていません。下のQR画像ファイル読み込み・フレンドコード手入力をご利用ください。');
    }
  }
}, 250);

return () => {
  isMounted = false;
  clearTimeout(timer);
  if (html5QrCodeRef.current) {
    const currentScanner = html5QrCodeRef.current;
    html5QrCodeRef.current = null;
    Promise.resolve(currentScanner.stop?.()).catch(() => {}).finally(() => {
      try { currentScanner.clear?.(); } catch {}
    });
  }
};

```

}, [isScanQrOpen]);

const handleMapMoveEnd = (center: [number, number], zoom: number) => {
setCurrentMapCenter(center);
setCurrentMapZoom(zoom);
setTargetCenter(null);
setTargetZoom(null);
};

const toggleCategoryFilter = (cat: ViewCategory) => {
setSelectedCategories((prev) => {
if (prev.includes(cat)) {
if (prev.length === 1) {
showToast('⚠️ 最低1つのモードを選択してください');
return prev;
}
return prev.filter((c) => c !== cat);
}
return [...prev, cat];
});
};

const toggleSeasonalFilterTag = (tagLabel: string) => {
setSelectedSeasonalTagLabels((prev) =>
prev.includes(tagLabel) ? prev.filter((item) => item !== tagLabel) : [...prev, tagLabel]
);
};

const togglePostSeasonalTag = (tagLabel: string) => {
setSelectedPostSeasonalTags((prev) =>
prev.includes(tagLabel) ? prev.filter((item) => item !== tagLabel) : [...prev, tagLabel]
);
};

const handleClearCategoryFilter = () => {
setSelectedCategories(ALL_MODES.map((m) => m.cat));
setFilterPetOk(false);
setFilterParkingOk(false);
setSelectedSeasonalTagLabels([]);
setShowOtherSeasons(false);
setActiveFilterSeason(currentCountrySeason);
showToast('✓ すべてのピンを表示します');
};

const searchPlacesByQuery = async (rawQuery: string): Promise<PlaceSuggestion[]> => {
const trimmed = rawQuery.trim();
if (!trimmed) return [];
if (typeof navigator !== 'undefined' && navigator.onLine === false) {
setIsOffline(true);
setNetworkErrorNotice('オフライン中のため地名検索ができません。再試行してください。');
throw new Error('offline');
}
const apiLang = userLangCode === 'zh_tw' ? 'zh-TW' : userLangCode;
const res = await fetch(
`[https://nominatim.openstreetmap.org/search?format=json&q=$](https://nominatim.openstreetmap.org/search?format=json&q=$){encodeURIComponent(trimmed)}&accept-language=${encodeURIComponent(apiLang)}&limit=8&addressdetails=1`
);
if (!res.ok) {
throw new Error('network error');
}
const data = await res.json();
setIsOffline(false);
setNetworkErrorNotice(null);
return Array.isArray(data) ? data : [];
};

useEffect(() => {
if (!mapSearchKeyword.trim() || mapSearchKeyword.startsWith('#')) {
setMapSearchSuggestions([]);
return;
}
const timer = setTimeout(async () => {
try {
const data = await searchPlacesByQuery(mapSearchKeyword);
setMapSearchSuggestions(data);
} catch {
setMapSearchSuggestions([]);
setNetworkErrorNotice('地名検索の通信に失敗しました。電波の良い場所で再試行してください。');
}
}, 300);
return () => clearTimeout(timer);
}, [mapSearchKeyword, userLangCode]);

const handleSelectMapSuggestion = (item: PlaceSuggestion) => {
const lat = parseFloat(item.lat);
const lon = parseFloat(item.lon);
setTargetCenter([lat, lon]);
setTargetZoom(14);
setMapSearchKeyword(item.display_name.split(',')[0]);
setMapSearchSuggestions([]);
showToast(`📍 ${item.display_name.split(',')[0]} へ移動しました`);
};

const handleJumpLocationSearch = async (e?: React.FormEvent) => {
if (e) e.preventDefault();
if (!mapSearchKeyword.trim()) return;

```
if (mapSearchKeyword.startsWith('#')) {
  showToast(`🏷️ タグ「${mapSearchKeyword}」で絞り込みました`);
  setMapSearchSuggestions([]);
  return;
}

if (mapSearchSuggestions.length > 0) {
  handleSelectMapSuggestion(mapSearchSuggestions[0]);
} else {
  setIsSearchingLocation(true);
  try {
    const data = await searchPlacesByQuery(mapSearchKeyword);
    if (data && data[0]) {
      handleSelectMapSuggestion(data[0]);
    } else {
      showToast('該当する場所が見つかりませんでした');
    }
  } catch {
    setNetworkErrorNotice('検索通信に失敗しました。通信環境を確認して再試行してください。');
    showToast('通信エラーが発生しました。再試行してください。');
  } finally {
    setIsSearchingLocation(false);
  }
}

```

};

useEffect(() => {
if (!addressSearchQuery.trim() || addressSearchQuery.startsWith('📍')) {
setAddressSuggestions([]);
return;
}
const timer = setTimeout(async () => {
try {
const data = await searchPlacesByQuery(addressSearchQuery);
setAddressSuggestions(data);
} catch {
setAddressSuggestions([]);
setNetworkErrorNotice('住所検索の通信に失敗しました。電波の良い場所で再試行してください。');
}
}, 300);
return () => clearTimeout(timer);
}, [addressSearchQuery, userLangCode]);

const handleSelectAddressSuggestion = (item: PlaceSuggestion) => {
const placeLabel = item.display_name.split(',')[0];
setManualLat(item.lat);
setManualLon(item.lon);
setAddressSearchQuery(`📍 ${placeLabel}`);
setAddressSuggestions([]);
showToast(`📍 位置を「${placeLabel}」に設定しました`);
};

const filteredCountries = useMemo(() => {
const groups: Record<string, [string, typeof COUNTRIES[string]][]> = {};
const q = countrySearchQuery.toLowerCase();

```
Object.entries(COUNTRIES).forEach(([code, c]) => {
  const nameJa = c.names.ja?.toLowerCase() || '';
  const nameEn = c.names.en?.toLowerCase() || '';
  const nameKo = c.names.ko?.toLowerCase() || '';
  const nameZh = c.names.zh?.toLowerCase() || '';

  const matches = code.toLowerCase().includes(q) || nameJa.includes(q) || nameEn.includes(q) || nameKo.includes(q) || nameZh.includes(q);
  if (matches) {
    if (!groups[c.region]) {
      groups[c.region] = [];
    }
    groups[c.region].push([code, c]);
  }
});
return groups;

```

}, [countrySearchQuery]);

const filteredSpots = useMemo(() => {
return spots.filter((s) => {
if (!isSpotVisibleForUser(s)) return false;
if (!selectedCategories.includes(s.category)) return false;

```
  if (filterPetOk) {
    const hasPetTag = s.tags?.some((tag) => tag.includes('ペット') || tag.toLowerCase().includes('pet'));
    const hasPetText = (s.title + s.description).includes('ペット');
    if (!s.isPetFriendly && !hasPetTag && !hasPetText) return false;
  }

  if (filterParkingOk) {
    const hasParkTag = s.tags?.some((tag) => tag.includes('駐車場') || tag.toLowerCase().includes('parking'));
    if (!s.hasParking && !hasParkTag) return false;
  }

  if (selectedSeasonalTagLabels.length > 0) {
    const spotSeasonTags = inferSpotSeasonalTags(s);
    const matchesSelectedTag = selectedSeasonalTagLabels.some((selectedLabel) =>
      spotSeasonTags.includes(selectedLabel)
    );
    if (!matchesSelectedTag) return false;
  }

  if (displayScope === 'friends') {
    const isMyPost = isMyOwnedSpot(s);
    const isFriendPost = acceptedFriends.some(
      (f) => (f.userId && f.userId === s.userId) || f.name === s.userName || f.id === s.userId
    );
    if (!isMyPost && !isFriendPost) return false;
  } else if (displayScope === 'my') {
    if (!isMyOwnedSpot(s)) return false;
  }

  if (mapSearchKeyword.trim()) {
    const kw = mapSearchKeyword.toLowerCase();
    if (kw.startsWith('#')) {
      const rawTag = kw.replace('#', '');
      return s.tags?.some((t) => t.toLowerCase().includes(rawTag)) || s.description.toLowerCase().includes(kw);
    }
    return s.title.toLowerCase().includes(kw) || s.description.toLowerCase().includes(kw) || s.cityName.toLowerCase().includes(kw);
  }
  return true;
});

```

}, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, selectedCategories, filterPetOk, filterParkingOk, selectedSeasonalTagLabels, displayScope, acceptedFriends, mapSearchKeyword, myOwnerIds, userName, nickname]);

const timelineSpots = useMemo(() => {
const validSpots = spots.filter((s) => isSpotVisibleForUser(s));
const baseCountrySpots = validSpots.filter(s => s.countryCode === userCountry);
const otherCountrySpots = validSpots.filter(s => s.countryCode !== userCountry);
const sortedSpots = [...baseCountrySpots, ...otherCountrySpots];

```
if (!timelineSearchKeyword.trim()) return sortedSpots;
const kw = timelineSearchKeyword.toLowerCase();
return sortedSpots.filter(s => {
  if (kw.startsWith('#')) {
    const rawTag = kw.replace('#', '');
    return s.tags?.some(t => t.toLowerCase().includes(rawTag)) || s.description.toLowerCase().includes(kw);
  }
  return s.title.toLowerCase().includes(kw) || s.description.toLowerCase().includes(kw) || s.cityName.toLowerCase().includes(kw);
});

```

}, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds, timelineSearchKeyword, userCountry]);

const rankingSpots = useMemo(() => {
return [...spots]
.filter((s) => isSpotVisibleForUser(s))
.sort((a, b) => ((b.savedCount || 0) * 3 + (b.viewsCount || 0)) - ((a.savedCount || 0) * 3 + (a.viewsCount || 0)));
}, [spots, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds]);

const mySpots = useMemo(
() => spots.filter((s) => isMyOwnedSpot(s) && isSpotVisibleForUser(s)),
[spots, myOwnerIds, userName, nickname, deletedSpotIds, deletedUserIds]
);
const savedSpots = useMemo(() => spots.filter((s) => likedSpotIds.includes(s.id) && isSpotVisibleForUser(s)), [spots, likedSpotIds, deletedSpotIds, deletedUserIds, blockedUsers, reportedSpotIds]);
const visitedCountryCount = useMemo(() => new Set(mySpots.map((s) => s.countryCode)).size, [mySpots]);
const totalMySavedCount = useMemo(() => mySpots.reduce((acc, cur) => acc + (cur.savedCount || 0), 0), [mySpots]);
const totalMyViewsCount = useMemo(() => mySpots.reduce((acc, cur) => acc + (cur.viewsCount || 0), 0), [mySpots]);
const userRank = useMemo(() => getUserTitle(mySpots.length, userLangCode), [mySpots.length, userLangCode]);

const monthlyLogSummary = useMemo(() => {
const prefix = `${calendarYear}/${String(calendarMonth).padStart(2, '0')}/`;
const matched = mySpots.filter((s) => {
if (getSpotPhotoDateKey(s).startsWith(prefix)) return true;
if (s.mediaList?.some((m) => normalizeDateKey(m.createdAt).startsWith(prefix))) return true;
return false;
});
const countries = new Set(matched.map((s) => s.countryCode));
return {
postCount: matched.length,
countryCount: countries.size,
};
}, [mySpots, calendarYear, calendarMonth]);

const handleMapDoubleTap = (lat: number, lon: number) => {
setTargetCenter([lat, lon]);
setTargetZoom(Math.min(currentMapZoom + 2.5, 17));
};

const handleStepZoomOut = () => {
if (currentMapZoom >= 12) {
setTargetCenter(currentMapCenter);
setTargetZoom(9);
showToast('🏙️ 都道府県レベルへ戻しました');
} else if (currentMapZoom >= 8) {
setTargetCenter(currentMapCenter);
setTargetZoom(6);
showToast('🗺️ 地方エリアへ戻しました');
} else if (currentMapZoom >= 4.5) {
const conf = COUNTRIES[userCountry] || COUNTRIES.JP;
setTargetCenter([conf.lat, conf.lon]);
setTargetZoom(conf.zoom);
showToast(`🇯🇵 ${getLocalizedLabelText(conf.names, userLangCode)} 全体へ戻しました`);
} else {
setTargetCenter([20.0, 0.0]);
setTargetZoom(3);
showToast('🌎 世界全体マップへ戻しました');
}
};

const handleCompleteOnboarding = () => {
const validProfile = handleSaveProfileWithValidation(false);
if (!validProfile) return;

```
localStorage.setItem('wap_onboarded_v1', 'true');
setIsOnboarding(false);
const target = COUNTRIES[userCountry] || COUNTRIES.JP;
setTargetCenter([target.lat, target.lon]);
setTargetZoom(target.zoom);
showToast(`🌍 ${getLocalizedLabelText(target.names, userLangCode)} へようこそ！`);

```

};

const handleAvatarFileSelect = async (e: React.ChangeEvent) => {
if (e.target.files && e.target.files[0]) {
const file = e.target.files[0];
const compressed = await compressImageToDataUrl(file, 320, 0.85);
const dataUrl = compressed || (await readFileAsPersistentDataUrl(file));
if (dataUrl) {
setUserAvatar(dataUrl);
if (userName.trim()) {
registerSelfFriendDirectory(
currentUserId,
myFriendCode,
userName.trim(),
displayName,
userBio,
dataUrl
);
}
showToast('🖼️ プロフィール写真を変更しました！');
}
}
};

const handleOpenSpot = (spot: Spot) => {
if (!isSpotVisibleForUser(spot)) return;
const nextSpot = { ...spot, viewsCount: spot.viewsCount + 1 };
setSpots(prev => prev.map(s => s.id === spot.id ? nextSpot : s));
setSelectedSpot(nextSpot);
setActiveMediaIndex(0);
syncSpotToSupabase(nextSpot);
};

const handleStartEditMySpot = (spot: Spot) => {
setEditingSpot(spot);
setEditTitle(spot.title || '');
setEditDescription(spot.description || '');
setEditCategory(spot.category);
setEditHasParking(Boolean(spot.hasParking));
setEditIsPetFriendly(Boolean(spot.isPetFriendly));
setEditSeasonalTags(inferSpotSeasonalTags(spot));
};

const handleSaveEditedSpot = () => {
if (!editingSpot) return;
const fallbackName = editingSpot.fileName?.replace(/.[^/.]+$/, '') || editingSpot.cityName || 'スポット記録';
const trimmedTitle = editTitle.trim() || fallbackName;
const trimmedDesc = editDescription.trim() || `${trimmedTitle} の旅の記録`;

```
const titleCheck = checkSpamAndInappropriateContent(trimmedTitle);
const descCheck = checkSpamAndInappropriateContent(trimmedDesc);
if (titleCheck.isViolating || descCheck.isViolating) {
  showWarning(titleCheck.reason || descCheck.reason);
  return;
}

const extractedTags = extractHashtags(trimmedDesc);
const mergedTags = Array.from(new Set([...extractedTags, ...editSeasonalTags]));

const updatedSpot: Spot = {
  ...editingSpot,
  title: trimmedTitle,
  description: trimmedDesc,
  category: editCategory,
  hasParking: editHasParking,
  isPetFriendly: editIsPetFriendly,
  seasonalTags: editSeasonalTags,
  tags: mergedTags,
  mediaList: editingSpot.mediaList?.map((m, idx) =>
    idx === 0 ? { ...m, title: trimmedTitle, description: trimmedDesc } : m
  ),
};

setSpots((prev) => prev.map((s) => (s.id === updatedSpot.id ? updatedSpot : s)));
if (selectedSpot?.id === updatedSpot.id) {
  setSelectedSpot(updatedSpot);
}
syncSpotToSupabase(updatedSpot);
setEditingSpot(null);
showToast('✏️ 投稿内容を更新しました！');

```

};

const handleDeleteMySpot = async (spotId: string) => {
if (!window.confirm('🗑️ この投稿を削除しますか？（マップと旅のログからも削除されます）')) return;
const target = spots.find((s) => s.id === spotId);

```
setDeletedSpotIds((prev) => {
  const next = Array.from(new Set([...prev, spotId]));
  try {
    localStorage.setItem('wap_deleted_spot_ids_v1', JSON.stringify(next));
  } catch {}
  return next;
});

setSpots((prev) => prev.filter((s) => s.id !== spotId));
setLikedSpotIds((prev) => prev.filter((id) => id !== spotId));
if (selectedSpot?.id === spotId) {
  setSelectedSpot(null);
}
if (target) {
  await deleteStorageMediaForSpots([target]);
}
if (supabase) {
  try {
    await supabase.from('spots').delete().eq('id', spotId);
  } catch {}
}
showToast('🗑️ 投稿を削除しました');

```

};

const handleDeleteAccountAndPosts = async () => {
if (isDeletingAccount) return;
if (!window.confirm('⚠️ 本当にアカウントおよびあなたのすべての投稿データを削除しますか？')) {
return;
}

```
setIsDeletingAccount(true);
showToast('🗑️ アカウントと投稿データを削除中...');

try {
  const ownSpots = spots.filter((s) => isMyOwnedSpot(s));
  const ownSpotIds = ownSpots.map((s) => s.id);
  const idsToBlock = Array.from(new Set(['me', currentUserId, ...ownSpots.map((s) => s.userId).filter(Boolean)]));

  setDeletedSpotIds((prev) => {
    const next = Array.from(new Set([...prev, ...ownSpotIds]));
    try {
      localStorage.setItem('wap_deleted_spot_ids_v1', JSON.stringify(next));
    } catch {}
    return next;
  });

  setDeletedUserIds((prev) => {
    const next = Array.from(new Set([...prev, ...idsToBlock]));
    try {
      localStorage.setItem('wap_deleted_user_ids_v1', JSON.stringify(next));
    } catch {}
    return next;
  });

  await deleteStorageMediaForSpots(ownSpots);

  if (supabase) {
    try {
      if (ownSpotIds.length > 0) {
        await supabase.from('spots').delete().in('id', ownSpotIds);
      }
      for (const uid of idsToBlock) {
        await supabase.from('spots').delete().eq('user_id', uid);
        await supabase.from('friends').delete().or(`owner_user_id.eq.${uid},friend_user_id.eq.${uid}`);
      }
      if (myFriendCode) {
        await supabase.from('friends').delete().or(`owner_friend_code.eq.${myFriendCode},friend_code.eq.${myFriendCode}`);
      }
      if (userName) {
        await supabase.from('spots').delete().eq('user_name', userName);
      }
      if (nickname) {
        await supabase.from('spots').delete().eq('user_name', nickname);
      }
    } catch (err) {
      console.log('Supabase account delete error:', err);
    }
  }

  const remainingSpots = spots.filter((s) => !isMyOwnedSpot(s));
  setSpots(remainingSpots);
  try {
    localStorage.setItem('wap_local_spots_v13', JSON.stringify(remainingSpots));
  } catch {}

  localStorage.removeItem('wap_pending_spots_queue_v1');
  localStorage.removeItem('wap_pending_reports_queue_v1');
  localStorage.removeItem('wap_friends_v13');
  localStorage.removeItem('wap_blocked_users_v1');
  localStorage.removeItem('wap_reported_spots_v1');
  localStorage.removeItem('wap_reported_comments_v1');
  localStorage.removeItem('wap_onboarded_v1');
  localStorage.removeItem('wap_device_user_id_v1');
  localStorage.removeItem('wap_my_friend_code_v1');

  const nextDeviceId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const nextFriendCode = generateFriendCode();
  localStorage.setItem('wap_device_user_id_v1', nextDeviceId);
  localStorage.setItem('wap_my_friend_code_v1', nextFriendCode);
  setCurrentUserId(nextDeviceId);
  setMyFriendCode(nextFriendCode);
  setUserName('');
  setNickname('');
  setUserBio('世界中を旅して記録中 🌏✈️');
  setUserAvatar('');
  setFriendsList([]);
  setLikedSpotIds([]);
  setBlockedUsers([]);
  setReportedSpotIds([]);
  setReportedCommentIds([]);
  setSelectedSpot(null);
  setIsSettingsOpen(false);
  setOnboardingStep(1);
  setEulaChecked(false);
  setHasScrolledToBottom(false);
  setIsOnboarding(true);

  showToast('🗑️ アカウントと投稿データを削除しました');
} finally {
  setIsDeletingAccount(false);
}

```

};

const handleToggleLike = (spotId: string) => {
const isLiked = likedSpotIds.includes(spotId);
let updatedTarget: Spot | null = null;
if (isLiked) {
setLikedSpotIds(prev => prev.filter(id => id !== spotId));
setSpots(prev => prev.map(s => {
if (s.id === spotId) {
updatedTarget = { ...s, savedCount: Math.max(0, s.savedCount - 1) };
return updatedTarget;
}
return s;
}));
showToast('いいねを解除しました');
} else {
setLikedSpotIds(prev => [...prev, spotId]);
setSpots(prev => prev.map(s => {
if (s.id === spotId) {
updatedTarget = { ...s, savedCount: s.savedCount + 1 };
return updatedTarget;
}
return s;
}));
showToast('❤️ いいねしました！');
}
if (updatedTarget) {
syncSpotToSupabase(updatedTarget);
}
};

const openReportModalForSpot = (spot: Spot) => {
setReportTargetInfo({
spotId: spot.id,
targetTitle: spot.title,
targetUserName: spot.userName,
});
setSelectedReportReason('spam_scam');
setReportDetailNote('');
};

const openReportModalForComment = (spotId: string, comment: CommentItem) => {
setReportTargetInfo({
spotId,
commentId: comment.id,
targetTitle: `コメント: ${comment.text.slice(0, 24)}`,
targetUserName: comment.userName,
});
setSelectedReportReason('harassment');
setReportDetailNote('');
};

const handleSubmitReportWithReason = async () => {
if (!reportTargetInfo) return;
const { spotId, commentId } = reportTargetInfo;
const reasonLabel = REPORT_REASONS.find((r) => r.id === selectedReportReason)?.label || selectedReportReason;

```
if (reportDetailNote.trim()) {
  const noteCheck = checkSpamAndInappropriateContent(reportDetailNote);
  if (noteCheck.isViolating) {
    showWarning(noteCheck.reason);
    return;
  }
}

if (commentId) {
  setReportedCommentIds((prev) => (prev.includes(commentId) ? prev : [...prev, commentId]));
  if (selectedSpot?.id === spotId) {
    setSelectedSpot((prev) =>
      prev
        ? {
            ...prev,
            comments: prev.comments?.filter((c) => c.id !== commentId),
          }
        : null
    );
  }
} else {
  setReportedSpotIds((prev) => (prev.includes(spotId) ? prev : [...prev, spotId]));
  setSpots((prev) =>
    prev.map((s) => (s.id === spotId ? { ...s, reportCount: (s.reportCount || 0) + 1 } : s))
  );
  if (selectedSpot?.id === spotId) {
    setSelectedSpot(null);
  }
}

const payload = {
  reporter_id: userName || displayName || 'anonymous',
  spot_id: spotId,
  comment_id: commentId || null,
  reason: selectedReportReason,
  reason_label: reasonLabel,
  detail_note: reportDetailNote.trim(),
  created_at: new Date().toISOString(),
};

setReportTargetInfo(null);
setReportDetailNote('');

let synced = false;
if (supabase) {
  try {
    const { error } = await supabase.from('reports').insert(payload);
    if (!error) {
      synced = true;
    } else {
      console.log('Reports insert fallback:', error.message);
    }
  } catch (err) {
    console.log('Report sync fallback used:', err);
  }
}

if (!synced && typeof window !== 'undefined') {
  try {
    const existing = JSON.parse(localStorage.getItem('wap_pending_reports_queue_v1') || '[]');
    const nextQueue = Array.isArray(existing) ? [...existing, payload] : [payload];
    localStorage.setItem('wap_pending_reports_queue_v1', JSON.stringify(nextQueue));
  } catch {}
}

showToast(
  commentId
    ? `🚨 「${reasonLabel}」でコメントを通報し、即座に非表示にしました。`
    : `🚨 「${reasonLabel}」で通報し、該当投稿を非表示にしました。`
);

```

};

const handleBlockUser = (targetIdentifier: string) => {
if (
!targetIdentifier ||
targetIdentifier === 'user-official' ||
targetIdentifier === 'wap 公式' ||
myOwnerIds.has(targetIdentifier) ||
targetIdentifier === userName ||
targetIdentifier === nickname
) {
showWarning('⚠️ このアカウントはブロックできません。');
return;
}
setBlockedUsers((prev) => (prev.includes(targetIdentifier) ? prev : [...prev, targetIdentifier]));
if (selectedSpot && (selectedSpot.userId === targetIdentifier || selectedSpot.userName === targetIdentifier)) {
setSelectedSpot(null);
}
showToast(`🚫 ${targetIdentifier} をブロックしました（投稿・コメントともに即時非表示になります）。`);
};

const handleTranslateDescription = (spotId: string, originalText: string) => {
if (translatedDescriptions[spotId]) {
setTranslatedDescriptions((prev) => {
const next = { ...prev };
delete next[spotId];
return next;
});
showToast('元の言語に戻しました');
return;
}

```
const langName = LANGUAGES[userLangCode]?.name || 'English';
const translated = buildTranslatedSpotText(originalText, userLangCode);

setTranslatedDescriptions((prev) => ({ ...prev, [spotId]: translated }));
showToast(`🌐 (${langName}) に翻訳しました！`);

```

};

const handleAddComment = (spotId: string, customText?: string, isInlineTimeline = false) => {
const textToUse = customText !== undefined ? customText : newCommentText;
const trimmedText = textToUse.trim();
if (!trimmedText) return;

```
const nowMs = Date.now();
const elapsedSinceLastComment = nowMs - lastCommentTimestampRef.current;
if (elapsedSinceLastComment < COMMENT_COOLDOWN_MS) {
  const waitSec = Math.ceil((COMMENT_COOLDOWN_MS - elapsedSinceLastComment) / 1000);
  showWarning(`⏳ 連投防止のため、あと${waitSec}秒待ってからコメントしてください。`);
  return;
}

if (lastCommentTextRef.current === trimmedText && elapsedSinceLastComment < 60000) {
  showWarning('⚠️ 同じコメントの連続投稿はできません。');
  return;
}

const spamCheck = checkSpamAndInappropriateContent(trimmedText);
if (spamCheck.isViolating) {
  showWarning(spamCheck.reason);
  return;
}

const commentTextFinal = replyTargetUser ? `@${replyTargetUser} ${trimmedText}` : trimmedText;

const newComment: CommentItem = {
  id: 'com-' + nowMs,
  userId: currentUserId,
  userName: displayName,
  userAvatar: userAvatar || '',
  text: commentTextFinal,
  replyTo: replyTargetUser || undefined,
  createdAt: formatZeroPaddedDate(new Date()),
};

lastCommentTimestampRef.current = nowMs;
lastCommentTextRef.current = trimmedText;

let updatedTarget: Spot | null = null;
setSpots((prev) =>
  prev.map((s) => {
    if (s.id === spotId) {
      const spotComments = s.comments ? [...s.comments, newComment] : [newComment];
      const target = { ...s, comments: spotComments };
      updatedTarget = target;
      if (selectedSpot && selectedSpot.id === spotId) {
        setSelectedSpot(target);
      }
      return target;
    }
    return s;
  })
);
if (updatedTarget) {
  syncSpotToSupabase(updatedTarget);
}
if (isInlineTimeline) {
  setInlineCommentDrafts((prev) => ({ ...prev, [spotId]: '' }));
} else {
  setNewCommentText('');
}
setReplyTargetUser(null);
showToast('💬 コメントを投稿しました！');

```

};

const parseFilesToPendingList = async (files: File[]): Promise<PendingUploadItem[]> => {
const EXIFModule = await import('exif-js');
const EXIF = EXIFModule.default || EXIFModule;
const pendingList: PendingUploadItem[] = [];
const todayFormatted = formatZeroPaddedDate(new Date());

```
for (const file of files) {
  const previewBlobUrl = URL.createObjectURL(file);
  const isVideo = file.type.startsWith('video/');
  const fileId = 'spot-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7);
  const fileModifiedDate = file.lastModified ? formatZeroPaddedDate(new Date(file.lastModified)) : todayFormatted;
  const fileModifiedMonth = file.lastModified ? (new Date(file.lastModified).getMonth() + 1) : currentActualMonth;
  const cleanBaseName = file.name.replace(/\.[^/.]+$/, '').trim() || (isVideo ? '旅の動画' : '旅の写真');

  if (isVideo) {
    const thumbUrl = await generateVideoThumbnail(file, cleanBaseName);
    pendingList.push({
      id: fileId,
      file,
      fileUrl: previewBlobUrl,
      thumbUrl,
      fileType: 'video',
      hasGps: false,
      dateTime: fileModifiedDate,
      photoMonth: fileModifiedMonth,
      title: cleanBaseName,
      description: '',
      hasParking: false,
      isPetFriendly: false,
      seasonalTags: [],
    });
    continue;
  }

  const persistentDataUrl =
    (await compressImageToDataUrl(file, 1280, 0.82)) ||
    (await readFileAsPersistentDataUrl(file)) ||
    createCustomSpotPlaceholder(cleanBaseName, false);

  await new Promise<void>((resolve) => {
    EXIF.getData(file as any, function (this: any) {
      const lat = EXIF.getTag(this, 'GPSLatitude');
      const lon = EXIF.getTag(this, 'GPSLongitude');
      const latRef = EXIF.getTag(this, 'GPSLatitudeRef');
      const lonRef = EXIF.getTag(this, 'GPSLongitudeRef');
      const exifDateRaw = EXIF.getTag(this, 'DateTimeOriginal') || EXIF.getTag(this, 'CreateDate') || EXIF.getTag(this, 'DateTime');
      const parsedMonth = extractMonthFromDateString(exifDateRaw) || fileModifiedMonth;
      const formattedExifDate = exifDateRaw ? (normalizeDateKey(String(exifDateRaw)) || fileModifiedDate) : fileModifiedDate;

      if (lat && lon) {
        const latDecimal = convertDMSToDD(lat, latRef);
        const lonDecimal = convertDMSToDD(lon, lonRef);
        pendingList.push({
          id: fileId,
          file,
          fileUrl: persistentDataUrl,
          thumbUrl: persistentDataUrl,
          fileType: 'image',
          lat: latDecimal,
          lon: lonDecimal,
          hasGps: true,
          dateTime: formattedExifDate,
          photoMonth: parsedMonth,
          title: cleanBaseName,
          description: '',
          hasParking: false,
          isPetFriendly: false,
          seasonalTags: [],
        });
      } else {
        pendingList.push({
          id: fileId,
          file,
          fileUrl: persistentDataUrl,
          thumbUrl: persistentDataUrl,
          fileType: 'image',
          hasGps: false,
          dateTime: formattedExifDate,
          photoMonth: parsedMonth,
          title: cleanBaseName,
          description: '',
          hasParking: false,
          isPetFriendly: false,
          seasonalTags: [],
        });
      }
      resolve();
    });
  });
}

return pendingList;

```

};

const handlePhotoSelect = async (e: React.ChangeEvent) => {
if (!e.target.files || e.target.files.length === 0) return;

```
const files = Array.from(e.target.files);
const pendingList = await parseFilesToPendingList(files);
e.target.value = '';

if (pendingList.length > 0) {
  setPendingUploads(pendingList);
  setCurrentUploadIndex(0);
  setSeparateCaptionsMode(false);
  const first = pendingList[0];
  const detectedSeason = getSeasonFromMonth(first.photoMonth || currentActualMonth, userCountry);
  setPostSeasonKey(detectedSeason);
  setPostShowAllSeasons(false);
  setSelectedPostSeasonalTags([]);
  resetPreviewToSafeCenter();
  setPostCategory('view');
  setSelectedScopes(['world', 'friends', 'my']);
  if (first.hasGps && first.lat !== undefined && first.lon !== undefined) {
    setManualLat(first.lat.toString());
    setManualLon(first.lon.toString());
    setAddressSearchQuery('📍 写真のEXIF位置情報');
  } else {
    setManualLat('');
    setManualLon('');
    setAddressSearchQuery('');
  }
}

```

};

const handleAppendMoreMedia = async (e: React.ChangeEvent) => {
if (!e.target.files || e.target.files.length === 0) return;
const files = Array.from(e.target.files);
const addedList = await parseFilesToPendingList(files);
e.target.value = '';

```
if (addedList.length > 0) {
  setPendingUploads(prev => [...prev, ...addedList]);
  showToast(`📸 ${addedList.length}件を追加しました（合計 ${pendingUploads.length + addedList.length}件を1つの投稿にまとめます）`);
}

```

};

const toggleScopeSelection = (scope: DisplayScope) => {
if (selectedScopes.includes(scope)) {
if (selectedScopes.length === 1) {
showToast('⚠️ 最低1つの反映先を選択してください');
return;
}
setSelectedScopes((prev) => prev.filter((s) => s !== scope));
} else {
setSelectedScopes((prev) => [...prev, scope]);
}
};

const handleConfirmPost = async () => {
const current = pendingUploads[currentUploadIndex];
if (!current || isSubmitting) return;

```
if (currentUploadIndex === 0) {
  const elapsedSinceLastPost = Date.now() - lastPostTimestampRef.current;
  if (elapsedSinceLastPost < POST_COOLDOWN_MS) {
    const waitSec = Math.ceil((POST_COOLDOWN_MS - elapsedSinceLastPost) / 1000);
    showWarning(`⏳ 連投スパム防止のため、あと${waitSec}秒待ってから新規投稿してください。`);
    return;
  }
}

const hasValidManualLocation = manualLat !== '' && manualLon !== '' && !isNaN(parseFloat(manualLat)) && !isNaN(parseFloat(manualLon));

if (!hasValidManualLocation) {
  showWarning('⚠️ 位置情報が指定されていません。「地名・住所検索」で必ず場所を選択してください。');
  return;
}

const firstItem = pendingUploads[0];
const placeLabel = addressSearchQuery.replace(/^📍\s*/, '').trim() || getLocalizedLabelText(currentConfig.names, userLangCode);
const fileSeedTitle = current.file.name.replace(/\.[^/.]+$/, '').trim() || placeLabel;
const effectiveTitle = separateCaptionsMode
  ? ((current.title || '').trim() || fileSeedTitle)
  : ((firstItem?.title || '').trim() || (current.title || '').trim() || fileSeedTitle);
const effectiveDescription = separateCaptionsMode
  ? ((current.description || '').trim() || `${effectiveTitle}（${placeLabel}）`)
  : ((firstItem?.description || '').trim() || (current.description || '').trim() || `${effectiveTitle}（${placeLabel}）`);

const checkTitle = checkSpamAndInappropriateContent(effectiveTitle);
const checkDesc = checkSpamAndInappropriateContent(effectiveDescription);
if (checkTitle.isViolating || checkDesc.isViolating) {
  showWarning(checkTitle.reason || checkDesc.reason);
  return;
}

if (document.activeElement instanceof HTMLElement) {
  document.activeElement.blur();
}

setIsSubmitting(true);
showToast('⏳ 投稿を保存＆共有中...');

const finalLat = parseFloat(manualLat);
const finalLon = parseFloat(manualLon);

let uploadedUrl = '';
let finalThumbUrl = '';

if (supabase) {
  try {
    const fileExt = current.file.name.split('.').pop() || (current.fileType === 'video' ? 'mp4' : 'jpg');
    const baseKey = `${currentUserId}/${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const filePath = `${baseKey}.${fileExt}`;
    const uploadPromise = supabase.storage.from(MEDIA_BUCKET).upload(filePath, current.file, {
      cacheControl: '31536000',
      upsert: false,
    });
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 35000));
    const res: any = await Promise.race([uploadPromise, timeoutPromise]);

    if (res && !res.error) {
      const { data: publicData } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(filePath);
      if (publicData?.publicUrl) {
        uploadedUrl = publicData.publicUrl;
        if (current.fileType === 'image') {
          finalThumbUrl = publicData.publicUrl;
        } else if (current.thumbUrl && current.thumbUrl.startsWith('data:image/jpeg')) {
          try {
            const thumbBlob = await (await fetch(current.thumbUrl)).blob();
            const thumbPath = `${baseKey}_thumb.jpg`;
            const { error: thumbErr } = await supabase.storage.from(MEDIA_BUCKET).upload(thumbPath, thumbBlob, {
              cacheControl: '31536000',
              upsert: false,
              contentType: 'image/jpeg',
            });
            if (!thumbErr) {
              const { data: thumbPub } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(thumbPath);
              if (thumbPub?.publicUrl) finalThumbUrl = thumbPub.publicUrl;
            }
          } catch {}
        }
      }
    }
  } catch (err) {
    console.log('Storage upload fallback:', err);
  }
}

const customPlaceholder = createCustomSpotPlaceholder(effectiveTitle, current.fileType === 'video');

if (!uploadedUrl) {
  if (current.fileType === 'image') {
    const persistentImg =
      (isUsableImageUrl(current.fileUrl) && current.fileUrl) ||
      (await compressImageToDataUrl(current.file, 1024, 0.78)) ||
      (await readFileAsPersistentDataUrl(current.file));
    uploadedUrl = persistentImg || customPlaceholder;
    finalThumbUrl = uploadedUrl;
  } else {
    const usableThumb = isUsableImageUrl(current.thumbUrl) ? current.thumbUrl! : customPlaceholder;
    finalThumbUrl = usableThumb;
    uploadedUrl = isUsableVideoUrl(current.fileUrl) ? current.fileUrl : usableThumb;
  }
}
if (!finalThumbUrl) {
  finalThumbUrl = isUsableImageUrl(current.thumbUrl) ? current.thumbUrl! : (isUsableImageUrl(uploadedUrl) ? uploadedUrl : customPlaceholder);
}

const postDateObj = new Date();
const todayStr = formatZeroPaddedDate(postDateObj);
const photoDateStr = current.dateTime ? (normalizeDateKey(current.dateTime) || todayStr) : todayStr;
const newMediaItem: MediaItem = {
  fileUrl: uploadedUrl,
  thumbUrl: finalThumbUrl,
  fileType: current.fileType,
  fileName: current.file.name,
  title: effectiveTitle,
  description: effectiveDescription,
  createdAt: photoDateStr,
};

const isNearbyExists = spots.some((s) => Math.abs(s.lat - finalLat) < 0.05 && Math.abs(s.lon - finalLon) < 0.05);
const isFirstExplorer = !isNearbyExists;
const extractedTags = extractHashtags(effectiveDescription);
const mergedTags = Array.from(new Set([...extractedTags, ...selectedPostSeasonalTags]));

let updatedSpotsList = [...spots];
let spotToSync: Spot | null = null;

if (currentUploadIndex === 0) {
  const newSpot: Spot = {
    id: `${current.id}-${Date.now()}`,
    userId: currentUserId,
    userName: displayName,
    userAvatar,
    isFirstExplorer,
    viewsCount: 1,
    savedCount: 0,
    title: effectiveTitle,
    description: effectiveDescription,
    fileName: current.file.name,
    fileUrl: uploadedUrl,
    thumbUrl: finalThumbUrl,
    fileType: current.fileType,
    mediaList: [newMediaItem],
    lat: finalLat,
    lon: finalLon,
    countryCode: userCountry,
    cityName: placeLabel,
    category: postCategory,
    scopes: selectedScopes,
    hasParking: current.hasParking,
    isPetFriendly: current.isPetFriendly,
    tags: mergedTags,
    seasonalTags: selectedPostSeasonalTags,
    season: postSeasonKey,
    comments: [],
    reportCount: 0,
    createdAt: photoDateStr,
  };
  updatedSpotsList = [newSpot, ...updatedSpotsList];
  spotToSync = newSpot;
} else {
  const targetSpot = updatedSpotsList[0];
  if (targetSpot && isMyOwnedSpot(targetSpot)) {
    const updatedMediaList = [...(targetSpot.mediaList || []), newMediaItem];
    const combinedSeasonalTags = Array.from(new Set([...(targetSpot.seasonalTags || []), ...selectedPostSeasonalTags]));
    const combinedTags = Array.from(new Set([...(targetSpot.tags || []), ...extractedTags, ...combinedSeasonalTags]));
    const updatedSpot = {
      ...targetSpot,
      mediaList: updatedMediaList,
      hasParking: targetSpot.hasParking || current.hasParking,
      isPetFriendly: targetSpot.isPetFriendly || current.isPetFriendly,
      seasonalTags: combinedSeasonalTags,
      tags: combinedTags,
    };
    updatedSpotsList[0] = updatedSpot;
    spotToSync = updatedSpot;
  }
}

setSpots(updatedSpotsList);
const dateParts = photoDateStr.split('/');
if (dateParts.length >= 2 && !isNaN(Number(dateParts[0])) && !isNaN(Number(dateParts[1]))) {
  setCalendarYear(Number(dateParts[0]));
  setCalendarMonth(Number(dateParts[1]));
} else {
  setCalendarYear(postDateObj.getFullYear());
  setCalendarMonth(postDateObj.getMonth() + 1);
}
try {
  localStorage.setItem('wap_local_spots_v13', JSON.stringify(updatedSpotsList));
} catch {}

let isSyncedToCloud = false;
if (spotToSync) {
  isSyncedToCloud = await syncSpotToSupabase(spotToSync);
  if (!isSyncedToCloud && typeof window !== 'undefined') {
    try {
      const rawQ = localStorage.getItem('wap_pending_spots_queue_v1');
      const arr = rawQ ? JSON.parse(rawQ) : [];
      const filtered = Array.isArray(arr) ? arr.filter((r: any) => r.id !== spotToSync!.id) : [];
      localStorage.setItem('wap_pending_spots_queue_v1', JSON.stringify([...filtered, spotToSupabaseRow(spotToSync)]));
    } catch {}
  }
}

setIsSubmitting(false);

if (currentUploadIndex + 1 < pendingUploads.length) {
  const nextIndex = currentUploadIndex + 1;
  setCurrentUploadIndex(nextIndex);
  resetPreviewToSafeCenter();
  setManualLat(finalLat.toString());
  setManualLon(finalLon.toString());
} else {
  lastPostTimestampRef.current = Date.now();
  setPendingUploads([]);
  setCurrentUploadIndex(0);
  setSelectedPostSeasonalTags([]);
  showToast(
    isSyncedToCloud
      ? `📍 撮影日（${photoDateStr}）のログ＆マップに反映しました！🚀`
      : `📍 ローカル（撮影日: ${photoDateStr}）に反映しました`
  );
}

```

};

const handleSaveMyMap = async (e: React.MouseEvent) => {
e.preventDefault();
e.stopPropagation();
if (!exportRef.current) return;
showToast('📸 マップ画像を生成中...');

```
try {
  const html2canvasModule = await import('html2canvas');
  const html2canvas = html2canvasModule.default || html2canvasModule;

  const canvas = await html2canvas(exportRef.current, {
    useCORS: true,
    allowTaint: true,
    scale: 2,
    logging: false,
    ignoreElements: (element) => {
      return (
        element.classList?.contains('ws-no-export') ||
        element.tagName === 'BUTTON' ||
        element.tagName === 'INPUT' ||
        element.tagName === 'SELECT'
      );
    },
  });

  const ctx = canvas.getContext('2d');
  if (ctx) {
    const brandText = '🗺️ wap';
    ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const paddingX = 18;
    const metrics = ctx.measureText(brandText);
    const badgeWidth = metrics.width + paddingX * 2;
    const badgeHeight = 40;
    const x = 24;
    const y = canvas.height - badgeHeight - 24;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 2;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, badgeWidth, badgeHeight, 20);
    } else {
      ctx.rect(x, y, badgeWidth, badgeHeight);
    }
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.fillStyle = PIN_BLUE_COLOR;
    ctx.textBaseline = 'middle';
    ctx.fillText(brandText, x + paddingX, y + badgeHeight / 2 + 1);
  }

  canvas.toBlob(async (blob) => {
    if (!blob) {
      showToast('❌ 保存に失敗しました');
      return;
    }

    const fileName = `wap-${userCountry}-${Date.now()}.png`;
    const file = new File([blob], fileName, { type: 'image/png' });

    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          title: 'wap',
          text: 'My wap Map',
          files: [file],
        });
        showToast('✅ 共有メニューを開きました');
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('💾 マップ画像を保存しました！');
  }, 'image/png');
} catch (err) {
  console.error('Export error:', err);
  showToast('❌ 画像生成に失敗しました');
}

```

};

const themeAccent = mapTheme === 'dark' ? '#38bdf8' : mapTheme === 'pastel' ? '#d97706' : PIN_BLUE_COLOR;

const currentBackgroundColor = '#ffffff';
const headerBgColor = '#ffffff';
const headerTextColor = '#0f172a';

const isAnyTimelineCommentOpen = Object.values(openCommentsForSpot).some(Boolean);
const isAllModesSelected =
ALL_MODES.every((m) => selectedCategories.includes(m.cat)) &&
!filterPetOk &&
!filterParkingOk &&
selectedSeasonalTagLabels.length === 0;
const selectedModeLabels = [
...ALL_MODES.filter((m) => selectedCategories.includes(m.cat)).map((m) => `${m.emoji}${t(m.labelKey)}`),
...(filterPetOk ? [`🐕${t('petOk')}`] : []),
...(filterParkingOk ? [`🅿️${t('parkingOk')}`] : []),
...selectedSeasonalTagLabels.map((st) => `🌿${st}`),
];

const filterButtonDisplayText = isAllModesSelected
? `🎛️ ${t('filterBtn')}`
: `${t('selectedModesLabel')}: ${selectedModeLabels.join(', ')}`;

const allUniqueSeasonalTagsForEdit = useMemo(() => {
const seen = new Set();
const list: SeasonNaturalTag[] = [];
SEASONAL_PHENOMENON_MASTER.forEach((tItem) => {
if (!seen.has(tItem.label)) {
seen.add(tItem.label);
list.push(tItem);
}
});
return list;
}, []);

if (!isClient) {
return <div style={{ background: '#ffffff', width: '100vw', height: '100dvh' }}>;
}

return (
<>

wap










```
  <div style={{ background: currentBackgroundColor, color: '#0f172a', height: '100dvh', maxHeight: '100dvh', width: '100vw', maxWidth: '100vw', display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'fixed', inset: 0, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', userSelect: 'none', WebkitUserSelect: 'none', touchAction: currentTab === 'map' ? 'auto' : 'pan-y', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
    {warningMessage && (
      <div
        onClick={() => {
          if (warningTimerRef.current) clearTimeout(warningTimerRef.current);
          setWarningMessage(null);
        }}
        style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 56px)', left: '12px', right: '12px', maxWidth: '460px', margin: '0 auto', background: '#ef4444', color: '#fff', padding: '10px 14px', borderRadius: '14px', zIndex: 999999, fontSize: '12px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 6px 20px rgba(239,68,68,0.35)', cursor: 'pointer' }}
      >
        {warningMessage}
      </div>
    )}

    {(isOffline || networkErrorNotice) && (
      <div style={{ position: 'fixed', top: warningMessage ? 'calc(env(safe-area-inset-top, 0px) + 104px)' : 'calc(env(safe-area-inset-top, 0px) + 56px)', left: '12px', right: '12px', maxWidth: '460px', margin: '0 auto', background: '#fffbeb', color: '#92400e', border: '1px solid #fcd34d', padding: '8px 12px', borderRadius: '14px', zIndex: 99998, fontSize: '11px', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.12)' }}>
        <span style={{ lineHeight: '1.4' }}>
          📡 {networkErrorNotice || 'オフラインまたは通信が不安定です。保存済みデータは表示中です。'}
        </span>
        <button
          type="button"
          disabled={isRetryingNetwork}
          onClick={handleRetryNetwork}
          style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '6px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
        >
          {isRetryingNetwork ? '...' : t('retryBtn')}
        </button>
      </div>
    )}

    {toastMessage && (
      <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 56px)', left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100vw - 24px)', background: 'rgba(15,23,42,0.95)', color: '#fff', padding: '10px 18px', borderRadius: '30px', zIndex: 99999, fontSize: '12px', fontWeight: 'bold', textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', backdropFilter: 'blur(6px)' }}>
        {toastMessage}
      </div>
    )}

    <input type="file" ref={profileAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
    <input type="file" ref={onboardingAvatarInputRef} accept="image/*" onChange={handleAvatarFileSelect} style={{ display: 'none' }} />
    <input type="file" ref={appendMoreMediaInputRef} accept="image/*,video/*" multiple onChange={handleAppendMoreMedia} style={{ display: 'none' }} />

    {isTransferModalOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100007, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
        <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '86vh', overflowY: 'auto', padding: '20px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>🔄 データ引き継ぎ</h3>
            <button type="button" onClick={() => setIsTransferModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: '11px', color: '#475569', lineHeight: '1.5' }}>
            コードをコピーしてメモなどに残すと、携帯を変えたときや再インストール後にワンタップで復元できます。
          </p>

          <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '12px' }}>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  const code = buildCompactBackupCode();
                  setBackupCodeText(code);
                  navigator.clipboard?.writeText(code);
                  showToast('📋 引き継ぎコードをコピーしました！');
                }}
                style={{ flex: 1, padding: '9px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
              >
                📋 コードをコピー
              </button>
              <button
                type="button"
                onClick={handleDownloadBackupJson}
                style={{ flex: 1, padding: '9px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
              >
                💾 保存
              </button>
            </div>
            <textarea
              readOnly
              rows={3}
              value={backupCodeText}
              style={{ width: '100%', padding: '8px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '11px', background: '#ffffff', boxSizing: 'border-box' }}
            />
          </div>

          <div style={{ background: '#f0f9ff', padding: '12px', borderRadius: '12px', border: '1px solid #bae6fd' }}>
            <div style={{ fontSize: '12px', fontWeight: '900', color: PIN_BLUE_COLOR, marginBottom: '6px' }}>📥 コードを貼って復元</div>
            <input
              type="text"
              placeholder="WAP1-... を貼り付け"
              value={restoreCodeInput}
              onChange={(e) => setRestoreCodeInput(e.target.value)}
              style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #93c5fd', fontSize: '13px', background: '#ffffff', marginBottom: '8px', boxSizing: 'border-box' }}
            />
            <button
              type="button"
              onClick={() => handleRestoreFromBackupCode(restoreCodeInput)}
              style={{ width: '100%', padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}
            >
              復元する ✓
            </button>
          </div>
        </div>
      </div>
    )}

    {editingSpot && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 100006, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'pan-y' }}>
        <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '410px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '20px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', boxShadow: '0 24px 60px rgba(0,0,0,0.35)', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>✏️ 投稿内容を編集する</h3>
            <button type="button" onClick={() => setEditingSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}>✕</button>
          </div>

          <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>スポット名（タイトル）</label>
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '10px', boxSizing: 'border-box' }}
          />

          <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>思い出・メモ (#タグ)</label>
          <textarea
            rows={3}
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            style={{ width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px', marginBottom: '12px', boxSizing: 'border-box' }}
          />

          <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>🏷️ カテゴリ</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px' }}>
            {ALL_MODES.map(({ cat, emoji, labelKey }) => {
              const active = editCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setEditCategory(cat)}
                  style={{
                    padding: '8px 4px',
                    borderRadius: '10px',
                    border: `2px solid ${active ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                    background: active ? '#f0f9ff' : '#ffffff',
                    color: active ? PIN_BLUE_COLOR : '#64748b',
                    fontWeight: 'bold',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  {emoji} {t(labelKey)}
                </button>
              );
            })}
          </div>

          <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', display: 'flex', gap: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
              <input type="checkbox" checked={editHasParking} onChange={(e) => setEditHasParking(e.target.checked)} />
              <span>🅿️ 駐車場あり</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer' }}>
              <input type="checkbox" checked={editIsPetFriendly} onChange={(e) => setEditIsPetFriendly(e.target.checked)} />
              <span>🐕 ペットOK</span>
            </label>
          </div>

          <div style={{ background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
            <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a', marginBottom: '6px' }}>🌿 季節・自然現象タグ</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', maxHeight: '120px', overflowY: 'auto' }}>
              {allUniqueSeasonalTagsForEdit.map((tagItem) => {
                const selected = editSeasonalTags.includes(tagItem.label);
                return (
                  <button
                    key={tagItem.id}
                    type="button"
                    onClick={() =>
                      setEditSeasonalTags((prev) =>
                        prev.includes(tagItem.label) ? prev.filter((item) => item !== tagItem.label) : [...prev, tagItem.label]
                      )
                    }
                    style={{
                      padding: '4px 9px',
                      borderRadius: '14px',
                      border: `1.5px solid ${selected ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                      background: selected ? PIN_BLUE_COLOR : '#ffffff',
                      color: selected ? '#ffffff' : '#0f172a',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                    }}
                  >
                    {tagItem.emoji} {tagItem.label} {selected ? '✓' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setEditingSpot(null)}
              style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={handleSaveEditedSpot}
              style={{ flex: 2, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              変更を保存する ✓
            </button>
          </div>
        </div>
      </div>
    )}

    {reportTargetInfo && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.68)', zIndex: 100005, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '18px', touchAction: 'manipulation' }}>
        <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '22px', maxWidth: '390px', width: '100%', padding: '22px', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: '#dc2626' }}>
              {reportTargetInfo.commentId ? '🚨 コメントの通報' : '🚨 投稿・コンテンツの通報'}
            </h3>
            <button
              type="button"
              onClick={() => setReportTargetInfo(null)}
              style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748b' }}
            >
              ✕
            </button>
          </div>
          <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#475569', lineHeight: '1.5' }}>
            対象: <b>{reportTargetInfo.targetTitle}</b>（{reportTargetInfo.targetUserName}）<br />
            通報すると該当コンテンツはすぐに非表示になり、安全審査チームへ記録されます。
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px' }}>
            {REPORT_REASONS.map((r) => {
              const active = selectedReportReason === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedReportReason(r.id)}
                  style={{
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: `1.5px solid ${active ? '#dc2626' : '#e2e8f0'}`,
                    background: active ? '#fef2f2' : '#ffffff',
                    color: active ? '#b91c1c' : '#0f172a',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>{r.label}</span>
                  <span>{active ? '✓' : ''}</span>
                </button>
              );
            })}
          </div>

          <input
            type="text"
            maxLength={120}
            placeholder="補足メモ（任意・URLや連絡先は入力しないでください）"
            value={reportDetailNote}
            onChange={(e) => setReportDetailNote(e.target.value)}
            style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', marginBottom: '14px', boxSizing: 'border-box' }}
          />

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setReportTargetInfo(null)}
              style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={handleSubmitReportWithReason}
              style={{ flex: 2, padding: '10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              通報して非表示にする
            </button>
          </div>
        </div>
      </div>
    )}

    {isModeSelectScreenOpen && (
      <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100002, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
        <div style={{ height: '54px', padding: '0 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
          <button
            type="button"
            aria-label="戻る"
            onClick={() => setIsModeSelectScreenOpen(false)}
            style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '7px 12px', fontSize: '15px', fontWeight: '900', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
          >
            ←
          </button>

          <div style={{ fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {t('filterBtn')}
          </div>

          <button
            type="button"
            onClick={handleClearCategoryFilter}
            style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '10px', padding: '6px 12px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
          >
            {t('clearModesBtn')}
          </button>
        </div>

        <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(40px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: '16px', touchAction: 'pan-y', boxSizing: 'border-box' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
            {ALL_MODES.map(({ cat, emoji, labelKey }) => {
              const isSelected = selectedCategories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategoryFilter(cat)}
                  style={{
                    padding: '14px 12px',
                    borderRadius: '14px',
                    border: `2px solid ${isSelected ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                    background: isSelected ? '#f0f9ff' : '#ffffff',
                    color: isSelected ? PIN_BLUE_COLOR : '#334155',
                    fontWeight: '900',
                    fontSize: '13px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    boxShadow: isSelected ? '0 4px 14px rgba(2,132,199,0.14)' : 'none',
                    touchAction: 'manipulation',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                    <span style={{ fontSize: '18px' }}>{emoji}</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(labelKey)}</span>
                  </span>
                  <span>{isSelected ? '✓' : ''}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setFilterPetOk((prev) => !prev)}
              style={{
                padding: '14px 12px',
                borderRadius: '14px',
                border: `2px solid ${filterPetOk ? '#16a34a' : '#e2e8f0'}`,
                background: filterPetOk ? '#f0fdf4' : '#ffffff',
                color: filterPetOk ? '#15803d' : '#334155',
                fontWeight: '900',
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                boxShadow: filterPetOk ? '0 4px 14px rgba(22,163,74,0.16)' : 'none',
                touchAction: 'manipulation',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <span style={{ fontSize: '18px' }}>🐕</span>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('petOk')}</span>
              </span>
              <span>{filterPetOk ? '✓' : ''}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterParkingOk((prev) => !prev)}
              style={{
                padding: '14px 12px',
                borderRadius: '14px',
                border: `2px solid ${filterParkingOk ? '#16a34a' : '#e2e8f0'}`,
                background: filterParkingOk ? '#f0fdf4' : '#ffffff',
                color: filterParkingOk ? '#15803d' : '#334155',
                fontWeight: '900',
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                boxShadow: filterParkingOk ? '0 4px 14px rgba(22,163,74,0.16)' : 'none',
                touchAction: 'manipulation',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                <span style={{ fontSize: '18px' }}>🅿️</span>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('parkingOk')}</span>
              </span>
              <span>{filterParkingOk ? '✓' : ''}</span>
            </button>
          </div>

          <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '14px', border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: '900', color: '#0f172a' }}>
                  {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)} × {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].emoji} {SEASON_META[showOtherSeasons ? activeFilterSeason : currentCountrySeason].label}（{currentActualMonth}月基準）
                </div>
                <div style={{ fontSize: '11px', color: '#64748b' }}>
                  国と季節に応じた自然現象・季節テーマでピンを絞り込み
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOtherSeasons((prev) => !prev)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '10px',
                  border: `1px solid ${showOtherSeasons ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                  background: showOtherSeasons ? '#e0f2fe' : '#ffffff',
                  color: showOtherSeasons ? PIN_BLUE_COLOR : '#334155',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  touchAction: 'manipulation',
                }}
              >
                {showOtherSeasons ? '✓ 他の季節を表示中' : '🔄 他の季節も見る'}
              </button>
            </div>

            {showOtherSeasons && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '10px' }}>
                {ALL_SEASON_KEYS.map((sKey) => {
                  const isCurrentSeasonTab = activeFilterSeason === sKey;
                  return (
                    <button
                      key={sKey}
                      type="button"
                      onClick={() => setActiveFilterSeason(sKey)}
                      style={{
                        padding: '7px 4px',
                        borderRadius: '10px',
                        border: `1.5px solid ${isCurrentSeasonTab ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                        background: isCurrentSeasonTab ? PIN_BLUE_COLOR : '#ffffff',
                        color: isCurrentSeasonTab ? '#ffffff' : '#0f172a',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        touchAction: 'manipulation',
                      }}
                    >
                      {SEASON_META[sKey].emoji} {SEASON_META[sKey].label}
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {availableFilterSeasonTags.map((tagItem) => {
                const isPicked = selectedSeasonalTagLabels.includes(tagItem.label);
                return (
                  <button
                    key={`${tagItem.season}-${tagItem.id}`}
                    type="button"
                    onClick={() => toggleSeasonalFilterTag(tagItem.label)}
                    style={{
                      padding: '7px 12px',
                      borderRadius: '20px',
                      border: `1.5px solid ${isPicked ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                      background: isPicked ? PIN_BLUE_COLOR : '#ffffff',
                      color: isPicked ? '#ffffff' : '#0f172a',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      touchAction: 'manipulation',
                    }}
                  >
                    <span>{tagItem.emoji}</span>
                    <span>{tagItem.label}</span>
                    {isPicked && <span>✓</span>}
                  </button>
                );
              })}
            </div>

            {selectedSeasonalTagLabels.length > 0 && (
              <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>
                <span>選択中: {selectedSeasonalTagLabels.join(' / ')}</span>
                <button
                  type="button"
                  onClick={() => setSelectedSeasonalTagLabels([])}
                  style={{ background: 'transparent', border: 'none', color: '#ef4444', fontWeight: 'bold', cursor: 'pointer', fontSize: '11px', touchAction: 'manipulation' }}
                >
                  季節タグ解除
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    )}

    {isOnboarding && (
      <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 100000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', touchAction: 'none' }}>
        <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '440px', width: '100%', padding: '28px 24px', boxShadow: '0 20px 60px rgba(0,0,0,0.15)', textAlign: 'center', touchAction: 'pan-y', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '36px', marginBottom: '4px' }}>🗺️</div>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: '900', color: PIN_BLUE_COLOR }}>wap</h1>
          <p style={{ margin: '4px 0 16px 0', fontSize: '13px', color: '#64748b' }}>世界中を旅して、思い出をつなごう</p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginBottom: '20px' }}>
            <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep >= 1 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
            <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep >= 2 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
            <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep >= 3 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
            <span style={{ width: '24px', height: '6px', borderRadius: '3px', background: onboardingStep === 4 ? PIN_BLUE_COLOR : '#e2e8f0', transition: '0.3s' }}></span>
          </div>

          {onboardingStep === 1 && (
            <div style={{ textAlign: 'left' }}>
              <h3 style={{ fontSize: '15px', margin: '0 0 8px 0', color: '#0f172a' }}>{t('step1Title')}</h3>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 14px 0' }}>{t('step1Desc')}</p>
              <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '20px', touchAction: 'pan-y' }}>
                {Object.entries(LANGUAGES).map(([code, lang]) => (
                  <div
                    key={code}
                    onClick={() => handleSelectLanguageWithNotice(code)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: '10px',
                      border: `2px solid ${userLangCode === code ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                      background: userLangCode === code ? '#f0f9ff' : '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{ fontSize: '14px', fontWeight: 'bold' }}>{lang.flag} {lang.nativeName} ({lang.name})</span>
                    {userLangCode === code && <span style={{ color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>✓</span>}
                  </div>
                ))}
              </div>
              <button onClick={() => setOnboardingStep(2)} style={{ width: '100%', padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                {t('next')}
              </button>
            </div>
          )}

          {onboardingStep === 2 && (
            <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
              <h3 style={{ fontSize: '15px', margin: '0 0 4px 0', color: '#0f172a' }}>{t('step2Title')}</h3>
              <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 10px 0' }}>{t('step2Desc')}</p>
              <input
                type="text"
                placeholder={t('countrySearchPlaceholder')}
                value={countrySearchQuery}
                onChange={(e) => setCountrySearchQuery(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', marginBottom: '8px', boxSizing: 'border-box', touchAction: 'manipulation' }}
              />

              <div style={{ maxHeight: '180px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px', paddingRight: '4px', touchAction: 'pan-y' }}>
                {Object.entries(filteredCountries).map(([region, countries]) => (
                  <div key={region}>
                    <div style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginBottom: '4px', borderBottom: '1px solid #e2e8f0', paddingBottom: '2px' }}>
                      {region}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {countries.map(([code, c]) => {
                        const isSelected = userCountry === code;
                        return (
                          <div
                            key={code}
                            onClick={() => setUserCountry(code)}
                            style={{
                              padding: '8px 12px',
                              borderRadius: '8px',
                              border: `2px solid ${isSelected ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                              background: isSelected ? '#f0f9ff' : '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              cursor: 'pointer',
                            }}
                          >
                            <span style={{ fontSize: '13px', fontWeight: isSelected ? '900' : 'bold', color: isSelected ? PIN_BLUE_COLOR : '#0f172a' }}>
                              {c.flag} {getLocalizedLabelText(c.names, userLangCode)}
                            </span>
                            {isSelected && <span style={{ color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '12px' }}>✓ 選択中</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => setOnboardingStep(1)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                  {t('back')}
                </button>
                <button onClick={() => setOnboardingStep(3)} style={{ flex: 2, padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                  {t('next')}
                </button>
              </div>
            </div>
          )}

          {onboardingStep === 3 && (() => {
            const nameCheck = validateUniqueUserName(
              userName,
              spots,
              friendsList,
              myOwnerIds,
              myFriendCode,
              remoteTakenUserNames
            );
            const isDuplicateUserName =
              userName.trim().length >= 2 &&
              !nameCheck.ok &&
              nameCheck.reason.includes('既に他のユーザーが使用しています');
            const canProceedStep3 =
              userName.trim().length >= 2 &&
              nickname.trim().length >= 1 &&
              !isDuplicateUserName;

            return (
              <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
                <h3 style={{ fontSize: '15px', margin: '0 0 14px 0', color: '#0f172a' }}>{t('step3Title')}</h3>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
                  <div
                    onClick={() => onboardingAvatarInputRef.current?.click()}
                    style={{
                      width: '76px', height: '76px', borderRadius: '50%',
                      background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                      color: '#fff', fontSize: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      boxShadow: '0 6px 16px rgba(2,132,199,0.3)', cursor: 'pointer', position: 'relative', overflow: 'hidden'
                    }}
                  >
                    {!userAvatar && <span>👤</span>}
                    <div style={{ position: 'absolute', bottom: 0, insetInline: 0, background: 'rgba(0,0,0,0.4)', fontSize: '10px', color: '#fff', textAlign: 'center', padding: '2px 0' }}>
                      📷 変更
                    </div>
                  </div>
                </div>

                <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>ユーザーネーム（必須・2〜20文字・他ユーザーと重複不可）</label>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="例: taku_travel（必須）"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    marginTop: '4px',
                    marginBottom: isDuplicateUserName ? '4px' : '12px',
                    borderRadius: '10px',
                    border: `1.5px solid ${isDuplicateUserName ? '#ef4444' : userName.trim().length >= 2 ? '#cbd5e1' : '#fca5a5'}`,
                    fontSize: '16px',
                    fontWeight: 'bold',
                    touchAction: 'manipulation',
                    boxSizing: 'border-box'
                  }}
                />
                {isDuplicateUserName && (
                  <div style={{ fontSize: '11px', color: '#ef4444', fontWeight: 'bold', marginBottom: '8px' }}>
                    ⚠️ 「{userName.trim()}」は既に他のユーザーが使用しているため無効です
                  </div>
                )}

                <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block' }}>ニックネーム（表示名・必須・1〜20文字）</label>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="タイムラインやマイページに表示される名前"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    marginTop: '4px',
                    marginBottom: '12px',
                    borderRadius: '10px',
                    border: `1.5px solid ${nickname.trim().length >= 1 ? '#cbd5e1' : '#fca5a5'}`,
                    fontSize: '16px',
                    fontWeight: 'bold',
                    touchAction: 'manipulation',
                    boxSizing: 'border-box'
                  }}
                />

                <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>自己紹介</label>
                <input
                  type="text"
                  value={userBio}
                  onChange={(e) => setUserBio(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', marginTop: '4px', marginBottom: '20px', borderRadius: '10px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
                />
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button onClick={() => setOnboardingStep(2)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                    {t('back')}
                  </button>
                  <button
                    disabled={!canProceedStep3}
                    onClick={() => {
                      const nameValidation = validateUniqueUserName(
                        userName,
                        spots,
                        friendsList,
                        myOwnerIds,
                        myFriendCode,
                        remoteTakenUserNames
                      );
                      if (!nameValidation.ok) {
                        showWarning(nameValidation.reason);
                        return;
                      }
                      const trimmedNick = nickname.trim().normalize('NFKC');
                      if (!trimmedNick) {
                        showWarning('⚠️ ニックネーム（表示名）を入力してください。');
                        return;
                      }
                      const nickCheck = checkSpamAndInappropriateContent(trimmedNick);
                      if (nickCheck.isViolating) {
                        showWarning(nickCheck.reason);
                        return;
                      }
                      const bioCheck = checkSpamAndInappropriateContent(userBio);
                      if (bioCheck.isViolating) {
                        showWarning(bioCheck.reason);
                        return;
                      }
                      setUserName(nameValidation.normalizedName);
                      setNickname(trimmedNick);
                      setOnboardingStep(4);
                    }}
                    style={{
                      flex: 2,
                      padding: '12px',
                      background: canProceedStep3 ? PIN_BLUE_COLOR : '#94a3b8',
                      color: '#fff',
                      fontWeight: 'bold',
                      border: 'none',
                      borderRadius: '12px',
                      cursor: canProceedStep3 ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {t('next')}
                  </button>
                </div>
              </div>
            );
          })()}

          {onboardingStep === 4 && (
            <div style={{ textAlign: 'left', touchAction: 'pan-y' }}>
              <h3 style={{ fontSize: '15px', margin: '0 0 8px 0', color: '#0f172a' }}>{t('step3TitleEula')}</h3>
              <div
                onScroll={(e) => {
                  const target = e.currentTarget;
                  if (target.scrollHeight - target.scrollTop <= target.clientHeight + 30) {
                    setHasScrolledToBottom(true);
                  }
                }}
                style={{ maxHeight: '180px', overflowY: 'auto', background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: '11px', color: '#475569', lineHeight: '1.6', whiteSpace: 'pre-line', marginBottom: '10px', touchAction: 'pan-y' }}
              >
                {t('eulaFullText')}
                <div style={{ textAlign: 'center', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginTop: '10px' }}>▼ ここまでお読みください</div>
              </div>

              {!hasScrolledToBottom && (
                <div style={{ fontSize: '10px', color: '#f43f5e', fontWeight: 'bold', textAlign: 'center', marginBottom: '10px' }}>
                  ⚠️ 利用規約を最後までスクロールしてください
                </div>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', fontWeight: 'bold', cursor: hasScrolledToBottom ? 'pointer' : 'not-allowed', color: hasScrolledToBottom ? PIN_BLUE_COLOR : '#94a3b8', marginBottom: '16px' }}>
                <input type="checkbox" disabled={!hasScrolledToBottom} checked={eulaChecked} onChange={(e) => setEulaChecked(e.target.checked)} />
                <span>{t('eulaAgree')}</span>
              </label>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => setOnboardingStep(3)} style={{ flex: 1, padding: '12px', background: '#f1f5f9', color: '#0f172a', fontWeight: 'bold', border: 'none', borderRadius: '12px', cursor: 'pointer' }}>
                  {t('back')}
                </button>
                <button
                  disabled={!eulaChecked || !hasScrolledToBottom}
                  onClick={handleCompleteOnboarding}
                  style={{
                    flex: 2,
                    padding: '12px',
                    background: (eulaChecked && hasScrolledToBottom) ? PIN_BLUE_COLOR : '#94a3b8',
                    color: '#fff',
                    fontWeight: 'bold',
                    border: 'none',
                    borderRadius: '12px',
                    cursor: (eulaChecked && hasScrolledToBottom) ? 'pointer' : 'not-allowed',
                  }}
                >
                  {t('startApp')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    )}

    {isLocationGuideOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 99990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '20px', maxWidth: '380px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', textAlign: 'center' }}>
          <div style={{ fontSize: '32px', marginBottom: '8px' }}>📍</div>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>位置情報のアクセスがオフです</h3>
          <p style={{ fontSize: '12px', color: '#475569', lineHeight: '1.6', margin: '0 0 16px 0', textAlign: 'left' }}>
            現在地ボタンを使用するには、お使いのスマホまたはブラウザの設定から位置情報のアクセスを許可してください。<br/><br/>
            利用目的: {IOS_INFO_PLIST_DESCRIPTIONS.NSLocationWhenInUseUsageDescription}<br/>
            ※バックグラウンドでの継続的な位置情報追跡や第三者への販売・提供は一切行いません。<br/><br/>
            ・<b>iPhone (Safari):</b> アドレスバー左側の「aA」または「🔒」アイコン ＞「Webサイトの設定」＞「位置情報」を「許可」に変更<br/>
            ・<b>Android (Chrome):</b> アドレスバーの鍵マーク ＞「権限」＞「位置情報」を許可
          </p>
          <button
            onClick={() => setIsLocationGuideOpen(false)}
            style={{ width: '100%', padding: '12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
          >
            {t('close')}
          </button>
        </div>
      </div>
    )}

    {isEditProfileOpen && (() => {
      const editUserCheck = validateUniqueUserName(
        userName,
        spots,
        friendsList,
        myOwnerIds,
        myFriendCode,
        remoteTakenUserNames
      );
      const isEditDuplicate =
        userName.trim().length >= 2 &&
        !editUserCheck.ok &&
        editUserCheck.reason.includes('既に他のユーザーが使用しています');

      return (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '20px', maxWidth: '380px', width: '100%', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>✏️ プロフィール編集</h3>
              <button onClick={() => setIsEditProfileOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
              <div
                onClick={() => profileAvatarInputRef.current?.click()}
                style={{
                  width: '64px', height: '64px', borderRadius: '50%',
                  background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent,
                  color: '#fff', fontSize: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  cursor: 'pointer', position: 'relative', overflow: 'hidden', boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
                }}
              >
                {!userAvatar && <span>👤</span>}
                <div style={{ position: 'absolute', bottom: 0, insetInline: 0, background: 'rgba(0,0,0,0.5)', fontSize: '9px', color: '#fff', textAlign: 'center', padding: '2px 0' }}>
                  変更
                </div>
              </div>
            </div>

            <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>ユーザーネーム（重複不可・2〜20文字）</label>
            <input
              type="text"
              maxLength={20}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                marginTop: '4px',
                marginBottom: isEditDuplicate ? '4px' : '12px',
                borderRadius: '8px',
                border: `1.5px solid ${isEditDuplicate ? '#ef4444' : '#cbd5e1'}`,
                fontSize: '16px',
                fontWeight: 'bold',
                touchAction: 'manipulation',
                boxSizing: 'border-box'
              }}
            />
            {isEditDuplicate && (
              <div style={{ fontSize: '11px', color: '#ef4444', fontWeight: 'bold', marginBottom: '8px' }}>
                ⚠️ このユーザーネームは既に使用されているため無効です
              </div>
            )}

            <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block' }}>ニックネーム（表示名・1〜20文字）</label>
            <input
              type="text"
              maxLength={20}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              style={{ width: '100%', padding: '10px', marginTop: '4px', marginBottom: '12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', fontWeight: 'bold', touchAction: 'manipulation', boxSizing: 'border-box' }}
            />

            <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>自己紹介</label>
            <input
              type="text"
              value={userBio}
              onChange={(e) => setUserBio(e.target.value)}
              style={{ width: '100%', padding: '10px', marginTop: '4px', marginBottom: '20px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
            />

            <button
              disabled={isEditDuplicate}
              onClick={() => {
                handleSaveProfileWithValidation(true);
              }}
              style={{
                width: '100%',
                padding: '12px',
                background: isEditDuplicate ? '#94a3b8' : themeAccent,
                color: '#fff',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 'bold',
                fontSize: '13px',
                cursor: isEditDuplicate ? 'not-allowed' : 'pointer'
              }}
            >
              保存する
            </button>
          </div>
        </div>
      );
    })()}

    {isMyQrOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 9000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '340px', width: '100%', padding: '28px 20px', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{t('myQrCode')}</h3>
          <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: '#64748b' }}>QRコードを読み取ってもらうか、専用フレンドコードで申請を送ってもらおう！（承認後にフレンドになります）</p>
          <div style={{ width: '200px', height: '200px', margin: '0 auto 14px auto', background: '#ffffff', borderRadius: '16px', border: '2px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px', boxSizing: 'border-box', position: 'relative' }}>
            <div
              ref={(node) => {
                if (!node) return;
                const renderQr = () => {
                  if (!(window as any).QRCode) return false;
                  node.innerHTML = '';
                  new (window as any).QRCode(
                    node, {
                      text: `wap-friend://${myFriendCode}|${displayName}|${currentUserId}`,
                      width: 170,
                      height: 170,
                      colorDark: '#0f172a',
                      colorLight: '#ffffff',
                      correctLevel: (window as any).QRCode.CorrectLevel.H
                    });
                  return true;
                };
                if (!renderQr()) {
                  const retryTimer = setInterval(() => {
                    if (renderQr()) clearInterval(retryTimer);
                  }, 150);
                  setTimeout(() => clearInterval(retryTimer), 3000);
                }
              }}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <div style={{ fontSize: '11px', color: '#64748b' }}>生成中...</div>
            </div>
            <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '36px', height: '36px', background: PIN_BLUE_COLOR, color: '#fff', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: '900', border: '2px solid #fff', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }}>
              wap
            </div>
          </div>

          <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '12px', padding: '8px 12px', marginBottom: '14px' }}>
            <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>あなたの専用フレンドコード</div>
            <div style={{ fontSize: '15px', fontWeight: '900', color: PIN_BLUE_COLOR, letterSpacing: '0.06em' }}>{myFriendCode}</div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => {
                navigator.clipboard?.writeText(myFriendCode);
                showToast(`📋 フレンドコード（${myFriendCode}）をコピーしました！`);
              }}
              style={{ flex: 1, padding: '10px', background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              コードをコピー
            </button>
            <button
              onClick={() => setIsMyQrOpen(false)}
              style={{ flex: 1, padding: '10px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              {t('close')}
            </button>
          </div>
        </div>
      </div>
    )}

    {isScanQrOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9000, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px', color: '#fff' }}>
        <div style={{ width: '100%', maxWidth: '340px', background: '#0f172a', borderRadius: '24px', padding: '24px', textAlign: 'center', boxShadow: '0 25px 60px rgba(0,0,0,0.6)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <h3 style={{ margin: '0 0 6px 0', fontSize: '18px', fontWeight: '900', color: '#38bdf8' }}>{t('scanQrCode')}</h3>
          <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#94a3b8' }}>QRコードを読み取るか、フレンドコードで申請を送れます</p>

          {scannerError && (
            <div style={{ fontSize: '11px', color: '#f43f5e', background: 'rgba(244,63,94,0.15)', padding: '8px', borderRadius: '8px', marginBottom: '10px', lineHeight: '1.4' }}>
              {scannerError}
            </div>
          )}

          <div style={{ width: '210px', height: '210px', margin: '0 auto 12px auto', border: '2px solid #38bdf8', borderRadius: '20px', overflow: 'hidden', background: '#000', position: 'relative' }}>
            <div ref={scannerRef} style={{ width: '100%', height: '100%' }}></div>
          </div>

          <div style={{ marginBottom: '12px' }}>
            <label style={{ display: 'inline-block', padding: '7px 14px', background: PIN_BLUE_COLOR, color: '#fff', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
              📁 保存したQR画像ファイルから読み取る
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  if (e.target.files && e.target.files[0]) {
                    const file = e.target.files[0];
                    const tempId = `temp-file-scanner-${Date.now()}`;
                    const tempDiv = document.createElement('div');
                    tempDiv.id = tempId;
                    tempDiv.style.display = 'none';
                    document.body.appendChild(tempDiv);
                    try {
                      const { Html5Qrcode } = await import('html5-qrcode');
                      const html5QrCode = new Html5Qrcode(tempId);
                      const decodedText = await html5QrCode.scanFile(file, true);
                      try { html5QrCode.clear(); } catch {}
                      await handleAddFriendByCode(decodedText);
                    } catch {
                      showWarning('⚠️ QRコードを検出できませんでした。別の画像をお試しください。');
                    } finally {
                      if (tempDiv.parentNode) {
                        tempDiv.parentNode.removeChild(tempDiv);
                      }
                      e.target.value = '';
                    }
                  }
                }}
              />
            </label>
          </div>

          <div style={{ background: 'rgba(255,255,255,0.08)', padding: '10px', borderRadius: '12px', marginBottom: '12px', textAlign: 'left' }}>
            <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#cbd5e1', marginBottom: '6px' }}>🔑 フレンドコードを入力して申請</div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                placeholder="WAP-XXXX-XXXX"
                value={manualFriendCodeInput}
                onChange={(e) => setManualFriendCodeInput(e.target.value)}
                style={{ flex: 1, padding: '8px 10px', borderRadius: '8px', border: '1px solid #475569', background: '#1e293b', color: '#fff', fontSize: '13px', outline: 'none', textTransform: 'uppercase' }}
              />
              <button
                type="button"
                disabled={isAddingFriend}
                onClick={() => handleAddFriendByCode(manualFriendCodeInput)}
                style={{ padding: '8px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', flexShrink: 0 }}
              >
                {isAddingFriend ? '...' : '申請'}
              </button>
            </div>
          </div>

          <button
            onClick={() => setIsScanQrOpen(false)}
            style={{ width: '100%', padding: '11px', background: '#334155', color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
          >
            キャンセル
          </button>
        </div>
      </div>
    )}

    {selectedFriend && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '340px', width: '100%', padding: '24px', textAlign: 'center', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', fontSize: '26px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px auto', fontWeight: 'bold' }}>
            {selectedFriend.name.charAt(0)}
          </div>
          <h3 style={{ margin: '0 0 4px 0', fontSize: '18px', fontWeight: '900' }}>{selectedFriend.name}</h3>
          {selectedFriend.friendCode && (
            <div style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, marginBottom: '6px' }}>
              🔑 {selectedFriend.friendCode}
            </div>
          )}
          <p style={{ margin: '0 0 16px 0', fontSize: '12px', color: '#64748b' }}>{selectedFriend.bio}</p>
          <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '12px', marginBottom: '16px', border: '1px solid #e2e8f0', fontSize: '12px', color: '#334155' }}>
            📍 投稿数: <b>{selectedFriend.postsCount}</b> 箇所のスポット
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              type="button"
              onClick={() => handleRemoveFriendWithConfirm(selectedFriend)}
              style={{ width: '100%', padding: '10px', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '12px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer' }}
            >
              🗑️ フレンドから消去する
            </button>
            <button
              onClick={() => setSelectedFriend(null)}
              style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
            >
              {t('close')}
            </button>
          </div>
        </div>
      </div>
    )}

    {isMultiPostsModalOpen && (
      <div style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', background: '#ffffff', color: '#0f172a', zIndex: 100001, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
        <div style={{ height: '52px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', flexShrink: 0, gap: '8px' }}>
          <button
            type="button"
            onClick={() => {
              setIsMultiPostsModalOpen(false);
              setMultiPostSearchKeyword('');
            }}
            style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '10px', padding: '6px 12px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
          >
            ← 戻る
          </button>

          <div style={{ fontSize: '14px', fontWeight: '900', color: PIN_BLUE_COLOR, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            📍 このエリアの投稿 ({sortedAndFilteredMultiPosts.length}件)
          </div>

          <select
            value={multiPostSortType}
            onChange={(e) => setMultiPostSortType(e.target.value as MultiPostSortType)}
            aria-label="並び替え"
            style={{ padding: '6px 8px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
          >
            <option value="newest">🕒 新着順</option>
            <option value="likes">❤️ いいね順</option>
            <option value="views">👀 閲覧順</option>
          </select>
        </div>

        <div style={{ padding: '8px 12px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
          <input
            type="text"
            placeholder="🔍 キーワードで投稿を検索（ヒットした投稿が上に来ます）"
            value={multiPostSearchKeyword}
            onChange={(e) => setMultiPostSearchKeyword(e.target.value)}
            style={{ width: '100%', padding: '7px 12px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '14px', outline: 'none', boxSizing: 'border-box', touchAction: 'manipulation' }}
          />
        </div>

        <div className="scrollable-content" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '10px 12px', paddingBottom: 'calc(44px + env(safe-area-inset-bottom, 0px))', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gridAutoRows: 'calc((100dvh - 156px) / 2)', gap: '10px', alignContent: 'start', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>
          {sortedAndFilteredMultiPosts.map(spot => {
            const thumbSrc = resolveSpotThumbnailSrc(spot);
            return (
              <div
                key={spot.id}
                onClick={() => {
                  setIsMultiPostsModalOpen(false);
                  setMultiPostSearchKeyword('');
                  handleOpenSpot(spot);
                }}
                style={{ background: '#f8fafc', borderRadius: '16px', overflow: 'hidden', border: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', flexDirection: 'column', height: '100%', boxShadow: '0 4px 12px rgba(0,0,0,0.06)', touchAction: 'manipulation', boxSizing: 'border-box' }}
              >
                <div style={{ flex: 1, minHeight: 0, width: '100%', background: '#0f172a', position: 'relative', overflow: 'hidden' }}>
                  <img
                    src={thumbSrc}
                    alt={spot.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || spot.cityName || 'WAP', spot.fileType === 'video');
                    }}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                  {spot.fileType === 'video' && (
                    <div style={{ position: 'absolute', top: '6px', right: '6px', background: 'rgba(15,23,42,0.78)', color: '#fff', borderRadius: '10px', padding: '2px 7px', fontSize: '10px', fontWeight: 'bold' }}>
                      ▶ 動画
                    </div>
                  )}
                </div>
                <div style={{ padding: '6px 10px', flexShrink: 0, background: '#ffffff' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '2px' }}>
                    <div style={{ width: '16px', height: '16px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', fontWeight: 'bold', flexShrink: 0 }}>
                      {spot.userName.charAt(0)}
                    </div>
                    <span style={{ fontSize: '10px', fontWeight: 'bold', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.userName}</span>
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{spot.title}</div>
                  <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }}>❤️ {spot.savedCount} ・ 👀 {spot.viewsCount}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    )}

    {selectedCalendarDate && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 8500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
        <div style={{ background: '#ffffff', color: '#0f172a', borderRadius: '24px', maxWidth: '380px', width: '100%', maxHeight: '80vh', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>📅 {selectedCalendarDate} 撮影の旅のログ</h3>
            <button onClick={() => setSelectedCalendarDate(null)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
          </div>

          <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', paddingRight: '4px' }}>
            {(() => {
              const targetNorm = normalizeDateKey(selectedCalendarDate);
              const daySpots = mySpots.filter(s => {
                if (getSpotPhotoDateKey(s) === targetNorm) return true;
                if (s.mediaList?.some(m => normalizeDateKey(m.createdAt) === targetNorm)) return true;
                return false;
              });

              if (daySpots.length === 0) {
                return <div style={{ textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>この日に撮影された投稿はありません 📭</div>;
              }

              return daySpots.map(s => (
                <div key={s.id} onClick={() => { setSelectedCalendarDate(null); handleOpenSpot(s); }} style={{ display: 'flex', gap: '10px', background: '#f8fafc', padding: '10px', borderRadius: '12px', border: '1px solid #e2e8f0', cursor: 'pointer', alignItems: 'center' }}>
                  <div style={{ width: '50px', height: '50px', borderRadius: '8px', overflow: 'hidden', background: '#0f172a', flexShrink: 0 }}>
                    <img
                      src={resolveSpotThumbnailSrc(s)}
                      alt={s.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || s.cityName || 'WAP', s.fileType === 'video');
                      }}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>📍 {s.cityName} ・ 撮影: {getSpotPhotoDateKey(s)}</div>
                  </div>
                </div>
              ));
            })()}
          </div>

          <button
            onClick={() => setSelectedCalendarDate(null)}
            style={{ width: '100%', marginTop: '12px', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer' }}
          >
            {t('close')}
          </button>
        </div>
      </div>
    )}

    <header style={{ height: '48px', padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: headerBgColor, color: headerTextColor, borderBottom: '1px solid #e2e8f0', flexShrink: 0, zIndex: 100, touchAction: 'none' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
        <button onClick={() => setIsSettingsOpen(true)} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', padding: '4px', flexShrink: 0, color: headerTextColor }}>
          ☰
        </button>
        <h1 style={{ margin: 0, fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR, letterSpacing: '-0.5px', flexShrink: 0 }}>wap</h1>
        <select
          value={userCountry}
          onChange={(e) => {
            setUserCountry(e.target.value);
            const conf = COUNTRIES[e.target.value];
            if (conf) {
              setTargetCenter([conf.lat, conf.lon]);
              setTargetZoom(conf.zoom);
            }
          }}
          style={{ background: '#f1f5f9', color: '#0f172a', border: 'none', borderRadius: '6px', padding: '3px 4px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', maxWidth: '140px', textOverflow: 'ellipsis' }}
        >
          {Object.entries(COUNTRIES).map(([code, c]) => (
            <option key={code} value={code}>
              {c.flag} {getLocalizedLabelText(c.names, userLangCode)} ({c.region})
            </option>
          ))}
        </select>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
        <button
          type="button"
          aria-label="最新情報に更新"
          title="最新情報に更新"
          disabled={isRefreshingLatest}
          onClick={handleHeaderLatestReload}
          style={{
            width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', borderRadius: '50%',
            background: '#f1f5f9', color: '#0f172a', border: '1px solid #cbd5e1',
            fontSize: '14px', fontWeight: 'bold', cursor: isRefreshingLatest ? 'default' : 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, touchAction: 'manipulation'
          }}
        >
          <span style={{ display: 'inline-block', transform: isRefreshingLatest ? 'rotate(180deg)' : 'none', transition: 'transform 0.35s ease' }}>
            🔄
          </span>
        </button>

        <button
          onClick={() => setCurrentTab('profile')}
          style={{
            width: '32px', height: '32px', minWidth: '32px', minHeight: '32px', borderRadius: '50%',
            background: userAvatar ? `url(${userAvatar}) center/cover` : PIN_BLUE_COLOR,
            color: '#fff', border: 'none', fontSize: '13px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', position: 'relative'
          }}
        >
          {!userAvatar && '👤'}
          {receivedFriendRequests.length > 0 && (
            <span style={{ position: 'absolute', top: '-2px', right: '-2px', width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444', border: '1.5px solid #fff' }} />
          )}
        </button>
      </div>
    </header>

    <div style={{ flex: 1, minHeight: 0, height: 'calc(100dvh - 48px - env(safe-area-inset-top, 0px))', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', padding: 0, margin: 0, boxSizing: 'border-box' }}>

      {/* マップタブ */}
      <div style={{ display: currentTab === 'map' ? 'flex' : 'none', flexDirection: 'column', height: '100%', width: '100%', flex: 1, minHeight: 0, position: 'relative', background: getMapContainerBgColor(mapTheme), border: 'none', boxSizing: 'border-box' }}>
        <div style={{ position: 'absolute', top: '10px', left: '12px', right: '12px', zIndex: 500, display: 'flex', flexDirection: 'column', gap: '6px', pointerEvents: 'none', boxSizing: 'border-box' }}>
          <div style={{ position: 'relative', pointerEvents: 'auto', boxSizing: 'border-box', touchAction: 'auto' }}>
            <form onSubmit={handleJumpLocationSearch} style={{ display: 'flex', gap: '8px', background: 'rgba(255,255,255,0.95)', color: '#000', backdropFilter: 'blur(10px)', padding: '5px 12px', borderRadius: '30px', boxShadow: '0 4px 18px rgba(0,0,0,0.1)', border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
              <input
                type="text"
                placeholder={t('searchPlaceholder')}
                value={mapSearchKeyword}
                onChange={(e) => setMapSearchKeyword(e.target.value)}
                style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', color: '#000', fontSize: '16px', fontWeight: '500', padding: '2px 4px', boxSizing: 'border-box', touchAction: 'manipulation' }}
              />
              <button
                type="submit"
                disabled={isSearchingLocation}
                style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '20px', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', boxSizing: 'border-box', flexShrink: 0 }}
              >
                {isSearchingLocation ? '...' : '🔍'}
              </button>
            </form>

            {mapSearchSuggestions.length > 0 && (
              <div style={{ position: 'absolute', top: '40px', insetInline: 0, background: '#ffffff', color: '#000', borderRadius: '12px', boxShadow: '0 8px 24px rgba(0,0,0,0.15)', overflow: 'hidden', zIndex: 600, border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
                {mapSearchSuggestions.map((item) => (
                  <div
                    key={item.place_id}
                    onClick={() => handleSelectMapSuggestion(item)}
                    style={{ padding: '8px 12px', fontSize: '12px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', boxSizing: 'border-box' }}
                  >
                    <span>📍</span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.display_name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pointerEvents: 'none', gap: '6px', boxSizing: 'border-box' }}>
            <button
              type="button"
              onClick={() => setIsModeSelectScreenOpen(true)}
              style={{
                padding: '6px 12px',
                borderRadius: '20px',
                border: '1px solid #e2e8f0',
                background: !isAllModesSelected ? PIN_BLUE_COLOR : 'rgba(255,255,255,0.96)',
                color: !isAllModesSelected ? '#ffffff' : '#0f172a',
                fontWeight: 'bold',
                fontSize: '11px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: 'calc(100% - 92px)',
                pointerEvents: 'auto',
                boxShadow: '0 4px 16px rgba(0,0,0,0.1)',
                touchAction: 'manipulation',
              }}
            >
              {filterButtonDisplayText}
            </button>

            <div style={{ display: 'flex', background: 'rgba(255,255,255,0.95)', padding: '3px 8px', borderRadius: '20px', boxShadow: '0 4px 18px rgba(0,0,0,0.1)', pointerEvents: 'auto', border: '1px solid #e2e8f0', boxSizing: 'border-box', touchAction: 'manipulation', flexShrink: 0 }}>
              <select
                value={displayScope}
                onChange={(e) => setDisplayScope(e.target.value as DisplayScope)}
                style={{ background: 'transparent', border: 'none', color: '#0f172a', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer', padding: '2px', outline: 'none' }}
              >
                <option value="world">{t('scopeWorld')}</option>
                <option value="friends">{t('scopeFriends')}</option>
                <option value="my">{t('scopeMy')}</option>
              </select>
            </div>
          </div>
        </div>

        <div ref={exportRef} style={{ flex: 1, width: '100%', height: '100%', minHeight: '200px', position: 'relative', background: getMapContainerBgColor(mapTheme), boxSizing: 'border-box' }}>
          <LeafletMapComponent
            spots={filteredSpots}
            center={currentMapCenter}
            zoom={currentMapZoom}
            targetCenter={targetCenter}
            targetZoom={targetZoom}
            theme={mapTheme}
            userLang={userLangCode}
            isVisibleTab={currentTab === 'map'}
            onMoveEnd={handleMapMoveEnd}
            onSelectSpot={(spot) => {
              const nearby = spots.filter(s => isSpotVisibleForUser(s) && Math.abs(s.lat - spot.lat) < 0.005 && Math.abs(s.lon - spot.lon) < 0.005);
              if (nearby.length > 1) {
                setMultiPostsList(nearby);
                setMultiPostSearchKeyword('');
                setMultiPostSortType('newest');
                setIsMultiPostsModalOpen(true);
              } else {
                handleOpenSpot(spot);
              }
            }}
            onSelectCluster={(groupSpots) => {
              setMultiPostsList(groupSpots);
              setMultiPostSearchKeyword('');
              setMultiPostSortType('newest');
              setIsMultiPostsModalOpen(true);
            }}
            onDoubleTap={handleMapDoubleTap}
          />

          <div style={{ position: 'absolute', bottom: '95px', right: '16px', zIndex: 400, display: 'flex', flexDirection: 'column', gap: '8px', boxSizing: 'border-box' }}>
            <button
              title="現在地へ移動"
              onClick={() => {
                if (navigator.geolocation) {
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      const lat = pos.coords.latitude;
                      const lon = pos.coords.longitude;
                      setUserGpsCoords([lat, lon]);
                      setTargetCenter([lat, lon]);
                      setTargetZoom(15);
                      if (pendingUploads.length > 0) {
                        setManualLat(lat.toString());
                        setManualLon(lon.toString());
                        setAddressSearchQuery('📍 現在地 (GPS)');
                      }
                      showToast('🎯 現在地を共有しました');
                    },
                    (err) => {
                      console.error(err);
                      setIsLocationGuideOpen(true);
                    },
                    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                  );
                } else {
                  showWarning('⚠️ お使いのブラウザは位置情報に対応していません。');
                }
              }}
              style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
            >
              🎯
            </button>
            <button
              title="引き戻す"
              onClick={handleStepZoomOut}
              style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#ffffff', border: `2px solid ${themeAccent}`, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
            >
              🪟
            </button>
            <button
              title="マップを保存"
              onClick={handleSaveMyMap}
              style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#0f172a', color: '#fff', border: 'none', boxShadow: '0 4px 16px rgba(0,0,0,0.3)', fontSize: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}
            >
              💾
            </button>
          </div>
        </div>

        <div style={{ position: 'absolute', bottom: '95px', left: '16px', zIndex: 450, boxSizing: 'border-box' }}>
          <label
            style={{
              padding: '10px 18px',
              background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              color: '#fff',
              borderRadius: '30px',
              fontWeight: '900',
              fontSize: '13px',
              boxShadow: '0 4px 20px rgba(2,132,199,0.4)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              textAlign: 'center',
              boxSizing: 'border-box',
            }}
          >
            <span>📷＋</span>
            <span>{t('addPhoto')}</span>
            <input type="file" accept="image/*,video/*" multiple onChange={handlePhotoSelect} style={{ display: 'none' }} />
          </label>
        </div>
      </div>

      {/* タイムラインタブ */}
      {currentTab === 'timeline' && (
        <div className="scrollable-content" style={{ flex: 1, overflowY: isAnyTimelineCommentOpen ? 'hidden' : 'auto', background: '#0f172a', display: 'flex', flexDirection: 'column', scrollSnapType: isAnyTimelineCommentOpen ? 'none' : 'y mandatory', height: '100%', WebkitOverflowScrolling: 'touch', touchAction: isAnyTimelineCommentOpen ? 'none' : 'pan-y', paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
          <div style={{ position: 'sticky', top: 0, zIndex: 500, padding: '10px 16px', background: 'rgba(15,23,42,0.9)', backdropFilter: 'blur(8px)', display: 'flex', gap: '8px' }}>
            <input
              type="text"
              placeholder="🔍 タグやワードで検索 (例: #絶景, 東京)"
              value={timelineSearchKeyword}
              onChange={(e) => setTimelineSearchKeyword(e.target.value)}
              style={{ flex: 1, padding: '8px 12px', borderRadius: '20px', border: '1px solid #334155', background: '#1e293b', color: '#fff', fontSize: '16px', outline: 'none', touchAction: 'manipulation' }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
            {timelineSpots.map((spot) => {
              const isCommentsOpen = openCommentsForSpot[spot.id] || false;
              const visibleComments = (spot.comments || []).filter((c) => isCommentVisibleForUser(c));
              const distBadge = getSpotDistanceBadgeText(spot);
              const inlineDraft = inlineCommentDrafts[spot.id] || '';
              const latestComments = visibleComments.slice(-2);

              return (
                <div
                  key={spot.id}
                  onClick={() => {
                    if (!isCommentsOpen) handleOpenSpot(spot);
                  }}
                  style={{ width: '100%', height: 'calc(100dvh - 48px - env(safe-area-inset-top, 0px))', scrollSnapAlign: 'start', scrollSnapStop: 'always', position: 'relative', display: 'flex', flexDirection: 'column', background: '#0f172a', overflow: 'hidden', cursor: 'pointer', flexShrink: 0, touchAction: isCommentsOpen ? 'none' : 'pan-y' }}
                >
                  <div style={{ flex: 1, width: '100%', height: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {spot.fileType === 'video' ? (
                      <TimelineAutoVideo
                        src={spot.fileUrl}
                        fallbackThumb={spot.thumbUrl}
                        spotTitle={spot.title || spot.cityName}
                        isMuted={isTimelineMuted}
                        onToggleMute={() => setIsTimelineMuted((prev) => !prev)}
                      />
                    ) : (
                      <img
                        src={resolveMediaSrc(spot.fileUrl, spot.thumbUrl, spot.title || spot.cityName || 'WAP', false)}
                        alt={spot.title}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(spot.title || spot.cityName || 'WAP', false);
                        }}
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        loading="lazy"
                      />
                    )}
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(0,0,0,0.9) 0%, transparent 55%, rgba(0,0,0,0.3) 100%)', pointerEvents: 'none' }}></div>
                  </div>

                  <div style={{ position: 'absolute', bottom: '92px', left: '14px', right: '76px', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                      <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: PIN_BLUE_COLOR, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                        {spot.userName.charAt(0)}
                      </div>
                      <div>
                        <div style={{ fontSize: '13px', fontWeight: 'bold' }}>{spot.userName}</div>
                        <div style={{ fontSize: '10px', color: '#cbd5e1' }}>
                          📍 {spot.cityName} ・ 撮影: {getSpotPhotoDateKey(spot)}
                          {distBadge ? ` (${distBadge})` : ''}
                        </div>
                      </div>
                      {!isMyOwnedSpot(spot) && (
                        <div style={{ display: 'flex', gap: '6px', marginLeft: 'auto' }}>
                          <button
                            type="button"
                            onClick={() => openReportModalForSpot(spot)}
                            style={{ background: 'rgba(239,68,68,0.22)', color: '#fecaca', border: '1px solid rgba(248,113,113,0.45)', borderRadius: '8px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                          >
                            🚨 通報
                          </button>
                          {spot.userId !== 'user-official' && (
                            <button
                              type="button"
                              onClick={() => handleBlockUser(spot.userId)}
                              style={{ background: 'rgba(15,23,42,0.75)', color: '#e2e8f0', border: '1px solid rgba(148,163,184,0.45)', borderRadius: '8px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                            >
                              🚫 ブロック
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <h3 style={{ margin: '0 0 3px 0', fontSize: '15px', fontWeight: 'bold' }}>{spot.title}</h3>
                    <p style={{ margin: '0 0 6px 0', fontSize: '12px', color: '#e2e8f0', lineHeight: '1.35' }}>{spot.description}</p>

                    <div style={{ background: 'rgba(255,255,255,0.95)', color: '#0f172a', borderRadius: '14px', padding: '8px 10px', boxShadow: '0 6px 20px rgba(0,0,0,0.35)' }}>
                      {latestComments.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginBottom: '6px' }}>
                          {latestComments.map((c) => (
                            <div key={c.id} style={{ fontSize: '11px', color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              <b>{c.userName}:</b> {c.text}
                            </div>
                          ))}
                        </div>
                      )}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleAddComment(spot.id, inlineDraft, true);
                        }}
                        style={{ display: 'flex', gap: '6px', alignItems: 'center' }}
                      >
                        <input
                          type="text"
                          placeholder="💬 タイムラインからコメント..."
                          value={inlineDraft}
                          onFocus={() => setIsKeyboardOpen(true)}
                          onBlur={() => setTimeout(() => setIsKeyboardOpen(false), 120)}
                          onChange={(e) =>
                            setInlineCommentDrafts((prev) => ({ ...prev, [spot.id]: e.target.value }))
                          }
                          style={{ flex: 1, padding: '7px 11px', borderRadius: '18px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '13px', outline: 'none' }}
                        />
                        <button
                          type="submit"
                          style={{ padding: '7px 12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '18px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                        >
                          {t('commentSend')}
                        </button>
                      </form>
                    </div>
                  </div>

                  <div style={{ position: 'absolute', right: '14px', bottom: '175px', display: 'flex', flexDirection: 'column', gap: '14px', alignItems: 'center', color: '#fff', pointerEvents: 'auto', touchAction: 'manipulation' }} onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => handleToggleLike(spot.id)}
                      style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '26px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                    >
                      <span>{likedSpotIds.includes(spot.id) ? '❤️' : '🤍'}</span>
                      <span style={{ fontSize: '11px', fontWeight: 'bold' }}>{spot.savedCount}</span>
                    </button>

                    <button
                      onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: !prev[spot.id] }))}
                      style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '24px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', touchAction: 'manipulation' }}
                    >
                      <span>💬</span>
                      <span style={{ fontSize: '11px', fontWeight: 'bold' }}>{visibleComments.length}</span>
                    </button>
                  </div>

                  {isCommentsOpen && (
                    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 99990, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', animation: 'fadeIn 0.2s ease', touchAction: 'none' }} onClick={(e) => { e.stopPropagation(); setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false })); }}>
                      <div style={{ background: '#ffffff', color: '#0f172a', width: '100%', maxHeight: '72vh', borderTopLeftRadius: '24px', borderTopRightRadius: '24px', display: 'flex', flexDirection: 'column', boxShadow: '0 -10px 40px rgba(0,0,0,0.3)', padding: '16px', paddingBottom: isKeyboardOpen ? '16px' : 'calc(92px + env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box', touchAction: 'pan-y' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ width: '40px', height: '4px', background: '#cbd5e1', borderRadius: '2px', alignSelf: 'center', marginBottom: '12px' }}></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                          <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '900', color: '#0f172a' }}>{visibleComments.length}件のコメント</h3>
                          <button onClick={() => setOpenCommentsForSpot(prev => ({ ...prev, [spot.id]: false }))} style={{ background: 'transparent', border: 'none', fontSize: '18px', cursor: 'pointer', color: '#64748b', touchAction: 'manipulation' }}>✕</button>
                        </div>

                        <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingBottom: '12px', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}>
                          {visibleComments.length > 0 ? (
                            visibleComments.map(c => {
                              const isMyComment = (c.userId && myOwnerIds.has(c.userId)) || c.userName === displayName || c.userName === userName;
                              return (
                                <div key={c.id} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                                  <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', fontSize: '13px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', flexShrink: 0 }}>
                                    {c.userName.charAt(0)}
                                  </div>
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                                      <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b' }}>{c.userName}</span>
                                      {!isMyComment && (
                                        <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                                          <button
                                            type="button"
                                            onClick={() => openReportModalForComment(spot.id, c)}
                                            style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                          >
                                            🚨 通報
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleBlockUser(c.userId || c.userName)}
                                            style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                          >
                                            🚫 ブロック
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '13px', color: '#0f172a', lineHeight: '1.4', wordBreak: 'break-word' }}>{c.text}</div>
                                    <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '2px' }}>{c.createdAt}</div>
                                  </div>
                                </div>
                              );
                            })
                          ) : (
                            <div style={{ textAlign: 'center', padding: '40px', color: '#94a3b8', fontSize: '12px' }}>コメントはまだありません。最初のコメントを投稿しよう！</div>
                          )}
                        </div>

                        <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', touchAction: 'manipulation' }}>
                          <input
                            type="text"
                            placeholder="すてきなコメントを書く..."
                            value={newCommentText}
                            onFocus={() => setIsKeyboardOpen(true)}
                            onBlur={() => setTimeout(() => setIsKeyboardOpen(false), 120)}
                            onChange={(e) => setNewCommentText(e.target.value)}
                            style={{ flex: 1, padding: '10px 14px', borderRadius: '24px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#0f172a', fontSize: '14px', outline: 'none', touchAction: 'manipulation' }}
                          />
                          <button
                            onClick={() => {
                              handleAddComment(spot.id, newCommentText);
                            }}
                            style={{ padding: '8px 16px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '20px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', touchAction: 'manipulation' }}
                          >
                            {t('commentSend')}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {timelineSpots.length === 0 && (
              <div style={{ textAlign: 'center', padding: '60px', color: '#94a3b8', fontSize: '13px' }}>
                該当する投稿が見つかりませんでした 📭
              </div>
            )}
          </div>
        </div>
      )}

      {/* ランキングタブ */}
      {currentTab === 'ranking' && (
        <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px' }}>🏆 {t('ranking')}</h2>
          {rankingSpots.map((s, i) => {
            const distBadge = getSpotDistanceBadgeText(s);
            return (
              <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ padding: '12px', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '12px', alignItems: 'center', cursor: 'pointer' }}>
                <span style={{ fontSize: '16px', fontWeight: 'bold', width: '24px' }}>#{i + 1}</span>
                <div style={{ width: '50px', height: '50px', borderRadius: '8px', overflow: 'hidden', background: '#0f172a', flexShrink: 0 }}>
                  <img
                    src={resolveSpotThumbnailSrc(s)}
                    alt={s.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || s.cityName || 'WAP', s.fileType === 'video');
                    }}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{s.title}</div>
                  <div style={{ fontSize: '11px', color: '#64748b' }}>
                    📍 {s.cityName}
                    {distBadge ? ` (${distBadge})` : ''}
                    {s.hasParking ? ' | 🅿️ 駐車場あり' : ''}
                    {s.isPetFriendly ? ' | 🐕 ペットOK' : ''}
                    {' | 👀 '}{s.viewsCount}{' | ❤️ '}{s.savedCount}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* マイページタブ */}
      {currentTab === 'profile' && (
        <div className="scrollable-content" style={{ flex: 1, overflowY: 'auto', padding: '16px', paddingBottom: 'calc(104px + env(safe-area-inset-bottom, 0px))', background: '#ffffff', touchAction: 'pan-y', boxSizing: 'border-box' }}>
          <div style={{ background: '#f8fafc', borderRadius: '20px', padding: '20px', border: '1px solid #e2e8f0', textAlign: 'center', boxSizing: 'border-box', marginBottom: '12px' }}>
            <div
              onClick={() => profileAvatarInputRef.current?.click()}
              style={{ width: '70px', height: '70px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '30px', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px auto', boxShadow: '0 4px 12px rgba(0,0,0,0.1)', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}
            >
              {!userAvatar && <span>👤</span>}
            </div>
            <h2 style={{ margin: '0 0 2px 0', fontSize: '18px' }}>{displayName}</h2>
            {userName && (
              <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 'bold', marginBottom: '6px' }}>
                @{userName}
              </div>
            )}
            <span style={{ fontSize: '11px', background: userRank.color, color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold', display: 'inline-block', marginBottom: '6px' }}>{userRank.title}</span>
            <p style={{ margin: '0 0 10px 0', fontSize: '12px', color: '#64748b' }}>{userBio}</p>

            <div
              onClick={() => {
                navigator.clipboard?.writeText(myFriendCode);
                showToast(`📋 フレンドコード（${myFriendCode}）をコピーしました！`);
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '12px', padding: '5px 12px', fontSize: '11px', fontWeight: '900', cursor: 'pointer', marginBottom: '12px' }}
            >
              <span>🔑 フレンドコード: {myFriendCode}</span>
              <span>📋</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px' }}>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                style={{ padding: '7px 14px', background: '#ffffff', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', touchAction: 'manipulation' }}
              >
                ✏️ プロフィール編集
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', textAlign: 'center', marginBottom: '16px' }}>
              <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{mySpots.length}</div>
                <div style={{ fontSize: '10px', color: '#64748b' }}>{t('posts')}</div>
              </div>
              <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{visitedCountryCount}</div>
                <div style={{ fontSize: '10px', color: '#64748b' }}>{t('visited')}</div>
              </div>
              <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: PIN_BLUE_COLOR }}>{totalMyViewsCount}</div>
                <div style={{ fontSize: '10px', color: '#64748b' }}>Views</div>
              </div>
              <div style={{ background: '#fff', padding: '8px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#f43f5e' }}>{totalMySavedCount}</div>
                <div style={{ fontSize: '10px', color: '#64748b' }}>Saves</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginBottom: '8px' }}>
              <button
                onClick={() => setIsMyQrOpen(true)}
                style={{ flex: 1, padding: '10px 12px', background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
              >
                <span>📱</span>
                <span>{t('myQrCode')}</span>
              </button>
              <button
                onClick={() => setIsScanQrOpen(true)}
                style={{ flex: 1, padding: '10px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '10px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
              >
                <span>📷</span>
                <span>{t('scanQrCode')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenDataTransferModal}
              style={{ width: '100%', padding: '9px 12px', background: '#ffffff', color: PIN_BLUE_COLOR, border: `1px solid ${PIN_BLUE_COLOR}`, borderRadius: '10px', fontWeight: 'bold', fontSize: '11px', cursor: 'pointer' }}
            >
              🔄 機種変更・削除時のデータ引き継ぎ
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '4px', marginBottom: '12px' }}>
            {(['posts', 'timeline', 'saved', 'badges', 'friends'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => {
                  setProfileSubTab(tab);
                  if (tab === 'friends') {
                    if (userName.trim()) {
                      registerSelfFriendDirectory(
                        currentUserId,
                        myFriendCode,
                        userName.trim(),
                        displayName,
                        userBio,
                        userAvatar
                      );
                    }
                    fetchFriendsFromSupabase(currentUserId, myFriendCode);
                  }
                }}
                style={{
                  padding: '8px 2px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                  background: profileSubTab === tab ? themeAccent : '#f8fafc',
                  color: profileSubTab === tab ? '#fff' : '#64748b',
                  fontWeight: 'bold',
                  fontSize: '10px',
                  cursor: 'pointer',
                  textAlign: 'center',
                  position: 'relative',
                }}
              >
                {tab === 'posts' ? t('tabPosts') : tab === 'timeline' ? t('tabTimeline') : tab === 'saved' ? t('tabSaved') : tab === 'badges' ? t('tabBadges') : t('tabFriends')}
                {tab === 'friends' && receivedFriendRequests.length > 0 && (
                  <span style={{ position: 'absolute', top: '-4px', right: '-2px', background: '#ef4444', color: '#fff', borderRadius: '999px', padding: '1px 5px', fontSize: '9px', fontWeight: '900' }}>
                    {receivedFriendRequests.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {profileSubTab === 'posts' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
              {mySpots.map((s) => (
                <div key={s.id} style={{ borderRadius: '12px', overflow: 'hidden', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>
                  <div onClick={() => handleOpenSpot(s)} style={{ height: '130px', background: '#0f172a', position: 'relative', cursor: 'pointer', overflow: 'hidden' }}>
                    <img
                      src={resolveSpotThumbnailSrc(s)}
                      alt={s.title}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || s.cityName || 'WAP', s.fileType === 'video');
                      }}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      loading="lazy"
                    />
                  </div>
                  <div style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                    <span
                      onClick={() => handleOpenSpot(s)}
                      style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'pointer', flex: 1 }}
                    >
                      {s.title}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteMySpot(s.id);
                      }}
                      style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 7px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
                    >
                      🗑️ 削除
                    </button>
                  </div>
                </div>
              ))}
              {mySpots.length === 0 && (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>
                  投稿したスポットがありません 📸
                </div>
              )}
            </div>
          )}

          {profileSubTab === 'timeline' && (
            <div style={{ background: '#f8fafc', borderRadius: '16px', padding: '16px', border: '1px solid #e2e8f0', position: 'relative' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px', marginBottom: '12px' }}>
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px 10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>📸 {calendarYear}年{calendarMonth}月撮影の記録</div>
                  <div style={{ fontSize: '16px', fontWeight: '900', color: PIN_BLUE_COLOR }}>{monthlyLogSummary.postCount}件</div>
                </div>
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '8px 10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 'bold' }}>🌍 撮影した国・エリア数</div>
                  <div style={{ fontSize: '16px', fontWeight: '900', color: '#10b981' }}>{monthlyLogSummary.countryCount}カ国</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => handleStepCalendarMonth(-1)}
                  aria-label="前の月へ"
                  style={{ width: '32px', height: '32px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                >
                  ◀
                </button>
                <h3 style={{ margin: 0, fontSize: '14px', fontWeight: 'bold', textAlign: 'center' }}>🗓️ 旅のログ（撮影日カレンダー）</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                  {(calendarYear !== currentActualYear || calendarMonth !== currentActualMonth) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarYear(currentActualYear);
                        setCalendarMonth(currentActualMonth);
                      }}
                      style={{ padding: '4px 8px', borderRadius: '8px', border: `1px solid ${PIN_BLUE_COLOR}`, background: '#f0f9ff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '10px', cursor: 'pointer' }}
                    >
                      今月
                    </button>
                  )}
                  {isViewingPastMonth ? (
                    <button
                      type="button"
                      onClick={() => handleStepCalendarMonth(1)}
                      aria-label="次の月へ"
                      style={{ width: '32px', height: '32px', borderRadius: '8px', border: `1px solid ${PIN_BLUE_COLOR}`, background: '#f0f9ff', color: PIN_BLUE_COLOR, fontWeight: 'bold', fontSize: '14px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      ▶
                    </button>
                  ) : (
                    <div style={{ width: '32px', height: '32px' }} />
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginBottom: '14px' }}>
                <select
                  value={calendarYear}
                  onChange={(e) => setCalendarYear(Number(e.target.value))}
                  style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 'bold', fontSize: '13px' }}
                >
                  {[2024, 2025, 2026, 2027, 2028].map(y => (
                    <option key={y} value={y}>{y}年</option>
                  ))}
                </select>
                <select
                  value={calendarMonth}
                  onChange={(e) => setCalendarMonth(Number(e.target.value))}
                  style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 'bold', fontSize: '13px' }}
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                    <option key={m} value={m}>{m}月</option>
                  ))}
                </select>
              </div>

              {(() => {
                const year = calendarYear;
                const month = calendarMonth - 1;
                const firstDayIndex = new Date(year, month, 1).getDay();
                const daysInMonth = new Date(year, month + 1, 0).getDate();

                const postMap = new Map<string, Spot>();
                mySpots.forEach(s => {
                  const photoKey = getSpotPhotoDateKey(s);
                  if (photoKey) postMap.set(photoKey, s);
                  s.mediaList?.forEach(m => {
                    const normMedia = normalizeDateKey(m.createdAt);
                    if (normMedia) postMap.set(normMedia, s);
                  });
                });

                const daysArray = [];
                for (let i = 0; i < firstDayIndex; i++) {
                  daysArray.push(null);
                }
                for (let d = 1; d <= daysInMonth; d++) {
                  const mStr = String(month + 1).padStart(2, '0');
                  const dStr = String(d).padStart(2, '0');
                  const canonicalKey = `${year}/${mStr}/${dStr}`;
                  const foundSpot: Spot | undefined = postMap.get(canonicalKey);

                  daysArray.push({ day: d, dateStr: canonicalKey, spot: foundSpot });
                }

                return (
                  <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '4px', textAlign: 'center', marginBottom: '6px', fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>
                      <div>日</div><div>月</div><div>火</div><div>水</div><div>木</div><div>金</div><div>土</div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
                      {daysArray.map((item, idx) => {
                        if (!item) return <div key={idx} style={{ height: '44px' }}></div>;
                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              if (item.spot) {
                                setSelectedCalendarDate(item.dateStr);
                              } else {
                                showToast('この日に撮影された投稿はありません');
                              }
                            }}
                            style={{
                              height: '44px',
                              borderRadius: '8px',
                              background: '#ffffff',
                              color: '#334155',
                              border: `2px solid ${item.spot ? PIN_BLUE_COLOR : '#e2e8f0'}`,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: item.spot ? 'pointer' : 'default',
                              position: 'relative',
                              overflow: 'hidden'
                            }}
                          >
                            {item.spot ? (
                              <>
                                <img
                                  src={resolveSpotThumbnailSrc(item.spot)}
                                  alt="thumb"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(item.spot!.title || 'WAP', item.spot!.fileType === 'video');
                                  }}
                                  style={{ width: '100%', height: '100%', objectFit: 'cover', position: 'absolute', inset: 0 }}
                                />
                                <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                  <span style={{ fontSize: '11px', fontWeight: '900', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>{item.day}</span>
                                </div>
                              </>
                            ) : (
                              <span style={{ fontSize: '11px', color: '#94a3b8' }}>{item.day}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {profileSubTab === 'saved' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '6px' }}>
              {savedSpots.map((s) => (
                <div key={s.id} onClick={() => handleOpenSpot(s)} style={{ height: '100px', borderRadius: '10px', overflow: 'hidden', cursor: 'pointer', background: '#0f172a', position: 'relative' }}>
                  <img
                    src={resolveSpotThumbnailSrc(s)}
                    alt={s.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(s.title || 'WAP', s.fileType === 'video');
                    }}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    loading="lazy"
                  />
                </div>
              ))}
              {savedSpots.length === 0 && (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '30px', color: '#64748b', fontSize: '12px' }}>
                  保存したスポットがありません ❤️
                </div>
              )}
            </div>
          )}

          {profileSubTab === 'badges' && (
            <div style={{ padding: '16px', background: '#f8fafc', borderRadius: '12px', textAlign: 'center', color: '#64748b', fontSize: '12px', border: '1px solid #e2e8f0' }}>
              🏅 獲得称号: {userRank.title}
            </div>
          )}

          {profileSubTab === 'friends' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', fontWeight: 'bold' }}>👥 フレンド ({acceptedFriends.length})</span>
                <button onClick={() => setIsScanQrOpen(true)} style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}>
                  📷 QR / 申請送信
                </button>
              </div>

              <div style={{ background: '#f0f9ff', padding: '8px 10px', borderRadius: '10px', border: '1px solid #bae6fd', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a' }}>自分のコード: <b style={{ color: PIN_BLUE_COLOR }}>{myFriendCode}</b></span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(myFriendCode);
                    showToast(`📋 ${myFriendCode} をコピーしました！`);
                  }}
                  style={{ background: PIN_BLUE_COLOR, color: '#fff', border: 'none', borderRadius: '6px', padding: '4px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  コピー
                </button>
              </div>

              <div style={{ display: 'flex', gap: '6px', background: '#f8fafc', padding: '8px', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <input
                  type="text"
                  placeholder="🔑 フレンドコードを入力 (例: WAP-ABCD-1234)"
                  value={manualFriendCodeInput}
                  onChange={(e) => setManualFriendCodeInput(e.target.value)}
                  style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#0f172a', fontSize: '13px', outline: 'none', textTransform: 'uppercase' }}
                />
                <button
                  type="button"
                  disabled={isAddingFriend}
                  onClick={() => handleAddFriendByCode(manualFriendCodeInput)}
                  style={{ padding: '7px 12px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '12px', cursor: 'pointer', flexShrink: 0 }}
                >
                  {isAddingFriend ? '...' : '申請'}
                </button>
              </div>

              {receivedFriendRequests.length > 0 && (
                <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '900', color: '#92400e' }}>
                    📩 届いたフレンド申請 ({receivedFriendRequests.length}件)
                  </div>
                  {receivedFriendRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ffffff', padding: '8px 10px', borderRadius: '10px', border: '1px solid #fde68a' }}
                    >
                      <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: '#f59e0b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '13px', flexShrink: 0 }}>
                        {req.name.charAt(0)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{req.name}</div>
                        <div style={{ fontSize: '10px', color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>{req.friendCode}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApproveFriendRequest(req)}
                        style={{ padding: '6px 10px', background: '#10b981', color: '#fff', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                      >
                        承認する ✓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelOrDeclineFriendRequest(req, false)}
                        style={{ padding: '6px 8px', background: '#f1f5f9', color: '#64748b', border: 'none', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                      >
                        拒否
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sentFriendRequests.length > 0 && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '11px', fontWeight: '900', color: '#475569' }}>
                    ⏳ 相手の承認待ち ({sentFriendRequests.length}件)
                  </div>
                  {sentFriendRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ffffff', padding: '8px 10px', borderRadius: '10px', border: '1px solid #e2e8f0' }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{req.name}</div>
                        <div style={{ fontSize: '10px', color: '#64748b' }}>{req.friendCode} ・ 承認待ち中</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCancelOrDeclineFriendRequest(req, true)}
                        style={{ padding: '5px 9px', background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                      >
                        申請取消
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {acceptedFriends.map((f) => (
                <div
                  key={f.id}
                  onClick={() => setSelectedFriend(f)}
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', cursor: 'pointer' }}
                >
                  <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: PIN_BLUE_COLOR, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '14px', flexShrink: 0 }}>
                    {f.name.charAt(0)}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</div>
                    <div style={{ fontSize: '10px', color: PIN_BLUE_COLOR, fontWeight: 'bold' }}>{f.friendCode}</div>
                    <div style={{ fontSize: '11px', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.bio}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveFriendWithConfirm(f);
                    }}
                    style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '5px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0, touchAction: 'manipulation' }}
                  >
                    🗑️ フレンド消去
                  </button>
                </div>
              ))}
              {acceptedFriends.length === 0 && receivedFriendRequests.length === 0 && sentFriendRequests.length === 0 && (
                <div style={{ textAlign: 'center', padding: '24px', color: '#64748b', fontSize: '12px' }}>
                  まだフレンドがいません。QRコードまたはフレンドコード（WAP-XXXX-XXXX）で申請を送ろう！ 📱
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>

    {/* ボトムナビゲーション */}
    {!isMultiPostsModalOpen && !isModeSelectScreenOpen && !isKeyboardOpen && pendingUploads.length === 0 && !selectedSpot && (
      <nav style={{ position: 'fixed', bottom: '12px', left: '16px', right: '16px', maxWidth: '420px', margin: '0 auto', height: '60px', background: 'rgba(255, 255, 255, 0.98)', backdropFilter: 'blur(12px)', border: '1px solid #cbd5e1', borderRadius: '30px', boxShadow: '0 8px 30px rgba(0, 0, 0, 0.2)', display: 'flex', justifyContent: 'space-around', alignItems: 'center', zIndex: 99999, boxSizing: 'border-box', padding: '0 8px', touchAction: 'manipulation' }}>
        <button onClick={() => { setSelectedSpot(null); setCurrentTab('map'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'map' ? 'bold' : 'normal', color: currentTab === 'map' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
          <span style={{ fontSize: '20px' }}>🗺️</span><span>{t('map')}</span>
        </button>
        <button onClick={() => { setSelectedSpot(null); setCurrentTab('timeline'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'timeline' ? 'bold' : 'normal', color: currentTab === 'timeline' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
          <span style={{ fontSize: '20px' }}>🗓️</span><span>{t('feed')}</span>
        </button>
        <button onClick={() => { setSelectedSpot(null); setCurrentTab('ranking'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'ranking' ? 'bold' : 'normal', color: currentTab === 'ranking' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation' }}>
          <span style={{ fontSize: '20px' }}>🏆</span><span>{t('ranking')}</span>
        </button>
        <button onClick={() => { setSelectedSpot(null); setCurrentTab('profile'); }} style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: '12px', fontWeight: currentTab === 'profile' ? 'bold' : 'normal', color: currentTab === 'profile' ? themeAccent : '#64748b', padding: '6px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', flex: 1, touchAction: 'manipulation', position: 'relative' }}>
          <span style={{ fontSize: '20px' }}>👤</span><span>{t('profile')}</span>
          {receivedFriendRequests.length > 0 && (
            <span style={{ position: 'absolute', top: '4px', right: '22%', width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444' }} />
          )}
        </button>
      </nav>
    )}

    {isSettingsOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 6000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
        <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '400px', width: '100%', maxHeight: '85vh', overflowY: 'auto', touchAction: 'pan-y' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '900' }}>{t('settings')}</h3>
            <button onClick={() => setIsSettingsOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '16px', cursor: 'pointer' }}>✕</button>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsSettingsOpen(false);
              handleOpenDataTransferModal();
            }}
            style={{ width: '100%', padding: '10px 12px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '10px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', marginBottom: '12px', textAlign: 'left' }}
          >
            🔄 データ引き継ぎ（機種変更・削除時のバックアップ/復元）
          </button>

          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('langSetting')}</label>
            <select
              value={userLangCode}
              onChange={(e) => handleSelectLanguageWithNotice(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontWeight: 'bold' }}
            >
              {Object.entries(LANGUAGES).map(([code, lang]) => (
                <option key={code} value={code}>
                  {lang.flag} {lang.nativeName} ({lang.name})
                </option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('mapColorSetting')}</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
              {(
                [
                  { id: 'light', labelKey: 'mapColorWhite' },
                  { id: 'dark', labelKey: 'mapColorDark' },
                  { id: 'pastel', labelKey: 'mapColorBase' },
                ] as const
              ).map(({ id, labelKey }) => {
                const active = mapTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMapTheme(id)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: '10px',
                      border: `2px solid ${active ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                      background: active ? '#f0f9ff' : '#ffffff',
                      color: active ? PIN_BLUE_COLOR : '#0f172a',
                      fontSize: '11px',
                      fontWeight: 'bold',
                      cursor: 'pointer',
                    }}
                  >
                    {t(labelKey)}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '12px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>{t('baseCountrySetting')}（全{Object.keys(COUNTRIES).length}カ国）</label>
            <input
              type="text"
              placeholder={t('countrySearchPlaceholder')}
              value={countrySearchQuery}
              onChange={(e) => setCountrySearchQuery(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', marginBottom: '6px', boxSizing: 'border-box', touchAction: 'manipulation' }}
            />

            <div className="scrollable-content" style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px', touchAction: 'pan-y' }}>
              {Object.entries(filteredCountries).map(([region, countries]) => (
                <div key={region}>
                  <div style={{ fontSize: '10px', fontWeight: 'bold', color: PIN_BLUE_COLOR, margin: '4px 0' }}>{region}</div>
                  {countries.map(([code, c]) => {
                    const isSelected = userCountry === code;
                    return (
                      <div
                        key={code}
                        onClick={() => setUserCountry(code)}
                        style={{
                          padding: '6px 8px',
                          borderRadius: '6px',
                          background: isSelected ? '#f0f9ff' : '#ffffff',
                          border: `1px solid ${isSelected ? PIN_BLUE_COLOR : '#f1f5f9'}`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        <span style={{ fontWeight: isSelected ? 'bold' : 'normal', color: isSelected ? PIN_BLUE_COLOR : '#0f172a' }}>
                          {c.flag} {getLocalizedLabelText(c.names, userLangCode)}
                        </span>
                        {isSelected && <span style={{ color: PIN_BLUE_COLOR, fontSize: '11px' }}>✓</span>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {blockedUsers.length > 0 && (
            <div style={{ marginBottom: '14px', background: '#f8fafc', padding: '10px', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', marginBottom: '6px' }}>
                {t('blockListTitle')} ({blockedUsers.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {blockedUsers.map((uid) => (
                  <div key={uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px', background: '#fff', padding: '4px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                    <span>ID: {uid}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockedUsers((prev) => prev.filter((id) => id !== uid));
                        showToast('ブロックを解除しました');
                      }}
                      style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '3px 8px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                    >
                      解除
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
            <button
              onClick={() => setIsGuideModalOpen(true)}
              style={{ padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'left' }}
            >
              📖 {t('guideTitle')}
            </button>
            <button
              onClick={() => setIsEulaModalOpen(true)}
              style={{ padding: '10px', background: '#f1f5f9', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', textAlign: 'left' }}
            >
              📜 {t('eulaTitle')}
            </button>
            <a
              href="mailto:wap.support.official@gmail.com?subject=【wap】お問い合わせ"
              style={{
                padding: '10px',
                background: '#e0f2fe',
                color: PIN_BLUE_COLOR,
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 'bold',
                textDecoration: 'none',
                textAlign: 'center',
                display: 'block'
              }}
            >
              {t('supportContactBtn')}
            </a>
            <button
              type="button"
              disabled={isDeletingAccount}
              onClick={handleDeleteAccountAndPosts}
              style={{ padding: '10px', background: '#fef2f2', color: '#ef4444', border: 'none', borderRadius: '8px', fontSize: '12px', fontWeight: 'bold', cursor: isDeletingAccount ? 'not-allowed' : 'pointer', textAlign: 'center' }}
            >
              {isDeletingAccount ? '削除処理中...' : t('deleteAccountBtn')}
            </button>
          </div>

          <button
            onClick={() => {
              setIsSettingsOpen(false);
              showToast('⚙️ 設定を保存しました！');
            }}
            style={{ width: '100%', padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '14px', cursor: 'pointer' }}
          >
            {t('close')}
          </button>
        </div>
      </div>
    )}

    {isEulaModalOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 7000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
        <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y' }}>
          <h3 style={{ margin: '0 0 10px 0', fontSize: '16px', fontWeight: 'bold' }}>{t('eulaTitle')}</h3>
          <div style={{ fontSize: '12px', color: '#475569', lineHeight: '1.6', whiteSpace: 'pre-line', marginBottom: '16px' }}>
            {t('eulaFullText')}
          </div>
          <button onClick={() => setIsEulaModalOpen(false)} style={{ width: '100%', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}>
            {t('close')}
          </button>
        </div>
      </div>
    )}

    {isGuideModalOpen && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 7000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', touchAction: 'manipulation' }}>
        <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '24px', paddingBottom: 'calc(36px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px', maxWidth: '420px', width: '100%', maxHeight: '80vh', overflowY: 'auto', touchAction: 'pan-y', whiteSpace: 'pre-line', fontSize: '13px', lineHeight: '1.6' }}>
          {t('guideFullText')}
          <button onClick={() => setIsGuideModalOpen(false)} style={{ width: '100%', padding: '10px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', marginTop: '16px' }}>
            {t('close')}
          </button>
        </div>
      </div>
    )}

    {/* 詳細モーダル */}
    {selectedSpot && (
      <div style={{ position: 'fixed', inset: 0, background: '#ffffff', color: '#0f172a', zIndex: 2000, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxSizing: 'border-box', paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ height: '48px', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', background: '#ffffff', zIndex: 10, boxSizing: 'border-box', gap: '6px', flexShrink: 0 }}>
          <button onClick={() => setSelectedSpot(null)} style={{ background: 'transparent', border: 'none', fontSize: '15px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}>
            ← 戻る
          </button>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {isMyOwnedSpot(selectedSpot) ? (
              <>
                <button
                  type="button"
                  onClick={() => handleStartEditMySpot(selectedSpot)}
                  style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  ✏️ 編集
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMySpot(selectedSpot.id)}
                  style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  🗑️ 削除
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => openReportModalForSpot(selectedSpot)}
                  style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fee2e2', borderRadius: '8px', padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  {t('reportSpot')}
                </button>
                {selectedSpot.userId !== 'user-official' && (
                  <button
                    onClick={() => handleBlockUser(selectedSpot.userId)}
                    style={{ background: '#f1f5f9', color: '#64748b', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '4px 8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
                  >
                    {t('blockUser')}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="scrollable-content" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 16px 16px 16px', maxWidth: '640px', margin: '0 auto', width: '100%', boxSizing: 'border-box', touchAction: 'pan-y' }}>
          <div
            onClick={() => {
              if (selectedSpot.mediaList && selectedSpot.mediaList.length > 1) {
                setActiveMediaIndex((prev) => (prev + 1) % selectedSpot.mediaList!.length);
              }
            }}
            style={{ width: '100%', height: '360px', minHeight: '320px', background: '#0f172a', borderRadius: '18px', overflow: 'hidden', marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', cursor: selectedSpot.mediaList && selectedSpot.mediaList.length > 1 ? 'pointer' : 'default' }}
          >
            {(() => {
              const currentMedia = selectedSpot.mediaList && selectedSpot.mediaList[activeMediaIndex]
                ? selectedSpot.mediaList[activeMediaIndex]
                : { fileUrl: selectedSpot.fileUrl, thumbUrl: selectedSpot.thumbUrl, fileType: selectedSpot.fileType };
              const labelSeed = selectedSpot.title || selectedSpot.cityName || 'WAP';
              const safePoster = resolveMediaSrc(currentMedia.thumbUrl, selectedSpot.thumbUrl, labelSeed, currentMedia.fileType === 'video');
              return currentMedia.fileType === 'video' ? (
                <video
                  src={currentMedia.fileUrl}
                  poster={safePoster}
                  controls
                  autoPlay
                  loop
                  muted={false}
                  playsInline
                  preload="auto"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <img
                  src={resolveMediaSrc(currentMedia.fileUrl, selectedSpot.fileUrl, labelSeed, false)}
                  alt={selectedSpot.title}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = createCustomSpotPlaceholder(labelSeed, false);
                  }}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              );
            })()}

            {selectedSpot.mediaList && selectedSpot.mediaList.length > 1 && (
              <div style={{ position: 'absolute', bottom: '10px', background: 'rgba(0,0,0,0.6)', color: '#fff', padding: '4px 10px', borderRadius: '12px', fontSize: '11px', fontWeight: 'bold' }}>
                📷 {activeMediaIndex + 1} / {selectedSpot.mediaList.length} (タップして次の写真へ)
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', background: '#f8fafc', padding: '8px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '10px', fontSize: '12px' }}>
            <span style={{ fontWeight: 'bold', color: '#0f172a' }}>
              📍 {selectedSpot.cityName} ・ 撮影: {getSpotPhotoDateKey(selectedSpot)} ・ {selectedSpot.userName}
            </span>
            {getSpotDistanceBadgeText(selectedSpot) && (
              <span style={{ background: '#e0f2fe', color: PIN_BLUE_COLOR, padding: '3px 9px', borderRadius: '10px', fontWeight: '900', fontSize: '11px' }}>
                📏 {getSpotDistanceBadgeText(selectedSpot)}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', boxSizing: 'border-box' }}>
            <a
              href={`[https://www.google.com/maps/search/?api=1&query=$](https://www.google.com/maps/search/?api=1&query=$){selectedSpot.lat},${selectedSpot.lon}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                flex: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '11px',
                background: '#10b981',
                color: '#fff',
                borderRadius: '12px',
                fontWeight: 'bold',
                fontSize: '13px',
                textDecoration: 'none',
                boxSizing: 'border-box'
              }}
            >
              <span>🧭</span>
              <span>{t('openGoogleMaps')}</span>
            </a>

            <button
              onClick={() => handleToggleLike(selectedSpot.id)}
              style={{
                flex: 1,
                padding: '11px',
                background: likedSpotIds.includes(selectedSpot.id) ? '#f43f5e' : '#f1f5f9',
                color: likedSpotIds.includes(selectedSpot.id) ? '#fff' : '#0f172a',
                border: 'none',
                borderRadius: '12px',
                fontWeight: 'bold',
                fontSize: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '4px',
                boxSizing: 'border-box'
              }}
            >
              <span style={{ color: '#f43f5e' }}>❤️</span>
              <span>{selectedSpot.savedCount}</span>
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px', gap: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 'bold', flex: 1 }}>
              {selectedSpot.mediaList && selectedSpot.mediaList[activeMediaIndex]?.title ? selectedSpot.mediaList[activeMediaIndex].title : selectedSpot.title}
            </h2>
            <button
              type="button"
              onClick={() => handleTranslateDescription(selectedSpot.id, selectedSpot.mediaList?.[activeMediaIndex]?.description || selectedSpot.description)}
              style={{ background: translatedDescriptions[selectedSpot.id] ? PIN_BLUE_COLOR : '#e0f2fe', color: translatedDescriptions[selectedSpot.id] ? '#ffffff' : PIN_BLUE_COLOR, border: 'none', borderRadius: '16px', padding: '6px 14px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
            >
              {translatedDescriptions[selectedSpot.id] ? '🌐 原文に戻す' : t('translate')}
            </button>
          </div>

          <p style={{ fontSize: '13px', color: '#334155', lineHeight: '1.6', whiteSpace: 'pre-wrap', marginBottom: '10px' }}>
            {translatedDescriptions[selectedSpot.id] || (selectedSpot.mediaList?.[activeMediaIndex]?.description || selectedSpot.description)}
          </p>

          {inferSpotSeasonalTags(selectedSpot).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
              {inferSpotSeasonalTags(selectedSpot).map((st) => (
                <span key={st} style={{ fontSize: '11px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', padding: '4px 10px', borderRadius: '14px', fontWeight: 'bold' }}>
                  🌿 {st}
                </span>
              ))}
            </div>
          )}

          {(selectedSpot.hasParking || selectedSpot.isPetFriendly) && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
              {selectedSpot.hasParking && (
                <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                  🅿️ 駐車場ありスポット
                </div>
              )}
              {selectedSpot.isPetFriendly && (
                <div style={{ fontSize: '12px', color: '#15803d', background: '#f0fdf4', padding: '8px 12px', borderRadius: '8px', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>
                  🐕 ペットOKスポット
                </div>
              )}
            </div>
          )}

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
            {(() => {
              const visibleDetailComments = (selectedSpot.comments || []).filter((c) => isCommentVisibleForUser(c));
              return (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <h3 style={{ fontSize: '14px', fontWeight: 'bold', margin: 0 }}>
                      💬 コメント ({visibleDetailComments.length})
                    </h3>
                    {replyTargetUser && (
                      <span onClick={() => setReplyTargetUser(null)} style={{ color: '#ef4444', fontSize: '11px', cursor: 'pointer' }}>返信先: @{replyTargetUser} (解除 ✕)</span>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {visibleDetailComments.map((c) => {
                      const isMyComment = (c.userId && myOwnerIds.has(c.userId)) || c.userName === displayName || c.userName === userName;
                      return (
                        <div
                          key={c.id}
                          style={{ background: replyTargetUser === c.userName ? '#e0f2fe' : '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0' }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '2px' }}>
                            <span
                              onClick={() => setReplyTargetUser(c.userName)}
                              style={{ fontSize: '11px', fontWeight: 'bold', color: PIN_BLUE_COLOR, cursor: 'pointer' }}
                            >
                              {c.userName} (タップして返信)
                            </span>
                            {!isMyComment && (
                              <div style={{ display: 'flex', gap: '4px' }}>
                                <button
                                  type="button"
                                  onClick={() => openReportModalForComment(selectedSpot.id, c)}
                                  style={{ background: '#fef2f2', color: '#ef4444', border: '1px solid #fecaca', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                >
                                  🚨 通報
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleBlockUser(c.userId || c.userName)}
                                  style={{ background: '#f1f5f9', color: '#475569', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '2px 6px', fontSize: '10px', fontWeight: 'bold', cursor: 'pointer' }}
                                >
                                  🚫 ブロック
                                </button>
                              </div>
                            )}
                          </div>
                          <div
                            onClick={() => setReplyTargetUser(c.userName)}
                            style={{ fontSize: '12px', color: '#334155', cursor: 'pointer' }}
                          >
                            {c.text}
                          </div>
                        </div>
                      );
                    })}
                    {visibleDetailComments.length === 0 && (
                      <div style={{ fontSize: '12px', color: '#64748b', padding: '20px 12px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px' }}>
                        コメントはまだありません。下の入力欄から感想を送ってみましょう！
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        <div style={{ borderTop: '1px solid #e2e8f0', background: '#ffffff', padding: '8px 16px', flexShrink: 0, boxShadow: '0 -4px 16px rgba(0,0,0,0.06)' }}>
          <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="text"
              placeholder={replyTargetUser ? `@${replyTargetUser} への返信...` : t('commentPlaceholder')}
              value={newCommentText}
              onChange={(e) => setNewCommentText(e.target.value)}
              style={{ flex: 1, padding: '10px 14px', borderRadius: '20px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '15px', touchAction: 'manipulation', outline: 'none' }}
            />
            <button
              onClick={() => handleAddComment(selectedSpot.id)}
              style={{ padding: '10px 16px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '20px', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', flexShrink: 0 }}
            >
              {t('commentSend')}
            </button>
          </div>
        </div>
      </div>
    )}

    {/* 投稿作成モーダル */}
    {pendingUploads.length > 0 && (
      <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 4000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '14px', paddingBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))', touchAction: 'pan-y' }}>
        <div className="scrollable-content" style={{ background: '#ffffff', color: '#0f172a', padding: '18px', paddingBottom: '24px', borderRadius: '20px', maxWidth: '460px', width: '100%', maxHeight: '90dvh', overflowY: 'auto', touchAction: 'pan-y', WebkitOverflowScrolling: 'touch', boxSizing: 'border-box' }}>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 'bold' }}>
              📷 投稿の作成 ({currentUploadIndex + 1}/{pendingUploads.length})
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: '#f1f5f9', padding: '4px 10px', borderRadius: '20px' }}>
              <div style={{ width: '24px', height: '24px', borderRadius: '50%', background: userAvatar ? `url(${userAvatar}) center/cover` : themeAccent, color: '#fff', fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {!userAvatar && displayName.charAt(0)}
              </div>
              <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#0f172a' }}>{displayName}</span>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px', touchAction: 'manipulation' }}>
            <button
              type="button"
              onClick={() => appendMoreMediaInputRef.current?.click()}
              style={{ flex: 1, padding: '7px 10px', background: '#f0f9ff', color: PIN_BLUE_COLOR, border: '1px solid #bae6fd', borderRadius: '8px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
            >
              ＋ 写真・動画を追加する
            </button>
            {pendingUploads.length > 1 && (
              <button
                type="button"
                onClick={() => setSeparateCaptionsMode(prev => !prev)}
                style={{
                  flex: 1,
                  padding: '7px 10px',
                  background: separateCaptionsMode ? PIN_BLUE_COLOR : '#f8fafc',
                  color: separateCaptionsMode ? '#ffffff' : '#0f172a',
                  border: `1px solid ${separateCaptionsMode ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                  borderRadius: '8px',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  touchAction: 'manipulation'
                }}
              >
                {separateCaptionsMode ? '✓ キャプションを分けて入力中' : '✏️ キャプションを分けて入力する'}
              </button>
            )}
          </div>

          <div
            ref={previewBoxRef}
            onMouseDown={(e) => {
              isDraggingRef.current = true;
              dragStartRef.current = { x: e.clientX - previewOffset.x, y: e.clientY - previewOffset.y };
            }}
            onMouseMove={(e) => {
              if (!isDraggingRef.current) return;
              applySafePreviewMove(previewScale, {
                x: e.clientX - dragStartRef.current.x,
                y: e.clientY - dragStartRef.current.y,
              });
            }}
            onMouseUp={() => {
              isDraggingRef.current = false;
              applySafePreviewMove(previewScale, previewOffset);
            }}
            onMouseLeave={() => {
              if (isDraggingRef.current) {
                isDraggingRef.current = false;
                applySafePreviewMove(previewScale, previewOffset);
              }
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 1) {
                isDraggingRef.current = true;
                dragStartRef.current = { x: e.touches[0].clientX - previewOffset.x, y: e.touches[0].clientY - previewOffset.y };
                initialPinchDistRef.current = null;
              } else if (e.touches.length === 2) {
                isDraggingRef.current = false;
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                initialPinchDistRef.current = Math.sqrt(dx * dx + dy * dy);
                initialScaleRef.current = previewScale;
              }
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && initialPinchDistRef.current !== null) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const nextScale = initialScaleRef.current * (dist / initialPinchDistRef.current);
                applySafePreviewMove(nextScale, previewOffset);
              } else if (isDraggingRef.current && e.touches.length === 1) {
                applySafePreviewMove(previewScale, {
                  x: e.touches[0].clientX - dragStartRef.current.x,
                  y: e.touches[0].clientY - dragStartRef.current.y,
                });
              }
            }}
            onTouchEnd={() => {
              isDraggingRef.current = false;
              initialPinchDistRef.current = null;
              applySafePreviewMove(previewScale, previewOffset);
            }}
            style={{ width: '100%', height: '250px', borderRadius: '14px', overflow: 'hidden', background: '#0f172a', border: '1px solid #cbd5e1', marginBottom: '8px', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none' }}
          >
            {pendingUploads[currentUploadIndex].fileType === 'image' ? (
              <img
                src={pendingUploads[currentUploadIndex].fileUrl}
                alt="preview"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                  transformOrigin: 'center center',
                  transition: isDraggingRef.current ? 'none' : 'transform 0.2s ease-out'
                }}
              />
            ) : (
              <video
                src={pendingUploads[currentUploadIndex].fileUrl}
                poster={pendingUploads[currentUploadIndex].thumbUrl}
                controls={false}
                autoPlay
                loop
                muted
                playsInline
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                  transformOrigin: 'center center',
                  transition: isDraggingRef.current ? 'none' : 'transform 0.2s ease-out'
                }}
              />
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '12px', background: '#f8fafc', padding: '6px 10px', borderRadius: '8px', border: '1px solid #e2e8f0', touchAction: 'manipulation' }}>
            <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>
              📸 撮影日: {pendingUploads[currentUploadIndex].dateTime || formatZeroPaddedDate(nowDateObj)}（ログ反映日）
            </span>
            <button
              type="button"
              onClick={resetPreviewToSafeCenter}
              style={{ background: '#e2e8f0', border: 'none', borderRadius: '6px', padding: '0 8px', height: '28px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', touchAction: 'manipulation' }}
            >
              位置をリセット
            </button>
          </div>

          {(currentUploadIndex === 0 || separateCaptionsMode) && (
            <>
              {currentUploadIndex === 0 && (
                <>
                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                    🏷️ スポットのカテゴリを選択
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px', marginBottom: '12px', touchAction: 'manipulation' }}>
                    {ALL_MODES.map(({ cat, emoji, labelKey }) => {
                      const isSelected = postCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPostCategory(cat)}
                          style={{
                            padding: '8px 4px',
                            borderRadius: '10px',
                            border: `2px solid ${isSelected ? themeAccent : '#e2e8f0'}`,
                            background: isSelected ? '#f0f9ff' : '#ffffff',
                            color: isSelected ? themeAccent : '#64748b',
                            fontWeight: 'bold',
                            fontSize: '11px',
                            cursor: 'pointer',
                            touchAction: 'manipulation'
                          }}
                        >
                          {emoji} {t(labelKey)}
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '12px', touchAction: 'manipulation' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '11px', fontWeight: '900', color: '#0f172a' }}>
                        🌿 {currentConfig.flag} {getLocalizedLabelText(currentConfig.names, userLangCode)}（撮影日: {pendingUploads[currentUploadIndex].dateTime || formatZeroPaddedDate(nowDateObj)}）の季節・自然現象タグ
                      </span>
                      <button
                        type="button"
                        onClick={() => setPostShowAllSeasons((prev) => !prev)}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '8px',
                          border: `1px solid ${postShowAllSeasons ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                          background: postShowAllSeasons ? '#e0f2fe' : '#ffffff',
                          color: postShowAllSeasons ? PIN_BLUE_COLOR : '#475569',
                          fontSize: '10px',
                          fontWeight: 'bold',
                          cursor: 'pointer',
                          touchAction: 'manipulation',
                        }}
                      >
                        {postShowAllSeasons ? '✓ 全季節表示中' : '🔄 他の季節も見る'}
                      </button>
                    </div>

                    {!postShowAllSeasons && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px', marginBottom: '8px' }}>
                        {ALL_SEASON_KEYS.map((sKey) => {
                          const active = postSeasonKey === sKey;
                          return (
                            <button
                              key={sKey}
                              type="button"
                              onClick={() => setPostSeasonKey(sKey)}
                              style={{
                                padding: '5px 2px',
                                borderRadius: '8px',
                                border: `1px solid ${active ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                                background: active ? PIN_BLUE_COLOR : '#ffffff',
                                color: active ? '#ffffff' : '#0f172a',
                                fontSize: '10px',
                                fontWeight: 'bold',
                                cursor: 'pointer',
                                touchAction: 'manipulation',
                              }}
                            >
                              {SEASON_META[sKey].emoji} {SEASON_META[sKey].label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {availablePostSeasonTags.map((tagItem) => {
                        const selected = selectedPostSeasonalTags.includes(tagItem.label);
                        return (
                          <button
                            key={`${tagItem.season}-${tagItem.id}`}
                            type="button"
                            onClick={() => togglePostSeasonalTag(tagItem.label)}
                            style={{
                              padding: '5px 10px',
                              borderRadius: '16px',
                              border: `1.5px solid ${selected ? PIN_BLUE_COLOR : '#cbd5e1'}`,
                              background: selected ? PIN_BLUE_COLOR : '#ffffff',
                              color: selected ? '#ffffff' : '#0f172a',
                              fontSize: '11px',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              touchAction: 'manipulation',
                            }}
                          >
                            {tagItem.emoji} {tagItem.label} {selected ? '✓' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', display: 'block', marginBottom: '4px' }}>
                    🌐 反映させるマップモードを選択
                  </label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '12px', touchAction: 'manipulation' }}>
                    {(['world', 'friends', 'my'] as const).map((scope) => {
                      const isSelected = selectedScopes.includes(scope);
                      return (
                        <div
                          key={scope}
                          onClick={() => toggleScopeSelection(scope)}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '10px',
                            border: `2px solid ${isSelected ? themeAccent : '#e2e8f0'}`,
                            background: isSelected ? '#f0f9ff' : '#ffffff',
                            cursor: 'pointer',
                            fontSize: '12px',
                            fontWeight: 'bold',
                            color: isSelected ? themeAccent : '#0f172a',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            touchAction: 'manipulation'
                          }}
                        >
                          <span>{scope === 'world' ? `🌎 ${t('world')}` : scope === 'friends' ? `👥 ${t('friends')}` : `📍 ${t('myMap')}`}</span>
                          <span>{isSelected ? '☑️' : '☐'}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', marginBottom: '12px', touchAction: 'manipulation' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 'bold', color: '#0f172a', cursor: 'pointer', touchAction: 'manipulation' }}>
                    <input
                      type="checkbox"
                      checked={pendingUploads[currentUploadIndex].hasParking}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, hasParking: checked } : item));
                      }}
                    />
                    <span>🅿️ 駐車場あり</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 'bold', color: '#0f172a', cursor: 'pointer', touchAction: 'manipulation' }}>
                    <input
                      type="checkbox"
                      checked={pendingUploads[currentUploadIndex].isPetFriendly}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, isPetFriendly: checked } : item));
                      }}
                    />
                    <span>🐕 ペットOK</span>
                  </label>
                </div>
                <div style={{ fontSize: '10px', color: PIN_BLUE_COLOR, marginTop: '4px', fontWeight: 'bold' }}>
                  💡 ここを記入することで、ドライブ・ペット連れユーザーからの「いいね」がつきやすくなります！
                </div>
              </div>

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>スポット名（タイトル）</label>
              <input
                type="text"
                placeholder="例: 絶景の展望台カフェ"
                value={pendingUploads[currentUploadIndex].title}
                onChange={(e) => {
                  const val = e.target.value;
                  setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, title: val } : item));
                }}
                style={{ width: '100%', padding: '8px 10px', marginTop: '3px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />

              <label style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b' }}>思い出・メモ (#タグ)</label>
              <textarea
                rows={2}
                placeholder="思い出や感想を自由に入力 (#絶景)"
                value={pendingUploads[currentUploadIndex].description}
                onChange={(e) => {
                  const val = e.target.value;
                  setPendingUploads(prev => prev.map((item, idx) => idx === currentUploadIndex ? { ...item, description: val } : item));
                }}
                style={{ width: '100%', padding: '8px 10px', marginTop: '3px', marginBottom: '10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '16px', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />
            </>
          )}

          {currentUploadIndex === 0 && (
            <div style={{ background: '#f0fdf4', padding: '10px', borderRadius: '10px', border: '1px solid #bbf7d0', marginBottom: '12px', position: 'relative', boxSizing: 'border-box' }}>
              <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#15803d', marginBottom: '6px' }}>
                📍 住所・場所名を検索
              </div>
              <input
                type="text"
                placeholder="住所・場所名を入力"
                value={addressSearchQuery}
                onChange={(e) => setAddressSearchQuery(e.target.value)}
                style={{ width: '100%', padding: '7px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', touchAction: 'manipulation', boxSizing: 'border-box' }}
              />

              {addressSuggestions.length > 0 && (
                <div style={{ background: '#ffffff', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.15)', overflow: 'hidden', marginBottom: '6px', border: '1px solid #cbd5e1', zIndex: 700 }}>
                  {addressSuggestions.map((item) => (
                    <div
                      key={item.place_id}
                      onClick={() => handleSelectAddressSuggestion(item)}
                      style={{ padding: '8px 10px', fontSize: '11px', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', touchAction: 'manipulation' }}
                    >
                      <span>📍</span>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.display_name}</span>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', gap: '6px' }}>
                <input type="number" step="any" placeholder="緯度" value={manualLat} onChange={(e) => setManualLat(e.target.value)} style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }} />
                <input type="number" step="any" placeholder="経度" value={manualLon} onChange={(e) => setManualLon(e.target.value)} style={{ flex: 1, width: '50%', padding: '5px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '16px', background: '#ffffff', touchAction: 'manipulation', boxSizing: 'border-box' }} />
              </div>
            </div>
          )}

          {currentUploadIndex > 0 && !separateCaptionsMode && (
            <div style={{ background: '#f0fdf4', padding: '10px 12px', borderRadius: '10px', border: '1px solid #bbf7d0', marginBottom: '12px', fontSize: '12px', color: '#15803d', fontWeight: 'bold' }}>
              ✓ 1枚目の場所・キャプション・モード設定を引き継ぎます（上で2枚目以降も微調整できます）
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', touchAction: 'manipulation', paddingBottom: '6px' }}>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setPendingUploads([])}
              style={{ flex: 1, padding: '12px', background: '#f1f5f9', border: 'none', borderRadius: '12px', color: '#0f172a', fontWeight: 'bold', fontSize: '13px', cursor: 'pointer', touchAction: 'manipulation' }}
            >
              キャンセル
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmPost}
              style={{ flex: 2, padding: '12px', background: themeAccent, color: '#fff', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: '13px', cursor: isSubmitting ? 'not-allowed' : 'pointer', touchAction: 'manipulation' }}
            >
              {isSubmitting
                ? '保存中...'
                : currentUploadIndex + 1 < pendingUploads.length
                  ? (separateCaptionsMode ? '次の写真のキャプションへ ➡️' : '次の写真の微調整へ ➡️')
                  : 'マップに反映する 🚀'}
            </button>
          </div>
        </div>
      </div>
    )}

  </div>
</>


);
}

```
