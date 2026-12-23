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
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [activePost, setActivePost] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState("");
  const [busy, setBusy] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [adminInput, setAdminInput] = useState("");
  const [reports, setReports] = useState([]);
  const [adminOpen, setAdminOpen] = useState(false);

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
    try { setNickname(localStorage.getItem("hyeonju-board-nickname") || ""); } catch {}
    loadPosts();
  }, [loadPosts]);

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

  const submitPost = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await readJson(await fetch("/api/viewer-posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, title, content }),
      }));
      try { localStorage.setItem("hyeonju-board-nickname", nickname.trim()); } catch {}
      setTitle("");
      setContent("");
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
        body: JSON.stringify({ postId: activePost.id, nickname, content: commentText }),
      }));
      try { localStorage.setItem("hyeonju-board-nickname", nickname.trim()); } catch {}
      setComments((current) => [...current, result.comment]);
      setCommentText("");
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
        </div>
        <button className={styles.refreshButton} onClick={loadPosts} type="button">↻ 새로고침</button>
      </div>

      <div className={styles.notice}>
        <span>🌷</span>
        <p>서로를 존중하는 따뜻한 공간을 함께 만들어 주세요. 개인정보, 욕설, 비방 및 성적인 표현은 제한됩니다.</p>
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      <section className={styles.writeCard}>
        <div className={styles.sectionTitle}>
          <div><span>WRITE A STORY</span><h2>새 글 작성</h2></div>
          <span className={styles.guestBadge}>회원가입 없이 작성</span>
        </div>
        <form onSubmit={submitPost} className={styles.form}>
          <label>유튜브 시청 닉네임
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={40} placeholder="유튜브에서 사용하는 닉네임" required minLength={2}/>
          </label>
          <label>제목
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="제목을 입력해 주세요." required minLength={2}/>
          </label>
          <label>내용
            <textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={5000} rows={5} placeholder="현주에게 전하고 싶은 이야기나 시청자들과 나누고 싶은 이야기를 적어 주세요." required minLength={2}/>
          </label>
          <div className={styles.formFoot}>
            <div className={styles.emojiPicker} aria-label="이모티콘 추가">
              {EMOJIS.map((emoji) => <button key={emoji} type="button" onClick={() => addEmoji(emoji)} aria-label={`${emoji} 추가`}>{emoji}</button>)}
            </div>
            <button className={styles.submitButton} disabled={busy} type="submit">{busy ? "등록 중..." : "게시글 등록하기"}</button>
          </div>
          <small className={styles.helper}>입력한 닉네임은 이 브라우저에 저장되어 다음 작성 때 자동으로 표시됩니다.</small>
        </form>
      </section>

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
          <div className={styles.commentHeading}>💬 댓글 {comments.length}</div>
          <div className={styles.commentList}>
            {comments.length === 0 ? <p className={styles.noComments}>첫 댓글을 남겨 주세요.</p> : comments.map((comment) => (
              <div className={styles.comment} key={comment.id}>
                <div><b>{comment.nickname}</b><time>{formatDate(comment.created_at)}</time></div>
                <p>{comment.content}</p>
                <span className={styles.commentActions}>
                  <button type="button" onClick={() => reportItem("comment", comment.id)}>신고</button>
                  {adminPassword && <button type="button" onClick={() => deleteComment(comment.id)}>삭제</button>}
                </span>
              </div>
            ))}
          </div>
          <form className={styles.commentForm} onSubmit={submitComment}>
            <input aria-label="댓글 내용" value={commentText} onChange={(e) => setCommentText(e.target.value)} maxLength={1000} minLength={2} placeholder="댓글을 입력해 주세요." required/>
            <button type="submit" disabled={busy}>등록</button>
          </form>
          {!nickname.trim() && <p className={styles.helper}>댓글을 작성하려면 위의 닉네임을 먼저 입력해 주세요.</p>}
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
