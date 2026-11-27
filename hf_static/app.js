/* Main RBAC Controller for SKILL-FORGE AI */
import { analyzeMatch, generateInterviewQuestions, extractSkills } from "./ats_engine.js";

const STORAGE_KEY = "skill_forge_ai_v1";

async function sha256(txt) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

let state = null;
let currentUser = null;

async function createSeedState() {
  const pw = await sha256("demo1234");
  return {
    jobSeq: 3,
    appSeq: 1,
    users: {
      "dhanesh@dev.io": {
        name: "Dhanesh Maheshwari",
        email: "dhanesh@dev.io",
        passHash: pw,
        role: "CANDIDATE",
        cv: "Junior Engineer at Allied Medical Limited. Skilled in C, C++20, Qt 6, QML, Yocto Linux, Firefly ROC-RK3568-PC (Rockchip RK3568), Raspberry Pi 4, CAN-FD, Python, Penetration Testing, Nmap, Burp Suite, Scapy, Docker, YOLOv8, MediaPipe.",
      },
      "hr@techcorp.io": {
        name: "TechCorp Talent",
        email: "hr@techcorp.io",
        passHash: pw,
        role: "RECRUITER",
        cv: "",
      },
      "admin@skillforge.io": {
        name: "Platform Admin",
        email: "admin@skillforge.io",
        passHash: pw,
        role: "ADMIN",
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
        jd: "Looking for C++20, Qt 6, QML, Yocto Linux, Rockchip RK3568, Raspberry Pi, CAN-FD, Docker, and Git experience to build medical workstation interfaces.",
      },
      {
        id: "JOB_2",
        owner: "hr@techcorp.io",
        company: "CyberShield Labs",
        title: "Penetration Tester & Red Team Analyst",
        location: "Remote",
        type: "REMOTE",
        jd: "Hands-on Penetration Testing, Nmap, Burp Suite, Metasploit, Scapy, Kali Linux, OWASP, Python, and Active Directory security assessments.",
      },
      {
        id: "JOB_3",
        owner: "hr@techcorp.io",
        company: "VisionMobility AI",
        title: "Edge AI & Computer Vision Intern",
        location: "Pune",
        type: "INTERNSHIP",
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
  return u;
}

function renderAll() {
  const user = state.users[currentUser];
  const isCandidate = user.role === "CANDIDATE";
  const isManager = user.role === "RECRUITER" || user.role === "ADMIN";

  document.getElementById("user-greeting").textContent = `${user.name} (${user.email})`;
  const rBadge = document.getElementById("role-badge");
  rBadge.textContent = `ROLE: ${user.role}`;
  rBadge.className = isManager
    ? "text-[10px] px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40"
    : "text-[10px] px-2.5 py-1 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40";

  document.getElementById("nav-tab-manage").classList.toggle("hidden", !isManager);
  document.getElementById("nav-tab-ats").classList.toggle("hidden", !isCandidate);
  document.getElementById("nav-tab-interview").classList.toggle("hidden", !isCandidate);

  if (isCandidate) {
    document.getElementById("ats-cv").value = user.cv || "";
  }

  // Render Jobs
  const query = document.getElementById("job-search").value.trim().toLowerCase();
  const typeF = document.getElementById("job-filter-type").value;
  const filteredJobs = state.jobs.filter((j) => {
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
          const canDelete = user.role === "ADMIN" || j.owner === currentUser;
          return `
          <div class="glass rounded-2xl p-4 space-y-2.5">
            <div class="flex flex-wrap justify-between items-start gap-2">
              <div>
                <h3 class="text-base font-bold text-white">${j.title}</h3>
                <div class="text-[11px] text-gray-400">${j.company} • ${j.location} • <span class="text-cyan-300">${j.type}</span></div>
              </div>
              ${match ? `<span class="px-2.5 py-1 rounded-full bg-green-500/20 border border-green-500/40 text-green-300 font-bold">ATS ${match.score}%</span>` : ""}
            </div>
            <p class="text-gray-300 leading-relaxed">${j.jd}</p>
            <div class="flex flex-wrap gap-2 pt-1">
              ${
                isCandidate
                  ? `<button class="apply-btn px-3 py-1.5 rounded-lg ${already ? "bg-green-500/15 text-green-400 border border-green-500/30 cursor-not-allowed" : "bg-green-500 text-black font-bold hover:bg-green-400"}" data-id="${j.id}" ${already ? "disabled" : ""}>${already ? "✓ APPLIED" : "1-CLICK APPLY"}</button>
                     <button class="tailor-btn px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-500 hover:text-black" data-id="${j.id}">TAILOR CV</button>`
                  : ""
              }
              ${canDelete ? `<button class="del-job-btn px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-500/40 text-red-300 hover:bg-red-500 hover:text-white" data-id="${j.id}">DELETE</button>` : ""}
            </div>
          </div>`;
        })
        .join("")
    : `<div class="glass rounded-2xl p-6 text-gray-500 text-center">No matching roles found.</div>`;

  document.querySelectorAll(".apply-btn").forEach((b) => {
    b.addEventListener("click", () => {
      try {
        const u = requireRole("CANDIDATE");
        const job = state.jobs.find((j) => j.id === b.dataset.id);
        if (!job) return;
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

  document.querySelectorAll(".del-job-btn").forEach((b) => {
    b.addEventListener("click", () => {
      try {
        const u = requireRole("RECRUITER", "ADMIN");
        const job = state.jobs.find((j) => j.id === b.dataset.id);
        if (!job || (u.role !== "ADMIN" && job.owner !== u.email)) {
          throw new Error("Access Denied: cannot delete another recruiter's job.");
        }
        state.jobs = state.jobs.filter((j) => j.id !== b.dataset.id);
        state.applications = state.applications.filter((a) => a.jobId !== b.dataset.id);
        saveState();
        renderAll();
      } catch (e) { alert(e.message); }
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

  // Recruiter / Admin Pipeline
  if (isManager) {
    const visibleApps = state.applications
      .filter((a) => {
        if (user.role === "ADMIN") return true;
        const job = state.jobs.find((j) => j.id === a.jobId);
        return job && job.owner === currentUser;
      })
      .sort((a, b) => b.score - a.score);

    document.getElementById("pipeline-list").innerHTML = visibleApps.length
      ? visibleApps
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
                <button class="app-status-btn px-2 py-1 rounded bg-red-500/20 text-red-300" data-id="${a.id}" data-st="REJECTED">REJECT</button>
              </div>
            </div>`;
          })
          .join("")
      : `<div class="text-gray-500">No applicants yet.</div>`;

    document.querySelectorAll(".app-status-btn").forEach((b) => {
      b.addEventListener("click", () => {
        try {
          requireRole("RECRUITER", "ADMIN");
          const app = state.applications.find((x) => x.id === b.dataset.id);
          if (app) app.status = b.dataset.st;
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
  currentUser = email;
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.querySelector('.nav-tab[data-view="jobs"]').click();
  renderAll();
}

document.getElementById("auth-tab-login").addEventListener("click", () => {
  document.getElementById("login-form").classList.remove("hidden");
  document.getElementById("reg-form").classList.add("hidden");
  document.getElementById("auth-tab-login").className = "py-2 rounded-lg bg-green-500 text-black font-bold";
  document.getElementById("auth-tab-reg").className = "py-2 rounded-lg text-gray-300";
});

document.getElementById("auth-tab-reg").addEventListener("click", () => {
  document.getElementById("reg-form").classList.remove("hidden");
  document.getElementById("login-form").classList.add("hidden");
  document.getElementById("auth-tab-reg").className = "py-2 rounded-lg bg-cyan-500 text-black font-bold";
  document.getElementById("auth-tab-login").className = "py-2 rounded-lg text-gray-300";
});

document.getElementById("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim().toLowerCase();
  const pw = await sha256(document.getElementById("login-pass").value);
  const u = state.users[email];
  if (!u || u.passHash !== pw) {
    document.getElementById("auth-msg").textContent = "Invalid credentials.";
    return;
  }
  enterApp(email);
});

document.getElementById("reg-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim().toLowerCase();
  const role = document.getElementById("reg-role").value;
  if (state.users[email]) {
    document.getElementById("auth-msg").textContent = "Email already registered.";
    return;
  }
  state.users[email] = {
    name,
    email,
    passHash: await sha256(document.getElementById("reg-pass").value),
    role,
    cv: "",
  };
  saveState();
  enterApp(email);
});

document.querySelectorAll(".demo-login").forEach((b) => {
  b.addEventListener("click", () => enterApp(b.dataset.email));
});

// --- NAV ---
document.querySelectorAll(".nav-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.view;
    const role = state?.users[currentUser]?.role;
    if (view === "manage" && role !== "RECRUITER" && role !== "ADMIN") return;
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

// --- POST JOB ---
document.getElementById("btn-post-job").addEventListener("click", () => {
  const msg = document.getElementById("post-msg");
  try {
    const u = requireRole("RECRUITER", "ADMIN");
    const title = document.getElementById("post-title").value.trim();
    const company = document.getElementById("post-company").value.trim();
    const location = document.getElementById("post-loc").value.trim() || "Remote";
    const type = document.getElementById("post-type").value;
    const jd = document.getElementById("post-jd").value.trim();
    if (!title || !company || !jd) throw new Error("Title, company, and JD are required.");
    state.jobSeq += 1;
    state.jobs.unshift({ id: `JOB_${state.jobSeq}`, owner: u.email, company, title, location, type, jd });
    saveState();
    renderAll();
    msg.textContent = `Published ${title}!`;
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

initState();
