(() => {
  const script = document.currentScript;
  const token = script && script.dataset.token;
  const lang = script && script.dataset.lang === "en" ? "en" : "vi";
  const api = script && new URL("/api/english/study4/bridge/", script.src).href;

  const TEXT = {
    vi: {
      wrongSite: "Hãy bấm bookmarklet khi đang mở study4.com hoặc trang kết quả ielmate.",
      ielmateOpen: "Hãy mở trang xem lại kết quả bài thi ielmate rồi bấm lại.",
      ielmateLogin: "Bạn chưa đăng nhập ielmate.",
      running: "Bookmarklet đang chạy, hãy đợi lượt trước xong.",
      loading: "Đang tải danh sách bài làm… (trang {page}/{last})",
      importing: "Đang nhập {done}/{total}…",
      done: "Xong: nhập {added} bài, đã có {existing}, lỗi {failed}. Quay lại app để xem.",
      oneDone: "Đã nhập \"{title}\": {questions} câu, {wrong} câu sai. Quay lại app để xem.",
      exists: "Bài này đã có trong app.",
      parseFailed: "Không đọc được câu hỏi từ bài này.",
      login: "Bạn chưa đăng nhập study4.",
      invalidToken: "Bookmarklet đã hết hiệu lực. Hãy tạo bookmarklet mới trong app.",
      failed: "Có lỗi xảy ra: {error}",
      close: "Đóng",
    },
    en: {
      wrongSite: "Click the bookmarklet while on study4.com or an ielmate result page.",
      ielmateOpen: "Open an ielmate test review page, then click again.",
      ielmateLogin: "You're not signed in to ielmate.",
      running: "The bookmarklet is already running, wait for it to finish.",
      loading: "Loading your attempts… (page {page}/{last})",
      importing: "Importing {done}/{total}…",
      done: "Done: imported {added}, already had {existing}, failed {failed}. Go back to the app to see them.",
      oneDone: "Imported \"{title}\": {questions} questions, {wrong} wrong. Go back to the app to see it.",
      exists: "This result is already in the app.",
      parseFailed: "Couldn't read any questions from this result.",
      login: "You're not signed in to study4.",
      invalidToken: "This bookmarklet is no longer valid. Create a new one in the app.",
      failed: "Something went wrong: {error}",
      close: "Close",
    },
  }[lang];

  const format = (key, vars = {}) => TEXT[key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

  const ielmate = location.hostname === "www.ielmate.com";
  if (!ielmate && location.hostname !== "study4.com") return alert(TEXT.wrongSite);
  if (window.__study4BridgeRunning) return alert(TEXT.running);
  window.__study4BridgeRunning = true;

  const box = document.createElement("div");
  box.style.cssText =
    "position:fixed;top:16px;right:16px;z-index:2147483647;max-width:360px;padding:12px 16px;border-radius:8px;background:#111827;color:#f9fafb;font:14px/1.5 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3)";
  const text = document.createElement("div");
  box.appendChild(text);
  document.body.appendChild(box);

  const show = (message) => {
    text.textContent = message;
  };

  const finish = (message) => {
    show(message);
    const close = document.createElement("button");
    close.textContent = TEXT.close;
    close.style.cssText = "margin-top:8px;padding:4px 12px;border:0;border-radius:6px;background:#f9fafb;color:#111827;cursor:pointer";
    close.onclick = () => box.remove();
    box.appendChild(close);
    window.__study4BridgeRunning = false;
  };

  class BridgeError extends Error {}

  const strip = (html) => html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, "");

  async function page(url) {
    const res = await fetch(url, { credentials: "include" });
    if (/\/login\//.test(res.url)) throw new BridgeError("login");
    if (!res.ok) throw new Error(`study4 ${res.status}`);
    return strip(await res.text());
  }

  async function post(path, body) {
    const res = await fetch(api + path, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw new BridgeError("invalidToken");
    return { ok: res.ok, data };
  }

  async function importResult(base, resultId, meta) {
    const summaryUrl = `${base}results/${resultId}/`;
    const [summary, details, test] = await Promise.all([
      page(summaryUrl),
      page(`${summaryUrl}details/`),
      meta ? undefined : page(base),
    ]);
    return post("import", { url: summaryUrl, summary, details, test, meta });
  }

  function report({ ok, data }) {
    if (ok) return finish(format("oneDone", data));
    finish(TEXT[data.error] ? TEXT[data.error] : format("failed", { error: data.error }));
  }

  async function importCurrent(match) {
    report(await importResult(`${location.origin}/tests/${match[1]}/${match[2]}/`, match[3]));
  }

  async function importIelmate() {
    const id = location.pathname.match(/\/review\/(mock-test|practice)\/([0-9a-f-]{36})/);
    if (!id) return finish(TEXT.ielmateOpen);
    const auth = await fetch("/_backend/api/auth/refresh-token", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
    }).then((r) => r.json()).catch(() => ({}));
    const jwt = auth.data && auth.data.token;
    if (!jwt) throw new BridgeError("ielmateLogin");
    const res = await fetch(`/_backend/api/${id[1]}/history/${id[2]}/review`, { headers: { authorization: `Bearer ${jwt}` } });
    if (!res.ok) throw new Error(`ielmate ${res.status}`);
    const review = await res.json();
    report(await post("ielmate", { review: review.data ?? review }));
  }

  async function syncAll() {
    const listUrl = `${location.origin}/my-account/tests/`;
    const queue = [];
    const seen = new Set();
    let existing = 0;
    let last = 1;
    for (let n = 1; n <= last; n++) {
      show(format("loading", { page: n, last }));
      const { ok, data } = await post("sync", { html: await page(n === 1 ? listUrl : `${listUrl}?page=${n}`) });
      if (!ok) throw new Error(data.error);
      last = Math.min(data.lastPage, 50);
      existing += data.existing;
      for (const entry of data.pending) {
        if (seen.has(entry.url)) continue;
        seen.add(entry.url);
        queue.push(entry);
      }
    }
    let added = 0;
    let failed = 0;
    for (const [i, entry] of queue.entries()) {
      show(format("importing", { done: i, total: queue.length }));
      const m = entry.url.match(/^(https:\/\/study4\.com\/tests\/\d+\/[^/]+\/)results\/(\d+)\//);
      try {
        const { ok, data } = m ? await importResult(m[1], m[2], { takenAt: entry.takenAt, kind: entry.kind }) : { ok: false, data: {} };
        if (ok) added++;
        else if (data.error === "exists") existing++;
        else failed++;
      } catch (e) {
        if (e instanceof BridgeError) throw e;
        failed++;
      }
    }
    finish(format("done", { added, existing, failed }));
  }

  const match = location.pathname.match(/^\/tests\/(\d+)\/([^/]+)\/results\/(\d+)\//);
  (ielmate ? importIelmate() : match ? importCurrent(match) : syncAll()).catch((e) => {
    finish(e instanceof BridgeError ? TEXT[e.message] : format("failed", { error: e.message }));
  });
})();
