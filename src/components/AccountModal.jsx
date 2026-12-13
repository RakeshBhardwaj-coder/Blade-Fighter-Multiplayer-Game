import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Crown,
  Flame,
  History,
  Lock,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  ShoppingBag,
  Skull,
  Smile,
  Sparkles,
  Star,
  Swords,
  Trophy,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  PROGRESSION_ACHIEVEMENTS,
  computeCollectionBreakdown,
  computeLevelState,
} from '../data/ProgressionSystem.js';
import {
  fetchCoinTransactions,
  loginPlayerWithEmail,
  registerPlayerWithEmail,
  signInPlayerWithGoogle,
  signOutPlayerAccount,
} from '../firebase/playerSync.js';
import { CoinTreasuryBadge, GoldCoinIcon } from './CoinUI.jsx';

const ACH_ICON_MAP = {
  Skull,
  Swords,
  Crown,
  Trophy,
  Smile,
  ShoppingBag,
  Star,
};

function formatTimeAgo(ts) {
  if (!ts) return 'Just now';
  const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export default function AccountModal({
  profile,
  authUser,
  cloudStatus = 'synced',
  onAuthSynced,
  onClose,
}) {
  const [tab, setTab] = useState('profile'); // 'profile' | 'achievements' | 'history'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [usernameDraft, setUsernameDraft] = useState(profile?.username || '');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);
  const [transactions, setTransactions] = useState(() => profile?.coinTransactions || []);
  const [loadingTx, setLoadingTx] = useState(false);

  const levelState = useMemo(() => computeLevelState(profile?.xp || 0), [profile?.xp]);
  const collection = useMemo(() => computeCollectionBreakdown(profile), [profile]);
  const isGuest = !authUser || Boolean(authUser.isAnonymous);
  const uid = authUser?.uid || profile?.uid || 'local-guest';

  useEffect(() => {
    if (tab !== 'history' || !authUser?.uid) return;
    let mounted = true;
    setLoadingTx(true);
    fetchCoinTransactions(authUser.uid, 35)
      .then((list) => {
        if (!mounted) return;
        if (list.length > 0) {
          setTransactions(list);
        } else {
          setTransactions(profile?.coinTransactions || []);
        }
      })
      .catch(() => {
        if (mounted) setTransactions(profile?.coinTransactions || []);
      })
      .finally(() => {
        if (mounted) setLoadingTx(false);
      });
    return () => {
      mounted = false;
    };
  }, [tab, authUser?.uid, profile?.coinTransactions]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard?.writeText?.(uid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 1800);
    } catch {}
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const res = await signInPlayerWithGoogle();
      await onAuthSynced?.(res.user);
      setSuccessMsg(res.linked ? 'Guest progress linked to your Google account!' : 'Signed in with Google!');
    } catch (err) {
      setErrorMsg(err?.message || 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      if (authMode === 'register') {
        const res = await registerPlayerWithEmail(email, password, usernameDraft || profile?.username);
        await onAuthSynced?.(res.user, res.displayName);
        setSuccessMsg(res.linked ? 'Account created & guest progress saved!' : 'Account created!');
      } else {
        const res = await loginPlayerWithEmail(email, password);
        await onAuthSynced?.(res.user);
        setSuccessMsg('Welcome back! Cloud progress loaded.');
      }
      setPassword('');
    } catch (err) {
      setErrorMsg(err?.message || 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await signOutPlayerAccount();
      setSuccessMsg('Signed out cleanly.');
    } catch (err) {
      setErrorMsg(err?.message || 'Could not sign out.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[55] bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 md:p-5 [@media(max-height:520px)]:p-2">
      <div className="cartoon-panel animate-cartoon-pop w-full max-w-2xl max-h-[92dvh] rounded-3xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b-[3px] border-[#101521] bg-[#243354] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="cartoon-btn-sm w-10 h-10 rounded-2xl bg-gradient-to-b from-[#38BDF8] to-[#0284C7] flex items-center justify-center text-[#FFFDF7] shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-2xl font-bold text-[#FFFDF7] leading-tight truncate comic-stroke-sm">
                Warrior Profile
              </h2>
              <p className="text-xs text-slate-300 font-bold truncate">
                Level, Cloud Save &amp; Collection Progress
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <CoinTreasuryBadge coins={profile?.coins || 0} size="sm" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="cartoon-btn-sm w-10 h-10 rounded-2xl bg-[#34466E] hover:bg-[#415787] text-[#FFFDF7] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-5 pt-3 shrink-0">
          <div className="cartoon-well grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl">
            {[
              { id: 'profile', label: 'Level & Account', icon: Crown },
              { id: 'achievements', label: 'Achievements', icon: Award },
              { id: 'history', label: 'Coin Ledger', icon: History },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`py-2 px-2 rounded-xl text-xs font-display font-bold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    tab === t.id
                      ? 'cartoon-btn-sm bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] text-[#FFFDF7]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto custom-scroll flex-1 space-y-4">
          {tab === 'profile' && (
            <>
              {/* Dynamic Level Progress Hero Card */}
              <div className="cartoon-card !bg-gradient-to-br !from-[#2A3B62] !to-[#1A2540] rounded-3xl p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="cartoon-btn-sm w-14 h-14 rounded-2xl bg-gradient-to-b from-[#FFD426] via-[#FBBF24] to-[#F59E0B] flex flex-col items-center justify-center text-[#2E1900] shrink-0">
                      <span className="text-[9px] font-black uppercase leading-none">LV</span>
                      <span className="font-mono-num text-2xl font-black leading-none">{levelState.level}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-lg sm:text-xl font-bold text-[#FFFDF7] truncate comic-stroke-sm">
                        {profile?.username || 'Warrior'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-300">
                        <span className="inline-flex items-center gap-1 text-[#34D399]">
                          <Cloud className="w-3.5 h-3.5" />
                          {cloudStatus === 'synced'
                            ? isGuest
                              ? 'Guest Cloud Sync Active'
                              : 'Account Synced'
                            : cloudStatus === 'permission_denied'
                            ? 'Publish Firestore Rules to Sync'
                            : 'Local Backup Active'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyUid}
                    title="Copy Player ID"
                    className="cartoon-well px-2.5 py-1.5 rounded-xl text-[11px] font-mono-num font-bold text-slate-200 hover:border-[#FFD426] flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <span>ID: {String(uid).slice(0, 8)}</span>
                    {copiedUid ? <Check className="w-3 h-3 text-[#34D399]" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>

                {/* XP Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span className="text-[#FFD426] flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Level {levelState.level} Progress</span>
                    </span>
                    <span className="font-mono-num text-slate-200">
                      {levelState.xpIntoLevel.toLocaleString()} / {levelState.xpNeededForNext.toLocaleString()} XP
                    </span>
                  </div>
                  <div className="cartoon-well w-full h-4 rounded-full p-0.5 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#34D399] via-[#FFD426] to-[#FF8A1E] transition-all duration-300"
                      style={{ width: `${Math.max(4, levelState.progressPct)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                    <span>Total XP: {levelState.totalXp.toLocaleString()}</span>
                    <span>{levelState.xpRemaining.toLocaleString()} XP to Lv. {levelState.level + 1}</span>
                  </div>
                </div>
              </div>

              {/* Player Stats & Collection Value Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="cartoon-card rounded-2xl p-3 text-center">
                  <Skull className="w-5 h-5 text-rose-400 mx-auto mb-1" />
                  <div className="font-mono-num text-lg font-black text-[#FFFDF7]">
                    {Number(profile?.totalKills || 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] font-bold text-slate-300">Total Kills</div>
                </div>
                <div className="cartoon-card rounded-2xl p-3 text-center">
                  <Trophy className="w-5 h-5 text-[#FFD426] mx-auto mb-1" />
                  <div className="font-mono-num text-lg font-black text-[#FFFDF7]">
                    {Number(profile?.bestScore || 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] font-bold text-slate-300">Best Score</div>
                </div>
                <div className="cartoon-card rounded-2xl p-3 text-center">
                  <ShoppingBag className="w-5 h-5 text-[#34D399] mx-auto mb-1" />
                  <div className="font-mono-num text-lg font-black text-[#FFD426]">
                    {collection.totalCollectionValue.toLocaleString()}
                  </div>
                  <div className="text-[11px] font-bold text-slate-300">Collection Value</div>
                </div>
                <div className="cartoon-card rounded-2xl p-3 text-center">
                  <Flame className="w-5 h-5 text-[#FF8A1E] mx-auto mb-1" />
                  <div className="font-mono-num text-lg font-black text-[#FFFDF7]">
                    {collection.totalItemsOwned}/{collection.totalItemsMax}
                  </div>
                  <div className="text-[11px] font-bold text-slate-300">Items ({collection.collectionPct}%)</div>
                </div>
              </div>

              {/* Account Sign-In / Upgrade Card */}
              <div className="cartoon-card rounded-3xl p-4 sm:p-5 space-y-3.5">
                {!isGuest && authUser ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-[#143025] border-2 border-[#34D399] flex items-center justify-center text-[#34D399] shrink-0">
                        <ShieldCheck className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[#FFFDF7] truncate">
                          {authUser.email || authUser.displayName || 'Connected Player'}
                        </div>
                        <div className="text-xs font-bold text-[#34D399]">
                          Permanent Cloud Backup Enabled Across Devices
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      disabled={busy}
                      className="cartoon-btn-sm px-4 py-2 rounded-xl bg-[#4A1C28] hover:bg-[#612434] text-rose-200 text-xs font-display font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-[#FFFDF7] comic-stroke-sm">
                          Save Forever Across Devices
                        </h3>
                        <p className="text-xs text-slate-300 font-bold">
                          Sign in with your Google Account (same account used for Google Play) or Email — keep all coins, faces, and levels!
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={busy}
                        className="cartoon-btn-sm px-4 py-2.5 rounded-2xl bg-[#FFFDF7] hover:bg-slate-100 text-[#101521] text-xs font-display font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0"
                      >
                        <LogIn className="w-4 h-4 text-[#EA580C]" />
                        <span>Continue with Google</span>
                      </button>
                    </div>

                    <div className="border-t-2 border-[#101521] pt-3">
                      <div className="flex items-center gap-2 mb-3">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('login');
                            setErrorMsg('');
                          }}
                          className={`px-3 py-1 rounded-xl text-xs font-display font-bold cursor-pointer ${
                            authMode === 'login'
                              ? 'bg-[#FF8A1E] text-[#FFFDF7]'
                              : 'bg-[#141C2E] text-slate-300'
                          }`}
                        >
                          Sign In
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('register');
                            setErrorMsg('');
                          }}
                          className={`px-3 py-1 rounded-xl text-xs font-display font-bold cursor-pointer flex items-center gap-1 ${
                            authMode === 'register'
                              ? 'bg-[#34D399] text-[#082417]'
                              : 'bg-[#141C2E] text-slate-300'
                          }`}
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Create Account</span>
                        </button>
                      </div>

                      <form onSubmit={handleEmailSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {authMode === 'register' && (
                          <input
                            type="text"
                            maxLength={16}
                            value={usernameDraft}
                            onChange={(e) => setUsernameDraft(e.target.value)}
                            placeholder="Warrior Name"
                            className="cartoon-well sm:col-span-2 px-3 py-2 rounded-xl text-xs font-bold text-[#FFFDF7] outline-none focus:border-[#FFD426]"
                          />
                        )}
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="Email address"
                          className="cartoon-well px-3 py-2 rounded-xl text-xs font-bold text-[#FFFDF7] outline-none focus:border-[#FFD426]"
                        />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Password (min 6 chars)"
                          className="cartoon-well px-3 py-2 rounded-xl text-xs font-bold text-[#FFFDF7] outline-none focus:border-[#FFD426]"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="cartoon-btn-sm sm:col-span-2 py-2.5 rounded-xl bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] text-[#FFFDF7] text-xs font-display font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Mail className="w-4 h-4" />
                          <span>
                            {busy
                              ? 'Syncing...'
                              : authMode === 'register'
                              ? 'Create Account & Link Progress'
                              : 'Sign In to Cloud Save'}
                          </span>
                        </button>
                      </form>
                    </div>
                  </>
                )}

                {errorMsg && (
                  <div className="cartoon-well !border-rose-500/60 !bg-[#4A1C28] px-3 py-2 rounded-xl text-xs font-bold text-rose-200">
                    {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div className="cartoon-well !border-emerald-500/60 !bg-[#143025] px-3 py-2 rounded-xl text-xs font-bold text-[#34D399] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'achievements' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PROGRESSION_ACHIEVEMENTS.map((ach) => {
                const unlocked = (profile?.unlockedAchievements || []).includes(ach.id);
                const curVal = Number(profile?.[ach.metric] || 0);
                const pct = Math.min(100, Math.round((curVal / Math.max(1, ach.target)) * 100));
                const Icon = ACH_ICON_MAP[ach.icon] || Award;
                return (
                  <div
                    key={ach.id}
                    className={`cartoon-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5 ${
                      unlocked ? '!bg-[#1E3B35] !border-[#34D399]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl border-2 border-[#101521] flex items-center justify-center shrink-0 ${
                            unlocked ? 'bg-[#34D399] text-[#082417]' : 'bg-[#141C2E] text-[#FFD426]'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-bold text-[#FFFDF7] truncate">
                            {ach.name}
                          </div>
                          <div className="text-[11px] font-mono-num font-bold text-slate-300">
                            {Math.min(curVal, ach.target).toLocaleString()} / {ach.target.toLocaleString()}
                            {ach.unit || ''}
                          </div>
                        </div>
                      </div>
                      {unlocked ? (
                        <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </div>

                    <div className="cartoon-well w-full h-2.5 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          unlocked ? 'bg-[#34D399]' : 'bg-gradient-to-r from-[#FF8A1E] to-[#FFD426]'
                        }`}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-extrabold">
                      <span className="inline-flex items-center gap-1 text-[#FFD426]">
                        <GoldCoinIcon className="w-3.5 h-3.5" />
                        +{ach.rewardCoins} Coins
                      </span>
                      <span className="text-[#38BDF8]">+{ach.rewardXp || 50} XP</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'history' && (
            <div className="space-y-2.5">
              {loadingTx ? (
                <div className="py-10 text-center text-xs font-bold text-slate-300">Loading ledger...</div>
              ) : transactions.length === 0 ? (
                <div className="cartoon-well py-10 px-4 rounded-2xl text-center text-xs font-bold text-slate-300">
                  Your verified coin purchases, match rewards, and XP gains will appear here.
                </div>
              ) : (
                transactions.map((tx) => {
                  const isGain = Number(tx.amount || 0) >= 0;
                  return (
                    <div
                      key={tx.id}
                      className="cartoon-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs sm:text-sm font-extrabold text-[#FFFDF7] truncate">
                            {tx.description || tx.itemKey || tx.type}
                          </span>
                          {tx.serverVerified && (
                            <ShieldCheck className="w-3.5 h-3.5 text-[#34D399] shrink-0" title="Verified" />
                          )}
                        </div>
                        <div className="text-[11px] font-bold text-slate-300 flex items-center gap-2">
                          <span className="capitalize">{String(tx.type || 'tx').replace('_', ' ')}</span>
                          <span>·</span>
                          <span>{formatTimeAgo(tx.createdAt)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono-num text-sm font-black flex items-center justify-end gap-1 ${
                            isGain ? 'text-[#34D399]' : 'text-[#FFD426]'
                          }`}
                        >
                          <GoldCoinIcon className="w-3.5 h-3.5" />
                          <span>
                            {tx.amount > 0 ? `+${tx.amount}` : tx.amount}
                          </span>
                        </div>
                        {Number(tx.xpAwarded || 0) > 0 && (
                          <div className="font-mono-num text-[11px] font-extrabold text-[#38BDF8]">
                            +{tx.xpAwarded} XP
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
