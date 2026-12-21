import * as Dialog from "@radix-ui/react-dialog";
import { LogOut, ShieldCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { maskPhone, isMainlandPhone } from "@/lib/cloud";
import { useAccount } from "@/lib/account-store";

function formatWhen(at: number): string {
  if (!at) return "";
  const diff = Date.now() - at;
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  return new Date(at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

export function AccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const status = useAccount((state) => state.status);
  const phone = useAccount((state) => state.phone);
  const profile = useAccount((state) => state.profile);
  const syncing = useAccount((state) => state.syncing);
  const lastSyncAt = useAccount((state) => state.lastSyncAt);
  const sendCode = useAccount((state) => state.sendCode);
  const verifyCode = useAccount((state) => state.verifyCode);
  const saveProfile = useAccount((state) => state.saveProfile);
  const signOut = useAccount((state) => state.signOut);
  const init = useAccount((state) => state.init);

  const [phoneInput, setPhoneInput] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const timerRef = useRef<number | null>(null);

  const [nickname, setNickname] = useState("");
  const [callName, setCallName] = useState("");
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");
  const [savedTip, setSavedTip] = useState("");

  useEffect(() => {
    if (open) void init();
  }, [open, init]);

  useEffect(() => {
    if (status !== "signed_in") return;
    setNickname(profile.nickname);
    setCallName(profile.callName);
    setBio(profile.bio);
    setAvatar(profile.avatar);
  }, [status, profile.nickname, profile.callName, profile.bio, profile.avatar]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  function startCountdown() {
    if (timerRef.current) window.clearInterval(timerRef.current);
    setCountdown(60);
    timerRef.current = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          if (timerRef.current) window.clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  async function onSendCode() {
    if (sending || verifying) return;
    const value = phoneInput.trim();
    if (!isMainlandPhone(value)) {
      setPhoneError("请输入正确的 11 位手机号");
      return;
    }
    setPhoneError("");
    setFormError("");
    setSending(true);
    const result = await sendCode(value);
    setSending(false);
    if (!result.ok) {
      setFormError(result.error ?? "验证码发送失败，请稍后再试");
      return;
    }
    setNotice(`验证码已发到 ${maskPhone(value)}`);
    startCountdown();
  }

  async function onVerify() {
    if (verifying) return;
    setFormError("");
    setVerifying(true);
    const result = await verifyCode(phoneInput, codeInput);
    setVerifying(false);
    if (!result.ok) {
      setFormError(result.error ?? "验证码不对，再检查一下");
      return;
    }
    setNotice("");
    setCodeInput("");
    setSavedTip("登录成功，资料已和云端同步");
  }

  async function onSaveProfile() {
    setFormError("");
    setSavedTip("");
    const result = await saveProfile({ nickname, callName, bio, avatar });
    if (!result.ok) {
      setFormError(result.error ?? "云端保存失败，稍后再试");
      return;
    }
    setSavedTip("已保存到云端");
  }

  const signedIn = status === "signed_in";

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="sheet-panel glass-strong fixed left-1/2 top-1/2 z-50 flex max-h-[88dvh] w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl border border-white/10 p-5 text-paper outline-none">
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="font-display text-xl">账号</Dialog.Title>
            <Dialog.Close
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10"
              aria-label="关闭"
            >
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-xs text-pretty text-muted">
            {signedIn
              ? "资料和养成记忆会保存在云端，换设备登录同一手机号就能接着聊。"
              : "用手机号验证码登录，保存昵称、称呼和每个 AI 的养成记忆。"}
          </Dialog.Description>

          <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
            {!signedIn && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs text-muted" htmlFor="account-phone">
                    手机号
                  </label>
                  <input
                    id="account-phone"
                    value={phoneInput}
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={11}
                    placeholder="请输入 11 位手机号"
                    onChange={(event) => {
                      setPhoneInput(event.target.value.replace(/\D/g, "").slice(0, 11));
                      setPhoneError("");
                      setFormError("");
                    }}
                    className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                  />
                  {phoneError ? <p className="text-[11px] text-red-300">{phoneError}</p> : null}
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted" htmlFor="account-code">
                    验证码
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="account-code"
                      value={codeInput}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={8}
                      placeholder="短信验证码"
                      onChange={(event) => {
                        setCodeInput(event.target.value.replace(/\D/g, "").slice(0, 8));
                        setFormError("");
                      }}
                      className="h-11 min-w-0 flex-1 rounded-2xl border border-white/8 bg-white/6 px-3 text-sm tracking-widest text-paper outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void onSendCode()}
                      disabled={sending || verifying || countdown > 0}
                      className="h-11 shrink-0 rounded-2xl border border-white/12 bg-white/8 px-3 text-xs text-paper disabled:opacity-45"
                    >
                      {sending ? "发送中…" : countdown > 0 ? `${countdown}s 后重发` : "获取验证码"}
                    </button>
                  </div>
                </div>
                {notice ? <p className="text-[11px] text-amber">{notice}</p> : null}
                {formError ? <p className="text-[11px] text-red-300">{formError}</p> : null}
                <button
                  type="button"
                  onClick={() => void onVerify()}
                  disabled={verifying}
                  className="btn-accent h-11 w-full rounded-full text-sm disabled:opacity-50"
                >
                  {verifying ? "登录中…" : "登录 / 注册"}
                </button>
                <p className="flex items-start gap-1.5 text-[11px] text-muted">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-amber" aria-hidden />
                  未注册的手机号验证后自动创建账号；未登录也可以照常本地使用，登录后才会云端保存。
                </p>
              </div>
            )}

            {signedIn && (
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-white/6 px-3 py-2.5">
                  <span className="app-icon grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full font-display text-lg">
                    {profile.avatar || profile.nickname.slice(0, 1) || "我"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-paper">{profile.nickname || "未设置昵称"}</div>
                    <div className="text-[11px] text-muted">
                      {maskPhone(phone) || "手机号已登录"}
                      {syncing ? " · 同步中…" : lastSyncAt ? ` · 已同步 ${formatWhen(lastSyncAt)}` : ""}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-[1fr_5rem] gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">昵称</span>
                    <input
                      value={nickname}
                      maxLength={16}
                      placeholder="群里显示的名字"
                      onChange={(event) => {
                        setNickname(event.target.value);
                        setSavedTip("");
                      }}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">头像字</span>
                    <input
                      value={avatar}
                      maxLength={2}
                      placeholder="1 字"
                      onChange={(event) => {
                        setAvatar(event.target.value);
                        setSavedTip("");
                      }}
                      className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-center text-sm text-paper outline-none"
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs text-muted">希望 AI 怎么称呼你</span>
                  <input
                    value={callName}
                    maxLength={8}
                    placeholder="比如：阿明（会变成 AI 们的长期记忆）"
                    onChange={(event) => {
                      setCallName(event.target.value);
                      setSavedTip("");
                    }}
                    className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-muted">个性签名</span>
                  <input
                    value={bio}
                    maxLength={60}
                    placeholder="一句话介绍自己"
                    onChange={(event) => {
                      setBio(event.target.value);
                      setSavedTip("");
                    }}
                    className="h-11 w-full rounded-2xl border border-white/8 bg-white/6 px-3 text-sm text-paper outline-none"
                  />
                </label>
                {formError ? <p className="text-[11px] text-red-300">{formError}</p> : null}
                {savedTip ? <p className="text-[11px] text-amber">{savedTip}</p> : null}
                <button
                  type="button"
                  onClick={() => void onSaveProfile()}
                  disabled={syncing}
                  className="btn-accent h-11 w-full rounded-full text-sm disabled:opacity-50"
                >
                  {syncing ? "保存中…" : "保存资料"}
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-white/12 text-xs text-muted"
                >
                  <LogOut className="size-3.5" aria-hidden />
                  退出登录（本机聊天与记忆保留）
                </button>
              </div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
