/* Main RBAC Controller for SKILL-FORGE AI (Separate Candidate, Recruiter & Admin Consoles) */
import { analyzeMatch, generateInterviewQuestions, extractSkills } from "./ats_engine.js";

const STORAGE_KEY = "skill_forge_ai_v2";

async function sha256(txt) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

let state = null;
let currentUser = null;
const localMailLog = [];

function getBackendUrl() {
  const el = document.getElementById("otp-api-url");
  return (el ? el.value : "http://127.0.0.1:8010").trim().replace(/\/+$/, "");
}

async function triggerMail(event, recipients, payload = {}) {
  const recips = [...new Set(recipients.filter(Boolean))];
  if (!recips.length) return;
  const entry = {
    event,
    to: recips.join(", "),
    payload,
    delivery: "pending",
    ts: new Date().toLocaleTimeString(),
  };
  localMailLog.unshift(entry);
  try {
    const res = await fetch(`${getBackendUrl()}/api/mail/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event, recipients: recips, payload }),
    });
    if (res.ok) {
      const data = await res.json();
      entry.delivery = data.records?.[0]?.delivery || "sent";
    } else {
      entry.delivery = "backend_error";
    }
  } catch (_) {
    entry.delivery = "offline_queued";
  }
  const cntEl = document.getElementById("mail-cnt");
  if (cntEl) cntEl.textContent = String(localMailLog.length);
}

async function createSeedState() {
  const pw = await sha256("demo1234");
  return {
    jobSeq: 3,
    appSeq: 1,
    issueSeq: 1,
    users: {
      "dhanesh@dev.io": {
        name: "Dhanesh Maheshwari",
        email: "dhanesh@dev.io",
        passHash: pw,
        role: "CANDIDATE",
        status: "active",
        cv: "Junior Engineer at Allied Medical Limited. Skilled in C, C++20, Qt 6, QML, Yocto Linux, Firefly ROC-RK3568-PC (Rockchip RK3568), Raspberry Pi 4, CAN-FD, Python, Penetration Testing, Nmap, Burp Suite, Scapy, Docker, YOLOv8, MediaPipe.",
      },
      "hr@techcorp.io": {
        name: "TechCorp Talent",
        email: "hr@techcorp.io",
        passHash: pw,
        role: "RECRUITER",
        status: "active",
        cv: "",
      },
      "admin@skillforge.io": {
        name: "Platform Admin",
        email: "admin@skillforge.io",
        passHash: pw,
        role: "ADMIN",
        status: "active",
        cv: "",
      },
    },
    jobs: [
      {
        id: "JOB_1",
        owner: "hr@techcorp.io",
        company: "MedCore Systems",
        title: "Embedded Linux & Qt/QML Engineer",
        location: "Bengaluru / Hybrid",
        type: "FULL-TIME",
        status: "OPEN",
        jd: "Looking for C++20, Qt 6, QML, Yocto Linux, Rockchip RK3568, Raspberry Pi, CAN-FD, Docker, and Git experience to build medical workstation interfaces.",
      },
      {
        id: "JOB_2",
        owner: "hr@techcorp.io",
        company: "CyberShield Labs",
        title: "Penetration Tester & Red Team Analyst",
        location: "Remote",
        type: "REMOTE",
        status: "OPEN",
        jd: "Hands-on Penetration Testing, Nmap, Burp Suite, Metasploit, Scapy, Kali Linux, OWASP, Python, and Active Directory security assessments.",
      },
      {
        id: "JOB_3",
        owner: "hr@techcorp.io",
        company: "VisionMobility AI",
        title: "Edge AI & Computer Vision Intern",
        location: "Pune",
        type: "INTERNSHIP",
        status: "OPEN",
        jd: "Build real-time pipelines with Python, PyTorch, ONNX, YOLOv8, OpenCV, MediaPipe, and FastAPI.",
      },
    ],
    applications: [
      {
        id: "APP_1",
        jobId: "JOB_1",
        candidateEmail: "dhanesh@dev.io",
        candidateName: "Dhanesh Maheshwari",
        score: 92,
        status: "SHORTLISTED",
      },
    ],
    issues: [
      {
        id: "ISS_1",
        type: "FAKE_JOB",
        reporter: "dhanesh@dev.io",
        description: "Sample report: verify recruiter domain before publishing remote crypto roles.",
        date: new Date().toLocaleDateString(),
        status: "OPEN",
      },
    ],
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function initState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      state = JSON.parse(raw);
      return;
    } catch (_) {}
  }
  state = await createSeedState();
  saveState();
}

function requireRole(...roles) {
  const u = currentUser ? state.users[currentUser] : null;
  if (!u || !roles.includes(u.role)) {
    throw new Error(`Access Denied: requires ${roles.join(" or ")}`);
  }
  if (u.status === "blocked") {
    throw new Error("Account is blocked by Admin.");
  }
  return u;
}

function renderAll() {
  const user = state.users[currentUser];
  const isCandidate = user.role === "CANDIDATE";
  const isRecruiter = user.role === "RECRUITER";
  const isAdmin = user.role === "ADMIN";

  document.getElementById("user-greeting").textContent = `${user.name} (${user.email})`;
  const rBadge = document.getElementById("role-badge");
  rBadge.textContent = `ROLE: ${user.role}`;
  rBadge.className = isAdmin
    ? "text-[10px] px-2.5 py-1 rounded bg-red-500/20 text-red-300 border border-red-500/40"
    : isRecruiter
      ? "text-[10px] px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40"
      : "text-[10px] px-2.5 py-1 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40";

  // Strict RBAC tab visibility
  document.getElementById("nav-tab-ats").classList.toggle("hidden", !isCandidate);
  document.getElementById("nav-tab-interview").classList.toggle("hidden", !isCandidate);
  document.getElementById("nav-tab-report").classList.toggle("hidden", isAdmin);
  document.getElementById("nav-tab-recruiter").classList.toggle("hidden", !isRecruiter);
  document.getElementById("nav-tab-admin").classList.toggle("hidden", !isAdmin);

  if (isCandidate) {
    document.getElementById("ats-cv").value = user.cv || "";
  }

  // --- JOB BOARD (Open jobs only for Candidates; all visible for browse) ---
  const query = document.getElementById("job-search").value.trim().toLowerCase();
  const typeF = document.getElementById("job-filter-type").value;
  const filteredJobs = state.jobs.filter((j) => {
    if (isCandidate && j.status !== "OPEN") return false;
    const textMatch = !query || `${j.title} ${j.company} ${j.jd}`.toLowerCase().includes(query);
    const typeMatch = typeF === "ALL" || j.type === typeF;
    return textMatch && typeMatch;
  });

  const appliedSet = new Set(
    state.applications.filter((a) => a.candidateEmail === currentUser).map((a) => a.jobId)
  );

  document.getElementById("jobs-list").innerHTML = filteredJobs.length
    ? filteredJobs
        .map((j) => {
          const match = isCandidate ? analyzeMatch(user.cv || "", j.jd) : null;
          const already = appliedSet.has(j.id);
          return `
          <div class="glass rounded-2xl p-4 space-y-2.5">
            <div class="flex flex-wrap justify-between items-start gap-2">
              <div>
                <h3 class="text-base font-bold text-white">${j.title}</h3>
                <div class="text-[11px] text-gray-400">${j.company} • ${j.location} • <span class="text-cyan-300">${j.type}</span> • <span class="${j.status === "OPEN" ? "text-green-400" : "text-red-400"}">${j.status}</span></div>
              </div>
              ${match ? `<span class="px-2.5 py-1 rounded-full bg-green-500/20 border border-green-500/40 text-green-300 font-bold">ATS ${match.score}%</span>` : ""}
            </div>
            <p class="text-gray-300 leading-relaxed">${j.jd}</p>
            ${
              isCandidate
                ? `<div class="flex flex-wrap gap-2 pt-1">
                    <button class="apply-btn px-3 py-1.5 rounded-lg ${already ? "bg-green-500/15 text-green-400 border border-green-500/30 cursor-not-allowed" : "bg-green-500 text-black font-bold hover:bg-green-400"}" data-id="${j.id}" ${already ? "disabled" : ""}>${already ? "✓ APPLIED" : "1-CLICK APPLY"}</button>
                    <button class="tailor-btn px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-black" data-id="${j.id}">TAILOR CV</button>
                  </div>`
                : ""
            }
          </div>`;
        })
        .join("")
    : `<div class="glass rounded-2xl p-6 text-gray-500 text-center">No matching roles found.</div>`;

  document.querySelectorAll(".apply-btn").forEach((b) => {
    b.addEventListener("click", () => {
      try {
        const u = requireRole("CANDIDATE");
        const job = state.jobs.find((j) => j.id === b.dataset.id);
        if (!job || job.status !== "OPEN") return;
        const m = analyzeMatch(u.cv || "", job.jd);
        state.appSeq += 1;
        state.applications.push({
          id: `APP_${state.appSeq}`,
          jobId: job.id,
          candidateEmail: u.email,
          candidateName: u.name,
          score: m.score,
          status: "APPLIED",
        });
        saveState();
        renderAll();
        triggerMail("JOB_APPLIED", [u.email], { title: job.title, company: job.company, score: m.score });
        triggerMail("NEW_APPLICANT", [job.owner], { title: job.title, candidate_name: u.name, candidate_email: u.email, score: m.score });
      } catch (e) { alert(e.message); }
    });
  });

  document.querySelectorAll(".tailor-btn").forEach((b) => {
    b.addEventListener("click", () => {
      const job = state.jobs.find((j) => j.id === b.dataset.id);
      if (!job) return;
      document.getElementById("ats-jd").value = `${job.title} at ${job.company}\n${job.jd}`;
      document.getElementById("nav-tab-ats").click();
      runATS();
    });
  });

  // My Applications
  const myApps = state.applications.filter((a) => a.candidateEmail === currentUser);
  document.getElementById("my-apps-list").innerHTML = myApps.length
    ? myApps
        .map((a) => {
          const j = state.jobs.find((x) => x.id === a.jobId);
          return `
          <div class="p-2.5 rounded-lg bg-black/50 border border-white/10">
            <div class="text-white font-bold">${j ? j.title : a.jobId}</div>
            <div class="flex justify-between text-[10px] mt-1">
              <span class="text-cyan-300">ATS ${a.score}%</span>
              <span class="text-green-400">${a.status}</span>
            </div>
          </div>`;
        })
        .join("")
    : `<div class="text-gray-500">No applications yet.</div>`;

  // My Submitted Reports
  const myReps = state.issues.filter((i) => i.reporter === currentUser);
  document.getElementById("my-reports-list").innerHTML = myReps.length
    ? myReps
        .map((r) => `
          <div class="p-3 rounded-lg bg-black/50 border border-white/10">
            <div class="flex justify-between">
              <strong class="text-white">${r.id} • ${r.type}</strong>
              <span class="text-amber-300">${r.status}</span>
            </div>
            <p class="text-gray-300 mt-1">${r.description}</p>
          </div>`)
        .join("")
    : `<div class="text-gray-500">No issues reported.</div>`;

  // --- RECRUITER CONSOLE (RECRUITER ONLY) ---
  if (isRecruiter) {
    const myJobs = state.jobs.filter((j) => j.owner === currentUser);
    document.getElementById("recruiter-jobs-list").innerHTML = myJobs.length
      ? myJobs
          .map((j) => {
            const cnt = state.applications.filter((a) => a.jobId === j.id).length;
            return `
            <div class="p-3 rounded-xl bg-black/50 border border-white/10 flex flex-wrap justify-between items-center gap-2">
              <div>
                <div class="text-white font-bold">${j.title} <span class="text-[10px] ${j.status === "OPEN" ? "text-green-400" : "text-red-400"}">[${j.status}]</span></div>
                <div class="text-[10px] text-gray-400">${j.company} • ${cnt} Applicants</div>
              </div>
              <div class="flex gap-1.5 text-[10px]">
                <button class="rec-edit-btn px-2 py-1 rounded bg-cyan-500/20 text-cyan-300" data-id="${j.id}">EDIT</button>
                <button class="rec-toggle-btn px-2 py-1 rounded bg-amber-500/20 text-amber-300" data-id="${j.id}">${j.status === "OPEN" ? "CLOSE" : "REOPEN"}</button>
                <button class="rec-del-btn px-2 py-1 rounded bg-red-500/20 text-red-300" data-id="${j.id}">DELETE</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div class="text-gray-500">You have not posted any jobs yet.</div>`;

    document.querySelectorAll(".rec-edit-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const j = state.jobs.find((x) => x.id === b.dataset.id);
        if (!j) return;
        document.getElementById("post-edit-id").value = j.id;
        document.getElementById("post-title").value = j.title;
        document.getElementById("post-company").value = j.company;
        document.getElementById("post-loc").value = j.location;
        document.getElementById("post-type").value = j.type;
        document.getElementById("post-jd").value = j.jd;
        document.getElementById("rec-form-title").textContent = `EDIT JOB (${j.id})`;
        document.getElementById("btn-post-job").textContent = "SAVE CHANGES";
        document.getElementById("btn-cancel-edit").classList.remove("hidden");
      });
    });

    document.querySelectorAll(".rec-toggle-btn").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("RECRUITER");
          const j = state.jobs.find((x) => x.id === b.dataset.id && x.owner === currentUser);
          if (j) j.status = j.status === "OPEN" ? "CLOSED" : "OPEN";
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });

    document.querySelectorAll(".rec-del-btn").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("RECRUITER");
          state.jobs = state.jobs.filter((x) => !(x.id === b.dataset.id && x.owner === currentUser));
          state.applications = state.applications.filter((a) => a.jobId !== b.dataset.id);
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });

    const myJobIds = new Set(myJobs.map((j) => j.id));
    const myPipeline = state.applications
      .filter((a) => myJobIds.has(a.jobId))
      .sort((a, b) => b.score - a.score);

    document.getElementById("recruiter-pipeline-list").innerHTML = myPipeline.length
      ? myPipeline
          .map((a) => {
            const j = state.jobs.find((x) => x.id === a.jobId);
            return `
            <div class="p-3 rounded-xl bg-black/50 border border-white/10 flex flex-wrap justify-between items-center gap-2">
              <div>
                <div class="text-white font-bold">${a.candidateName} <span class="text-green-400">(${a.score}% ATS)</span></div>
                <div class="text-[10px] text-gray-400">${j ? j.title : a.jobId} • Status: <strong class="text-cyan-300">${a.status}</strong></div>
              </div>
              <div class="flex gap-1.5 text-[10px]">
                <button class="app-status-btn px-2 py-1 rounded bg-green-500/20 text-green-300" data-id="${a.id}" data-st="SHORTLISTED">SHORTLIST</button>
                <button class="app-status-btn px-2 py-1 rounded bg-cyan-500/20 text-cyan-300" data-id="${a.id}" data-st="INTERVIEW">INTERVIEW</button>
                <button class="app-status-btn px-2 py-1 rounded bg-emerald-500/30 text-emerald-200" data-id="${a.id}" data-st="HIRED">HIRE</button>
                <button class="app-status-btn px-2 py-1 rounded bg-red-500/20 text-red-300" data-id="${a.id}" data-st="REJECTED">REJECT</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div class="text-gray-500">No applicants yet.</div>`;

    document.querySelectorAll(".app-status-btn").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("RECRUITER");
          const app = state.applications.find((x) => x.id === b.dataset.id);
          if (app) {
            app.status = b.dataset.st;
            const job = state.jobs.find((j) => j.id === app.jobId);
            triggerMail("APPLICATION_STATUS", [app.candidateEmail], { title: job ? job.title : app.jobId, status: app.status });
          }
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });
  }

  // --- ADMIN DASHBOARD (ADMIN ONLY) ---
  if (isAdmin) {
    const allUsers = Object.values(state.users);
    const counts = { CANDIDATE: 0, RECRUITER: 0, ADMIN: 0 };
    allUsers.forEach((u) => { counts[u.role] = (counts[u.role] || 0) + 1; });

    document.getElementById("adm-users-cnt").textContent = String(allUsers.length);
    document.getElementById("adm-users-sub").textContent = `C:${counts.CANDIDATE} • R:${counts.RECRUITER} • A:${counts.ADMIN}`;
    document.getElementById("adm-jobs-cnt").textContent = String(state.jobs.length);
    document.getElementById("adm-apps-cnt").textContent = String(state.applications.length);
    document.getElementById("adm-issues-cnt").textContent = String(state.issues.length);

    document.getElementById("adm-users-list").innerHTML = allUsers
      .map((u) => {
        const isSelf = u.email === currentUser;
        const blocked = u.status === "blocked";
        return `
        <div class="p-2.5 rounded-lg bg-black/50 border border-white/10 flex flex-wrap justify-between items-center gap-2">
          <div>
            <div class="text-white font-bold">${u.email} <span class="text-cyan-300">[${u.role}]</span></div>
            <div class="text-[10px] ${blocked ? "text-red-400" : "text-green-400"}">${u.status.toUpperCase()}</div>
          </div>
          <div class="flex gap-1.5 text-[10px]">
            <button class="adm-block-btn px-2 py-1 rounded ${blocked ? "bg-green-500/20 text-green-300" : "bg-amber-500/20 text-amber-300"} ${isSelf ? "opacity-40 cursor-not-allowed" : ""}" data-email="${u.email}" ${isSelf ? "disabled" : ""}>${blocked ? "UNBLOCK" : "BLOCK"}</button>
            <button class="adm-rm-user px-2 py-1 rounded bg-red-500/20 text-red-300 ${isSelf ? "opacity-40 cursor-not-allowed" : ""}" data-email="${u.email}" ${isSelf ? "disabled" : ""}>REMOVE</button>
          </div>
        </div>`;
      })
      .join("");

    document.querySelectorAll(".adm-block-btn").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("ADMIN");
          const target = state.users[b.dataset.email];
          if (target && target.email !== currentUser) {
            target.status = target.status === "blocked" ? "active" : "blocked";
            triggerMail("ACCOUNT_STATUS", [target.email], { status: target.status.toUpperCase() });
            saveState();
            renderAll();
          }
        } catch (e) { alert(e.message); }
      });
    });

    document.querySelectorAll(".adm-rm-user").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("ADMIN");
          if (b.dataset.email === currentUser) return;
          delete state.users[b.dataset.email];
          state.applications = state.applications.filter((a) => a.candidateEmail !== b.dataset.email);
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });

    // Admin Issues Queue
    document.getElementById("adm-issues-list").innerHTML = state.issues.length
      ? state.issues
          .map((iss) => `
          <div class="p-2.5 rounded-lg bg-black/50 border border-white/10 space-y-1.5">
            <div class="flex justify-between items-center">
              <strong class="text-white">${iss.id} • ${iss.type}</strong>
              <span class="text-[10px] text-gray-400">by ${iss.reporter}</span>
            </div>
            <p class="text-gray-300">${iss.description}</p>
            <div class="flex gap-1.5 items-center">
              <select class="adm-iss-sel bg-black border border-white/20 rounded px-2 py-1 text-white text-[10px]" data-id="${iss.id}">
                ${["OPEN", "INVESTIGATING", "RESOLVED", "DISMISSED"].map((s) => `<option value="${s}" ${iss.status === s ? "selected" : ""}>${s}</option>`).join("")}
              </select>
            </div>
          </div>`)
          .join("")
      : `<div class="text-gray-500">No reported issues.</div>`;

    document.querySelectorAll(".adm-iss-sel").forEach((sel) => {
      sel.addEventListener("change", () => {
        try {
          requireRole("ADMIN");
          const iss = state.issues.find((x) => x.id === sel.dataset.id);
          if (iss) {
            iss.status = sel.value;
            triggerMail("ISSUE_UPDATED", [iss.reporter], { issue_id: iss.id, status: iss.status });
          }
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });

    // Admin Job Moderation
    document.getElementById("adm-jobs-list").innerHTML = state.jobs
      .map((j) => `
        <div class="p-2.5 rounded-lg bg-black/50 border border-white/10 flex justify-between items-center gap-2">
          <div>
            <div class="text-white font-bold">${j.title}</div>
            <div class="text-[10px] text-gray-400">${j.company} • Owner: ${j.owner}</div>
          </div>
          <button class="adm-del-job px-2 py-1 rounded bg-red-500/20 text-red-300 text-[10px]" data-id="${j.id}">DELETE JOB</button>
        </div>`)
      .join("");

    document.querySelectorAll(".adm-del-job").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("ADMIN");
          const removed = state.jobs.find((j) => j.id === b.dataset.id);
          state.jobs = state.jobs.filter((j) => j.id !== b.dataset.id);
          state.applications = state.applications.filter((a) => a.jobId !== b.dataset.id);
          if (removed) triggerMail("JOB_MODERATED", [removed.owner], { title: removed.title });
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });

    // Admin Application Moderation
    document.getElementById("adm-apps-list").innerHTML = state.applications
      .map((a) => `
        <div class="p-2.5 rounded-lg bg-black/50 border border-white/10 flex justify-between items-center gap-2">
          <div>
            <div class="text-white font-bold">${a.candidateName} → ${a.jobId}</div>
            <div class="text-[10px] text-gray-400">ATS ${a.score}% • ${a.status}</div>
          </div>
          <button class="adm-del-app px-2 py-1 rounded bg-red-500/20 text-red-300 text-[10px]" data-id="${a.id}">REMOVE</button>
        </div>`)
      .join("");

    document.querySelectorAll(".adm-del-app").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("ADMIN");
          state.applications = state.applications.filter((a) => a.id !== b.dataset.id);
          saveState();
          renderAll();
        } catch (e) { alert(e.message); }
      });
    });
  }
}

function runATS() {
  const cv = document.getElementById("ats-cv").value;
  const jd = document.getElementById("ats-jd").value;
  const res = analyzeMatch(cv, jd);
  document.getElementById("ats-score").textContent = `${res.score}%`;
  document.getElementById("ats-cosine").textContent = `${res.cosinePct}%`;
  document.getElementById("ats-matched").innerHTML = res.matched.length
    ? res.matched.map((s) => `<span class="px-2 py-1 rounded bg-green-500/15 text-green-300 border border-green-500/30">${s}</span>`).join("")
    : `<span class="text-gray-500">None yet</span>`;
  document.getElementById("ats-missing").innerHTML = res.missing.length
    ? res.missing.map((s) => `<span class="px-2 py-1 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">${s}</span>`).join("")
    : `<span class="text-green-400">All JD skills matched!</span>`;
  document.getElementById("ats-objective").textContent = res.tailoredObjective;
}

// --- AUTH ---
function enterApp(email) {
  const u = state.users[email];
  if (!u || u.status === "blocked") {
    document.getElementById("auth-msg").textContent = "Account is blocked by Platform Admin.";
    return;
  }
  currentUser = email;
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  const defaultTab = u.role === "ADMIN" ? "admin" : u.role === "RECRUITER" ? "recruiter" : "jobs";
  document.querySelector(`.nav-tab[data-view="${defaultTab}"]`).click();
  renderAll();
}

function showAuthView(view) {
  document.getElementById("login-form").classList.toggle("hidden", view !== "login");
  document.getElementById("reg-form").classList.toggle("hidden", view !== "reg");
  document.getElementById("forgot-form").classList.toggle("hidden", view !== "forgot");
  document.getElementById("auth-tab-login").className =
    view === "login" || view === "forgot"
      ? "py-2 rounded-lg bg-green-500 text-black font-bold"
      : "py-2 rounded-lg text-gray-300";
  document.getElementById("auth-tab-reg").className =
    view === "reg"
      ? "py-2 rounded-lg bg-cyan-500 text-black font-bold"
      : "py-2 rounded-lg text-gray-300";
  document.getElementById("auth-msg").textContent = "";
}

document.getElementById("auth-tab-login").addEventListener("click", () => showAuthView("login"));
document.getElementById("auth-tab-reg").addEventListener("click", () => showAuthView("reg"));

document.getElementById("btn-forgot-open").addEventListener("click", () => {
  showAuthView("forgot");
  const typedEmail = document.getElementById("login-email").value.trim().toLowerCase();
  if (typedEmail) document.getElementById("forgot-email").value = typedEmail;
});

document.getElementById("btn-back-login").addEventListener("click", () => showAuthView("login"));

async function requestOtpForEmail(email) {
  const msg = document.getElementById("auth-msg");
  const baseUrl = getBackendUrl();
  try {
    if (!email || !email.includes("@")) throw new Error("Enter a valid email first.");
    msg.className = "font-mono text-xs text-cyan-300 min-h-[1rem] text-center";
    msg.textContent = "Requesting OTP from backend...";
    const res = await fetch(`${baseUrl}/api/otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "OTP request failed");
    msg.className = "font-mono text-xs text-green-400 min-h-[1rem] text-center";
    msg.textContent = data.demo_otp
      ? `OTP sent (Demo mode): ${data.demo_otp}`
      : `OTP sent via email to ${email} (valid 5 min).`;
  } catch (err) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = `Backend OTP error: ${err.message} (Run backend/otp_server.py or set Render URL)`;
  }
}

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const pw = await sha256(document.getElementById("login-pass").value);
  const u = state.users[email];
  if (!u || u.passHash !== pw) {
    document.getElementById("auth-msg").className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    document.getElementById("auth-msg").textContent = "Invalid credentials.";
    return;
  }
  enterApp(email);
});

document.getElementById("btn-send-otp").addEventListener("click", () => {
  requestOtpForEmail(document.getElementById("reg-email").value.trim().toLowerCase());
});

document.getElementById("btn-forgot-otp").addEventListener("click", () => {
  const email = document.getElementById("forgot-email").value.trim().toLowerCase();
  const msg = document.getElementById("auth-msg");
  if (!state.users[email]) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = "No account found for this email.";
    return;
  }
  requestOtpForEmail(email);
});

document.getElementById("forgot-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("auth-msg");
  const email = document.getElementById("forgot-email").value.trim().toLowerCase();
  const otp = document.getElementById("forgot-otp").value.trim();
  const newPass = document.getElementById("forgot-new-pass").value;
  const confirmPass = document.getElementById("forgot-confirm-pass").value;
  const u = state.users[email];

  if (!u) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = "No account found for this email.";
    return;
  }
  if (u.status === "blocked") {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = "Account is blocked by Platform Admin.";
    return;
  }
  if (newPass.length < 4 || newPass !== confirmPass) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = "Passwords must match and be at least 4 characters.";
    return;
  }
  try {
    if (!otp) throw new Error("Click SEND RESET OTP and enter the 6-digit code.");
    const res = await fetch(`${getBackendUrl()}/api/otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp }),
    });
    const data = await res.json();
    if (!res.ok || !data.verified) throw new Error(data.detail || "OTP verification failed");

    u.passHash = await sha256(newPass);
    saveState();
    triggerMail("PASSWORD_RESET", [email], { name: u.name });
    document.getElementById("forgot-form").reset();
    showAuthView("login");
    document.getElementById("login-email").value = email;
    document.getElementById("login-pass").value = "";
    msg.className = "font-mono text-xs text-green-400 min-h-[1rem] text-center";
    msg.textContent = "Password reset successful! Sign in with your new password.";
  } catch (err) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = `Reset Error: ${err.message}`;
  }
});

document.getElementById("reg-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("auth-msg");
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const role = document.getElementById("reg-role").value;
  const otp = document.getElementById("reg-otp").value.trim();
  const baseUrl = document.getElementById("otp-api-url").value.trim().replace(/\/+$/, "");

  if (state.users[email]) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = "Email already registered.";
    return;
  }
  try {
    if (!otp) throw new Error("Click SEND OTP and enter the 6-digit code.");
    const res = await fetch(`${baseUrl}/api/otp/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp }),
    });
    const data = await res.json();
    if (!res.ok || !data.verified) throw new Error(data.detail || "OTP verification failed");

    state.users[email] = {
      name,
      email,
      passHash: await sha256(document.getElementById("reg-pass").value),
      role,
      status: "active",
      verifiedToken: data.session_token,
      cv: "",
    };
    saveState();
    enterApp(email);
    triggerMail("WELCOME", [email], { name, role });
  } catch (err) {
    msg.className = "font-mono text-xs text-red-400 min-h-[1rem] text-center";
    msg.textContent = `OTP Error: ${err.message}`;
  }
});

document.querySelectorAll(".demo-login").forEach((b) => {
  b.addEventListener("click", () => enterApp(b.dataset.email));
});

// --- NAV ---
document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.view;
    const role = state?.users[currentUser]?.role;
    if (view === "recruiter" && role !== "RECRUITER") return;
    if (view === "admin" && role !== "ADMIN") return;
    if ((view === "ats" || view === "interview") && role !== "CANDIDATE") return;
    document.querySelectorAll(".nav-tab").forEach((b) => {
      b.classList.remove("active");
      b.classList.add("text-gray-300");
    });
    btn.classList.add("active");
    btn.classList.remove("text-gray-300");
    document.querySelectorAll(".view-panel").forEach((v) => v.classList.add("hidden"));
    document.getElementById(`view-${view}`).classList.remove("hidden");
  });
});

document.getElementById("btn-logout").addEventListener("click", () => {
  currentUser = null;
  document.getElementById("app-screen").classList.add("hidden");
  document.getElementById("auth-screen").classList.remove("hidden");
});

document.getElementById("job-search").addEventListener("input", renderAll);
document.getElementById("job-filter-type").addEventListener("change", renderAll);

// --- ATS ---
document.getElementById("btn-run-ats").addEventListener("click", runATS);
document.getElementById("btn-save-cv").addEventListener("click", () => {
  try {
    const u = requireRole("CANDIDATE");
    u.cv = document.getElementById("ats-cv").value;
    saveState();
    renderAll();
    alert("CV profile saved! Job match percentages updated.");
  } catch (e) { alert(e.message); }
});

// --- REPORT ISSUE ---
document.getElementById("btn-submit-report").addEventListener("click", () => {
  const msg = document.getElementById("rep-msg");
  try {
    const u = requireRole("CANDIDATE", "RECRUITER");
    const type = document.getElementById("rep-type").value;
    const desc = document.getElementById("rep-desc").value.trim();
    if (!desc) throw new Error("Description is required.");
    state.issueSeq += 1;
    state.issues.unshift({
      id: `ISS_${state.issueSeq}`,
      type,
      reporter: u.email,
      description: desc,
      date: new Date().toLocaleDateString(),
      status: "OPEN",
    });
    document.getElementById("rep-desc").value = "";
    saveState();
    renderAll();
    msg.textContent = "Report submitted to Admin queue.";
    const admins = Object.values(state.users).filter((x) => x.role === "ADMIN").map((x) => x.email);
    triggerMail("ISSUE_REPORTED", admins, { issue_id: `ISS_${state.issueSeq}`, issue_type: type, reporter: u.email, description: desc });
  } catch (e) { msg.textContent = `Error: ${e.message}`; }
});

// --- RECRUITER POST / EDIT JOB ---
function resetRecForm() {
  document.getElementById("post-edit-id").value = "";
  document.getElementById("post-title").value = "";
  document.getElementById("post-company").value = "";
  document.getElementById("post-loc").value = "";
  document.getElementById("post-jd").value = "";
  document.getElementById("rec-form-title").textContent = "POST NEW JOB";
  document.getElementById("btn-post-job").textContent = "PUBLISH JOB";
  document.getElementById("btn-cancel-edit").classList.add("hidden");
}

document.getElementById("btn-cancel-edit").addEventListener("click", resetRecForm);

document.getElementById("btn-post-job").addEventListener("click", () => {
  const msg = document.getElementById("post-msg");
  try {
    const u = requireRole("RECRUITER");
    const editId = document.getElementById("post-edit-id").value;
    const title = document.getElementById("post-title").value.trim();
    const company = document.getElementById("post-company").value.trim();
    const location = document.getElementById("post-loc").value.trim() || "Remote";
    const type = document.getElementById("post-type").value;
    const jd = document.getElementById("post-jd").value.trim();
    if (!title || !company || !jd) throw new Error("Title, company, and JD are required.");

    if (editId) {
      const job = state.jobs.find((j) => j.id === editId && j.owner === u.email);
      if (!job) throw new Error("Job not found");
      Object.assign(job, { title, company, location, type, jd });
      msg.textContent = `Updated ${title}!`;
    } else {
      state.jobSeq += 1;
      state.jobs.unshift({ id: `JOB_${state.jobSeq}`, owner: u.email, company, title, location, type, status: "OPEN", jd });
      msg.textContent = `Published ${title}!`;
      const candidates = Object.values(state.users).filter((x) => x.role === "CANDIDATE").map((x) => x.email);
      triggerMail("JOB_POSTED", [u.email], { title, company });
      triggerMail("NEW_JOB", candidates, { title, company, location, type });
    }
    resetRecForm();
    saveState();
    renderAll();
  } catch (e) { msg.textContent = `Error: ${e.message}`; }
});

// --- MOCK INTERVIEW ---
document.getElementById("btn-int-cam").addEventListener("click", async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    document.getElementById("int-video").srcObject = stream;
    document.getElementById("int-status").textContent = "Interview camera active.";
  } catch (e) {
    document.getElementById("int-status").textContent = "Camera unavailable or denied.";
  }
});

document.getElementById("btn-gen-qs").addEventListener("click", () => {
  const jd = document.getElementById("ats-jd").value || (state.jobs[0]?.jd || "");
  const qs = generateInterviewQuestions(jd);
  document.getElementById("int-questions").innerHTML = qs
    .map((q, i) => `<div class="p-2.5 rounded-lg bg-black/50 border border-white/10 text-gray-200"><strong class="text-green-400">Q${i + 1}:</strong> ${q}</div>`)
    .join("");
  document.getElementById("int-status").textContent = `Generated ${qs.length} tailored technical questions.`;
});

let recog = null;
document.getElementById("btn-mic-toggle").addEventListener("click", () => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    document.getElementById("int-status").textContent = "SpeechRecognition not supported in this browser; type your answer instead.";
    return;
  }
  if (recog) {
    recog.stop();
    recog = null;
    document.getElementById("btn-mic-toggle").textContent = "START VOICE ANSWER";
    return;
  }
  recog = new SR();
  recog.continuous = true;
  recog.interimResults = true;
  recog.onresult = (e) => {
    let txt = "";
    for (let i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript + " ";
    document.getElementById("int-answer").value = txt.trim();
  };
  recog.start();
  document.getElementById("btn-mic-toggle").textContent = "STOP VOICE";
});

document.getElementById("btn-score-answer").addEventListener("click", () => {
  const ans = document.getElementById("int-answer").value;
  const jd = document.getElementById("ats-jd").value || (state.jobs[0]?.jd || "");
  const jdSkills = extractSkills(jd);
  const ansSkills = new Set(extractSkills(ans));
  const hit = jdSkills.filter((s) => ansSkills.has(s));
  const words = ans.trim().split(/\s+/).filter(Boolean).length;
  document.getElementById("int-feedback").textContent =
    `Answer length: ${words} words • Technical keywords covered (${hit.length}/${jdSkills.length}): ${hit.join(", ") || "add specific stack terms"}`;
});

document.getElementById("btn-mail-log").addEventListener("click", () => {
  const list = document.getElementById("mail-outbox-list");
  list.innerHTML = localMailLog.length
    ? localMailLog
        .map((m) => `
        <div class="p-2.5 rounded-lg bg-black/60 border border-white/10">
          <div class="flex justify-between">
            <strong class="text-green-400">${m.event}</strong>
            <span class="text-[10px] text-cyan-300">${m.delivery} • ${m.ts}</span>
          </div>
          <div class="text-gray-300">To: ${m.to}</div>
          <div class="text-[10px] text-gray-400 truncate">${JSON.stringify(m.payload)}</div>
        </div>`)
        .join("")
    : `<div class="text-gray-500">No mail events triggered yet.</div>`;
  document.getElementById("mail-modal").classList.remove("hidden");
});

document.getElementById("btn-close-mail").addEventListener("click", () => {
  document.getElementById("mail-modal").classList.add("hidden");
});

document.getElementById("btn-send-digest").addEventListener("click", async () => {
  const allEmails = Object.keys(state.users);
  try {
    await fetch(`${getBackendUrl()}/api/mail/digest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipients: allEmails,
        open_jobs: state.jobs.filter((j) => j.status === "OPEN").length,
        pending_apps: state.applications.length,
        open_issues: state.issues.filter((i) => i.status === "OPEN").length,
      }),
    });
    localMailLog.unshift({
      event: "REGULAR_DIGEST",
      to: allEmails.join(", "),
      payload: { open_jobs: state.jobs.length, apps: state.applications.length },
      delivery: "digest_sent",
      ts: new Date().toLocaleTimeString(),
    });
    document.getElementById("mail-cnt").textContent = String(localMailLog.length);
    document.getElementById("btn-mail-log").click();
  } catch (e) { alert("Start backend/otp_server.py to dispatch digest."); }
});

initState();
