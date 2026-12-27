"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./viewer-board.module.css";

const EMOJIS = ["💜", "💗", "✨", "🌷", "🐱", "⭐"];

function formatDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

async function readJson(response) {
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(result.error || "요청을 처리하지 못했습니다.");
  return result;
}

export default function ViewerBoard() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nickname, setNickname] = useState("");
  const [member, setMember] = useState(null);
  const [authMode, setAuthMode] = useState("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authNickname, setAuthNickname] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [issuedCode, setIssuedCode] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [reissueBusy, setReissueBusy] = useState(false);
  const [reissuedCode, setReissuedCode] = useState('');
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [postAttachments, setPostAttachments] = useState([]);
  const [commentAttachments, setCommentAttachments] = useState([]);
  const [attachmentUploading, setAttachmentUploading] = useState(false);
  const [postLink, setPostLink] = useState("");
  const [commentLink, setCommentLink] = useState("");
  const [postAttachmentOpen, setPostAttachmentOpen] = useState(false);
  const [commentAttachmentOpen, setCommentAttachmentOpen] = useState(false);

  const [activePost, setActivePost] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminInput, setAdminInput] = useState("");
  const [reports, setReports] = useState([]);
  const [adminOpen, setAdminOpen] = useState(false);
  const [boardPushOn, setBoardPushOn] = useState(false);
  const [boardPushLoading, setBoardPushLoading] = useState(false);

  const loadPosts = useCallback(async () => {
    try {
      setError("");
      const result = await readJson(await fetch("/api/viewer-posts", { cache: "no-store" }));
      setPosts(result.posts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      setBoardPushOn(localStorage.getItem("hyeonju-board-push") === "true");
    } catch {}

    fetch("/api/viewer-auth/me", { cache: "no-store" })
      .then(readJson)
      .then((result) => {
        setMember(result.member);
        if (result.member) setNickname(result.member.nickname);
      })
      .catch((err) => setError(err.message));

    loadPosts();
  }, [loadPosts]);

  const toggleBoardPush = async () => {
    if (boardPushLoading) return;

    setBoardPushLoading(true);
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        throw new Error("이 브라우저는 푸시 알림을 지원하지 않습니다.");
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (boardPushOn) {
        if (subscription) {
          await readJson(await fetch("/api/viewer-board/push", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint }),
          }));
        }
        localStorage.setItem("hyeonju-board-push", "false");
        setBoardPushOn(false);
        window.alert("게시판 새 글 알림을 해제했어요.");
        return;
      }

      let permission = Notification.permission;
      if (permission !== "granted") permission = await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("브라우저 알림 권한을 허용해 주세요.");
      }

      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!publicKey) throw new Error("VAPID 공개키가 설정되지 않았습니다.");

      const padding = "=".repeat((4 - (publicKey.length % 4)) % 4);
      const raw = window.atob((publicKey + padding).replace(/-/g, "+").replace(/_/g, "/"));
      const applicationServerKey = Uint8Array.from([...raw].map((char) => char.charCodeAt(0)));

      const activeSubscription = subscription || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });

      await readJson(await fetch("/api/viewer-board/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(activeSubscription.toJSON()),
      }));

      localStorage.setItem("hyeonju-board-push", "true");
      setBoardPushOn(true);
      window.alert("새 게시글 알림 신청이 완료됐어요! 💜");
    } catch (err) {
      console.error("Board push setting:", err);
      window.alert(err.message || "알림 설정 중 오류가 발생했습니다.");
    } finally {
      setBoardPushLoading(false);
    }
  };

  const uploadAttachment = async (file) => {
    if (!file) return null;

    setAttachmentUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const result = await readJson(await fetch("/api/viewer-board/upload", {
        method: "POST",
        body: formData,
      }));

      return result.file;
    } finally {
      setAttachmentUploading(false);
    }
  };


  const handleAttachmentFiles = async (files, target) => {
    const selected = Array.from(files || []);
    if (!selected.length) return;
    const current = target === "post" ? postAttachments : commentAttachments;
    if (current.length + selected.length > 10) {
      setError("????? ?? 10??? ?????.");
      return;
    }

    const allowed = new Set([
      "image/jpeg", "image/png", "image/webp", "image/gif",
      "application/pdf", "text/plain", "text/csv",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    ]);

    for (const file of selected) {
      const image = file.type.startsWith("image/");
      if (!allowed.has(file.type)) {
        setError("???? ?? ?? ?????.");
        return;
      }
      if (file.size <= 0 || file.size > (image ? 8 : 15) * 1024 * 1024) {
        setError(image ? "???? 8MB ??? ?????." : "??? 15MB ??? ?????.");
        return;
      }
    }

    setError("");
    try {
      for (const file of selected) {
        const uploaded = await uploadAttachment(file);
        if (uploaded) {
          if (target === "post") setPostAttachments(items => [...items, uploaded]);
          else setCommentAttachments(items => [...items, uploaded]);
        }
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const addLink = (target) => {
    const value = target === "post" ? postLink : commentLink;
    try {
      const url = new URL(value.trim());
      if (url.protocol !== "https:" || url.username || url.password) {
        throw new Error("HTTPS ??? ??? ? ????.");
      }
      const current = target === "post" ? postAttachments : commentAttachments;
      if (current.length >= 10) {
        setError("????? ?? 10??? ?????.");
        return;
      }
      const item = { type: "link", url: url.toString(), name: url.hostname };
      if (target === "post") {
        setPostAttachments(items => [...items, item]);
        setPostLink("");
      } else {
        setCommentAttachments(items => [...items, item]);
        setCommentLink("");
      }
      setError("");
    } catch (err) {
      setError(err.message || "??? HTTPS ??? ??? ???.");
    }
  };

  const removeAttachment = (target, index) => {
    if (target === "post") setPostAttachments(items => items.filter((_, i) => i !== index));
    else setCommentAttachments(items => items.filter((_, i) => i !== index));
  };

  const renderAttachments = (items, target) => {
    if (!items?.length) return null;
    return (
      <div className={styles.attachmentList}>
        {items.map((item, index) => (
          <div className={styles.attachmentItem} key={item.url + index}>
            {item.type === "link" ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer">?? {item.name || item.url}</a>
            ) : item.contentType?.startsWith("image/") ? (
              <a href={item.url} target="_blank" rel="noopener noreferrer">
                <img src={item.url} alt={item.name || "?? ???"} />
              </a>
            ) : (
              <a href={item.url} target="_blank" rel="noopener noreferrer">?? {item.name || "????"}</a>
            )}
            {target && <button type="button" onClick={() => removeAttachment(target, index)} aria-label="?? ??">?</button>}
          </div>
        ))}
      </div>
    );
  };

  const attachmentComposer = (target) => {
    const isPost = target === "post";
    const items = isPost ? postAttachments : commentAttachments;
    const link = isPost ? postLink : commentLink;
    const setLink = isPost ? setPostLink : setCommentLink;
    const isOpen = isPost ? postAttachmentOpen : commentAttachmentOpen;
    const setOpen = isPost ? setPostAttachmentOpen : setCommentAttachmentOpen;

    return (
      <div className={styles.attachmentArea}>
        <button
          type="button"
          className={styles.attachmentToggle}
          onClick={() => setOpen(value => !value)}
          aria-expanded={isOpen}
          aria-label={isOpen ? "첨부 옵션 닫기" : "첨부 옵션 열기"}
          title="파일 또는 링크 첨부"
        >
          📎
          <span>첨부</span>
          {items.length > 0 && <small>{items.length}</small>}
        </button>

        {isOpen && (
          <div className={styles.attachmentComposer}>
            <strong>첨부파일 {items.length}/10</strong>
            <label className={styles.attachButton}>
              + 파일 선택
              <input type="file" multiple
                accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.txt,.csv,.docx,.xlsx,.pptx"
                disabled={attachmentUploading || items.length >= 10}
                onChange={event => {
                  handleAttachmentFiles(event.target.files, target);
                  event.target.value = "";
                }}
              />
            </label>
            <div className={styles.linkInput}>
              <input type="url" value={link} onChange={event => setLink(event.target.value)}
                placeholder="https:// 링크 주소 입력" aria-label="첨부 링크 주소" />
              <button type="button" onClick={() => addLink(target)}>링크 추가</button>
            </div>
            {attachmentUploading && <small>파일을 업로드하고 있습니다...</small>}
          </div>
        )}

        {renderAttachments(items, target)}
      </div>
    );
  };
  const openPost = async (post) => {
    setActivePost(post);
    setComments([]);
    try {
      const result = await readJson(await fetch(`/api/viewer-comments?postId=${post.id}`, { cache: "no-store" }));
      setComments(result.comments || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const submitAuth = async (event) => {
    event.preventDefault();
    if (authBusy) return;

    setAuthBusy(true);
    setError("");
    setIssuedCode("");

    try {
      const isRegister = authMode === "register";
      const endpoint = isRegister
        ? "/api/viewer-auth/register"
        : "/api/viewer-auth/login";

      const body = isRegister
        ? { email: authEmail, nickname: authNickname, password: authPassword }
        : { email: authEmail, password: authPassword, verificationCode: authCode };

      const result = await readJson(await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }));

      setMember(result.member);
      setNickname(result.member.nickname);
      setIssuedCode(result.verificationCode || "");
      setAuthPassword("");
      setAuthCode("");
    } catch (err) {
      setError(err.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const reissueVerificationCode = async () => {
    if (reissueBusy) return;

    setReissueBusy(true);
    setError("");
    setReissuedCode("");

    try {
      const result = await readJson(await fetch("/api/viewer-auth/reissue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      }));

      setReissuedCode(result.verificationCode || "");
      setAuthCode("");
      setAuthPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setReissueBusy(false);
    }
  };
  const logoutMember = async () => {
    try {
      await readJson(await fetch("/api/viewer-auth/logout", { method: "POST" }));
      setMember(null);
      setNickname("");
      setIssuedCode("");
      setAuthPassword("");
      setAuthCode("");
      setAuthMode("login");
      setPostAttachments([]);
      setCommentAttachments([]);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  };

  const submitPost = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await readJson(await fetch("/api/viewer-posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content, attachments: postAttachments }),
      }));

      setTitle("");
      setContent("");
      setPostAttachments([]);
      await loadPosts();
      setActivePost(result.post);
      setComments([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitComment = async (event) => {
    event.preventDefault();
    if (!activePost || busy) return;
    setBusy(true);
    try {
      const result = await readJson(await fetch("/api/viewer-comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId: activePost.id, content: commentText, attachments: commentAttachments }),
      }));

      setComments((current) => [...current, result.comment]);
      setCommentText("");
      setCommentAttachments([]);
      await loadPosts();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reportItem = async (targetType, targetId) => {
    const reason = window.prompt("신고 사유를 간단히 입력해 주세요.");
    if (!reason) return;
    try {
      await readJson(await fetch("/api/viewer-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, targetId, reason }),
      }));
      window.alert("신고가 접수되었습니다. 확인 후 조치하겠습니다.");
    } catch (err) {
      window.alert(err.message);
    }
  };

  const adminHeaders = { "Content-Type": "application/json", "x-board-admin-password": adminPassword };

  const loginAdmin = async (event) => {
    event.preventDefault();
    try {
      const result = await readJson(await fetch("/api/viewer-reports", { headers: { "x-board-admin-password": adminInput } }));
      setAdminPassword(adminInput);
      setReports(result.reports || []);
      setAdminOpen(true);
      setError("");
    } catch (err) {
      window.alert(err.message);
    }
  };

  const refreshReports = async () => {
    try {
      const result = await readJson(await fetch("/api/viewer-reports", { headers: { "x-board-admin-password": adminPassword } }));
      setReports(result.reports || []);
    } catch (err) {
      window.alert(err.message);
    }
  };

  const resolveReport = async (id) => {
    try {
      await readJson(await fetch("/api/viewer-reports", {
        method: "PATCH", headers: adminHeaders, body: JSON.stringify({ id, status: "resolved" }),
      }));
      await refreshReports();
    } catch (err) { window.alert(err.message); }
  };

  const deletePost = async (id) => {
    if (!window.confirm("이 게시글과 댓글을 삭제할까요?")) return;
    try {
      await readJson(await fetch("/api/viewer-posts", {
        method: "DELETE", headers: adminHeaders, body: JSON.stringify({ id }),
      }));
      if (activePost?.id === id) setActivePost(null);
      await loadPosts();
      if (adminOpen) await refreshReports();
    } catch (err) { window.alert(err.message); }
  };

  const deleteComment = async (id) => {
    if (!window.confirm("이 댓글을 삭제할까요?")) return;
    try {
      await readJson(await fetch("/api/viewer-comments", {
        method: "DELETE", headers: adminHeaders, body: JSON.stringify({ id }),
      }));
      setComments((current) => current.filter((item) => item.id !== id));
      await loadPosts();
    } catch (err) { window.alert(err.message); }
  };

  const addEmoji = (emoji) => setContent((value) => `${value}${emoji}`);

  return (
    <main className={`container sub-page ${styles.boardPage}`}>
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>HYEONJU'S DEAR WORLD</span>
          <h1>💜 시청자 이야기방</h1>
          <p>현주를 좋아하는 사람들이 편하게 이야기를 나누는 공간이에요.</p>
          <button
            className={styles.pushButton}
            type="button"
            onClick={toggleBoardPush}
            disabled={boardPushLoading}
            aria-pressed={boardPushOn}
          >
            {boardPushLoading ? "알림 설정 중..." : boardPushOn ? "🔕 게시판 알림 끄기" : "💜 새 게시글 알림 받기"}
          </button>
        </div>
        <button className={styles.refreshButton} onClick={loadPosts} type="button">↻ 새로고침</button>
      </div>

      <div className={styles.notice}>
        <span>🌷</span>
        <p>서로를 존중하는 따뜻한 공간을 함께 만들어 주세요. 개인정보, 욕설, 비방 및 성적인 표현은 제한됩니다.</p>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {member ? (
        <section className={styles.authCard}>
          <div>
            <b>{member.nickname}님, 환영합니다. 💜</b>
            <p>회원으로 로그인되어 있습니다.</p>
            {issuedCode && (
              <div className={styles.issuedCode}>
                <strong>회원 인증코드</strong>
                <code>{issuedCode}</code>
                <p>이 코드는 다시 확인할 수 없으니 안전한 곳에 보관해 주세요.</p>
                <button type="button" onClick={() => navigator.clipboard?.writeText(issuedCode)}>
                  인증코드 복사
                </button>
              </div>
            )}
          </div>
          <button type="button" className={styles.authLogout} onClick={logoutMember}>로그아웃</button>
        </section>
      ) : (
        <section className={styles.authCard}>
          <div className={styles.sectionTitle}>
            <div>
              <span>MEMBER ACCESS</span>
              <h2>{authMode === "register" ? "회원가입" : "회원 로그인"}</h2>
            </div>
          </div>

          <div className={styles.authTabs}>
            <button type="button" className={authMode === "login" ? styles.authTabActive : ""} onClick={() => { setAuthMode("login"); setIssuedCode(""); setError(""); }}>로그인</button>
            <button type="button" className={authMode === "register" ? styles.authTabActive : ""} onClick={() => { setAuthMode("register"); setIssuedCode(""); setError(""); }}>회원가입</button>
          </div>

          <form className={styles.authForm} onSubmit={submitAuth}>
            <label>이메일
              <input type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} autoComplete="email" placeholder="이메일 주소" required />
            </label>

            {authMode === "register" && (
              <label>게시판 닉네임
                <input value={authNickname} onChange={(e) => setAuthNickname(e.target.value)} maxLength={40} minLength={2} placeholder="사용할 닉네임" required />
              </label>
            )}

            <label>비밀번호
              <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} minLength={10} maxLength={128} autoComplete={authMode === "register" ? "new-password" : "current-password"} placeholder="10자 이상 입력해 주세요." required />
            </label>

            {authMode === "login" && (
              <label>회원 인증코드 (영문 대문자 8자리)
                <input value={authCode} onChange={(e) => setAuthCode(e.target.value.toUpperCase())} maxLength={8} minLength={8} pattern="[A-Z]{8}" autoComplete="off" placeholder="예: ABCDEFGH" required />
              </label>
            )}

            <button className={styles.submitButton} type="submit" disabled={authBusy}>
              {authBusy ? "처리 중..." : authMode === "register" ? "회원가입하기" : "로그인하기"}
            </button>
          </form>
          {authMode === "login" && (
            <div className={styles.authForm}>
              <button
                type="button"
                className={styles.submitButton}
                onClick={reissueVerificationCode}
                disabled={reissueBusy || authBusy || !authEmail.trim() || authPassword.length < 10}
              >
                {reissueBusy ? "새 인증코드 발급 중..." : "인증코드를 잊으셨나요? 재발급"}
              </button>

              {reissuedCode && (
                <div className={styles.notice}>
                  <p>새 인증코드가 발급되었습니다. 기존 코드는 더 이상 사용할 수 없습니다.</p>
                  <code>{reissuedCode}</code>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(reissuedCode)}
                  >
                    새 인증코드 복사
                  </button>
                </div>
              )}
            </div>
          )}
          <p className={styles.helper}>회원가입 시 발급되는 8자리 인증코드는 반드시 따로 보관해 주세요.</p>
        </section>
      )}

      {member && (
      <section className={styles.writeCard}>
        <div className={styles.sectionTitle}>
          <div><span>WRITE A STORY</span><h2>새 글 작성</h2></div>
          <span className={styles.guestBadge}>회원 전용</span>
        </div>
        <form onSubmit={submitPost} className={styles.form}>

          <label>제목
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="제목을 입력해 주세요." required minLength={2}/>
          </label>
          <label>내용
            <textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={5000} rows={5} placeholder="현주에게 전하고 싶은 이야기나 시청자들과 나누고 싶은 이야기를 적어 주세요." required minLength={2}/>
          </label>
          {attachmentComposer("post")}
          <div className={styles.formFoot}>
            <div className={styles.emojiPicker} aria-label="이모티콘 추가">
              {EMOJIS.map((emoji) => <button key={emoji} type="button" onClick={() => addEmoji(emoji)} aria-label={`${emoji} 추가`}>{emoji}</button>)}
            </div>
            <button className={styles.submitButton} disabled={busy} type="submit">{busy ? "등록 중..." : "게시글 등록하기"}</button>
          </div>

        </form>
      </section>
      )}

      <section className={styles.listSection}>
        <div className={styles.sectionTitle}>
          <div><span>COMMUNITY BOARD</span><h2>이야기 목록 <b>{posts.length}</b></h2></div>
          <span className={styles.sortLabel}>최신순</span>
        </div>
        {loading ? <div className={styles.empty}>게시글을 불러오는 중이에요...</div> :
          posts.length === 0 ? <div className={styles.empty}>아직 등록된 글이 없어요. 첫 이야기를 남겨 주세요! 💜</div> :
          <div className={styles.postList}>
            {posts.map((post) => (
              <article className={`${styles.postCard} ${activePost?.id === post.id ? styles.selected : ""}`} key={post.id}>
                <button className={styles.postMain} type="button" onClick={() => openPost(post)}>
                  <span className={styles.postMeta}><b>{post.nickname}</b><time>{formatDate(post.created_at)}</time></span>
                  <strong>{post.title}</strong>
                  <span className={styles.postPreview}>{post.content}</span>
                  <span className={styles.commentCount}>💬 댓글 {post.comment_count || 0}</span>
                </button>
                <div className={styles.postActions}>
                  <button type="button" onClick={() => reportItem("post", post.id)}>신고</button>
                  {adminPassword && <button type="button" onClick={() => deletePost(post.id)}>삭제</button>}
                </div>
              </article>
            ))}
          </div>
        }
      </section>

      {activePost && (
        <section className={styles.detailCard}>
          <div className={styles.detailTop}>
            <div><span>POST DETAIL</span><h2>{activePost.title}</h2><small>{activePost.nickname} · {formatDate(activePost.created_at)}</small></div>
            <button type="button" onClick={() => setActivePost(null)} aria-label="상세 닫기">✕</button>
          </div>
          <p className={styles.detailContent}>{activePost.content}</p>
          {renderAttachments(activePost.attachments)}
          <div className={styles.commentHeading}>💬 댓글 {comments.length}</div>
          <div className={styles.commentList}>
            {comments.length === 0 ? <p className={styles.noComments}>첫 댓글을 남겨 주세요.</p> : comments.map((comment) => (
              <div className={styles.comment} key={comment.id}>
                <div><b>{comment.nickname}</b><time>{formatDate(comment.created_at)}</time></div>
                <p>{comment.content}</p>
                {renderAttachments(comment.attachments)}
                <span className={styles.commentActions}>
                  <button type="button" onClick={() => reportItem("comment", comment.id)}>신고</button>
                  {adminPassword && <button type="button" onClick={() => deleteComment(comment.id)}>삭제</button>}
                </span>
              </div>
            ))}
          </div>
          {member ? (
            <>
              {attachmentComposer("comment")}
              <form className={styles.commentForm} onSubmit={submitComment}>
                <input aria-label="댓글 내용" value={commentText} onChange={(e) => setCommentText(e.target.value)} maxLength={1000} minLength={2} placeholder="댓글을 입력해 주세요." required/>
                <button type="submit" disabled={busy}>등록</button>
              </form>
            </>
          ) : (
            <p className={styles.authNotice}>댓글 작성은 회원 로그인 후 이용할 수 있습니다.</p>
          )}
        </section>
      )}

      <section className={styles.adminArea}>
        <button type="button" className={styles.adminToggle} onClick={() => setAdminOpen((value) => !value)}>관리자 관리 {adminOpen ? "−" : "+"}</button>
        {adminOpen && (
          <div className={styles.adminPanel}>
            {!adminPassword ? (
              <form onSubmit={loginAdmin} className={styles.adminLogin}>
                <label>관리자 비밀번호
                  <input type="password" value={adminInput} onChange={(e) => setAdminInput(e.target.value)} autoComplete="current-password" required/>
                </label>
                <button type="submit">관리자 인증</button>
              </form>
            ) : (
              <>
                <div className={styles.adminHead}><b>신고 관리 ({reports.length})</b><button type="button" onClick={refreshReports}>새로고침</button><button type="button" onClick={() => { setAdminPassword(""); setAdminInput(""); setReports([]); }}>로그아웃</button></div>
                {reports.length === 0 ? <p className={styles.noComments}>접수된 신고가 없습니다.</p> : reports.map((report) => (
                  <div className={styles.reportRow} key={report.id}>
                    <div><b>#{report.id} · {report.target_type === "post" ? "게시글" : "댓글"} #{report.target_id}</b><p>{report.reason}</p><small>{formatDate(report.created_at)} · {report.status === "open" ? "미처리" : "처리 완료"}</small></div>
                    {report.status === "open" && <button type="button" onClick={() => resolveReport(report.id)}>처리 완료</button>}
                    {report.target_type === "post" && <button type="button" onClick={() => deletePost(report.target_id)}>삭제</button>}
                    {report.target_type === "comment" && <button type="button" onClick={() => deleteComment(report.target_id)}>삭제</button>}
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
